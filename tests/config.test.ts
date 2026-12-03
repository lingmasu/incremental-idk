import { describe, expect, it } from 'vitest'
import {
  GAME_CONFIG,
  PHASE_ORDER,
  getParticleDef,
  getParticleGroupDef,
  getPhaseInfo,
  isDecimals,
  isParticleId,
  isPhase,
  type GameConfig,
} from '../src/config'
import { validateConfig } from '../src/config/validate'

function cloneConfig(): GameConfig {
  return JSON.parse(JSON.stringify(GAME_CONFIG)) as GameConfig
}

describe('配置完整性', () => {
  it('正式配置通过校验', () => {
    expect(validateConfig(GAME_CONFIG)).toEqual([])
  })

  it('包含 18 种粒子与 5 个分组，数量为 1/5/4/4/4', () => {
    expect(GAME_CONFIG.particles).toHaveLength(18)
    expect(GAME_CONFIG.particleGroups).toHaveLength(5)
    const counts = GAME_CONFIG.particleGroups.map((group) => group.particleIds.length)
    expect(counts).toEqual([1, 5, 4, 4, 4])

    for (const group of GAME_CONFIG.particleGroups) {
      for (const particleId of group.particleIds) {
        expect(getParticleDef(GAME_CONFIG, particleId)?.group).toBe(group.id)
      }
    }
    expect(getParticleGroupDef(GAME_CONFIG, 'G1')?.name).toContain('暗物质')
  })

  it('粒子价格符合 G1～G5 的占位数值', () => {
    const costOf = (id: string) => getParticleDef(GAME_CONFIG, id)?.unlockCost
    expect(costOf('darkMatter')).toBe('1e11')
    expect(costOf('up')).toBe('2e11')
    expect(costOf('charm')).toBe('4e11')
    expect(costOf('top')).toBe('8e11')
    expect(costOf('gluon')).toBe('1.6e12')
  })

  it('阶段顺序为 0A/0B/0C/0D/complete', () => {
    expect(GAME_CONFIG.phases.map((phase) => phase.phase)).toEqual(PHASE_ORDER)
    expect(getPhaseInfo(GAME_CONFIG, '0D')?.name).toBe('再加热')
    expect(getPhaseInfo(GAME_CONFIG, 'complete')?.label).toBe('完成')
  })

  it('粒子与阶段判定函数', () => {
    expect(isParticleId(GAME_CONFIG, 'photon')).toBe(true)
    expect(isParticleId(GAME_CONFIG, 'not-a-particle')).toBe(false)
    expect(isPhase('0C')).toBe(true)
    expect(isPhase('1A')).toBe(false)
    expect(isDecimals(2)).toBe(true)
    expect(isDecimals(3)).toBe(true)
    expect(isDecimals(4)).toBe(true)
    expect(isDecimals(5)).toBe(false)
  })
})

describe('配置校验拦截非法数据', () => {
  it('拒绝重复粒子 id', () => {
    const config = cloneConfig()
    config.particles[1].id = config.particles[0].id
    expect(validateConfig(config).some((error) => error.includes('重复'))).toBe(true)
  })

  it('拒绝未分配分组的粒子', () => {
    const config = cloneConfig()
    config.particleGroups[0].particleIds = []
    expect(validateConfig(config).some((error) => error.includes('不能为空'))).toBe(true)
  })

  it('拒绝负数价格与非法数值', () => {
    const config = cloneConfig()
    config.phase0.gravityCost = '-5'
    config.phase0.curvatureCostGrowth = 0
    const errors = validateConfig(config)
    expect(errors.some((error) => error.includes('引力价格'))).toBe(true)
    expect(errors.some((error) => error.includes('价格倍率'))).toBe(true)
  })

  it('拒绝强核力前置超过曲率上限', () => {
    const config = cloneConfig()
    config.phase0.strongForceRequiredCurvature = 9
    expect(validateConfig(config).some((error) => error.includes('强核力'))).toBe(true)
  })

  it('拒绝缺失阶段定义', () => {
    const config = cloneConfig()
    config.phases = config.phases.filter((phase) => phase.phase !== '0C')
    expect(validateConfig(config).some((error) => error.includes('缺少阶段定义'))).toBe(true)
  })
})
