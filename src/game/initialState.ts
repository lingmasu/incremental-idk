import { PARTICLES, type ParticleId } from '../config'
import { D, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export function createInitialState(): GameState {
  return {
    phase: '0A',
    resources: { energy: D(0), stringModes: D(0) },
    upgradeLevels: { gravity: 0, spacetimeCurvature: 0, inflation: 0 },
    particles: Object.fromEntries(PARTICLES.map(({ id }) => [id, D(0)])) as Record<ParticleId, Decimal>,
    unlockedParticles: Object.fromEntries(PARTICLES.map(({ id }) => [id, false])) as Record<ParticleId, boolean>,
    firstParticle: null,
    autoCondense: false,
    reheatProgress: D(0),
    stats: { playTimeSeconds: 0 },
  }
}
