import { NAMES } from '../config/names'
import { INFLATION_SCALE_EXPONENTS } from '../config/upgrades'
import { PARTICLES, RESONANCE_PARTICLES, STARTER_PARTICLES, type ParticleId, type Phase, type UpgradeId } from '../config'
import { D, formatNumber, formatPowerOfTen, log10Number, type Decimal } from '../utils/bigNumber'
import type { GameEngine } from './engine'
import { computeCosmicScale, computeDarkMatterMultiplier, computeParticleRate, computeParticleTier, computeUniverseTime } from './production'
import { countCompletedParticles, getCurrentParticleGroup, getParticleGroupProgress, getStarterLevels, getTotalParticles } from './stages'
import { getUpgradeLevel, hasPrerequisite, type PurchaseQuote } from './upgrades'
import type { OfflineResult } from './types'

export interface VisualSnapshot {
  phase: Phase
  energyIntensity: number
  stringCount: number
  stringStock: number
  spaceGrowth: number
  particleTypes: number
  curvature: number
  inflationLevel: number
  reheatProgress: number
  unlockedParticles: readonly ParticleId[]
}

export interface PurchaseSnapshot {
  canBuy: boolean
  cost: string
  stringCost: string
  shortfall: string
}

export interface UpgradeSnapshot extends PurchaseSnapshot {
  id: UpgradeId
  name: string
  description: string
  level: number
  maxLevel: number
  maxed: boolean
  unlocked: boolean
  lockReason: string
}

export interface ParticleSnapshot extends PurchaseSnapshot {
  id: ParticleId
  name: string
  symbol: string
  group: string
  effect: string
  stock: string
  unlocked: boolean
  available: boolean
  unlockGroup: keyof typeof NAMES.particleMatrix.groups
  rate: string
  tier: number
  maxTier: number
  bonus: string | null
}

function formatUniverseTime(seconds: Decimal): string {
  let exponent = seconds.exponent
  let mantissa = Number(seconds.mantissa.toFixed(2))
  if (mantissa >= 10) {
    exponent += 1
    mantissa = 1
  }
  return (mantissa === 1 ? '' : mantissa + ' × ') + formatPowerOfTen(exponent) + ' 秒'
}

export function formatDuration(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours) return hours + ' 小时 ' + minutes + ' 分 ' + seconds + ' 秒'
  return minutes ? minutes + ' 分 ' + seconds + ' 秒' : seconds + ' 秒'
}

export function formatOffline(result: OfflineResult) {
  return {
    duration: formatDuration(result.seconds),
    energy: formatNumber(result.energyGained),
    stringsLost: result.stringsLost.gt(0) ? formatNumber(result.stringsLost, 3) : null,
    particles: result.particlesGained.gt(0) ? formatNumber(result.particlesGained) : null,
  }
}

function describePurchase(quote: PurchaseQuote): PurchaseSnapshot {
  const deficits = []
  if (quote.missingStrings.gt(0)) deficits.push(formatNumber(quote.missingStrings, 3) + ' ' + NAMES.resources.stringModes)
  if (quote.missingEnergy.gt(0)) deficits.push(formatNumber(quote.missingEnergy, 3) + ' ' + NAMES.units.energy)
  return {
    canBuy: quote.available && deficits.length === 0,
    cost: formatNumber(quote.energy),
    stringCost: formatNumber(quote.strings, 1),
    shortfall: deficits.length ? '还需 ' + deficits.join('、') : '',
  }
}

