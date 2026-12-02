import { RESOURCES } from './resources'
import { STAGES } from './stages'
import type { GameConfig, ResourceDef, StageDef, UpgradeDef } from './types'
import { UPGRADES } from './upgrades'

export type { GameConfig, ResourceDef, StageDef, UpgradeDef, UpgradeEffect, StageGoalDef } from './types'

/** 普朗克时间 tₚ ≈ 5.391×10⁻⁴⁴ 秒 */
export const PLANCK_TIME_SECONDS = '5.391e-44'
/** 0B 退出阈值：宇宙时间 10⁻³⁶ 秒，换算为普朗克时间 */
export const STAGE_0B_EXIT_PLANCK = '1.855e7'
/** 开局时间流速：0.1 tₚ/现实秒 */
export const BASE_TIME_FLOW = '0.1'
/** 弦模衰减速率：每秒衰减 10%（待确认） */
export const STRING_MODE_DECAY_RATE = 0.1

export const GAME_CONFIG: GameConfig = {
  schemaVersion: 2,
  meta: {
    title: 'Incremental UNI',
    subtitle: '从奇点到再加热',
    version: '0.2.0-phase0',
    temporaryBalance: true,
  },
  resources: RESOURCES,
  upgrades: UPGRADES,
  stages: STAGES,
  startingResources: {
    energy: '0',
    stringModes: '0',
  },
  baseProduction: {
    energy: '1',
    stringModes: '0',
  },
  baseClick: {
    energy: '0',
    stringModes: '0',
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
