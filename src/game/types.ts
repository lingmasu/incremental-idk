import type { Decimal } from '../utils/bigNumber'

export interface GameStats {
  playTimeSeconds: number
  manualExcitations: number
}

export interface GameState {
  resources: Record<string, Decimal>
  upgradeLevels: Record<string, number>
  stageId: number
  stats: GameStats
  /** 宇宙时间，底层单位为普朗克时间 tₚ */
  universeTimePlanck: Decimal
  /** 宇宙尺度 a，状态数值，不可消耗 */
  cosmicScale: Decimal
  /** 是否已触发宇宙膨胀（0A → 0B） */
  expansionTriggered: boolean
}
