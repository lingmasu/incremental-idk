import { STARTER_PARTICLES, getPhaseInfo, type ParticleDef, type ParticleId, type Phase, type UpgradeId } from '../config'
import { NAMES } from '../config/names'
import { RESOURCES } from '../config/resources'
import { D, formatNumber, formatPowerOfTen, log10Number, type Decimal } from '../utils/bigNumber'
import type { GameEngine } from './engine'
import type { OfflineSummary } from './offline'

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

export function buildUniverseVisual(engine: GameEngine) {
  const { state, config } = engine
  return {
    phase: state.phase,
    gravityUnlocked: state.gravityUnlocked,
    energy: state.phase === '0A' ? state.energy.min(config.phase0.expansionCost).toNumber() : 0,
    curvatureLevel: state.compressionLevel,
    inflationPurchased: state.inflationLevel > 0,
    reheatProgress: engine.getReheatProgress(),
    scaleExponent: log10Number(engine.getCosmicScale()),
    stringModesHeld: state.stringModes,
    unlockedParticles: config.particles.filter(({ id }) => state.unlockedParticles[id]).map(({ id }) => id),
    producedParticles: config.particles.filter(({ id }) => state.particles[id].gte(1)).map(({ id }) => id),
  }
}

export type UniverseVisual = ReturnType<typeof buildUniverseVisual>
export interface UniverseTransition {
  from: Phase
  to: Phase
  source?: UniverseVisual
}

interface PurchaseSnapshot {
  canBuy: boolean
  cost: string
  shortfall: string
}

export interface UpgradeSnapshot extends PurchaseSnapshot {
  charge: number
  id: UpgradeId
  name: string
  description: string
  level: number
  maxLevel: number
  maxed: boolean
  unlocked: boolean
  lockReason: string
}

export interface ParticleSnapshot extends ParticleDef, PurchaseSnapshot {
  category: string
  stock: string
  unlocked: boolean
  available: boolean
  unlockGroup: ParticleDef['group']
  stringCost: string
  rate: string
  bonus: string | null
}

