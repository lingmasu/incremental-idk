import type { Decimal } from '../utils/bigNumber'

export interface GameStats {
  /** 游戏内累计时间（受游戏速度倍率影响），单位秒 */
  playTimeSeconds: number
  manualExcitations: number
}

/**
 * 纯数据状态容器，不依赖 Vue 与 DOM。
 * 资源数量统一使用 Decimal；未来存档层负责序列化为字符串。
 */
export interface GameState {
  resources: Record<string, Decimal>
  upgradeLevels: Record<string, number>
  stageId: number
  stats: GameStats
}
