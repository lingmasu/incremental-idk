import { describe, expect, it } from 'vitest'
import { GameEngine } from '../src/game/engine'
import { computeCosmicScale, computeUniverseTime } from '../src/game/production'
import { D } from '../src/utils/bigNumber'
import { makeTestConfig } from './fixtures'

const create = () => new GameEngine(makeTestConfig())

describe('初始状态与时间驱动', () => {
  it('资源与升级皆为零，宇宙年龄从 10⁻⁴⁴ 秒起', () => {
    const engine = create()
    expect(engine.state.phase).toBe('0A')
    expect(engine.state.resources.energy.eq(0)).toBe(true)
    expect(engine.state.resources.stringModes.eq(0)).toBe(true)
    expect(engine.state.upgradeLevels).toEqual({ gravity: 0, spacetimeCurvature: 0, inflation: 0 })
    expect(computeUniverseTime(engine.state, engine.config).eq('1e-44')).toBe(true)
  })

  it('开局每秒 1 Eₚ，帧时间截断，模拟直接使用给定的现实秒', () => {
    const engine = create()
    engine.tick(0.5)
    engine.tick(100)
    engine.setSpeedMultiplier(3)
    engine.tick(0.5)
    engine.simulate(1)
    expect(engine.state.resources.energy.eq(4)).toBe(true)
    expect(engine.state.stats.playTimeSeconds).toBe(4)
  })

  it('忽略非法速度、时间、资源注入和升级 ID', () => {
    const engine = create()
    for (const value of [0, -1, NaN, Infinity]) {
      engine.setSpeedMultiplier(value)
      engine.tick(value)
      engine.simulate(value)
    }
    for (const value of ['0', '-1', 'abc', 'Infinity']) expect(engine.injectResource('energy', value)).toBe(false)
    expect(engine.buyUpgrade('unknown' as never)).toBe(false)
    expect(engine.getSpeedMultiplier()).toBe(1)
    expect(engine.state.resources.energy.eq(0)).toBe(true)
  })
})

