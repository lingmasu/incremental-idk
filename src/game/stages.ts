import type { GameConfig, StageDef } from '../config'
import { D, dZero, gte, lte, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export interface StageProgress {
  stage: StageDef
  current: Decimal
  goal: Decimal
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

  let reached: boolean
  if (state.stageId === 0) {
    // 0A: 能量达到阈值即为"可触发"，但需要手动触发膨胀才推进
    reached = gte(current, goal)
  } else if (state.stageId === 1) {
    // 0B: 由引擎中的宇宙时间检查控制推进，这里只报告进度
    reached = false
  } else {
    reached = goalIsZero || gte(current, goal)
  }

  const ratio = reached ? 1 : goalIsZero ? 1 : clamp01(current.div(goal).toNumber())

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
 * 自动推进阶段。
 * - stage 0（0A）不自动推进，由 triggerExpansion 手动控制；
 * - stage 1（0B）不自动推进，由引擎宇宙时间检查控制；
 * - stage 2+（0C 待开发）按目标自动推进。
 */
export function advanceStagesIfReady(state: GameState, config: GameConfig): boolean {
  if (state.stageId <= 1) return false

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
