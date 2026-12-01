import { describe, expect, it } from 'vitest'
import { GameEngine, MAX_TICK_SECONDS } from '../src/game/engine'
import { D, eq, formatNumber, gte, type Decimal } from '../src/utils/bigNumber'
import { createTestEngine, makeTestConfig } from './fixtures'

function energy(engine: GameEngine): Decimal {
  return engine.state.resources['energy']
}

function particles(engine: GameEngine): Decimal {
  return engine.state.resources['particles']
}

describe('初始状态', () => {
  it('资源为零、阶段为 0、升级等级为 0', () => {
    const engine = createTestEngine()
    expect(energy(engine).eq(0)).toBe(true)
    expect(particles(engine).eq(0)).toBe(true)
    expect(engine.state.stageId).toBe(0)
    expect(engine.state.stats.manualExcitations).toBe(0)
    for (const upgrade of makeTestConfig().upgrades) {
      expect(engine.getUpgradeLevel(upgrade.id)).toBe(0)
    }
  })
})

describe('手动激发弦', () => {
  it('获得基础点击产出', () => {
    const engine = createTestEngine()
    engine.exciteString()
    expect(eq(energy(engine), 1)).toBe(true)
    expect(engine.state.stats.manualExcitations).toBe(1)
  })
})

describe('购买升级', () => {
  it('资源不足时不扣减、不升级', () => {
    const engine = createTestEngine()
    engine.state.resources['energy'] = D(5)
    expect(engine.buyUpgrade('click')).toBe(false)
    expect(eq(energy(engine), 5)).toBe(true)
    expect(engine.getUpgradeLevel('click')).toBe(0)
  })

  it('资源足够时扣减并提升等级，点击产出随之提高', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '100')
    expect(engine.buyUpgrade('click')).toBe(true)
    expect(eq(energy(engine), 90)).toBe(true)
    expect(engine.getUpgradeLevel('click')).toBe(1)

    engine.exciteString()
    expect(eq(energy(engine), 92)).toBe(true)
  })

  it('恰好付清时资源归零，后续购买失败且不产生负数', () => {
    const engine = createTestEngine()
    engine.state.resources['energy'] = D(10)

    expect(engine.buyUpgrade('click')).toBe(true)
    expect(eq(energy(engine), 0)).toBe(true)

    expect(engine.buyUpgrade('click')).toBe(false)
    expect(eq(energy(engine), 0)).toBe(true)
    expect(gte(energy(engine), 0)).toBe(true)
    expect(engine.getUpgradeLevel('click')).toBe(1)
  })

  it('价格按 costGrowth 逐级增长', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1000')
    expect(eq(engine.getUpgradeCost('click'), 10)).toBe(true)

    expect(engine.buyUpgrade('click')).toBe(true)
    expect(eq(engine.getUpgradeCost('click'), 20)).toBe(true)

    expect(engine.buyUpgrade('click')).toBe(true)
    expect(eq(engine.getUpgradeCost('click'), 40)).toBe(true)
  })

  it('达到最大等级后无法继续购买', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e6')
    expect(engine.buyUpgrade('click')).toBe(true)
    expect(engine.buyUpgrade('click')).toBe(true)
    expect(engine.buyUpgrade('click')).toBe(true)

    expect(engine.isUpgradeMaxed('click')).toBe(true)
    expect(engine.buyUpgrade('click')).toBe(false)
    expect(engine.getUpgradeLevel('click')).toBe(3)
  })

  it('未解锁的升级不可购买', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e6')
    expect(engine.isUpgradeUnlocked('lateBoost')).toBe(false)
    expect(engine.buyUpgrade('lateBoost')).toBe(false)
  })

  it('未知升级 id 返回失败且不改变状态', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '100')
    expect(engine.buyUpgrade('missing')).toBe(false)
    expect(engine.getUpgradeCost('missing')).toBeNull()
    expect(eq(energy(engine), 100)).toBe(true)
  })
})

