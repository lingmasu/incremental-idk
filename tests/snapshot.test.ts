import { describe, expect, it } from 'vitest'
import { GameEngine } from '../src/game/engine'
import { buildSnapshot, formatOffline } from '../src/game/snapshot'
import { D } from '../src/utils/bigNumber'
import { fillParticleBatches, makeTestConfig } from './fixtures'

const create = () => new GameEngine(makeTestConfig())
const view = (engine: GameEngine, dev = false) => buildSnapshot(engine, { dev })

describe('新版只读界面快照', () => {
  it('暴胀 HUD 显示四档实际尺度，Canvas 取得有界的对数增长', () => {
    const engine = create()
    engine.setDevPhase('0C')
    engine.injectResource('energy', '1e12')
    const levels = [[0, '10⁰'], [9, '10⁹'], [18, '10¹⁸'], [26, '10²⁶']] as const
    for (const [index, [exponent, scale]] of levels.entries()) {
      if (index > 0) expect(engine.buyUpgrade('inflation')).toBe(true)
      const snapshot = view(engine)
      expect(snapshot.universe.scale).toBe(scale)
      expect(snapshot.visual.spaceGrowth).toBeCloseTo(0.23 + 0.77 * exponent / 26, 12)
      expect(snapshot.visual.spaceGrowth).toBeLessThanOrEqual(1)
    }
  })
  it('开局显示资源、阶段目标与引力，宇宙年龄和产量按单位展示', () => {
    const engine = create()
    engine.injectResource('energy', '1234')
    const snapshot = view(engine, true)
    expect(snapshot.stage.id).toBe('0A')
    expect(snapshot.stage.progress).toBe(1)
    expect(snapshot.universe.time).toBe('10⁻⁴³ 秒')
    expect(snapshot.universe.timeFlow).toBe('0.1 tₚ/秒')
    expect(snapshot.resources[0]).toMatchObject({ amount: '1,234', rate: '1' })
    expect(snapshot.upgrades).toHaveLength(1)
    expect(snapshot.particles).toHaveLength(17)
    expect(snapshot.particles.every(particle => !particle.canBuy)).toBe(true)
    expect(snapshot.upgrades[0]).toMatchObject({ id: 'gravity', cost: '5', canBuy: true })
    expect(snapshot.manual.expansion.canBuy).toBe(false)
    expect(snapshot.meta.temporaryBalance).toBe(true)
    expect(snapshot.dev).toBe(true)
  })

  it('引力买下后显示曲率，膨胀后按缺少弦模的实际数量显示购买条件', () => {
    const engine = create()
    engine.injectResource('energy', '115')
    engine.buyUpgrade('gravity')
    expect(view(engine).upgrades[1]).toMatchObject({ id: 'spacetimeCurvature', unlocked: false })
    engine.buyUpgrade('expansion')
    expect(view(engine).upgrades).toHaveLength(1)
    expect(view(engine).upgrades[0]).toMatchObject({ unlocked: true, canBuy: false, shortfall: '还需 1 弦模', cost: '50' })
    expect(view(engine).stage.progressText).toBe('0 / 8 级')
    engine.condenseManually(1)
    expect(view(engine).upgrades[0]).toMatchObject({ canBuy: true, shortfall: '' })
    expect(engine.buyUpgrade('spacetimeCurvature')).toBe(true)
    expect(view(engine).stage.progress).toBe(1 / 8)
    expect(view(engine).universe.time).toMatch(/10⁻⁴³ 秒|10⁻⁴² 秒/)
  })

  it('场景强度和弦模数量在大数下饱和，0A 阶段进度不会溢出', () => {
    const engine = create()
    engine.state.resources.energy = D('1e1e400')
    engine.state.resources.stringModes = D('1e1e400')
    expect(view(engine).visual).toMatchObject({ energyIntensity: 1, stringCount: 48 })
    expect(view(engine).stage.progress).toBe(1)
  })

  it('0C 显示再加热进度和不可购买的暗物质，0D 只读呈现 18 种粒子', () => {
    const engine = create()
    engine.setDevPhase('0C')
    engine.state.reheatProgress = D('0.375')
    expect(view(engine).stage.progressText).toBe('37.5%')
    expect(view(engine).particles).toHaveLength(18)
    expect(view(engine).particles.find(({ id }) => id === 'darkMatter')).toMatchObject({ canBuy: false })
    engine.setDevPhase('0D')
    expect(view(engine).particles).toHaveLength(18)
    expect(view(engine).universe.time).toBe('10⁻³² 秒')
    fillParticleBatches(engine)
    expect(view(engine).currentParticleGroup).toBeUndefined()
    engine.completeReheat()
    expect(view(engine).settlement).toMatchObject({ first: 'G1 · 暗物质', total: '18,000' })
    expect(view(engine).particles.every(particle => !particle.canBuy)).toBe(true)
  })

  it('离线摘要清楚显示能量、弦模和粒子变化', () => {
    expect(formatOffline({ seconds: 3602, energyGained: D(3602), stringsLost: D(9.5), particlesGained: D(500) })).toEqual({
      duration: '1 小时 0 分 2 秒', energy: '3,602', stringsLost: '9.5', particles: '500',
    })
  })
})
