import { describe, expect, it } from 'vitest'
import { GameEngine, MAX_TICK_SECONDS } from '../src/game/engine'
import { D, eq, gte, type Decimal } from '../src/utils/bigNumber'
import { createTestEngine, makeTestConfig } from './fixtures'

function energy(engine: GameEngine): Decimal {
  return engine.state.resources['energy']
}

function stringModes(engine: GameEngine): Decimal {
  return engine.state.resources['stringModes']
}

describe('初始状态', () => {
  it('资源为零、阶段为 0、升级等级为 0', () => {
    const engine = createTestEngine()
    expect(energy(engine).eq(0)).toBe(true)
    expect(stringModes(engine).eq(0)).toBe(true)
    expect(engine.state.stageId).toBe(0)
    expect(engine.state.stats.manualExcitations).toBe(0)
    expect(engine.state.expansionTriggered).toBe(false)
    expect(engine.state.universeTimePlanck.eq(0)).toBe(true)
    for (const upgrade of makeTestConfig().upgrades) {
      expect(engine.getUpgradeLevel(upgrade.id)).toBe(0)
    }
  })
})

describe('开局自动产能', () => {
  it('每秒自动产生 1 Eₚ', () => {
    const engine = createTestEngine()
    engine.simulate(10)
    expect(eq(energy(engine), 10)).toBe(true)
  })

  it('单帧时间被截断', () => {
    const engine = createTestEngine()
    engine.tick(100)
    expect(engine.state.stats.playTimeSeconds).toBeCloseTo(MAX_TICK_SECONDS)
    expect(eq(energy(engine), 1)).toBe(true)
  })

  it('游戏速度倍率参与结算', () => {
    const engine = createTestEngine()
    engine.setSpeedMultiplier(10)
    engine.tick(0.5)
    expect(engine.state.stats.playTimeSeconds).toBeCloseTo(5)
    expect(eq(energy(engine), 5)).toBe(true)
  })

  it('simulate 不受游戏速度倍率影响', () => {
    const engine = createTestEngine()
    engine.setSpeedMultiplier(100)
    engine.simulate(5)
    expect(engine.state.stats.playTimeSeconds).toBeCloseTo(5)
    expect(energy(engine).toNumber()).toBeCloseTo(5, 6)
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
})

describe('购买升级', () => {
  it('资源不足时不扣减、不升级', () => {
    const engine = createTestEngine()
    engine.state.resources['energy'] = D(5)
    expect(engine.buyUpgrade('gravity')).toBe(false)
    expect(eq(energy(engine), 5)).toBe(true)
    expect(engine.getUpgradeLevel('gravity')).toBe(0)
  })

  it('引力解锁：消耗 10 Eₚ，等级变为 1', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '100')
    expect(engine.buyUpgrade('gravity')).toBe(true)
    expect(eq(energy(engine), 90)).toBe(true)
    expect(engine.getUpgradeLevel('gravity')).toBe(1)
    expect(engine.isUpgradeMaxed('gravity')).toBe(true)
    expect(engine.buyUpgrade('gravity')).toBe(false)
  })

  it('时空曲率价格按 costGrowth 增长', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '10000')
    expect(engine.buyUpgrade('gravity')).toBe(true)
    expect(eq(engine.getUpgradeCost('spacetimeCurvature'), 20)).toBe(true)
    expect(engine.buyUpgrade('spacetimeCurvature')).toBe(true)
    expect(eq(engine.getUpgradeCost('spacetimeCurvature'), 60)).toBe(true)
    expect(engine.buyUpgrade('spacetimeCurvature')).toBe(true)
    expect(eq(engine.getUpgradeCost('spacetimeCurvature'), 180)).toBe(true)
  })

  it('未解锁的升级不可购买', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e6')
    expect(engine.isUpgradeUnlocked('timeCompression')).toBe(false)
    expect(engine.buyUpgrade('timeCompression')).toBe(false)
  })

  it('未知升级 id 返回失败', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '100')
    expect(engine.buyUpgrade('missing')).toBe(false)
    expect(engine.getUpgradeCost('missing')).toBeNull()
    expect(eq(energy(engine), 100)).toBe(true)
  })
})

