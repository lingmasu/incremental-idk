import { RESOURCES } from './resources'
import { STAGES } from './stages'
import type { GameConfig, ResourceDef, StageDef, UpgradeDef } from './types'
import { UPGRADES } from './upgrades'

export type { GameConfig, ResourceDef, StageDef, UpgradeDef, UpgradeEffect, StageGoalDef } from './types'

/**
 * 全局数值配置：策划调整节奏时只应改动 config 目录，不应改动 game 目录内的系统代码。
 * 注意：当前 meta.temporaryBalance 为 true，所有数值均为临时联调数据。
 */
export const GAME_CONFIG: GameConfig = {
  schemaVersion: 1,
  meta: {
    title: 'Incremental UNI',
    subtitle: '现代最强vs史上最强',
    version: '0.1.0-phase1',
    temporaryBalance: true,
  },
  resources: RESOURCES,
  upgrades: UPGRADES,
  stages: STAGES,
  startingResources: {
    energy: '0',
    particles: '0',
  },
  baseProduction: {
    energy: '0',
    particles: '0',
  },
  baseClick: {
    energy: '1',
    particles: '0',
  },
}

export function getResourceDef(config: GameConfig, id: string): ResourceDef | undefined {
  return config.resources.find((resource) => resource.id === id)
}

export function getUpgradeDef(config: GameConfig, id: string): UpgradeDef | undefined {
  return config.upgrades.find((upgrade) => upgrade.id === id)
}

export function getStageDef(config: GameConfig, id: number): StageDef | undefined {
  return config.stages.find((stage) => stage.id === id)
}