describe('0A 与 0B 购买', () => {
  it('5 Eₚ 引力和 50 Eₚ 膨胀分别验证前置、价格和一次性结算', () => {
    const engine = create()
    expect(engine.buyUpgrade('gravity')).toBe(false)
    expect(engine.condenseManually(1)).toBe(false)
    engine.simulate(50)
    expect(engine.buyUpgrade('expansion')).toBe(false)
    expect(engine.buyUpgrade('gravity')).toBe(true)
    expect(engine.buyUpgrade('gravity')).toBe(false)
    expect(engine.buyUpgrade('spacetimeCurvature')).toBe(false)
    expect(engine.buyUpgrade('expansion')).toBe(false)
    engine.simulate(5)
    expect(engine.state.phase).toBe('0A')
    expect(engine.buyUpgrade('expansion')).toBe(true)
    expect(engine.buyUpgrade('expansion')).toBe(false)
    expect(engine.state.resources.energy.eq(0)).toBe(true)
    expect(computeUniverseTime(engine.state, engine.config).eq('1e-43')).toBe(true)
  })

  it('曲率价格按 ×6，分别消耗 1 至 8 弦模，每级产能与流速 ×10', () => {
    const engine = create()
    engine.setDevPhase('0B')
    engine.injectResource('energy', '1e10')
    engine.injectResource('stringModes', '36')
    for (let level = 1; level <= 8; level += 1) {
      const quote = engine.getUpgradeQuote('spacetimeCurvature')!
      expect(quote.energy.eq(50 * 6 ** (level - 1))).toBe(true)
      expect(quote.strings.eq(level)).toBe(true)
      expect(engine.getUpgradeQuote('strongForce')?.available).toBe(false)
      expect(engine.buyUpgrade('spacetimeCurvature')).toBe(true)
      expect(engine.getEnergyRate().eq(10 ** level)).toBe(true)
      expect(engine.getTimeFlowRate().eq(10 ** (level - 1))).toBe(true)
    }
    expect(engine.state.resources.stringModes.eq(0)).toBe(true)
    expect(engine.buyUpgrade('spacetimeCurvature')).toBe(false)
    expect(computeUniverseTime(engine.state, engine.config).eq('1e-36')).toBe(true)
    expect(engine.state.phase).toBe('0B')
    expect(engine.getUpgradeQuote('strongForce')?.energy.eq('1e9')).toBe(true)
  })

  it('独立检查能量和小数弦模缺额，只有两个余额都满足才扣款', () => {
    const engine = create()
    engine.setDevPhase('0B')
    engine.injectResource('energy', '49')
    engine.injectResource('stringModes', '0.25')
    const quote = engine.getUpgradeQuote('spacetimeCurvature')!
    expect(quote.missingStrings.eq('0.75')).toBe(true)
    expect(quote.missingEnergy.eq(1)).toBe(true)
    expect(engine.buyUpgrade('spacetimeCurvature')).toBe(false)
    expect(engine.state.resources.energy.eq(49)).toBe(true)
    expect(engine.state.resources.stringModes.eq('0.25')).toBe(true)
    engine.injectResource('energy', '11')
    expect(Reflect.apply(engine.buyUpgrade, engine, ['spacetimeCurvature', '1e10'])).toBe(false)
    expect(engine.state.resources.energy.eq(60)).toBe(true)
    expect(engine.condenseManually(1)).toBe(true)
    expect(engine.buyUpgrade('spacetimeCurvature')).toBe(true)
    expect(engine.state.resources.energy.eq(0)).toBe(true)
    expect(engine.state.resources.stringModes.eq('0.25')).toBe(true)
  })

  it('凝聚需付费，弦模每现实秒乘 0.99，购买强力后停止衰减', () => {
    const engine = create()
    engine.setDevPhase('0B')
    engine.injectResource('energy', '1e9')
    expect(engine.condenseManually(10)).toBe(true)
    expect(engine.condenseManually(1)).toBe(true)
    expect(engine.state.resources.energy.eq('999999890')).toBe(true)
    engine.setAutoCondense(true)
    expect(engine.state.autoCondense).toBe(false)
    engine.simulate(0.5)
    engine.simulate(9.5)
    expect(engine.state.resources.stringModes.toNumber()).toBeCloseTo(11 * 0.99 ** 10, 10)
    engine.state.upgradeLevels.spacetimeCurvature = 8
    expect(engine.buyUpgrade('strongForce')).toBe(false)
    engine.injectResource('energy', '100')
    expect(engine.buyUpgrade('strongForce')).toBe(true)
    const stringModes = engine.state.resources.stringModes
    engine.simulate(10)
    expect(engine.state.resources.stringModes.eq(stringModes)).toBe(true)
    expect(engine.state.phase).toBe('0C')
  })
})

describe('0C 暴胀', () => {
  it('三级价格与尺度、流速和能量产出符合设计', () => {
    const engine = create()
    engine.setDevPhase('0C')
    expect(computeCosmicScale(engine.state).eq(1)).toBe(true)
    engine.injectResource('energy', '1e12')
    const levels = [['5e9', '1e9'], ['4e10', '1e18'], ['3.2e11', '1e26']]
    for (const [index, [price, scale]] of levels.entries()) {
      expect(engine.getUpgradeQuote('inflation')?.energy.eq(price)).toBe(true)
      expect(engine.buyUpgrade('inflation')).toBe(true)
      expect(computeCosmicScale(engine.state).eq(scale)).toBe(true)
      expect(engine.getTimeFlowRate().eq(10 ** (index + 8))).toBe(true)
      expect(engine.getEnergyRate().eq(10 ** (index + 9))).toBe(true)
    }
    expect(engine.buyUpgrade('inflation')).toBe(false)
    expect(engine.state.reheatProgress.eq(0)).toBe(true)
  })

  it('开启后先产能再连续付费凝聚，进度只按流速累积', () => {
    const engine = create()
    engine.setDevPhase('0C')
    engine.setAutoCondense(true)
    engine.simulate(0.25)
    expect(engine.state.resources.energy.eq(0)).toBe(true)
    expect(engine.state.resources.stringModes.eq('2500000')).toBe(true)
    expect(engine.state.reheatProgress.toNumber()).toBeCloseTo(0.25e7 / 1.8e11, 13)
    expect(computeUniverseTime(engine.state, engine.config).gt('1e-36')).toBe(true)
  })
})
