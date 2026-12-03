import { UNIVERSE_TIME_SECONDS, type GameConfig, type ParticleId, type Phase } from '../config'
import { validateConfig } from '../config/validate'
import {
  D,
  add,
  dZero,
  max,
  type Decimal,
  type DecimalSource,
} from '../utils/bigNumber'
import { createInitialState } from './initialState'
import {
  getCompletedGroupCount,
  getCosmicScale,
  getCurrentGroup,
  getCurvatureCost,
  getDarkMatterMultiplier,
  getEnergyProduction,
  getParticleAutoProductionRate,
  getParticleUnlockCost,
  getParticleUnlockState,
  getPhaseProgress,
  getReheatProgressNumber,
  getStringModesRemaining,
  getStringModeCost,
  getTimeFlow,
  getTotalParticleCount,
  getUniverseTimeSeconds,
  getUnlockedParticleCount,
  isGroupCompleted,
  shouldCompletePhase0,
  type PhaseProgress,
} from './phase0'
import type { GameState } from './types'

export const MAX_TICK_SECONDS = 1

export type UpgradeId = 'gravity' | 'curvature' | 'strongForce' | 'inflation'

export class GameEngine {
  readonly config: GameConfig
  state: GameState
  private speedMultiplier = 1

  constructor(config: GameConfig, state?: GameState) {
    const configErrors = validateConfig(config)
    if (configErrors.length > 0) {
      throw new Error(`游戏配置无效：${configErrors.join('；')}`)
    }
    this.config = config
    this.state = state ?? createInitialState(config)
  }

  loadState(state: GameState): void {
    this.state = state
  }

  reset(): void {
    this.state = createInitialState(this.config)
    this.speedMultiplier = 1
  }

  getSpeedMultiplier(): number {
    return this.speedMultiplier
  }

  setSpeedMultiplier(multiplier: number): void {
    if (!Number.isFinite(multiplier) || multiplier <= 0) return
    this.speedMultiplier = Math.min(multiplier, 1000)
  }

  getTimeFlow(): Decimal {
    return getTimeFlow(this.state, this.config)
  }

  getEnergyProduction(): Decimal {
    return getEnergyProduction(this.state, this.config)
  }

  getParticleAutoProductionRate(): Decimal {
    return getParticleAutoProductionRate(this.state, this.config)
  }

  getDarkMatterMultiplier(): Decimal {
    return getDarkMatterMultiplier(this.state, this.config)
  }

  getUniverseTimeSeconds(): Decimal {
    return getUniverseTimeSeconds(this.state)
  }

  getCosmicScale(): Decimal {
    return getCosmicScale(this.state, this.config)
  }

  getReheatProgress(): number {
    return getReheatProgressNumber(this.state)
  }

  getUnlockedParticleCount(): number {
    return getUnlockedParticleCount(this.state, this.config)
  }

  getCompletedGroupCount(): number {
    return getCompletedGroupCount(this.state, this.config)
  }

  getCurrentGroup() {
    return getCurrentGroup(this.state, this.config)
  }

  getStringModesRemaining(): number {
    return getStringModesRemaining(this.state, this.config)
  }

  getStringModeCost(): Decimal {
    return getStringModeCost(this.state, this.config)
  }

  getTotalParticleCount(): Decimal {
    return getTotalParticleCount(this.state, this.config)
  }

  getPhaseProgress(): PhaseProgress {
    return getPhaseProgress(this.state, this.config)
  }

  getCurvatureCost(): Decimal {
    return getCurvatureCost(this.state, this.config)
  }

  getParticleCost(particleId: ParticleId): Decimal {
    const particle = this.config.particles.find((item) => item.id === particleId)
    return particle ? getParticleUnlockCost(this.config, particle) : dZero()
  }

  getParticleUnlockState(particleId: ParticleId) {
    return getParticleUnlockState(this.state, this.config, particleId)
  }

