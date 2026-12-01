import type { GameConfig, StageDef } from '../config'
import { D, dZero, gte, lte, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export interface StageProgress {
  stage: StageDef
  current: Decimal
  goal: Decimal
  /** 0 ~ 1，用于界面进度条 */
  ratio: number
  reached: boolean
  isFinal: boolean
  nextStage: StageDef | null
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

export function getStageProgress(state: GameState, config: GameConfig): StageProgress {
  const index = Math.max(
    0,
    config.stages.findIndex((stage) => stage.id === state.stageId),
  )
  const stage = config.stages[index]
  const goal = D(stage.goal.amount)
  const current = state.resources[stage.goal.resourceId] ?? dZero()
  const goalIsZero = lte(goal, 0)
  const reached = goalIsZero || gte(current, goal)
  // 达成目标时比例直接饱和为 1，避免 current / goal 超出 number 范围后退化为 0
  const ratio = reached ? 1 : clamp01(current.div(goal).toNumber())

  return {
    stage,
    current,
    goal,
    ratio,
    reached,
    isFinal: index >= config.stages.length - 1,
    nextStage: config.stages[index + 1] ?? null,
  }
}

/**
 * 目标达成后自动推进到下一阶段；阶段推进暂不做资源重置（相变重置属于后续版本）。
 * 返回是否发生了推进，便于界面提示。
 */
export function advanceStagesIfReady(state: GameState, config: GameConfig): boolean {
  let advanced = false
  let guard = 0

  while (guard < config.stages.length) {
    const progress = getStageProgress(state, config)
    if (!progress.nextStage || !progress.reached) break
    state.stageId = progress.nextStage.id
    advanced = true
    guard += 1
  }

  return advanced
}
