import { PARTICLE_GROUPS, PARTICLES } from './particles'
import { PHASE0_CONFIG, PHASES } from './phase0'
import { NAMES } from './names'
import type {
  Decimals,
  GameConfig,
  ParticleDef,
  ParticleGroupDef,
  ParticleGroupId,
  ParticleId,
  Phase,
  PhaseInfo,
} from './types'

export type {
  Decimals,
  UpgradeId,
  ResourceId,
  GameConfig,
  GameSettings,
  ParticleDef,
  ParticleGroupDef,
  ParticleGroupId,
  ParticleId,
  Phase,
  Phase0Config,
  PhaseInfo,
} from './types'

export { PARTICLE_GROUPS, PARTICLES, STARTER_PARTICLES } from './particles'
export { PHASE0_CONFIG, PHASES, UNIVERSE_TIME_SECONDS } from './phase0'

export const GAME_CONFIG: GameConfig = {
  schemaVersion: 4,
  meta: {
    title: NAMES.game,
    subtitle: NAMES.subtitle,
    version: '0.4.0-phase0',
    temporaryBalance: true,
  },
  phase0: PHASE0_CONFIG,
  particles: PARTICLES,
  particleGroups: PARTICLE_GROUPS,
  phases: PHASES,
  startingEnergy: '0',
}

export const PHASE_ORDER: Phase[] = ['0A', '0B', '0C', '0D', 'complete']

export function getParticleDef(
  config: GameConfig,
  id: string,
): ParticleDef | undefined {
  return config.particles.find((particle) => particle.id === id)
}

export function getParticleGroupDef(
  config: GameConfig,
  id: ParticleGroupId,
): ParticleGroupDef | undefined {
  return config.particleGroups.find((group) => group.id === id)
}

export function getPhaseInfo(config: GameConfig, phase: Phase): PhaseInfo | undefined {
  return config.phases.find((item) => item.phase === phase)
}

export function isParticleId(config: GameConfig, value: string): value is ParticleId {
  return config.particles.some((particle) => particle.id === value)
}

export function isPhase(value: unknown): value is Phase {
  return (
    value === '0A' ||
    value === '0B' ||
    value === '0C' ||
    value === '0D' ||
    value === 'complete'
  )
}

export function isDecimals(value: unknown): value is Decimals {
  return value === 2 || value === 3 || value === 4
}