  getUpgradeLevel(id: string): number {
    switch (id) {
      case 'gravity':
        return this.state.gravityUnlocked ? 1 : 0
      case 'curvature':
        return this.state.compressionLevel
      case 'strongForce':
        return this.state.phase === '0C' ||
          this.state.phase === '0D' ||
          this.state.phase === 'complete'
          ? 1
          : 0
      case 'inflation':
        return this.state.inflationLevel
      default:
        return 0
    }
  }

  getUpgradeCost(id: string): Decimal | null {
    switch (id) {
      case 'gravity':
        return D(this.config.phase0.gravityCost)
      case 'curvature':
        return this.getCurvatureCost()
      case 'strongForce':
        return D(this.config.phase0.strongForceCost)
      case 'inflation':
        return D(this.config.phase0.inflationCost)
      default:
        return null
    }
  }

  isUpgradeUnlocked(id: string): boolean {
    switch (id) {
      case 'gravity':
        return this.state.phase === '0A'
      case 'curvature':
        return this.state.phase === '0B' && this.state.gravityUnlocked
      case 'strongForce':
        return (
          this.state.phase === '0B' &&
          this.state.compressionLevel >= this.config.phase0.strongForceRequiredCurvature
        )
      case 'inflation':
        return (
          this.state.phase === '0C' &&
          this.state.inflationLevel < this.config.phase0.inflationMaxLevel
        )
      default:
        return false
    }
  }

  isUpgradeMaxed(id: string): boolean {
    switch (id) {
      case 'gravity':
        return this.state.gravityUnlocked
      case 'curvature':
        return this.state.compressionLevel >= this.config.phase0.curvatureMaxLevel
      case 'strongForce':
        return this.getUpgradeLevel('strongForce') >= 1
      case 'inflation':
        return this.state.inflationLevel >= this.config.phase0.inflationMaxLevel
      default:
        return true
    }
  }

  canBuyUpgrade(id: string): boolean {
    switch (id) {
      case 'gravity':
        return this.canBuyGravity()
      case 'curvature':
        return this.canBuyCurvature()
      case 'strongForce':
        return this.canBuyStrongForce()
      case 'inflation':
        return this.canBuyInflation()
      default:
        return false
    }
  }

  buyUpgrade(id: string): boolean {
    switch (id) {
      case 'gravity':
        return this.buyGravity()
      case 'curvature':
        return this.buyCurvature()
      case 'strongForce':
        return this.buyStrongForce()
      case 'inflation':
        return this.buyInflation()
      default:
        return false
    }
  }

  canBuyGravity(): boolean {
    return (
      this.state.phase === '0A' &&
      !this.state.gravityUnlocked &&
      this.state.energy.gte(this.config.phase0.gravityCost)
    )
  }

  buyGravity(): boolean {
    if (!this.canBuyGravity()) return false
    this.state.energy = this.state.energy.sub(this.config.phase0.gravityCost)
    this.state.gravityUnlocked = true
    return true
  }

  canStartExpansion(): boolean {
    return (
      this.state.phase === '0A' &&
      this.state.gravityUnlocked &&
      this.state.energy.gte(this.config.phase0.expansionCost)
    )
  }

  startExpansion(): boolean {
    if (!this.canStartExpansion()) return false
    this.state.energy = this.state.energy.sub(this.config.phase0.expansionCost)
    this.state.phase = '0B'
    return true
  }

  canBuyCurvature(): boolean {
    return (
      this.state.phase === '0B' &&
      this.state.gravityUnlocked &&
      this.state.compressionLevel < this.config.phase0.curvatureMaxLevel &&
      this.state.energy.gte(this.getCurvatureCost())
    )
  }

  buyCurvature(): boolean {
    if (!this.canBuyCurvature()) return false
    this.state.energy = this.state.energy.sub(this.getCurvatureCost())
    this.state.compressionLevel += 1
    return true
  }

  canBuyStrongForce(): boolean {
    return (
      this.state.phase === '0B' &&
      this.state.compressionLevel >= this.config.phase0.strongForceRequiredCurvature &&
      this.state.energy.gte(this.config.phase0.strongForceCost)
    )
  }

  buyStrongForce(): boolean {
    if (!this.canBuyStrongForce()) return false
    this.state.energy = this.state.energy.sub(this.config.phase0.strongForceCost)
    this.state.phase = '0C'
    this.state.reheatProgress = dZero()
    return true
  }

