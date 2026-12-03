import {
  PARTICLES, PARTICLE_GROUPS, PHASES,
  type GameConfig, type ParticleId, type Phase, type ResourceId, type UpgradeId,
} from '../config'
import { validateConfig } from '../config/validate'
import { D, pow, type Decimal, type DecimalSource } from '../utils/bigNumber'
import { createInitialState } from './initialState'
import { computeEnergyRate, computeParticleRate, computeTimeFlowRate } from './production'
import { completeStageZero, enterReheat, getCurrentParticleGroup } from './stages'
import { chargePurchase, quotePurchase, quoteUpgrade } from './upgrades'
import type { GameState, OfflineResult } from './types'

export const MAX_TICK_SECONDS = 1

export class GameEngine {
  readonly config: GameConfig
  state: GameState
  private speedMultiplier = 1

  constructor(config: GameConfig, state?: GameState) {
    const errors = validateConfig(config)
    if (errors.length) throw new Error('游戏配置无效：' + errors.join('；'))
    this.config = config
    this.state = state ?? createInitialState()
  }

  loadState(state: GameState): void {
    this.state = state
  }

  getSpeedMultiplier(): number {
    return this.speedMultiplier
  }

  setSpeedMultiplier(multiplier: number): void {
    if (Number.isFinite(multiplier) && multiplier > 0) this.speedMultiplier = Math.min(1000, multiplier)
  }

  getTimeFlowRate(): Decimal {
    return computeTimeFlowRate(this.state, this.config)
  }

  getEnergyRate(): Decimal {
    return computeEnergyRate(this.state, this.config)
  }

  getUpgradeDef(id: UpgradeId) {
    return this.config.upgrades.find(upgrade => upgrade.id === id)
  }

  getUpgradeQuote(id: UpgradeId) {
    const definition = this.getUpgradeDef(id)
    return definition ? quoteUpgrade(this.state, definition) : null
  }

  getParticleQuote(id: ParticleId, currentGroup = getCurrentParticleGroup(this.state)) {
    const group = PARTICLE_GROUPS.find(group => group.particles.some(member => member === id))
    if (!group) return null
    return quotePurchase(this.state, this.state.phase === '0D' && group === currentGroup &&
      !this.state.unlockedParticles[id], D(group.price), D(1))
  }

  buyUpgrade(id: UpgradeId): boolean {
    const quote = this.getUpgradeQuote(id)
    if (!quote || !chargePurchase(this.state, quote)) return false
    if (id === 'expansion') {
      this.state.phase = '0B'
    } else if (id === 'strongForce') {
      this.state.phase = '0C'
      this.state.reheatProgress = D(0)
    } else {
      this.state.upgradeLevels[id] += 1
    }
    return true
  }

  unlockParticle(id: ParticleId): boolean {
    const quote = this.getParticleQuote(id)
    if (!quote || !chargePurchase(this.state, quote)) return false
    this.state.unlockedParticles[id] = true
    this.state.particles[id] = this.state.particles[id].add(this.config.balance.particleBatch)
    this.completeReheat()
    return true
  }

  completeReheat(): boolean {
    return completeStageZero(this.state, this.config)
  }

  setAutoCondense(enabled: boolean): void {
    if (this.state.phase === '0C') this.state.autoCondense = enabled
  }

  condenseManually(count: 1 | 10): boolean {
    if ((count !== 1 && count !== 10) ||
        (this.state.phase !== '0B' && this.state.phase !== '0C' && this.state.phase !== '0D')) return false
    const cost = D(this.config.balance.stringModeCost).mul(count)
    if (this.state.resources.energy.lt(cost)) return false
    this.condense(D(count))
    return true
  }

  private condense(amount: Decimal): void {
    const { resources } = this.state
    const price = this.config.balance.stringModeCost
    resources.energy = resources.energy.sub(amount.mul(price)).max(0)
    resources.stringModes = resources.stringModes.add(amount)
  }

  private settleResources(seconds: number, online: boolean): Decimal {
    const { phase, resources, autoCondense } = this.state
    const energyRate = this.getEnergyRate()
    resources.energy = resources.energy.add(energyRate.mul(seconds))
    if (phase === '0A' || phase === '0B') {
      resources.stringModes = resources.stringModes.mul(pow(this.config.balance.stringRetentionPerSecond, seconds))
    }
    if (online && phase === '0C' && autoCondense) {
      const price = this.config.balance.stringModeCost
      this.condense(this.getTimeFlowRate().mul(seconds).min(resources.energy.div(price)))
    }
    let particlesGained = D(0)
    if (phase === '0D') {
      const perType = computeParticleRate(this.state, this.config, energyRate).mul(seconds)
      for (const { id } of PARTICLES) {
        if (!this.state.unlockedParticles[id]) continue
        const before = this.state.particles[id]
        this.state.particles[id] = before.add(perType)
        particlesGained = particlesGained.add(this.state.particles[id].sub(before))
      }
    }
    return particlesGained
  }

  settleOffline(seconds: number): OfflineResult | null {
    if (!Number.isFinite(seconds) || seconds <= 0) return null
    const { energy, stringModes } = this.state.resources
    const particlesGained = this.settleResources(seconds, false)
    return {
      seconds,
      energyGained: this.state.resources.energy.sub(energy),
      stringsLost: stringModes.sub(this.state.resources.stringModes),
      particlesGained,
    }
  }

  tick(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) return
    this.simulate(Math.min(seconds, MAX_TICK_SECONDS) * this.speedMultiplier)
  }

  simulate(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds <= 0) return
    this.completeReheat()
    if (this.state.phase === '0C') {
      const rate = this.getTimeFlowRate().div(this.config.balance.reheatSpan)
      const remaining = D(1).sub(this.state.reheatProgress).max(0)
      if (rate.mul(seconds).gte(remaining)) {
        const beforeReheat = Math.min(seconds, remaining.div(rate).toNumber())
        this.settleResources(beforeReheat, true)
        this.state.stats.playTimeSeconds += beforeReheat
        enterReheat(this.state)
        seconds -= beforeReheat
      } else {
        this.state.reheatProgress = this.state.reheatProgress.add(rate.mul(seconds))
      }
    }

    if (seconds <= 0) return
    this.settleResources(seconds, true)
    if (this.state.phase !== 'complete') this.state.stats.playTimeSeconds += seconds
  }

  injectResource(id: ResourceId, amount: DecimalSource): boolean {
    const value = D(amount)
    if (!Object.hasOwn(this.state.resources, id) || !value.isFinite() || !value.gt(0)) return false
    this.state.resources[id] = this.state.resources[id].add(value)
    return true
  }

  setDevPhase(phase: Phase): boolean {
    const fresh = createInitialState()
    const current = this.state
    const index = PHASES.indexOf(phase)
    if (index < 0 || phase === 'complete') return false
    this.state = {
      ...fresh,
      phase,
      resources: { ...current.resources },
      stats: { ...current.stats },
    }
    if (index >= 1) this.state.upgradeLevels.gravity = 1
    if (index >= 2) this.state.upgradeLevels.spacetimeCurvature = this.getUpgradeDef('spacetimeCurvature')!.maxLevel
    if (phase === '0D') this.state.reheatProgress = D(1)
    return true
  }
}