export function buildSnapshot(engine: GameEngine, { dev }: { dev: boolean }) {
  const { config, state } = engine
  const { phase, resources, upgradeLevels } = state
  const { balance } = config
  const phaseDefinition = config.stages.find(stage => stage.id === phase)!
  const expansion = engine.getUpgradeQuote('expansion')!
  const curvature = engine.getUpgradeDef('spacetimeCurvature')!
  const strongForce = engine.getUpgradeQuote('strongForce')!
  const stable = phase === '0C' || phase === '0D' || phase === 'complete'
  const energyRate = engine.getEnergyRate()
  const timeFlow = engine.getTimeFlowRate()
  const scale = computeCosmicScale(state)
  // Preserve the 0B framing and map only log-scale growth into the Canvas input range.
  const inflationGrowth = Math.min(1, Math.max(0, log10Number(scale) / INFLATION_SCALE_EXPONENTS[3]))
  const particleTypes = countCompletedParticles(state, config)
  const darkBonus = computeDarkMatterMultiplier(state, config).sub(1).mul(100)
  const groups = getParticleGroupProgress(state)
  const currentGroup = getCurrentParticleGroup(state)
  const particleRate = formatNumber(computeParticleRate(state, config, energyRate))

  let progress = 1
  let progressText = ''
  let eventHint = ''
  switch (phase) {
    case '0A':
      progress = resources.energy.div(expansion.energy).min(1).toNumber()
      progressText = formatNumber(resources.energy) + ' / ' + formatNumber(expansion.energy) + ' ' + NAMES.units.energy
      if (upgradeLevels.gravity) eventHint = NAMES.forces.gravity + '已解锁'
      break
    case '0B':
      progress = upgradeLevels.spacetimeCurvature / curvature.maxLevel
      progressText = upgradeLevels.spacetimeCurvature + ' / ' + curvature.maxLevel + ' 级'
      eventHint = strongForce.available ? `${NAMES.curvatureShort}已满级，${NAMES.strongForceShort}已开放` : NAMES.expansionStarted
      break
    case '0C':
      progress = state.reheatProgress.toNumber()
      progressText = (progress * 100).toFixed(1) + '%'
      eventHint = `${NAMES.strongForceShort}已购买，${NAMES.resources.stringModes}已稳定`
      break
    case '0D':
      progress = particleTypes / PARTICLES.length
      progressText = particleTypes + ' / ' + PARTICLES.length + ' 种'
      eventHint = `${NAMES.transitions.reheat}，${NAMES.catalog}已开放`
      break
  }

  const upgrades: UpgradeSnapshot[] = config.upgrades
    .filter(def => {
      if (def.id === 'expansion') return false
      return (phase === def.phase || phase === '0A' && def.id === 'spacetimeCurvature') &&
        hasPrerequisite(state, def)
    })
    .map(def => {
      const level = getUpgradeLevel(state, def)
      return {
        ...describePurchase(engine.getUpgradeQuote(def.id)!),
        id: def.id,
        name: def.name,
        description: def.description,
        level,
        maxLevel: def.maxLevel,
        maxed: level >= def.maxLevel,
        unlocked: phase === def.phase,
        lockReason: NAMES.upgrades.expansion + '后开放',
      }
    })

  const particles: ParticleSnapshot[] = PARTICLES
    .filter(({ id }) => id !== 'darkMatter' || stable)
    .map(def => {
      const quote = engine.getParticleQuote(def.id, currentGroup)!
      const group = groups.find(group => group.particles.some(id => id === def.id))!
      const unlocked = state.unlockedParticles[def.id]
      const tier = computeParticleTier(state, config, def.id)
      const darkMatter = def.id === 'darkMatter'
      return {
        ...def,
        ...describePurchase(quote),
        stock: formatNumber(state.particles[def.id]),
        unlocked,
        available: quote.available,
        unlockGroup: group.id,
        rate: unlocked ? particleRate : '0',
        tier,
        maxTier: darkMatter ? balance.darkMatterBonusMaxBatches : balance.particleEffectMaxTiers,
        bonus: darkMatter ? formatNumber(darkBonus) : RESONANCE_PARTICLES.has(def.id)
          ? formatNumber(D(tier).mul(balance.resonanceBonusPerTier).mul(100)) : null,
      }
    })
  const stringLog = log10Number(resources.stringModes)
  const visual: VisualSnapshot = {
    phase,
    energyIntensity: Math.min(1, Math.max(0, log10Number(resources.energy.add(1)) / 6)),
    stringCount: stringLog < 0 ? resources.stringModes.toNumber() * 4 : Math.min(48, stringLog * 8 + 4),
    stringStock: resources.stringModes.toNumber(),
    spaceGrowth: phase === '0B' ? 0.23 * progress : stable ? 0.23 + 0.77 * inflationGrowth : 0,
    particleTypes,
    curvature: upgradeLevels.spacetimeCurvature / curvature.maxLevel,
    inflationLevel: upgradeLevels.inflation,
    reheatProgress: state.reheatProgress.toNumber(),
    unlockedParticles: particles.filter(particle => particle.unlocked).map(particle => particle.id),
  }

  return {
    stage: { ...phaseDefinition, progress, progressText, eventHint },
    resources: config.resources.map(def => ({
      ...def,
      amount: formatNumber(resources[def.id], def.id === 'energy' ? 2 : 1),
      rate: def.id === 'energy' ? formatNumber(energyRate) : formatNumber(energyRate.div(balance.stringModeCost), 1),
    })),
    upgrades,
    particles,
    particleGroups: groups.map(group => ({
      id: group.id, name: NAMES.particleMatrix.groups[group.id], unlocked: group.unlocked, total: group.particles.length,
    })),
    currentParticleGroup: phase === '0D' ? currentGroup?.id : undefined,
    visual,
    manual: {
      expansion: describePurchase(expansion),
      gravityRequired: !upgradeLevels.gravity,
      canCondenseOne: resources.energy.gte(balance.stringModeCost),
      canCondenseTen: resources.energy.gte(D(balance.stringModeCost).mul(10)),
      singleCost: formatNumber(balance.stringModeCost),
      batchCost: formatNumber(D(balance.stringModeCost).mul(10)),
      autoCondense: state.autoCondense,
    },
    universe: {
      time: formatUniverseTime(computeUniverseTime(state, config)),
      timeFlow: formatNumber(timeFlow) + ' ' + NAMES.units.planckTime + '/秒',
      scale: formatPowerOfTen(scale.exponent),
      stable,
      energyPerPlanck: formatNumber(energyRate.div(timeFlow)),
      particleTypes,
      totalTypes: PARTICLES.length,
      stringLossRate: formatNumber(D(1).sub(balance.stringRetentionPerSecond).mul(100)),
      darkStock: formatNumber(state.particles.darkMatter),
      darkBonus: formatNumber(darkBonus),
      forces: stable ? `${NAMES.forces.gravity}、${NAMES.strongForceShort}` : upgradeLevels.gravity ? NAMES.forces.gravity : null,
    },
    particlePrices: {
      batch: formatNumber(balance.particleBatch),
    },
    settlement: phase === 'complete' ? {
      first: 'G1 · ' + NAMES.particleMatrix.groups.G1,
      total: formatNumber(getTotalParticles(state)),
      duration: formatDuration(state.stats.playTimeSeconds),
      starterLevels: STARTER_PARTICLES.map(id => ({
        name: PARTICLES.find(particle => particle.id === id)!.name,
        level: getStarterLevels(state)[id],
      })),
    } : null,
    meta: {
      ...config.meta,
      playTime: formatDuration(state.stats.playTimeSeconds),
      speed: '×' + engine.getSpeedMultiplier(),
    },
    dev,
  }
}

export type GameSnapshot = ReturnType<typeof buildSnapshot>
