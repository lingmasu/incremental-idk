import { PARTICLES, PARTICLE_GROUPS, STARTER_PARTICLES, type GameConfig, type StarterParticle } from '../config'
import { D, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export function countCompletedParticles(state: GameState, config: GameConfig): number {
  return PARTICLES.filter(({ id }) => state.unlockedParticles[id] && state.particles[id].gte(config.balance.particleBatch)).length
}

export function getParticleGroupProgress(state: GameState) {
  return PARTICLE_GROUPS.map(group => ({
    ...group,
    unlocked: group.particles.filter(id => state.unlockedParticles[id]).length,
  }))
}

export function getCurrentParticleGroup(state: GameState) {
  return PARTICLE_GROUPS.find(group => group.particles.some(id => !state.unlockedParticles[id]))
}

export function isBreakthroughReady(state: GameState, config: GameConfig): boolean {
  return state.phase === '0D' && countCompletedParticles(state, config) === PARTICLES.length
}

export function enterReheat(state: GameState): void {
  state.phase = '0D'
  state.resources.energy = D(0)
  state.reheatProgress = D(1)
  state.autoCondense = false
}

export function completeStageZero(state: GameState, config: GameConfig): boolean {
  if (!isBreakthroughReady(state, config)) return false
  state.phase = 'complete'
  state.resources.energy = D(0)
  state.resources.stringModes = D(0)
  state.autoCondense = false
  return true
}

export function getStarterLevels(state: GameState): Record<StarterParticle, number> {
  return Object.fromEntries(STARTER_PARTICLES.map(id => [
    id, state.unlockedParticles[id] ? 1 : 0,
  ])) as Record<StarterParticle, number>
}

export function getTotalParticles(state: GameState): Decimal {
  return PARTICLES.reduce((total, { id }) => total.add(state.particles[id]), D(0))
}
