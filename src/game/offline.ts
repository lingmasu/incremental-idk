import type { GameConfig, ParticleId } from '../config'
import {
  add,
  D,
  dZero,
  mul,
  type Decimal,
} from '../utils/bigNumber'
import { createParticleRecord } from './initialState'
import {
  allParticlesProduced,
  getEnergyProduction,
  getParticleAutoProductionRate,
  getTimeFlow,
} from './phase0'
import type { GameState } from './types'

export type OfflineSkipReason = 'invalid-time' | 'clock-rollback' | 'zero-duration'

export interface OfflineSummary {
  applied: boolean
  reason: OfflineSkipReason | null
  durationSeconds: number
  energyGained: Decimal
  particleGained: Record<ParticleId, Decimal>
  totalParticlesGained: Decimal
  gravityBonusApplied: boolean
  completedPhase0: boolean
}

function emptyParticleGains(config: GameConfig): Record<ParticleId, Decimal> {
  return createParticleRecord<Decimal>(config, () => dZero())
}

function skip(config: GameConfig, reason: OfflineSkipReason): OfflineSummary {
  return {
    applied: false,
    reason,
    durationSeconds: 0,
    energyGained: dZero(),
    particleGained: emptyParticleGains(config),
    totalParticlesGained: dZero(),
    gravityBonusApplied: false,
    completedPhase0: false,
  }
}

/**
 * 按最后保存时间批量结算离线收益。
 * 只结算能量、宇宙时间与已解锁粒子的自动产生；不推进再加热进度、阶段或游玩时长，
 * 也不自动购买、凝聚弦模或解锁粒子。
 * 引力解锁后离线产量按 125% 结算（设计文档：引力被动 +25%）。
 */
export function settleOffline(
  state: GameState,
  config: GameConfig,
  savedAt: number,
  now: number = Date.now(),
): OfflineSummary {
  if (!Number.isFinite(savedAt) || !Number.isFinite(now)) {
    return skip(config, 'invalid-time')
  }

  const elapsedMs = now - savedAt
  if (elapsedMs < 0) return skip(config, 'clock-rollback')

  const durationSeconds = elapsedMs / 1000
  if (!(durationSeconds > 0)) return skip(config, 'zero-duration')

  const gravityBonusApplied = state.gravityUnlocked
  const multiplier = D(gravityBonusApplied ? config.phase0.offlineGravityMultiplier : 1)

  const energyGained = mul(mul(getEnergyProduction(state, config), multiplier), durationSeconds)
  state.energy = add(state.energy, energyGained)

  if (state.phase !== 'complete') {
    state.universeTime = add(
      state.universeTime,
      mul(
        mul(getTimeFlow(state, config), config.phase0.planckTimeSeconds),
        durationSeconds,
      ),
    )
  }

  const particleGained = emptyParticleGains(config)
  let totalParticlesGained = dZero()
  if (state.phase === '0D') {
    const rate = mul(getParticleAutoProductionRate(state, config), multiplier)
    if (rate.gt(0)) {
      for (const particle of config.particles) {
        if (!state.unlockedParticles[particle.id]) continue
        const gain = mul(rate, durationSeconds)
        particleGained[particle.id] = gain
        state.particles[particle.id] = add(
          state.particles[particle.id] ?? dZero(),
          gain,
        )
        totalParticlesGained = add(totalParticlesGained, gain)
      }
    }
  }

  let completedPhase0 = false
  if (state.phase === '0D' && allParticlesProduced(state, config)) {
    state.phase = 'complete'
    state.energy = dZero()
    completedPhase0 = true
    if (state.stats.phase0CompletedAtSeconds === null) {
      state.stats.phase0CompletedAtSeconds = state.stats.playTimeSeconds
    }
    if (!state.stats.firstCompletedGroup) {
      state.stats.firstCompletedGroup = config.particleGroups[0]?.id ?? null
    }
  }

  return {
    applied: true,
    reason: null,
    durationSeconds,
    energyGained,
    particleGained,
    totalParticlesGained,
    gravityBonusApplied,
    completedPhase0,
  }
}

/** 不足 1 秒或没有任何收益时不打扰玩家；时间回拨始终提示。 */
export function shouldShowOfflineSummary(summary: OfflineSummary): boolean {
  if (!summary.applied) return summary.reason === 'clock-rollback'
  return (
    summary.durationSeconds >= 1 &&
    (summary.energyGained.gt(0) || summary.totalParticlesGained.gt(0))
  )
}
