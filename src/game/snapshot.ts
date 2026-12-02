import { getResourceDef, PLANCK_TIME_SECONDS, STAGE_0B_EXIT_PLANCK } from '../config'
import { D, formatNumber, log10Number, mul, type Decimal } from '../utils/bigNumber'
import type { GameEngine } from './engine'

export interface StageSnapshot {
  id: number
  index: number
  name: string
  subtitle: string
  goalText: string
  currentAmount: string
  goalAmount: string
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
  requiresUpgradeName: string | null
  cost: string
  currencyName: string
  canBuy: boolean
}

export interface VisualSnapshot {
  stageId: number
  particleCount: number
  energyIntensity: number
}

export interface UniverseInfo {
  /** 宇宙时间显示（秒） */
  timeDisplay: string
  /** 时间流速显示（tₚ/现实秒） */
  timeFlowDisplay: string
  /** 宇宙尺度 */
  scaleDisplay: string
  /** 弦模是否稳定 */
  stringModesStable: boolean
  /** 是否已触发膨胀 */
  expansionTriggered: boolean
  /** 当前事件提示 */
  eventHint: string | null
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
  universe: UniverseInfo
  dev: boolean
}

function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min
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

function formatUniverseTime(planckTime: Decimal): string {
  if (planckTime.lte(0)) return '0 秒（奇点前）'
  const seconds = mul(planckTime, D(PLANCK_TIME_SECONDS))
  return `${formatNumber(seconds)} 秒`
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
      requiresUpgradeName: upgrade.requiresUpgrade
        ? (config.upgrades.find((item) => item.id === upgrade.requiresUpgrade)?.name ??
          upgrade.requiresUpgrade)
        : null,
      cost: formatNumber(cost),
      currencyName: getResourceDef(config, upgrade.currency)?.name ?? upgrade.currency,
      canBuy: engine.canBuyUpgrade(upgrade.id),
    })
  }

  const timeFlow = engine.getTimeFlowRate()
  const stringModesStable = state.stageId >= 2

  // 0B 的退出条件是宇宙时间而非资源目标，进度条展示宇宙时间进度
  let stageCurrentAmount = formatNumber(stageProgress.current)
  let stageGoalAmount = formatNumber(stageProgress.goal)
  let stageRatio = stageProgress.ratio
  if (state.stageId === 1) {
    const exitGoal = D(STAGE_0B_EXIT_PLANCK)
    stageCurrentAmount = `${formatNumber(state.universeTimePlanck)} tₚ`
    stageGoalAmount = `${formatNumber(exitGoal)} tₚ`
    stageRatio = clamp(state.universeTimePlanck.div(exitGoal).toNumber(), 0, 1)
  }

  let eventHint: string | null = null
  if (state.stageId === 2) {
    eventHint = '宇宙时间达到 10⁻³⁶ 秒，0B 完成。暴胀（0C）待开发。'
  } else if (state.expansionTriggered) {
    eventHint = '宇宙开始膨胀，弦模生成已开放。'
  } else if ((state.upgradeLevels['gravity'] ?? 0) > 0) {
    eventHint = '引力已解锁，时空曲率升级已开放。'
  }

  return {
    stage: {
      id: stageProgress.stage.id,
      index: stageIndex + 1,
      name: stageProgress.stage.name,
      subtitle: stageProgress.stage.subtitle,
      goalText: stageProgress.stage.goal.description,
      currentAmount: stageCurrentAmount,
      goalAmount: stageGoalAmount,
      progress: stageRatio,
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
      state.resources['stringModes'] ?? 0,
      state.stageId,
    ),
    universe: {
      timeDisplay: formatUniverseTime(state.universeTimePlanck),
      timeFlowDisplay: `${formatNumber(timeFlow)} tₚ/秒`,
      scaleDisplay: formatNumber(state.cosmicScale),
      stringModesStable,
      expansionTriggered: state.expansionTriggered,
      eventHint,
    },
    dev: options.dev,
  }
}
