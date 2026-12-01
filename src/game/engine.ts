import type { GameConfig, UpgradeDef } from '../config'
import { validateConfig } from '../config/validate'
import {
  D,
  add,
  dZero,
  mul,
  type Decimal,
  type DecimalSource,
} from '../utils/bigNumber'
import { createInitialState } from './initialState'
import { computeClickGains, computeProductionRates } from './production'
import { advanceStagesIfReady, getStageProgress, type StageProgress } from './stages'
import type { GameState } from './types'
import {
  canPurchaseUpgrade,
  getUpgradeCost,
  getUpgradeLevel,
  isUpgradeMaxed,
  isUpgradeUnlocked,
  purchaseUpgrade,
} from './upgrades'

/** 单帧最多推进的游戏时间，避免页面挂起后恢复时进度暴涨（离线收益由后续 OfflineSystem 负责） */
export const MAX_TICK_SECONDS = 1

/**
 * 游戏引擎：纯 TypeScript，无 Vue / DOM 依赖。
 * 界面层只能通过本类的方法读写状态，不得直接实现生产或购买逻辑。
 */
export class GameEngine {
  readonly config: GameConfig
  state: GameState
  private readonly upgradeById: Map<string, UpgradeDef>
  private speedMultiplier = 1

  constructor(config: GameConfig, state?: GameState) {
    const configErrors = validateConfig(config)
    if (configErrors.length > 0) {
      throw new Error(`游戏配置无效：${configErrors.join('；')}`)
    }
    this.config = config
    this.state = state ?? createInitialState(config)
    this.upgradeById = new Map(config.upgrades.map((upgrade) => [upgrade.id, upgrade]))
  }

  /** 用存档恢复的状态替换当前状态；只能由存档协调器调用。 */
  loadState(state: GameState): void {
    this.state = state
  }

  getSpeedMultiplier(): number {
    return this.speedMultiplier
  }

  setSpeedMultiplier(multiplier: number): void {
    if (!Number.isFinite(multiplier) || multiplier <= 0) return
    this.speedMultiplier = Math.min(multiplier, 1000)
  }

  getClickGains(): Record<string, Decimal> {
    return computeClickGains(this.state, this.config)
  }

  getProductionRates(): Record<string, Decimal> {
    return computeProductionRates(this.state, this.config)
  }

  /** 手动激发弦：结算所有点击产出，并检查阶段推进 */
  exciteString(): void {
    const gains = this.getClickGains()
    for (const [resourceId, gain] of Object.entries(gains)) {
      if (gain.lte(0)) continue
      this.state.resources[resourceId] = add(this.state.resources[resourceId] ?? dZero(), gain)
    }
    this.state.stats.manualExcitations += 1
    advanceStagesIfReady(this.state, this.config)
  }

  /** 推进真实时间（会应用游戏速度倍率与单帧上限） */
  tick(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return
    this.advance(Math.min(dtSeconds, MAX_TICK_SECONDS) * this.speedMultiplier)
  }

  /**
   * 以固定步长快进游戏时间，供测试与开发者工具使用。
   * 按真实游戏秒结算：不做单帧上限截断，也不受游戏速度倍率影响。
   */
  simulate(totalSeconds: number, stepSeconds = 0.1): void {
    if (!Number.isFinite(totalSeconds) || totalSeconds <= 0) return
    const boundedStep = Math.max(stepSeconds, totalSeconds / 1_000_000, 0.001)
    let remaining = totalSeconds
    while (remaining > 0) {
      const step = Math.min(boundedStep, remaining)
      this.advance(step)
      remaining -= step
    }
  }

  getUpgradeDef(id: string): UpgradeDef | null {
    return this.upgradeById.get(id) ?? null
  }

  getUpgradeLevel(id: string): number {
    const def = this.upgradeById.get(id)
    return def ? getUpgradeLevel(this.state, def) : 0
  }

  isUpgradeUnlocked(id: string): boolean {
    const def = this.upgradeById.get(id)
    return def ? isUpgradeUnlocked(this.state, def) : false
  }

  isUpgradeMaxed(id: string): boolean {
    const def = this.upgradeById.get(id)
    return def ? isUpgradeMaxed(this.state, def) : false
  }

  getUpgradeCost(id: string): Decimal | null {
    const def = this.upgradeById.get(id)
    return def ? getUpgradeCost(this.state, def) : null
  }

  canBuyUpgrade(id: string): boolean {
    const def = this.upgradeById.get(id)
    return def ? canPurchaseUpgrade(this.state, def) : false
  }

  buyUpgrade(id: string): boolean {
    const def = this.upgradeById.get(id)
    if (!def) return false
    return purchaseUpgrade(this.state, def)
  }

  getStageProgress(): StageProgress {
    return getStageProgress(this.state, this.config)
  }

  /** 开发者通道：向指定资源注入正数数量 */
  injectResource(resourceId: string, amount: DecimalSource): boolean {
    if (!(resourceId in this.state.resources)) return false
    const value = D(amount)
    if (!value.isFinite() || value.lte(0)) return false
    this.state.resources[resourceId] = add(this.state.resources[resourceId], value)
    advanceStagesIfReady(this.state, this.config)
    return true
  }

  /** 开发者通道：直接跳到指定阶段 */
  setStage(stageId: number): boolean {
    if (!this.config.stages.some((stage) => stage.id === stageId)) return false
    this.state.stageId = stageId
    return true
  }

  private advance(dtSeconds: number): void {
    const rates = this.getProductionRates()
    for (const [resourceId, rate] of Object.entries(rates)) {
      if (rate.eq(0)) continue
      this.state.resources[resourceId] = add(
        this.state.resources[resourceId] ?? dZero(),
        mul(rate, dtSeconds),
      )
    }
    this.state.stats.playTimeSeconds += dtSeconds
    advanceStagesIfReady(this.state, this.config)
  }
}