export function formatDuration(totalSeconds: number): string {
  const total = Math.max(0, Math.floor(totalSeconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60
  if (hours) return hours + ' 小时 ' + minutes + ' 分 ' + seconds + ' 秒'
  return minutes ? minutes + ' 分 ' + seconds + ' 秒' : seconds + ' 秒'
}

function formatScientific(value: Decimal, decimals: number): string {
  if (value.eq(0)) return '0'
  const rounded = Number(value.mantissa.toFixed(decimals))
  const mantissa = rounded === 10 ? 1 : rounded
  const exponent = value.exponent + Number(rounded === 10)
  return (mantissa === 1 ? '' : formatNumber(mantissa, decimals) + ' × ') + formatPowerOfTen(exponent)
}

export function formatOffline(result: OfflineSummary, decimals: number) {
  return {
    duration: formatDuration(result.durationSeconds),
    energy: formatNumber(result.energyGained, decimals),
    particles: result.totalParticlesGained.gt(0) ? formatNumber(result.totalParticlesGained, decimals) : null,
    gravityBonusApplied: result.gravityBonusApplied,
  }
}

export function buildSnapshot(engine: GameEngine, { dev }: { dev: boolean }) {
  const { config, state } = engine
  const { phase, energy, stringModes, compressionLevel, inflationLevel, gravityUnlocked } = state
  const { phase0 } = config
  const decimals = state.settings.decimals
  const f = (value: Decimal | number | string) => formatNumber(value, decimals)
  const step = engine.getPhaseProgress()
  const progress = step.ratio
  const phaseInfo = getPhaseInfo(config, phase)!
  const strongForceUnlocked = engine.getUpgradeLevel('strongForce') > 0
  const energyRate = engine.getEnergyProduction()
  const timeFlow = engine.getTimeFlow()
  const scale = engine.getCosmicScale()
  const darkBonus = engine.getDarkMatterMultiplier().sub(1).mul(100)
  const colorGrowth = Math.min(1, Math.max(0, log10Number(scale) / 26))
  const particleRate = f(engine.getParticleAutoProductionRate())
  const stringCost = engine.getStringModeCost()
  const remaining = engine.getStringModesRemaining()
  const currentGroup = engine.getCurrentGroup()
  const groups = config.particleGroups.map(group => ({
    id: group.id, name: group.name, total: group.particleIds.length,
    unlocked: group.particleIds.filter(id => state.unlockedParticles[id]).length,
  }))

  function purchase(cost: Decimal, canBuy: boolean): PurchaseSnapshot {
    return { cost: f(cost), canBuy, shortfall: energy.lt(cost) ? '还需 ' + f(cost.sub(energy)) + ' ' + NAMES.units.energy : '' }
  }

  function charge(cost: Decimal): number {
    return cost.gt(0) ? energy.div(cost).max(0).min(1).toNumber() : 0
  }

  function upgrade(id: 'gravity' | 'spacetimeCurvature' | 'strongForce' | 'inflation',
    maxLevel: number, description: string): UpgradeSnapshot {
    const action = id === 'spacetimeCurvature' ? 'curvature' : id
    const level = engine.getUpgradeLevel(action)
    const cost = engine.getUpgradeCost(action)!
    return {
      id, name: NAMES.upgrades[id], description, level, maxLevel, maxed: engine.isUpgradeMaxed(action),
      unlocked: engine.isUpgradeUnlocked(action),
      lockReason: id === 'spacetimeCurvature' && phase === '0A' ? NAMES.upgrades.expansion + '后开放' : '当前阶段不可购买',
      ...purchase(cost, engine.canBuyUpgrade(action)),
      charge: charge(cost),
    }
  }

  const gravity = upgrade('gravity', 1, '离线收益效率 +' + f((phase0.offlineGravityMultiplier - 1) * 100) + '%。')
  const strength = upgrade('strongForce', 1, '开放' + NAMES.resources.stringModes + '凝聚。第 1 阶段核子装配能量成本 −10%。')
  const theory = [
    { id: 'gravity', name: gravity.name, unlocked: gravityUnlocked, passive: gravity.description,
      action: gravity.unlocked && !gravity.maxed ? gravity : null },
    { id: 'strongForce', name: strength.name, unlocked: strongForceUnlocked, passive: strength.description,
      action: strength.unlocked && !strength.maxed ? strength : null },
    { id: 'weakForce', name: NAMES.forces.weakForce, unlocked: false, passive: '第 1 阶段 1B 点亮，转换价格 −25%。', action: null },
    { id: 'electromagnetic', name: NAMES.forces.electromagnetic, unlocked: false,
      passive: '第 1 阶段 1B 点亮，' + NAMES.particles.electron.name + '和' + NAMES.particles.photon.name + '产量 +10%。', action: null },
  ] as const
  const upgrades: UpgradeSnapshot[] = []
  if (phase === '0A') upgrades.push(gravity)
  if (gravityUnlocked && (phase === '0A' || phase === '0B')) {
    upgrades.push(upgrade('spacetimeCurvature', phase0.curvatureMaxLevel, '每级使时间流速 ×10。'))
  }
  if (strength.unlocked) upgrades.push(strength)
  if (phase === '0C' || inflationLevel > 0) {
    upgrades.push(upgrade('inflation', phase0.inflationMaxLevel,
      '时间流速 ×' + f(phase0.inflationFlowMultiplier) + '，加快' + NAMES.stages['0D'] + '，宇宙尺度呈 S 形增长。'))
  }

  let eventHint = ''
  let progressText = ''
  if (phase === '0A') {
    eventHint = gravityUnlocked ? NAMES.forces.gravity + '已解锁' : ''
    progressText = f(step.current) + ' / ' + f(step.goal) + ' ' + NAMES.units.energy
  } else if (phase === '0B') {
    eventHint = strength.unlocked ? NAMES.curvatureShort + '已满级，' + NAMES.strongForceShort + '已开放' : NAMES.expansionStarted
    progressText = compressionLevel + ' / ' + phase0.curvatureMaxLevel + ' 级'
  } else if (phase === '0C') {
    progressText = f(step.current.mul(100)) + '%'
    eventHint = inflationLevel ? NAMES.upgrades.inflation + '已购买' : '购买' + NAMES.upgrades.inflation + '可加快' + NAMES.stages['0D']
  } else if (phase === '0D') {
    progressText = f(step.current) + ' / ' + f(step.goal) + ' 种'
    eventHint = NAMES.transitions.reheat + '，' + NAMES.catalog + '已开放'
  }

  const particles: ParticleSnapshot[] = config.particles.filter(({ id }) => id !== 'darkMatter' || strongForceUnlocked).map(def => {
    const unlock = engine.getParticleUnlockState(def.id)
    const offer = purchase(unlock.cost, unlock.canUnlock)
    return {
      ...def, category: 'category' in def && typeof def.category === 'string' ? def.category : '',
      ...offer,
      shortfall: unlock.reason === 'no-string-mode' ? '还需 1 ' + NAMES.resources.stringModes
        : unlock.reason === 'not-enough-energy' ? offer.shortfall : '',
      stock: f(state.particles[def.id]), available: !unlock.unlocked && phase === '0D' && unlock.groupUnlocked,
      unlocked: unlock.unlocked, unlockGroup: def.group, stringCost: '1', rate: unlock.unlocked ? particleRate : '0',
      bonus: def.id === 'darkMatter' ? f(darkBonus) : null,
    }
  })
  const particleTypes = phase === 'complete' ? config.particles.length : phase === '0D' ? step.current.toNumber() : 0
  const visual: VisualSnapshot = {
    phase,
    energyIntensity: Math.min(1, Math.max(0, log10Number(energy.add(1)) / 6)),
    stringCount: stringModes < 1 ? 0 : Math.min(48, log10Number(stringModes) * 8 + 4),
    stringStock: stringModes,
    spaceGrowth: phase === '0B' ? 0.23 * progress : strongForceUnlocked ? 0.23 + 0.77 * colorGrowth : 0,
    particleTypes,
    curvature: compressionLevel / phase0.curvatureMaxLevel,
    inflationLevel,
    reheatProgress: engine.getReheatProgress(),
    unlockedParticles: particles.filter(particle => particle.unlocked).map(particle => particle.id),
  }

  const first = groups.find(group => group.id === state.stats.firstCompletedGroup)
  const expansionCost = D(phase0.expansionCost)
  return {
    stage: { ...phaseInfo, id: phase, progress, progressText, eventHint },
    resources: RESOURCES.map(def => ({
      ...def, amount: def.id === 'energy' ? f(energy) : String(stringModes),
      rate: def.id === 'energy' ? f(energyRate) : f(remaining ? energyRate.div(stringCost) : 0),
    })),
    upgrades, theory, particles, particleGroups: groups,
    currentParticleGroup: phase === '0D' ? currentGroup?.id : undefined,
    visual, universeVisual: buildUniverseVisual(engine),
    manual: {
      expansion: { ...purchase(expansionCost, engine.canStartExpansion()), charge: charge(expansionCost) },
      gravityRequired: !gravityUnlocked,
      canCondenseOne: engine.canCondenseStringMode(),
      singleCost: f(stringCost),
      stringsRemaining: remaining,
    },
    universe: {
      time: formatScientific(engine.getUniverseTimeSeconds(), decimals) + ' 秒',
      timeFlow: f(timeFlow) + ' ' + NAMES.units.planckTime + '/秒',
      scale: formatScientific(scale, decimals),
      stable: strongForceUnlocked,
      energyPerPlanck: f(energyRate.div(timeFlow)),
      particleTypes,
      totalTypes: config.particles.length,
      darkStock: f(state.particles.darkMatter), darkBonus: f(darkBonus),
      forces: theory.filter(force => force.unlocked).map(force => force.name).join('、'),
    },
    settlement: phase === 'complete' ? {
      first: first ? first.id + ' · ' + first.name : '—',
      total: f(engine.getTotalParticleCount()),
      duration: formatDuration(state.stats.phase0CompletedAtSeconds ?? state.stats.playTimeSeconds),
      starterLevels: STARTER_PARTICLES.map(id => ({ name: NAMES.particles[id].name, level: Number(state.unlockedParticles[id]) })),
    } : null,
    meta: { ...config.meta, playTime: formatDuration(state.stats.playTimeSeconds), speed: '×' + f(engine.getSpeedMultiplier()) },
    dev,
  }
}

export type GameSnapshot = ReturnType<typeof buildSnapshot>
