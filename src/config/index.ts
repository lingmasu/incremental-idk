import { NAMES } from './names'
import { RESOURCES } from './resources'
import { STAGES } from './stages'
import type { GameConfig } from './types'
import { UPGRADES } from './upgrades'

export type { GameConfig, ResourceDef, ResourceId, StageDef, UpgradeDef, UpgradeId, LevelUpgradeId, Phase } from './types'
export { PHASES } from './types'
export { PARTICLES, STARTER_PARTICLES, isStarterParticle } from './particles'
export type { ParticleId, StarterParticle } from './particles'

export const GAME_CONFIG: GameConfig = {
  meta: { title: NAMES.game, subtitle: NAMES.subtitle, version: '0.3.0-phase0', temporaryBalance: true },
  resources: RESOURCES,
  upgrades: UPGRADES,
  stages: STAGES,
  balance: {
    baseTimeFlow: '0.1',
    levelMultiplier: 10,
    energyPerPlanckTime: '10',
    stringModeCost: '10',
    stringRetentionPerSecond: '0.99',
    reheatSpan: '1.8e11',
    reheatEnergyFloor: '1e11',
    particleFirstCost: '5e11',
    particleRepeatCost: '2e12',
    particleBatch: 1000,
    darkMatterBonusPerBatch: '0.02',
    darkMatterBonusMaxBatches: 10,
  },
}
