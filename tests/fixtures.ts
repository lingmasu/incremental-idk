import { GAME_CONFIG, PARTICLES, type GameConfig } from '../src/config'
import type { GameEngine } from '../src/game/engine'
import { D } from '../src/utils/bigNumber'

export function makeTestConfig(): GameConfig {
  return structuredClone(GAME_CONFIG)
}

export function fillParticleBatches(engine: GameEngine): void {
  for (const { id } of PARTICLES) {
    engine.state.unlockedParticles[id] = true
    engine.state.particles[id] = D(engine.config.balance.particleBatch)
  }
  engine.state.firstParticle = 'photon'
}
