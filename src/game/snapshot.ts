import { getResourceDef } from '../config'
import { formatNumber, log10Number, type Decimal } from '../utils/bigNumber'
import type { GameEngine } from './engine'

export interface StageSnapshot {
  id: number
  index: number
  name: string
  subtitle: string
  goalText: string
  currentAmount: string
  goalAmount: string
  /** 0 ~ 1 */
  progress: number
  reached: boolean
  isFinal: boolean
  nextStageName: string | null
}

export interface ResourceSnapshot {
  id: string
  name: string
  symbol: string
  description: string
  amount: string
  perSecond: string
}

export interface UpgradeSnapshot {
  id: string
  name: string
  description: string
  level: number
  maxLevel: number
  maxed: boolean
  unlocked: boolean
  unlockStageName: string
  cost: string
  currencyName: string
  canBuy: boolean
}

export interface VisualSnapshot {
  stageId: number
  /** 0 ~ 48，用于占位场景中的粒子数量 */
  particleCount: number
  /** 0 ~ 1，用于弦的振幅与辉光 */
  energyIntensity: number
}

export interface GameSnapshot {
  stage: StageSnapshot
  resources: ResourceSnapshot[]
  upgrades: UpgradeSnapshot[]
  click: {
    label: string
    gain: string
    hint: string
  }
  meta: {
    title: string
    subtitle: string
    version: string
    temporaryBalance: boolean
    playTime: string
    speed: string
  }
  visual: VisualSnapshot
  dev: boolean
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
  // Infinity 视为超出上限，正常饱和
  return Math.min(max, Math.max(min, value))
}

function formatDuration(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours > 0) return `${hours} 小时 ${minutes} 分`
  if (minutes > 0) return `${minutes} 分 ${seconds} 秒`
  return `${seconds} 秒`
}

function formatSpeed(speed: number): string {
  return `×${Number.isInteger(speed) ? speed : speed.toFixed(2)}`
}

function buildVisual(intensitySource: Decimal, particleSource: Decimal, stageId: number): VisualSnapshot {
  const energyLog = log10Number(intensitySource.add(1))
  const particleLog = log10Number(particleSource)
  return {
    stageId,
    particleCount: particleLog < 0 ? 0 : Math.min(48, Math.floor(particleLog * 8) + 4),
    energyIntensity: clamp(energyLog / 6, 0, 1),
  }
}

/**
 * 将引擎状态转换为界面可直接渲染的纯数据快照。
 * 所有格式化与派生计算都在核心侧完成，组件只负责展示。
 */
export function buildSnapshot(engine: GameEngine, options: { dev: boolean }): GameSnapshot {
  const { config, state } = engine
  const stageProgress = engine.getStageProgress()
  const rates = engine.getProductionRates()
  const clickGains = engine.getClickGains()
  const stageIndex = config.stages.findIndex((stage) => stage.id === stageProgress.stage.id)
  const clickEnergy = clickGains['energy'] ?? null

  const resources: ResourceSnapshot[] = config.resources.map((resource) => ({
    id: resource.id,
    name: resource.name,
    symbol: resource.symbol,
    description: resource.description,
    amount: formatNumber(state.resources[resource.id] ?? 0),
    perSecond: formatNumber(rates[resource.id] ?? 0),
  }))

  const upgrades: UpgradeSnapshot[] = []
  for (const upgrade of config.upgrades) {
    const cost = engine.getUpgradeCost(upgrade.id)
    if (cost === null) continue
    const unlockStage = config.stages.find((stage) => stage.id === upgrade.unlockStage)
    upgrades.push({
      id: upgrade.id,
      name: upgrade.name,
      description: upgrade.description,
      level: engine.getUpgradeLevel(upgrade.id),
      maxLevel: upgrade.maxLevel,
      maxed: engine.isUpgradeMaxed(upgrade.id),
      unlocked: engine.isUpgradeUnlocked(upgrade.id),
      unlockStageName: unlockStage?.name ?? `阶段 ${upgrade.unlockStage}`,
      cost: formatNumber(cost),
      currencyName: getResourceDef(config, upgrade.currency)?.name ?? upgrade.currency,
      canBuy: engine.canBuyUpgrade(upgrade.id),
    })
  }

  return {
    stage: {
      id: stageProgress.stage.id,
      index: stageIndex + 1,
      name: stageProgress.stage.name,
      subtitle: stageProgress.stage.subtitle,
      goalText: stageProgress.stage.goal.description,
      currentAmount: formatNumber(stageProgress.current),
      goalAmount: formatNumber(stageProgress.goal),
      progress: stageProgress.ratio,
      reached: stageProgress.reached,
      isFinal: stageProgress.isFinal,
      nextStageName: stageProgress.nextStage?.name ?? null,
    },
    resources,
    upgrades,
    click: {
      label: '激发弦',
      gain: clickEnergy ? formatNumber(clickEnergy) : '0',
      hint: clickEnergy
        ? `每次激发产生 ${formatNumber(clickEnergy)} 能量`
        : '当前没有可用的激发产出',
    },
    meta: {
      title: config.meta.title,
      subtitle: config.meta.subtitle,
      version: config.meta.version,
      temporaryBalance: config.meta.temporaryBalance,
      playTime: formatDuration(state.stats.playTimeSeconds),
      speed: formatSpeed(engine.getSpeedMultiplier()),
    },
    visual: buildVisual(
      state.resources['energy'] ?? 0,
      state.resources['particles'] ?? 0,
      state.stageId,
    ),
    dev: options.dev,
  }
}
