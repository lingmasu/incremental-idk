import type { LevelUpgradeId, ParticleId, Phase, ResourceId, StarterParticle } from '../config'
import type { Decimal } from '../utils/bigNumber'

export type AdvancementMode = 'auto' | 'manual'

export interface GameState {
  phase: Phase
  resources: Record<ResourceId, Decimal>
  upgradeLevels: Record<LevelUpgradeId, number>
  particles: Record<ParticleId, Decimal>
  unlockedParticles: Record<ParticleId, boolean>
  firstParticle: StarterParticle | null
  autoCondense: boolean
  reheatProgress: Decimal
  stats: { playTimeSeconds: number }
}

export interface OfflineResult {
  seconds: number
  energyGained: Decimal
  stringsLost: Decimal
}
