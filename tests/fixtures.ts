import { GAME_CONFIG } from '../src/config'
import { GameEngine } from '../src/game/engine'

export const testConfig = GAME_CONFIG

export function makeTestConfig() {
  return GAME_CONFIG
}

export function createTestEngine(): GameEngine {
  return new GameEngine(GAME_CONFIG)
}