  canBuyInflation(): boolean {
    return (
      this.state.phase === '0C' &&
      this.state.inflationLevel < this.config.phase0.inflationMaxLevel &&
      this.state.energy.gte(this.config.phase0.inflationCost)
    )
  }

  buyInflation(): boolean {
    if (!this.canBuyInflation()) return false
    this.state.energy = this.state.energy.sub(this.config.phase0.inflationCost)
    this.state.inflationLevel += 1
    return true
  }

  canCondenseStringMode(): boolean {
    return (
      (this.state.phase === '0C' || this.state.phase === '0D') &&
      this.getStringModesRemaining() > 0 &&
      this.state.energy.gte(this.getStringModeCost())
    )
  }

  condenseStringMode(): boolean {
    if (!this.canCondenseStringMode()) return false
    this.state.energy = this.state.energy.sub(this.getStringModeCost())
    this.state.stringModes += 1
    return true
  }

  canUnlockParticle(particleId: ParticleId): boolean {
    return this.getParticleUnlockState(particleId).canUnlock
  }

  unlockParticle(particleId: ParticleId): boolean {
    const availability = this.getParticleUnlockState(particleId)
    if (!availability.canUnlock) return false

    const particle = this.config.particles.find((item) => item.id === particleId)
    if (!particle) return false

    this.state.energy = this.state.energy.sub(availability.cost)
    this.state.stringModes -= 1
    this.state.unlockedParticles[particleId] = true
    // 首次解锁只开放自动产生，不直接赠送粒子；库存从 0 开始累积
    this.recordGroupCompletion(particle.group)
    this.checkPhase0Completion()
    return true
  }

  tick(dtSeconds: number): void {
    if (!Number.isFinite(dtSeconds) || dtSeconds <= 0) return
    this.advance(Math.min(dtSeconds, MAX_TICK_SECONDS) * this.speedMultiplier)
  }

  simulate(totalSeconds: number, stepSeconds = 0.1): void {
    if (!Number.isFinite(totalSeconds) || totalSeconds <= 0 || !Number.isFinite(stepSeconds)) return
    const boundedStep = Math.max(stepSeconds, totalSeconds / 1_000_000, 0.001)
    let remaining = totalSeconds
    while (remaining > 0) {
      const step = Math.min(boundedStep, remaining)
      this.advance(step)
      remaining -= step
    }
  }

  injectResource(resourceId: string, amount: DecimalSource): boolean {
    const value = D(amount)
    if (!value.isFinite() || value.lte(0)) return false

    if (resourceId === 'energy') {
      this.state.energy = add(this.state.energy, value)
      return true
    }
    if (resourceId === 'stringModes') {
      const remaining = this.getStringModesRemaining()
      if (remaining <= 0) return false
      const injected = Math.min(remaining, Math.floor(value.toNumber()))
      if (injected <= 0) return false
      this.state.stringModes += injected
      return true
    }
    if (this.config.particles.some((particle) => particle.id === resourceId)) {
      const particleId = resourceId as ParticleId
      this.state.particles[particleId] = add(
        this.state.particles[particleId] ?? dZero(),
        value,
      )
      return true
    }
    return false
  }

