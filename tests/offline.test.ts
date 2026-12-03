import { describe, expect, it } from 'vitest'
import { GAME_CONFIG } from '../src/config'
import { settleOffline, shouldShowOfflineSummary } from '../src/game/offline'
import { D } from '../src/utils/bigNumber'
import { createTestEngine } from './fixtures'

const T0 = 1_700_000_000_000
const HOUR = 3_600_000

describe('离线收益', () => {
  it('0A 离线 1 小时按在线产量结算能量，阶段冻结', () => {
    const engine = createTestEngine()
    engine.state.energy = D(10)
    engine.state.stats.playTimeSeconds = 5

    const summary = settleOffline(engine.state, GAME_CONFIG, T0, T0 + HOUR)

    expect(summary.applied).toBe(true)
    expect(summary.durationSeconds).toBe(3600)
    expect(summary.energyGained.eq(3600)).toBe(true)
    expect(engine.state.energy.eq(3610)).toBe(true)
    expect(engine.state.universeTime.gt('1e-44')).toBe(true)
    expect(engine.state.phase).toBe('0A')
    expect(engine.state.stats.playTimeSeconds).toBe(5)
  })

  it('购买引力后离线产量按 125% 结算', () => {
    const engine = createTestEngine()
    engine.state.gravityUnlocked = true
    const summary = settleOffline(engine.state, GAME_CONFIG, T0, T0 + HOUR)
    expect(summary.gravityBonusApplied).toBe(true)
    expect(summary.energyGained.eq(4500)).toBe(true)
    expect(engine.state.energy.eq(4500)).toBe(true)
  })

  it('0C 离线只增加能量，再加热进度与弦模冻结', () => {
    const engine = createTestEngine()
    engine.setPhase('0C')
    engine.state.reheatProgress = D(0.25)
    engine.state.stringModes = 3

    const summary = settleOffline(engine.state, GAME_CONFIG, T0, T0 + HOUR)

    expect(summary.gravityBonusApplied).toBe(true)
    expect(summary.energyGained.eq('4.5e11')).toBe(true)
    expect(engine.state.reheatProgress.eq(0.25)).toBe(true)
    expect(engine.state.stringModes).toBe(3)
    expect(engine.state.phase).toBe('0C')
  })

  it('0D 离线累积已解锁粒子，不自动解锁或完成', () => {
    const engine = createTestEngine()
    engine.setPhase('0D')
    engine.state.gravityUnlocked = true
    engine.state.unlockedParticles.photon = true
    engine.state.particles.photon = D(1000)
    engine.state.stringModes = 5

    const summary = settleOffline(engine.state, GAME_CONFIG, T0, T0 + HOUR)

    expect(summary.particleGained.photon.eq(225_000)).toBe(true)
    expect(engine.state.particles.photon.eq(226_000)).toBe(true)
    expect(engine.state.unlockedParticles.electron).toBe(false)
    expect(engine.state.stringModes).toBe(5)
    expect(engine.state.phase).toBe('0D')
  })

  it('载入时若 0D 已满足 18 种粒子条件，补结算为 complete', () => {
    const engine = createTestEngine()
    engine.setPhase('0D')
    for (const particle of GAME_CONFIG.particles) {
      engine.state.unlockedParticles[particle.id] = true
      engine.state.particles[particle.id] = D(1000)
    }

    const summary = settleOffline(engine.state, GAME_CONFIG, T0, T0 + 1000)

    expect(summary.completedPhase0).toBe(true)
    expect(engine.state.phase).toBe('complete')
    expect(engine.state.energy.eq(0)).toBe(true)
    expect(engine.state.stats.phase0CompletedAtSeconds).not.toBeNull()
  })

  it('时间回拨与零时长跳过结算', () => {
    const engine = createTestEngine()
    const rollback = settleOffline(engine.state, GAME_CONFIG, T0, T0 - 1000)
    expect(rollback.applied).toBe(false)
    expect(rollback.reason).toBe('clock-rollback')
    expect(shouldShowOfflineSummary(rollback)).toBe(true)

    const zero = settleOffline(engine.state, GAME_CONFIG, T0, T0)
    expect(zero.applied).toBe(false)
    expect(zero.reason).toBe('zero-duration')
    expect(shouldShowOfflineSummary(zero)).toBe(false)
  })
})
