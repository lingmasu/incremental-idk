import { describe, expect, it } from 'vitest'
import { GAME_CONFIG, PARTICLES, PHASES, type GameConfig } from '../src/config'
import { validateConfig } from '../src/config/validate'
import { GameEngine } from '../src/game/engine'
import { makeTestConfig } from './fixtures'

describe('配置校验', () => {
  it('正式配置合法、有完整阶段、18 种不同粒子及占位数值标记', () => {
    expect(validateConfig(GAME_CONFIG)).toEqual([])
    expect(GAME_CONFIG.stages.map(stage => stage.id)).toEqual(PHASES)
    expect(new Set(PARTICLES.map(({ id }) => id)).size).toBe(18)
    expect(GAME_CONFIG.meta.temporaryBalance).toBe(true)
  })

  it.each<[string, (config: GameConfig) => void]>([
    ['阶段缺失', config => { config.stages.pop() }],
    ['阶段顺序', config => { config.stages.reverse() }],
    ['资源重复', config => { config.resources.push(config.resources[0]) }],
    ['升级重复', config => { config.upgrades.push(config.upgrades[0]) }],
    ['非法价格', config => { config.upgrades[0].baseCost = 'abc' }],
    ['价格后缀', config => { config.upgrades[0].baseCost = '12px' }],
    ['非法倍率', config => { config.upgrades[0].costGrowth = 0.9 }],
    ['非法最大等级', config => { config.upgrades[0].maxLevel = 0 }],
    ['不存在的阶段', config => { config.upgrades[0].phase = 'missing' as never }],
    ['不存在的前置', config => { config.upgrades[0].requires = { id: 'missing' as never, level: 1 } }],
    ['前置等级不可达', config => { config.upgrades[1].requires!.level = 99 }],
    ['前置循环', config => { config.upgrades[0].requires = { id: 'gravity', level: 1 } }],
    ['非法弦模消耗', config => { config.upgrades[0].stringsPerLevel = -1 }],
    ['非法生产参数', config => { config.balance.energyPerPlanckTime = '10px' }],
    ['非法衰减比例', config => { config.balance.stringRetentionPerSecond = '1.1' }],
    ['非法粒子批量', config => { config.balance.particleBatch = 0.25 }],
  ])('拒绝 %s', (_, mutate) => {
    const config = makeTestConfig()
    mutate(config)
    expect(validateConfig(config)).not.toHaveLength(0)
    expect(() => new GameEngine(config)).toThrow('游戏配置无效')
  })
})
