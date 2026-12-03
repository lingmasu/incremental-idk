import type { GameSettings, ParticleId, Phase } from '../config'
import type { Decimal } from '../utils/bigNumber'

export interface GameStats {
  playTimeSeconds: number
  /** 首个完成全部粒子的组，用于结算展示 */
  firstCompletedGroup: string | null
  /** 第0阶段完成时的游玩时间（秒） */
  phase0CompletedAtSeconds: number | null
}

export interface GameState {
  phase: Phase
  energy: Decimal
  /** 宇宙时间（秒）：按时间流速 v 实时累积，只用于显示 */
  universeTime: Decimal
  /** 当前持有的弦模数量（整数） */
  stringModes: number
  gravityUnlocked: boolean
  /** 时空曲率等级 0～8 */
  compressionLevel: number
  /** 空间暴胀等级 0～1 */
  inflationLevel: number
  /** 0C 再加热进度 0～1 */
  reheatProgress: Decimal
  particles: Record<ParticleId, Decimal>
  unlockedParticles: Record<ParticleId, boolean>
  stats: GameStats
  settings: GameSettings
}
