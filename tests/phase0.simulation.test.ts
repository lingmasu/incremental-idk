import { describe, expect, it } from 'vitest'
import { GAME_CONFIG } from '../src/config'
import { createTestEngine } from './fixtures'

/**
 * 贪心策略模拟：买得起就买当前阶段唯一目标，不涉及正式玩法建议。
 * 用于锁定第0阶段占位数值的整体节奏，防止价格或产量改动导致流程失衡。
 */
describe('第0阶段正常速度时长模拟', () => {
  it('贪心策略下总耗时约 7～9 分钟', () => {
    const engine = createTestEngine()
    const p0 = GAME_CONFIG.phase0
    const CAP = 900
    let t = 0

    // 0A：购买引力 → 触发膨胀
    while (engine.state.phase === '0A' && t < CAP) {
      if (!engine.state.gravityUnlocked) {
        engine.buyUpgrade('gravity')
      } else if (engine.state.energy.gte(p0.expansionCost)) {
        engine.startExpansion()
      } else {
        engine.simulate(1)
        t += 1
      }
      if (engine.state.phase === '0A' && !engine.canBuyGravity() && !engine.state.gravityUnlocked) {
        engine.simulate(1)
        t += 1
      }
    }
    const t0B = t
    expect(engine.state.phase).toBe('0B')

    // 0B：时空曲率 → 强核力
    while (engine.state.phase === '0B' && t < CAP) {
      if (engine.canBuyCurvature()) {
        engine.buyUpgrade('curvature')
      } else if (engine.canBuyStrongForce()) {
        engine.buyUpgrade('strongForce')
      } else {
        engine.simulate(1)
        t += 1
      }
    }
    const t0C = t
    expect(engine.state.phase).toBe('0C')

    // 0C：空间暴胀 → 再加热
    while (engine.state.phase === '0C' && t < CAP) {
      if (engine.canBuyInflation()) {
        engine.buyUpgrade('inflation')
      } else {
        engine.simulate(1)
        t += 1
      }
    }
    const t0D = t
    expect(engine.state.phase).toBe('0D')

    // 0D：凝聚弦模 → 逐个解锁当前组粒子
    while (engine.state.phase === '0D' && t < CAP) {
      if (engine.canCondenseStringMode()) {
        engine.condenseStringMode()
      } else {
        let unlocked = false
        const group = engine.getCurrentGroup()
        if (group) {
          for (const particleId of group.particleIds) {
            if (engine.canUnlockParticle(particleId)) {
              engine.unlockParticle(particleId)
              unlocked = true
            }
          }
        }
        if (!unlocked) {
          engine.simulate(1)
          t += 1
        }
      }
    }
    const tEnd = t

    expect(engine.state.phase).toBe('complete')

    const durations = {
      '0A': t0B,
      '0B': t0C - t0B,
      '0C': t0D - t0C,
      '0D': tEnd - t0D,
      total: tEnd,
    }

    console.log('[phase0 simulation]', durations)

    expect(durations['0A']).toBeGreaterThan(40)
    expect(durations['0A']).toBeLessThan(75)
    expect(durations['0B']).toBeGreaterThan(95)
    expect(durations['0B']).toBeLessThan(165)
    expect(durations['0C']).toBeGreaterThan(95)
    expect(durations['0C']).toBeLessThan(145)
    expect(durations['0D']).toBeGreaterThan(95)
    expect(durations['0D']).toBeLessThan(220)
    expect(durations.total).toBeGreaterThanOrEqual(420)
    expect(durations.total).toBeLessThanOrEqual(540)
  })
})
