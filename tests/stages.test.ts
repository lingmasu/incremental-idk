import { describe, expect, it } from 'vitest'
import { GAME_CONFIG } from '../src/config'
import { createTestEngine } from './fixtures'

describe('第0阶段状态机', () => {
  it('0A → 0B → 0C → 0D → complete 全流程手动推进', () => {
    const engine = createTestEngine()
    const p0 = GAME_CONFIG.phase0

    // 0A：购买引力并触发膨胀
    engine.injectResource('energy', 55)
    expect(engine.buyUpgrade('gravity')).toBe(true)
    expect(engine.startExpansion()).toBe(true)
    expect(engine.state.phase).toBe('0B')

    // 0B：逐级购买时空曲率
    for (let level = 1; level <= p0.curvatureMaxLevel; level += 1) {
      const cost = engine.getUpgradeCost('curvature')
      expect(cost).not.toBeNull()
      engine.injectResource('energy', cost!)
      expect(engine.buyUpgrade('curvature')).toBe(true)
    }
    expect(engine.state.compressionLevel).toBe(8)
    expect(engine.getUpgradeCost('strongForce')?.eq('1e9')).toBe(true)

    // 0B → 0C：购买强核力
    engine.injectResource('energy', p0.strongForceCost)
    expect(engine.buyUpgrade('strongForce')).toBe(true)
    expect(engine.state.phase).toBe('0C')
    expect(engine.state.reheatProgress.eq(0)).toBe(true)

    // 0C：购买空间暴胀并等待再加热
    engine.injectResource('energy', p0.inflationCost)
    expect(engine.buyUpgrade('inflation')).toBe(true)
    engine.simulate(20)
    expect(engine.state.phase).toBe('0D')

    // 0D：逐组解锁全部粒子
    engine.injectResource('energy', '2e13')
    engine.injectResource('stringModes', 18)
    for (const group of GAME_CONFIG.particleGroups) {
      for (const particleId of group.particleIds) {
        expect(engine.unlockParticle(particleId), particleId).toBe(true)
      }
    }
    engine.simulate(20)
    expect(engine.state.phase).toBe('complete')
  })

  it('0C 未购买空间暴胀时进度极慢，不会进入 0D', () => {
    const engine = createTestEngine()
    engine.setPhase('0C')
    engine.simulate(3600, 1)
    expect(engine.state.phase).toBe('0C')
    expect(engine.getReheatProgress()).toBeGreaterThan(0.15)
    expect(engine.getReheatProgress()).toBeLessThan(0.25)
  })

  it('阶段进度与目标匹配', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', 25)
    expect(engine.getPhaseProgress().ratio).toBeCloseTo(0.5, 6)

    engine.setPhase('0B')
    engine.state.compressionLevel = 4
    expect(engine.getPhaseProgress().ratio).toBeCloseTo(0.5, 6)

    engine.setPhase('0C')
    engine.state.reheatProgress = engine.state.reheatProgress.add(0.25)
    expect(engine.getPhaseProgress().ratio).toBeCloseTo(0.25, 6)

    engine.setPhase('0D')
    expect(engine.getPhaseProgress().current.toNumber()).toBe(0)
  })

  it('0D 完成条件由库存自动判定', () => {
    const engine = createTestEngine()
    engine.setPhase('0D')
    engine.injectResource('energy', '2e13')
    engine.injectResource('stringModes', 18)

    for (const group of GAME_CONFIG.particleGroups) {
      for (const particleId of group.particleIds) {
        engine.unlockParticle(particleId)
      }
    }

    engine.simulate(20)
    expect(engine.state.phase).toBe('complete')
    expect(engine.getPhaseProgress().reached).toBe(true)
    expect(engine.state.stats.firstCompletedGroup).toBe('G1')
    expect(engine.state.stats.phase0CompletedAtSeconds).not.toBeNull()
  })
})