describe('引力解锁门控', () => {
  it('未购买引力时时空曲率锁定且不可购买', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e6')
    expect(engine.isUpgradeUnlocked('spacetimeCurvature')).toBe(false)
    expect(engine.canBuyUpgrade('spacetimeCurvature')).toBe(false)
    expect(engine.buyUpgrade('spacetimeCurvature')).toBe(false)
    expect(engine.getUpgradeLevel('spacetimeCurvature')).toBe(0)
    expect(eq(energy(engine), '1e6')).toBe(true)
  })

  it('购买引力后时空曲率开放', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e6')
    expect(engine.buyUpgrade('gravity')).toBe(true)
    expect(engine.isUpgradeUnlocked('spacetimeCurvature')).toBe(true)
    expect(engine.buyUpgrade('spacetimeCurvature')).toBe(true)
    expect(engine.getUpgradeLevel('spacetimeCurvature')).toBe(1)
  })

  it('门控不影响其他升级的解锁判断', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e6')
    expect(engine.isUpgradeUnlocked('gravity')).toBe(true)
    expect(engine.isUpgradeUnlocked('timeCompression')).toBe(false)
    engine.setStage(1)
    expect(engine.isUpgradeUnlocked('timeCompression')).toBe(true)
    expect(engine.isUpgradeUnlocked('spacetimeCurvature')).toBe(false)
  })
})

describe('宇宙膨胀触发', () => {
  it('能量不足时触发失败', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '50')
    expect(engine.triggerExpansion()).toBe(false)
    expect(engine.state.expansionTriggered).toBe(false)
    expect(engine.state.stageId).toBe(0)
  })

  it('能量足够时触发成功，消耗 100 Eₚ，进入 0B', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '150')
    expect(engine.triggerExpansion()).toBe(true)
    expect(eq(energy(engine), 50)).toBe(true)
    expect(engine.state.expansionTriggered).toBe(true)
    expect(engine.state.stageId).toBe(1)
  })

  it('重复触发返回 false', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '200')
    expect(engine.triggerExpansion()).toBe(true)
    expect(engine.triggerExpansion()).toBe(false)
  })
})

describe('弦模生成与衰减', () => {
  it('膨胀前无法生成弦模', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '100')
    expect(engine.generateStringMode()).toBe(false)
  })

  it('膨胀后消耗 25 Eₚ 生成 1 弦模', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '200')
    engine.triggerExpansion()
    expect(engine.generateStringMode()).toBe(true)
    expect(eq(energy(engine), 75)).toBe(true)
    expect(eq(stringModes(engine), 1)).toBe(true)
  })

  it('弦模在 0B 期间衰减', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '200')
    engine.triggerExpansion()
    engine.generateStringMode()
    engine.generateStringMode()
    expect(eq(stringModes(engine), 2)).toBe(true)
    engine.simulate(1)
    // 2 × (1 - 0.1×1) = 1.8
    expect(stringModes(engine).toNumber()).toBeCloseTo(1.8, 1)
  })

  it('弦模衰减不会变为负数', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '200')
    engine.triggerExpansion()
    engine.state.resources['stringModes'] = D('0.01')
    engine.simulate(10)
    expect(gte(stringModes(engine), 0)).toBe(true)
  })
})

describe('宇宙时间推进', () => {
  it('膨胀前宇宙时间不推进', () => {
    const engine = createTestEngine()
    engine.simulate(10)
    expect(engine.state.universeTimePlanck.eq(0)).toBe(true)
  })

  it('膨胀后按基础流速 0.1 tₚ/秒推进', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '200')
    engine.triggerExpansion()
    engine.simulate(10)
    expect(engine.state.universeTimePlanck.toNumber()).toBeCloseTo(1, 1)
  })

  it('时间压缩每级 ×10', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e12')
    engine.triggerExpansion()
    engine.buyUpgrade('timeCompression')
    expect(engine.getTimeFlowRate().toNumber()).toBeCloseTo(1, 5)
    engine.simulate(10)
    expect(engine.state.universeTimePlanck.toNumber()).toBeCloseTo(10, 0)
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
    expect(engine.state.expansionTriggered).toBe(true)
    expect(engine.setStage(99)).toBe(false)
  })
})
