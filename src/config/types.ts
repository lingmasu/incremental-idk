export const PHASES = ['0A', '0B', '0C', '0D', 'complete'] as const
export type Phase = (typeof PHASES)[number]
export type ResourceId = 'energy' | 'stringModes'
export type LevelUpgradeId = 'gravity' | 'spacetimeCurvature' | 'inflation'
export type UpgradeId = LevelUpgradeId | 'expansion' | 'strongForce'

export interface ResourceDef {
  id: ResourceId
  name: string
  symbol: string
  description: string
}

export interface UpgradeDef {
  id: UpgradeId
  name: string
  description: string
  baseCost: string
  costGrowth: number
  maxLevel: number
  phase: Phase
  requires?: { id: LevelUpgradeId; level: number }
  stringsPerLevel?: number
}

export interface StageDef {
  id: Phase
  name: string
  subtitle: string
  goal: string
}

export interface GameConfig {
  meta: { title: string; subtitle: string; version: string; temporaryBalance: boolean }
  resources: ResourceDef[]
  upgrades: UpgradeDef[]
  stages: StageDef[]
  balance: {
    baseTimeFlow: string
    levelMultiplier: number
    energyPerPlanckTime: string
    stringModeCost: string
    stringRetentionPerSecond: string
    reheatSpan: string
    reheatEnergyFloor: string
    particleEnergyPerBatch: string
    particleBatch: number
    particleEffectMaxTiers: number
    resonanceBonusPerTier: string
    darkMatterBonusPerBatch: string
    darkMatterBonusMaxBatches: number
  }
}