  /** 开发者通道：直接跳到指定子阶段，并补齐该阶段必需的状态 */
  setPhase(phase: Phase): boolean {
    if (!this.config.phases.some((item) => item.phase === phase)) return false
    const fresh = createInitialState(this.config)
    this.state = {
      ...fresh, phase, energy: this.state.energy, stringModes: this.state.stringModes,
      settings: this.state.settings, stats: { ...fresh.stats, playTimeSeconds: this.state.stats.playTimeSeconds },
    }

    if (phase === '0A') {
      this.state.gravityUnlocked = false
      this.state.compressionLevel = 0
      this.state.inflationLevel = 0
      this.state.reheatProgress = dZero()
      this.state.universeTime = D(UNIVERSE_TIME_SECONDS.planck)
      return true
    }

    this.state.gravityUnlocked = true
    if (phase === '0B') {
      this.state.universeTime = D(UNIVERSE_TIME_SECONDS.expansion)
      return true
    }

    this.state.compressionLevel = this.config.phase0.curvatureMaxLevel
    if (phase === '0C') {
      this.state.inflationLevel = 0
      this.state.reheatProgress = dZero()
      this.state.universeTime = D(UNIVERSE_TIME_SECONDS.strongForce)
      return true
    }

    this.state.inflationLevel = this.config.phase0.inflationMaxLevel
    this.state.reheatProgress = D(1)
    this.state.universeTime = D(UNIVERSE_TIME_SECONDS.reheat)
    if (phase === '0D') return true

    // complete: 补齐全部粒子，避免结算界面显示未完成状态
    this.unlockAllParticles()
    this.state.stringModes = 0
    const batch = D(this.config.phase0.particleUnlockBatch)
    for (const particle of this.config.particles) {
      this.state.unlockedParticles[particle.id] = true
      this.state.particles[particle.id] = max(
        this.state.particles[particle.id] ?? dZero(),
        batch,
      )
    }
    this.state.energy = dZero()
    if (this.state.stats.phase0CompletedAtSeconds === null) {
      this.state.stats.phase0CompletedAtSeconds = this.state.stats.playTimeSeconds
    }
    return true
  }

  /** 开发者通道：解锁全部粒子并补足 1 批 */
  unlockAllParticles(): void {
    const batch = D(this.config.phase0.particleUnlockBatch)
    for (const particle of this.config.particles) {
      this.state.unlockedParticles[particle.id] = true
      this.state.particles[particle.id] = max(
        this.state.particles[particle.id] ?? dZero(),
        batch,
      )
    }
  }

  private recordGroupCompletion(groupId: string): void {
    if (this.state.stats.firstCompletedGroup) return
    const group = this.config.particleGroups.find((item) => item.id === groupId)
    if (group && isGroupCompleted(this.state, group)) {
      this.state.stats.firstCompletedGroup = group.id
    }
  }

  private checkPhase0Completion(): boolean {
    if (!shouldCompletePhase0(this.state, this.config)) return false
    this.state.phase = 'complete'
    this.state.energy = dZero()
    if (this.state.stats.phase0CompletedAtSeconds === null) {
      this.state.stats.phase0CompletedAtSeconds = this.state.stats.playTimeSeconds
    }
    if (!this.state.stats.firstCompletedGroup) {
      this.state.stats.firstCompletedGroup = this.config.particleGroups[0]?.id ?? null
    }
    return true
  }

  private enter0D(): void {
    this.state.phase = '0D'
    this.state.energy = dZero()
    this.state.reheatProgress = D(1)
  }

  private advance(dtSeconds: number): void {
    if (this.state.phase === 'complete') {
      this.state.stats.playTimeSeconds += dtSeconds
      return
    }

    this.state.energy = add(this.state.energy, this.getEnergyProduction().mul(dtSeconds))
    // 宇宙时间随当前时间流速累计：v(tₚ/秒) × 1 tₚ 的秒数 × Δt
    this.state.universeTime = add(
      this.state.universeTime,
      this.getTimeFlow()
        .mul(this.config.phase0.planckTimeSeconds)
        .mul(dtSeconds),
    )

    if (this.state.phase === '0C') {
      const gain = this.getTimeFlow()
        .div(this.config.phase0.reheatRateDivisor)
        .mul(dtSeconds)
      this.state.reheatProgress = this.state.reheatProgress.add(gain).min(1)
      if (this.state.reheatProgress.gte(1)) {
        this.enter0D()
      }
    }

    if (this.state.phase === '0D') {
      const rate = this.getParticleAutoProductionRate()
      if (rate.gt(0)) {
        for (const particle of this.config.particles) {
          if (!this.state.unlockedParticles[particle.id]) continue
          this.state.particles[particle.id] = add(
            this.state.particles[particle.id] ?? dZero(),
            rate.mul(dtSeconds),
          )
        }
      }
    }

    this.state.stats.playTimeSeconds += dtSeconds
    this.checkPhase0Completion()
  }
}
