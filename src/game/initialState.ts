import type { GameConfig } from '../config'
import { D, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export function createInitialState(config: GameConfig): GameState {
  if (config.stages.length === 0) {
    throw new Error('配置错误：至少需要一个阶段定义')
  }

  const resources: Record<string, Decimal> = {}
  for (const resource of config.resources) {
    resources[resource.id] = D(config.startingResources[resource.id] ?? 0)
  }

  const upgradeLevels: Record<string, number> = {}
  for (const upgrade of config.upgrades) {
    upgradeLevels[upgrade.id] = 0
  }

  return {
    resources,
    upgradeLevels,
    stageId: config.stages[0].id,
    stats: {
      playTimeSeconds: 0,
      manualExcitations: 0,
    },
    universeTimePlanck: D(0),
    cosmicScale: D(1),
    expansionTriggered: false,
  }
}
