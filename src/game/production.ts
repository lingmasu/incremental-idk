import type { GameConfig, ParticleId } from '../config'
import { INFLATION_SCALE_EXPONENTS } from '../config/upgrades'
import { D, pow, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export function computeTimeFlowRate(state: GameState, { balance }: GameConfig): Decimal {
  return D(balance.baseTimeFlow).mul(pow(balance.levelMultiplier, state.upgradeLevels.spacetimeCurvature + state.upgradeLevels.inflation))
}

export function computeCosmicScale(state: GameState): Decimal {
  const exponent = INFLATION_SCALE_EXPONENTS[state.upgradeLevels.inflation] ?? 0
  return D('1e' + exponent)
}

export function computeDarkMatterMultiplier(state: GameState, config: GameConfig): Decimal {
  const tier = computeParticleTier(state, config, 'darkMatter')
  return D(1).add(D(tier).mul(config.balance.darkMatterBonusPerBatch))
}

export function computeParticleRate(state: GameState, config: GameConfig, energyRate = computeEnergyRate(state, config)): Decimal {
  const { particleEnergyPerBatch, particleBatch } = config.balance
  return state.phase === '0D' ? energyRate.div(particleEnergyPerBatch).mul(particleBatch) : D(0)
}

export function computeParticleTier(state: GameState, { balance }: GameConfig, id: ParticleId): number {
  if (!state.unlockedParticles[id]) return 0
  const cap = id === 'darkMatter' ? balance.darkMatterBonusMaxBatches : balance.particleEffectMaxTiers
  return state.particles[id].div(balance.particleBatch).floor().min(cap).toNumber()
}

export function computeEnergyRate(state: GameState, config: GameConfig): Decimal {
  const { balance } = config
  // The reheat formula specifies the base rate in 0D. The inventory bonus is active at the next stage entry.
  if (state.phase === 'complete') return D(balance.reheatEnergyFloor).mul(computeDarkMatterMultiplier(state, config))
  const rate = computeTimeFlowRate(state, config).mul(balance.energyPerPlanckTime)
  return state.phase === '0D' ? rate.max(balance.reheatEnergyFloor) : rate
}

export function computeUniverseTime(state: GameState, config: GameConfig): Decimal {
  let exponent: number
  switch (state.phase) {
    case '0A': {
      const expansionCost = config.upgrades.find(upgrade => upgrade.id === 'expansion')!.baseCost
      exponent = state.resources.energy.div(expansionCost).min(1).sub(44).toNumber()
      break
    }
    case '0B': {
      const max = config.upgrades.find(upgrade => upgrade.id === 'spacetimeCurvature')!.maxLevel
      exponent = -43 + 7 * state.upgradeLevels.spacetimeCurvature / max
      break
    }
    case '0C': exponent = state.reheatProgress.mul(4).sub(36).toNumber(); break
    default: return D('1e-32')
  }
  return Number.isInteger(exponent) ? D('1e' + exponent) : D(10).pow(exponent)
}
