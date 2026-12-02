import { describe, expect, it } from 'vitest'
import { GAME_CONFIG } from '../src/config'
import type { GameConfig } from '../src/config'
import { validateConfig } from '../src/config/validate'
import { GameEngine } from '../src/game/engine'
import { D } from '../src/utils/bigNumber'
import { makeTestConfig } from './fixtures'

describe('正式配置完整性', () => {
  const config = GAME_CONFIG

  it('资源 id 唯一且非空', () => {
    expect(config.resources.length).toBeGreaterThan(0)
    const ids = config.resources.map((resource) => resource.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids.every((id) => id.length > 0)).toBe(true)
  })

  it('阶段 id 从 0 开始连续递增', () => {
    const ids = config.stages.map((stage) => stage.id)
    expect(ids).toEqual(ids.map((_, index) => index))
  })

  it('升级引用的资源与解锁阶段都存在', () => {
    const resourceIds = new Set(config.resources.map((resource) => resource.id))
    const stageIds = new Set(config.stages.map((stage) => stage.id))
    const upgradeIds = config.upgrades.map((upgrade) => upgrade.id)
    expect(new Set(upgradeIds).size).toBe(upgradeIds.length)

    for (const upgrade of config.upgrades) {
      expect(resourceIds.has(upgrade.currency)).toBe(true)
      expect(stageIds.has(upgrade.unlockStage)).toBe(true)
      for (const effect of upgrade.effects) {
        if ('resourceId' in effect) {
          expect(resourceIds.has(effect.resourceId)).toBe(true)
        }
      }
    }
  })

  it('升级价格参数合法', () => {
    for (const upgrade of config.upgrades) {
      expect(D(upgrade.baseCost).gt(0)).toBe(true)
      expect(upgrade.costGrowth).toBeGreaterThanOrEqual(1)
      expect(Number.isInteger(upgrade.maxLevel)).toBe(true)
      expect(upgrade.maxLevel).toBeGreaterThan(0)
    }
  })

  it('阶段目标资源存在且数量有效', () => {
    const resourceIds = new Set(config.resources.map((resource) => resource.id))
    for (const stage of config.stages) {
      expect(resourceIds.has(stage.goal.resourceId)).toBe(true)
      expect(D(stage.goal.amount).gte(0)).toBe(true)
      expect(stage.goal.description.length).toBeGreaterThan(0)
    }
  })

  it('起始资源与基础产出覆盖全部资源', () => {
    for (const resource of config.resources) {
      expect(config.startingResources[resource.id]).toBeDefined()
      expect(config.baseProduction[resource.id]).toBeDefined()
    }
  })

  it('明确标记为临时数值', () => {
    expect(config.meta.temporaryBalance).toBe(true)
  })
})

describe('配置校验', () => {
  function brokenConfig(mutate: (config: GameConfig) => void): GameConfig {
    const config = makeTestConfig()
    mutate(config)
    return config
  }

  it('正式配置与测试配置均通过校验', () => {
    expect(validateConfig(GAME_CONFIG)).toEqual([])
    expect(validateConfig(makeTestConfig())).toEqual([])
  })

  it('引擎拒绝非法配置', () => {
    const config = brokenConfig((item) => {
      item.baseProduction.energy = '-1'
    })
    expect(() => new GameEngine(config)).toThrow(/配置无效/)
  })

  it('引擎拒绝被静默解析为零的非法字符串', () => {
    const config = brokenConfig((item) => {
      item.baseProduction.energy = 'abc'
    })
    expect(() => new GameEngine(config)).toThrow(/配置无效/)
  })

  it.each<[string, (config: GameConfig) => void]>([
    ['负的起始资源', (item) => { item.startingResources.energy = '-5' }],
    ['负的基础产出', (item) => { item.baseProduction.stringModes = '-0.5' }],
    ['负的点击产出', (item) => { item.baseClick.energy = '-1' }],
    ['非法起始资源文本', (item) => { item.startingResources.energy = 'abc' }],
    ['非法基础产出文本', (item) => { item.baseProduction.energy = 'abc' }],
    ['非法点击产出文本', (item) => { item.baseClick.energy = 'abc' }],
    ['非法阶段目标文本', (item) => { item.stages[0].goal.amount = 'abc' }],
    ['非法升级价格文本', (item) => { item.upgrades[0].baseCost = 'abc' }],
    ['升级价格带非法后缀', (item) => { item.upgrades[0].baseCost = '12px' }],
    ['阶段目标资源不存在', (item) => { item.stages[0].goal.resourceId = 'missing' }],
    ['阶段目标数量为负', (item) => { item.stages[0].goal.amount = '-100' }],
    ['阶段 id 不连续', (item) => { item.stages[1].id = 3 }],
    ['资源 id 重复', (item) => { item.resources[1].id = 'energy' }],
    ['升级货币不存在', (item) => { item.upgrades[0].currency = 'missing' }],
    ['价格倍率小于 1', (item) => { item.upgrades[0].costGrowth = 0.5 }],
    ['最大等级非正', (item) => { item.upgrades[0].maxLevel = 0 }],
    ['解锁阶段不存在', (item) => { item.upgrades[0].unlockStage = 9 }],
    ['前置升级不存在', (item) => { item.upgrades[1].requiresUpgrade = 'missing' }],
    ['效果值为负', (item) => { item.upgrades[1].effects[0].value = -1 }],
    ['效果引用资源不存在', (item) => { item.upgrades[3].effects[0].resourceId = 'missing' }],
  ])('拒绝非法配置：%s', (_label, mutate) => {
    expect(validateConfig(brokenConfig(mutate)).length).toBeGreaterThan(0)
  })
})
