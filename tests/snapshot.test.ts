import { describe, expect, it } from 'vitest'
import { NAMES } from '../src/config/names'
import { buildSnapshot, formatOffline } from '../src/game/snapshot'
import { settleOffline } from '../src/game/offline'
import { D } from '../src/utils/bigNumber'
import { createTestEngine as create } from './fixtures'

const view = (engine: ReturnType<typeof create>, dev = false) => buildSnapshot(engine, { dev })

describe('咒术版快照适配', () => {
  it('暴胀从 1 经过 S 形中点到 10²⁶，画面依旧取得有界对数增长', () => {
    const engine = create()
    engine.setPhase('0C')
    expect(view(engine).universe.scale).toBe('10⁰')
    engine.injectResource('energy', '1e11')
    expect(engine.buyInflation()).toBe(true)
    for (const [progress, exponent, scale] of [[0, 0, '10⁰'], [0.5, 13, '10¹³'], [1, 26, '10²⁶']] as const) {
      engine.state.reheatProgress = D(progress)
      const snapshot = view(engine)
      expect(snapshot.universe.scale).toBe(scale)
      expect(snapshot.visual.spaceGrowth).toBeCloseTo(0.23 + 0.77 * exponent / 26, 12)
    }
  })

  it('保持原场景字段、配置的主题名称和购买门槛', () => {
    const engine = create()
    engine.injectResource('energy', '1234')
    const snapshot = view(engine, true)
    expect(snapshot.stage.id).toBe('0A')
    expect(snapshot.stage.progress).toBe(1)
    expect(snapshot.universe.time).toBe('10⁻⁴⁴ 秒')
    expect(snapshot.resources[0]).toMatchObject({ amount: '1,234', rate: '1' })
    expect(snapshot.particles).toHaveLength(17)
    expect(snapshot.theory.map(force => force.name)).toEqual(Object.values(NAMES.forces))
    expect(snapshot.theory.filter(force => force.action).map(force => force.id)).toEqual(['gravity'])
    expect(snapshot.manual.expansion.canBuy).toBe(false)
    expect(snapshot.dev).toBe(true)
    engine.buyGravity()
    expect(view(engine).manual.expansion.canBuy).toBe(true)
    engine.startExpansion()
    expect(view(engine).upgrades[0]).toMatchObject({ id: 'spacetimeCurvature', canBuy: true })
    expect(view(engine).manual.canCondenseOne).toBe(false)
    expect(view(engine).visual.stringStock).toBe(0)
  })

  it('资源、大数、连续宇宙时间和进度统一使用当前小数位', () => {
    const engine = create()
    engine.state.energy = D('1.23456')
    engine.state.universeTime = D('1.23456e-43')
    expect(view(engine).resources[0].amount).toBe('1.23')
    engine.state.settings.decimals = 4
    expect(view(engine).resources[0].amount).toBe('1.2346')
    expect(view(engine).universe.time).toBe('1.2346 × 10⁻⁴³ 秒')
    engine.setPhase('0C')
    engine.state.reheatProgress = D('0.375678')
    expect(view(engine).stage.progressText).toBe('37.5678%')
    engine.state.energy = D('1e1e400')
    expect(view(engine).visual.energyIntensity).toBe(1)
  })

  it('从真实余额计算有界的卡片充能，充满后仍由引力前置控制购买', () => {
    const engine = create()
    engine.state.energy = D('2.5')
    expect(view(engine).upgrades[0]).toMatchObject({ id: 'gravity', canBuy: false, charge: .5 })
    expect(view(engine).manual.expansion).toMatchObject({ canBuy: false, charge: .05 })
    engine.state.energy = D('1e1e400')
    expect(view(engine).manual.expansion).toMatchObject({ canBuy: false, charge: 1 })
    expect(engine.buyGravity()).toBe(true)
    expect(view(engine).manual.expansion).toMatchObject({ canBuy: true, charge: 1 })
  })

  it('分开显示已解锁和达标库存，暗物质加成为连续值', () => {
    const engine = create()
    engine.setPhase('0D')
    engine.injectResource('energy', '1e12')
    engine.condenseStringMode()
    engine.unlockParticle('darkMatter')
    expect(view(engine).particles.find(({ id }) => id === 'darkMatter')).toMatchObject({ stock: '0', rate: '50', unlocked: true })
    expect(view(engine).currentParticleGroup).toBe('G2')
    expect(view(engine).stage.progressText).toBe('0 / 18 种')
    engine.state.settings.decimals = 4
    engine.simulate(10)
    expect(Number(view(engine).universe.darkBonus)).toBeGreaterThan(1)
    engine.setPhase('complete')
    expect(view(engine).settlement).toMatchObject({ total: '18,000' })
    expect(view(engine).particles.every(particle => !particle.canBuy)).toBe(true)
  })

  it('离线摘要显示收益与引力加成', () => {
    const engine = create()
    engine.state.gravityUnlocked = true
    const result = settleOffline(engine.state, engine.config, 0, 3_600_000)
    expect(formatOffline(result, 4)).toMatchObject({ energy: '4,500', gravityBonusApplied: true })
  })
})
