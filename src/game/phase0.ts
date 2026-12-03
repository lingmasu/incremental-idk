import type {
  GameConfig,
  ParticleDef,
  ParticleGroupDef,
  ParticleId,
  Phase,
} from '../config'
import { D, dZero, max, pow, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export interface PhaseProgress {
  ratio: number
  reached: boolean
  current: Decimal
  goal: Decimal
}

export type ParticleLockReason =
  | 'not-reheat'
  | 'unlocked'
  | 'not-current-group'
  | 'no-string-mode'
  | 'not-enough-energy'
  | null

export interface ParticleUnlockState {
  unlocked: boolean
  groupUnlocked: boolean
  canUnlock: boolean
  reason: ParticleLockReason
  cost: Decimal
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/** 时间流速 v，单位 tₚ/现实秒：0.1 × 10^(时空曲率等级 + 3 × 空间暴胀等级) */
export function getTimeFlow(state: GameState, config: GameConfig): Decimal {
  return D(config.phase0.baseTimeFlow)
    .mul(pow(10, state.compressionLevel))
    .mul(pow(config.phase0.inflationFlowMultiplier, state.inflationLevel))
}

export function getDarkMatterMultiplier(state: GameState, config: GameConfig): Decimal {
  if (state.phase !== '0D' && state.phase !== 'complete') return D(1)
  const amount = state.particles.darkMatter ?? dZero()
  const capped = amount.min(config.phase0.darkMatterBonusCapUnits)
  return D(1).add(D(config.phase0.darkMatterBonusPerUnit).mul(capped))
}

/** 当前每秒能量产量；0D 使用 max(10×v, 1×10¹¹) 保底，并叠加暗物质加成 */
export function getEnergyProduction(state: GameState, config: GameConfig): Decimal {
  if (state.phase === 'complete') return dZero()
  const perSecond = D(config.phase0.energyPerPlanck).mul(getTimeFlow(state, config))
  const withFloor =
    state.phase === '0D' ? max(perSecond, D('1e11')) : perSecond
  return withFloor.mul(getDarkMatterMultiplier(state, config))
}

/** 每种已解锁粒子的自动产生速率：能量产量 ÷ 2×10¹² × 1,000 个/秒 */
export function getParticleAutoProductionRate(
  state: GameState,
  config: GameConfig,
): Decimal {
  if (state.phase !== '0D') return dZero()
  return getEnergyProduction(state, config)
    .div(config.phase0.particleAutoProductionDivisor)
    .mul(config.phase0.particleUnlockBatch)
}

export function getUnlockedParticleCount(state: GameState, config: GameConfig): number {
  let count = 0
  for (const particle of config.particles) {
    if (state.unlockedParticles[particle.id]) count += 1
  }
  return count
}

/** 剩余可凝聚弦模数：累计上限 - 当前持有 - 已消耗（已解锁粒子数） */
export function getStringModesRemaining(state: GameState, config: GameConfig): number {
  return Math.max(
    0,
    config.phase0.stringModeCap - state.stringModes - getUnlockedParticleCount(state, config),
  )
}

/** 当前弦模价格：基础价格 × 增长倍率^(已获取数量)，已获取数量含当前持有与已消耗 */
export function getStringModeCost(state: GameState, config: GameConfig): Decimal {
  const acquired = state.stringModes + getUnlockedParticleCount(state, config)
  return D(config.phase0.stringModeCost).mul(
    pow(config.phase0.stringModeCostGrowth, acquired),
  )
}

export function isGroupCompleted(
  state: GameState,
  group: ParticleGroupDef,
): boolean {
  return group.particleIds.every((id) => state.unlockedParticles[id])
}

export function getCurrentGroup(
  state: GameState,
  config: GameConfig,
): ParticleGroupDef | null {
  for (const group of config.particleGroups) {
    if (!isGroupCompleted(state, group)) return group
  }
  return null
}

export function getCompletedGroupCount(state: GameState, config: GameConfig): number {
  return config.particleGroups.filter((group) => isGroupCompleted(state, group)).length
}

export function getCurvatureCost(state: GameState, config: GameConfig): Decimal {
  return D(config.phase0.curvatureBaseCost).mul(
    pow(config.phase0.curvatureCostGrowth, state.compressionLevel),
  )
}

export function getParticleUnlockCost(
  _config: GameConfig,
  particle: ParticleDef,
): Decimal {
  return D(particle.unlockCost)
}

export function getReheatProgressNumber(state: GameState): number {
  return clamp01(state.reheatProgress.toNumber())
}

/** 宇宙时间（秒）：随真实时间按当前时间流速 v 累积，只用于显示 */
export function getUniverseTimeSeconds(state: GameState): Decimal {
  return state.universeTime
}

/** 宇宙尺度 a：购买空间暴胀后在 0C 内按 S 形从 1 增长到 10^26，0D 起固定 */
export function getCosmicScale(state: GameState, config: GameConfig): Decimal {
  if (state.inflationLevel < config.phase0.inflationMaxLevel) return D(1)
  if (state.phase === '0C') {
    const p = clamp01(getReheatProgressNumber(state))
    const exponent = 26 * (3 * p * p - 2 * p * p * p)
    return pow(10, exponent)
  }
  if (state.phase === '0D' || state.phase === 'complete') return pow(10, 26)
  return D(1)
}

export function allParticlesProduced(state: GameState, config: GameConfig): boolean {
  return getProducedParticleCount(state, config) === config.particles.length
}

export function getProducedParticleCount(state: GameState, config: GameConfig): number {
  const batch = D(config.phase0.particleUnlockBatch)
  return config.particles.filter(
    (particle) =>
      state.unlockedParticles[particle.id] &&
      (state.particles[particle.id] ?? dZero()).gte(batch),
  ).length
}

export function getTotalParticleCount(state: GameState, config: GameConfig): Decimal {
  let total = dZero()
  for (const particle of config.particles) {
    total = total.add(state.particles[particle.id] ?? dZero())
  }
  return total
}

export function getParticleUnlockState(
  state: GameState,
  config: GameConfig,
  particleId: ParticleId,
): ParticleUnlockState {
  const particle = config.particles.find((item) => item.id === particleId)
  if (!particle) {
    return {
      unlocked: false,
      groupUnlocked: false,
      canUnlock: false,
      reason: 'not-current-group',
      cost: dZero(),
    }
  }
  const unlocked = state.unlockedParticles[particleId] ?? false
  const currentGroup = getCurrentGroup(state, config)
  const groupUnlocked = currentGroup?.id === particle.group
  const cost = getParticleUnlockCost(config, particle)

  if (unlocked) {
    return { unlocked, groupUnlocked, canUnlock: false, reason: 'unlocked', cost }
  }
  if (state.phase !== '0D') {
    return { unlocked, groupUnlocked, canUnlock: false, reason: 'not-reheat', cost }
  }
  if (!groupUnlocked) {
    return { unlocked, groupUnlocked, canUnlock: false, reason: 'not-current-group', cost }
  }
  if (state.stringModes < 1) {
    return { unlocked, groupUnlocked, canUnlock: false, reason: 'no-string-mode', cost }
  }
  if (state.energy.lt(cost)) {
    return { unlocked, groupUnlocked, canUnlock: false, reason: 'not-enough-energy', cost }
  }
  return { unlocked, groupUnlocked, canUnlock: true, reason: null, cost }
}

export function getPhaseProgress(state: GameState, config: GameConfig): PhaseProgress {
  const p0 = config.phase0
  switch (state.phase) {
    case '0A': {
      const goal = D(p0.expansionCost)
      return {
        ratio: clamp01(state.energy.div(goal).toNumber()),
        reached: state.energy.gte(goal),
        current: state.energy,
        goal,
      }
    }
    case '0B': {
      const goal = D(p0.curvatureMaxLevel)
      return {
        ratio: clamp01(state.compressionLevel / p0.curvatureMaxLevel),
        reached: state.compressionLevel >= p0.curvatureMaxLevel,
        current: D(state.compressionLevel),
        goal,
      }
    }
    case '0C': {
      const progress = getReheatProgressNumber(state)
      return {
        ratio: progress,
        reached: progress >= 1,
        current: D(progress),
        goal: D(1),
      }
    }
    case '0D': {
      const current = getProducedParticleCount(state, config)
      return {
        ratio: clamp01(current / config.particles.length),
        reached: allParticlesProduced(state, config),
        current: D(current),
        goal: D(config.particles.length),
      }
    }
    case 'complete':
      return { ratio: 1, reached: true, current: D(1), goal: D(1) }
  }
}

/** 0D 是否已完成；载入与离线结算后用于补结算 */
export function shouldCompletePhase0(state: GameState, config: GameConfig): boolean {
  return state.phase === '0D' && allParticlesProduced(state, config)
}

export function getNextPhase(phase: Phase): Phase {
  switch (phase) {
    case '0A':
      return '0B'
    case '0B':
      return '0C'
    case '0C':
      return '0D'
    case '0D':
      return 'complete'
    case 'complete':
      return 'complete'
  }
}
