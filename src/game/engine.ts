import type { GameConfig, UpgradeDef } from '../config'
import { STAGE_0B_EXIT_PLANCK, STRING_MODE_DECAY_RATE } from '../config'
import { validateConfig } from '../config/validate'
import {
  D,
  add,
  dZero,
  mul,
  sub,
  gte,
  type Decimal,
  type DecimalSource,
} from '../utils/bigNumber'
import { createInitialState } from './initialState'
import { computeClickGains, computeProductionRates, computeTimeFlowRate } from './production'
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

export const MAX_TICK_SECONDS = 1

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

  getTimeFlowRate(): Decimal {
    return computeTimeFlowRate(this.state, this.config)
  }

  exciteString(): void {
    const gains = this.getClickGains()
    for (const [resourceId, gain] of Object.entries(gains)) {
      if (gain.lte(0)) continue
      this.state.resources[resourceId] = add(this.state.resources[resourceId] ?? dZero(), gain)
    }
    this.state.stats.manualExcitations += 1
    advanceStagesIfReady(this.state, this.config)
  }

  /** 手动触发宇宙膨胀（0A → 0B），消耗 100 Eₚ */
  triggerExpansion(): boolean {
    if (this.state.expansionTriggered) return false
    const cost = D(100)
    const energy = this.state.resources['energy'] ?? dZero()
    if (energy.lt(cost)) return false
    this.state.resources['energy'] = sub(energy, cost)
    this.state.expansionTriggered = true
    this.state.stageId = 1
    return true
  }

  /** 手动生成一个弦模，消耗 25 Eₚ */
  generateStringMode(): boolean {
    if (!this.state.expansionTriggered) return false
    const cost = D(25)
    const energy = this.state.resources['energy'] ?? dZero()
    if (energy.lt(cost)) return false
    this.state.resources['energy'] = sub(energy, cost)
    this.state.resources['stringModes'] = add(this.state.resources['stringModes'] ?? dZero(), 1)
    return true
  }

  tick(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return
    this.advance(Math.min(dtSeconds, MAX_TICK_SECONDS) * this.speedMultiplier)
  }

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

  injectResource(resourceId: string, amount: DecimalSource): boolean {
    if (!(resourceId in this.state.resources)) return false
    const value = D(amount)
    if (!value.isFinite() || value.lte(0)) return false
    this.state.resources[resourceId] = add(this.state.resources[resourceId], value)
    advanceStagesIfReady(this.state, this.config)
    return true
  }

  setStage(stageId: number): boolean {
    if (!this.config.stages.some((stage) => stage.id === stageId)) return false
    this.state.stageId = stageId
    if (stageId >= 1) this.state.expansionTriggered = true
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

    // 宇宙时间推进（仅在膨胀触发后）
    if (this.state.expansionTriggered) {
      const timeFlow = this.getTimeFlowRate()
      this.state.universeTimePlanck = add(this.state.universeTimePlanck, mul(timeFlow, dtSeconds))

      // 弦模衰减（强力解锁前，即 stageId < 2）
      if (this.state.stageId < 2) {
        const modes = this.state.resources['stringModes'] ?? dZero()
        if (modes.gt(0)) {
          const decay = mul(modes, STRING_MODE_DECAY_RATE * dtSeconds)
          const remaining = sub(modes, decay)
          this.state.resources['stringModes'] = remaining.gt(0) ? remaining : dZero()
        }
      }

      // 0B 退出条件：宇宙时间达到 10⁻³⁶ 秒
      if (this.state.stageId === 1 && gte(this.state.universeTimePlanck, D(STAGE_0B_EXIT_PLANCK))) {
        this.state.stageId = 2
      }
    }

    this.state.stats.playTimeSeconds += dtSeconds
    advanceStagesIfReady(this.state, this.config)
  }
}