describe('自动生产', () => {
  it('按每秒速率随时间增长', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '100')
    expect(engine.buyUpgrade('emitter')).toBe(true)

    engine.simulate(10)
    expect(formatNumber(particles(engine))).toBe('10')
  })

  it('不同资源分别结算', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '15')
    expect(engine.buyUpgrade('autoEnergy')).toBe(true)

    engine.simulate(4)
    expect(formatNumber(energy(engine))).toBe('2')
    expect(particles(engine).eq(0)).toBe(true)
  })

  it('倍率效果先累加再乘算', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e6')
    engine.injectResource('particles', '100')
    expect(engine.state.stageId).toBe(1)

    expect(engine.buyUpgrade('emitter')).toBe(true)
    expect(engine.buyUpgrade('lateBoost')).toBe(true)

    const rates = engine.getProductionRates()
    expect(formatNumber(rates['particles'])).toBe('2')

    engine.simulate(5)
    expect(formatNumber(particles(engine))).toBe('110')
  })

  it('单帧时间被截断，避免恢复页面时进度暴涨', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '15')
    expect(engine.buyUpgrade('autoEnergy')).toBe(true)

    engine.tick(100)
    expect(engine.state.stats.playTimeSeconds).toBeCloseTo(MAX_TICK_SECONDS)
    expect(formatNumber(energy(engine))).toBe('0.5')
  })

  it('游戏速度倍率参与结算', () => {
    const engine = createTestEngine()
    engine.setSpeedMultiplier(10)
    engine.tick(0.5)
    expect(engine.state.stats.playTimeSeconds).toBeCloseTo(5)
  })

  it('simulate 不受游戏速度倍率影响', () => {
    const engine = createTestEngine()
    engine.setSpeedMultiplier(100)
    engine.simulate(5)
    expect(engine.state.stats.playTimeSeconds).toBeCloseTo(5)
  })

  it('非法速度与时间输入被忽略', () => {
    const engine = createTestEngine()
    engine.setSpeedMultiplier(-3)
    engine.setSpeedMultiplier(Number.NaN)
    expect(engine.getSpeedMultiplier()).toBe(1)

    engine.tick(Number.NaN)
    engine.tick(-1)
    expect(engine.state.stats.playTimeSeconds).toBe(0)
  })

  it('simulate 与等步长 tick 结果一致', () => {
    const simulated = createTestEngine()
    const ticked = createTestEngine()

    for (const engine of [simulated, ticked]) {
      engine.injectResource('energy', '100')
      expect(engine.buyUpgrade('emitter')).toBe(true)
    }

    simulated.simulate(60)
    for (let i = 0; i < 600; i += 1) ticked.tick(0.1)

    expect(formatNumber(particles(simulated))).toBe(formatNumber(particles(ticked)))
    expect(formatNumber(particles(simulated))).toBe('60')
  })

  it('60Hz 与 144Hz 下相同游戏时长产出一致', () => {
    const createEmitterEngine = () => {
      const engine = createTestEngine()
      engine.injectResource('energy', '100')
      expect(engine.buyUpgrade('emitter')).toBe(true)
      return engine
    }
    const at60 = createEmitterEngine()
    const at144 = createEmitterEngine()

    for (let i = 0; i < 600; i += 1) at60.tick(1 / 60)
    for (let i = 0; i < 1440; i += 1) at144.tick(1 / 144)

    expect(formatNumber(particles(at60))).toBe('10')
    expect(formatNumber(particles(at144))).toBe(formatNumber(particles(at60)))
  })
})

describe('开发者通道', () => {
  it('资源注入拒绝非法输入', () => {
    const engine = createTestEngine()
    expect(engine.injectResource('missing', '1')).toBe(false)
    expect(engine.injectResource('energy', '0')).toBe(false)
    expect(engine.injectResource('energy', '-5')).toBe(false)
  })

  it('阶段跳转只接受存在的阶段', () => {
    const engine = createTestEngine()
    expect(engine.setStage(1)).toBe(true)
    expect(engine.state.stageId).toBe(1)
    expect(engine.setStage(99)).toBe(false)
    expect(engine.state.stageId).toBe(1)
  })
})
