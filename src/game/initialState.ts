import type { GameConfig, ParticleId } from '../config'
import { UNIVERSE_TIME_SECONDS } from '../config'
import { D, dZero, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export function createParticleRecord<T>(
  config: GameConfig,
  factory: (particleId: ParticleId) => T,
): Record<ParticleId, T> {
  const record = {} as Record<ParticleId, T>
  for (const particle of config.particles) {
    record[particle.id] = factory(particle.id)
  }
  return record
}

export function createInitialState(config: GameConfig): GameState {
  const particles = createParticleRecord<Decimal>(config, () => dZero())
  const unlockedParticles = createParticleRecord<boolean>(config, () => false)

  return {
    phase: '0A',
    energy: D(config.startingEnergy),
    universeTime: D(UNIVERSE_TIME_SECONDS.planck),
    stringModes: 0,
    gravityUnlocked: false,
    compressionLevel: 0,
    inflationLevel: 0,
    reheatProgress: dZero(),
    particles,
    unlockedParticles,
    stats: {
      playTimeSeconds: 0,
      firstCompletedGroup: null,
      phase0CompletedAtSeconds: null,
    },
    settings: {
      autoSave: true,
      decimals: 2,
    },
  }
}
