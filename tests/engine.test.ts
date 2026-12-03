import { describe, expect, it } from 'vitest'
import { GAME_CONFIG } from '../src/config'
import { D } from '../src/utils/bigNumber'
import { createTestEngine } from './fixtures'

describe('初始状态与自动产能', () => {
  it('从 0A 开始，资源与粒子均为零，设置为默认值', () => {
    const engine = createTestEngine()
    expect(engine.state.phase).toBe('0A')
    expect(engine.state.energy.eq(0)).toBe(true)
    expect(engine.state.stringModes).toBe(0)
    expect(engine.state.gravityUnlocked).toBe(false)
    expect(engine.state.compressionLevel).toBe(0)
    expect(engine.state.inflationLevel).toBe(0)
    expect(engine.state.reheatProgress.eq(0)).toBe(true)
    expect(engine.state.settings).toEqual({ autoSave: true, decimals: 2 })
    for (const particle of GAME_CONFIG.particles) {
      expect(engine.state.particles[particle.id].eq(0)).toBe(true)
      expect(engine.state.unlockedParticles[particle.id]).toBe(false)
    }
  })

  it('开局自动产生 1 Eₚ/秒', () => {
    const engine = createTestEngine()
    expect(engine.getTimeFlow().eq(0.1)).toBe(true)
    expect(engine.getEnergyProduction().eq(1)).toBe(true)
    engine.simulate(10)
    expect(engine.state.energy.toNumber()).toBeCloseTo(10, 5)
  })

  it('宇宙时间按时间流速累积，升级后流速提高', () => {
    const engine = createTestEngine()
    const start = engine.getUniverseTimeSeconds()
    engine.simulate(10)
    const baseDelta = engine.getUniverseTimeSeconds().sub(start)
    expect(baseDelta.gt(0)).toBe(true)

    engine.injectResource('energy', 55)
    engine.buyUpgrade('gravity')
    engine.startExpansion()
    engine.injectResource('energy', 50)
    engine.buyUpgrade('curvature')

    const beforeFast = engine.getUniverseTimeSeconds()
    engine.simulate(10)
    const fastDelta = engine.getUniverseTimeSeconds().sub(beforeFast)
    expect(fastDelta.div(baseDelta).toNumber()).toBeCloseTo(10, 3)
  })
})

describe('0A：引力与宇宙膨胀', () => {
  it('未购买引力时不能触发宇宙膨胀', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', 100)
    expect(engine.canStartExpansion()).toBe(false)
    expect(engine.startExpansion()).toBe(false)
    expect(engine.state.phase).toBe('0A')
  })

  it('购买引力后消耗 5 Eₚ 并解锁', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', 5)
    expect(engine.canBuyGravity()).toBe(true)
    expect(engine.buyUpgrade('gravity')).toBe(true)
    expect(engine.state.gravityUnlocked).toBe(true)
    expect(engine.state.energy.eq(0)).toBe(true)
    expect(engine.buyUpgrade('gravity')).toBe(false)
  })

  it('能量达到 50 Eₚ 后手动触发膨胀并进入 0B', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', 55)
    engine.buyUpgrade('gravity')
    expect(engine.state.energy.eq(50)).toBe(true)
    expect(engine.canStartExpansion()).toBe(true)
    expect(engine.startExpansion()).toBe(true)
    expect(engine.state.phase).toBe('0B')
    expect(engine.state.energy.eq(0)).toBe(true)
  })
})

describe('0B：时空曲率', () => {
  function enter0B() {
    const engine = createTestEngine()
    engine.injectResource('energy', 55)
    engine.buyUpgrade('gravity')
    engine.startExpansion()
    return engine
  }

  it('第一级价格为 50 Eₚ，每级 ×6，每级使时间流速 ×10', () => {
    const engine = enter0B()
    engine.injectResource('energy', 50)
    expect(engine.getUpgradeCost('curvature')?.eq(50)).toBe(true)
    expect(engine.buyUpgrade('curvature')).toBe(true)
    expect(engine.state.compressionLevel).toBe(1)
    expect(engine.getUpgradeCost('curvature')?.eq(300)).toBe(true)
    expect(engine.getTimeFlow().eq(1)).toBe(true)
    expect(engine.getEnergyProduction().eq(10)).toBe(true)

    engine.injectResource('energy', 300)
    expect(engine.buyUpgrade('curvature')).toBe(true)
    expect(engine.getUpgradeCost('curvature')?.eq(1800)).toBe(true)
    expect(engine.getTimeFlow().eq(10)).toBe(true)
  })

  it('时空曲率满 8 级且能量足够后才能购买强核力', () => {
    const engine = enter0B()
    engine.state.compressionLevel = 7
    engine.injectResource('energy', '1e9')
    expect(engine.canBuyStrongForce()).toBe(false)

    engine.state.compressionLevel = 8
    expect(engine.canBuyStrongForce()).toBe(true)
    expect(engine.buyUpgrade('strongForce')).toBe(true)
    expect(engine.state.phase).toBe('0C')
    expect(engine.state.reheatProgress.eq(0)).toBe(true)
    expect(engine.state.energy.eq(0)).toBe(true)
  })
})

describe('0C：空间暴胀与再加热进度', () => {
  it('未购买空间暴胀时进度极慢，购买后时间流速 ×10³', () => {
    const engine = createTestEngine()
    engine.setPhase('0C')
    expect(engine.getTimeFlow().eq(1e7)).toBe(true)
    expect(engine.getEnergyProduction().eq(1e8)).toBe(true)

    engine.simulate(60)
    expect(engine.getReheatProgress()).toBeGreaterThan(0)
    expect(engine.getReheatProgress()).toBeLessThan(0.01)

    engine.injectResource('energy', '1e10')
    expect(engine.buyUpgrade('inflation')).toBe(true)
    expect(engine.state.inflationLevel).toBe(1)
    expect(engine.getTimeFlow().eq(1e10)).toBe(true)
    expect(engine.getEnergyProduction().eq(1e11)).toBe(true)
  })

  it('购买空间暴胀后约 18 秒完成再加热并进入 0D', () => {
    const engine = createTestEngine()
    engine.setPhase('0C')
    engine.injectResource('energy', '1e10')
    engine.buyUpgrade('inflation')
    engine.simulate(20)

    expect(engine.state.phase).toBe('0D')
    expect(engine.state.reheatProgress.eq(1)).toBe(true)
  })

  it('宇宙尺度只在 0C 内按 S 形增长，0D 固定 10²⁶', () => {
    const engine = createTestEngine()
    engine.setPhase('0C')
    engine.state.inflationLevel = 1
    engine.state.reheatProgress = D(0.5)
    const logScale = engine.getCosmicScale().log10().toNumber()
    expect(logScale).toBeCloseTo(13, 6)

    engine.setPhase('0D')
    expect(engine.getCosmicScale().eq('1e26')).toBe(true)
  })
})

describe('弦模', () => {
  it('强核力后开放，手动凝聚每次 1 个，累计上限 18 个', () => {
    const engine = createTestEngine()
    engine.setPhase('0C')
    engine.injectResource('energy', '1e14')

    for (let i = 0; i < 18; i += 1) {
      expect(engine.condenseStringMode()).toBe(true)
    }
    expect(engine.state.stringModes).toBe(18)
    expect(engine.getStringModesRemaining()).toBe(0)
    expect(engine.condenseStringMode()).toBe(false)
    expect(engine.injectResource('stringModes', 1)).toBe(false)
  })

  it('已消耗的弦模不会腾出新的获取额度', () => {
    const engine = createTestEngine()
    engine.setPhase('0C')
    engine.injectResource('energy', '1e14')
    for (let i = 0; i < 18; i += 1) engine.condenseStringMode()

    engine.setPhase('0D')
    engine.injectResource('energy', '1e11')
    expect(engine.unlockParticle('darkMatter')).toBe(true)
    expect(engine.state.stringModes).toBe(17)
    expect(engine.getStringModesRemaining()).toBe(0)
    expect(engine.condenseStringMode()).toBe(false)
  })

  it('弦模价格随累计获取数量增长', () => {
    const engine = createTestEngine()
    engine.setPhase('0C')
    engine.injectResource('energy', '1e14')

    expect(engine.getStringModeCost().div('1e11').toNumber()).toBeCloseTo(1, 10)
    expect(engine.condenseStringMode()).toBe(true)
    expect(engine.getStringModeCost().div('1e11').toNumber()).toBeCloseTo(1.15, 10)
    expect(engine.condenseStringMode()).toBe(true)
    expect(engine.getStringModeCost().div('1e11').toNumber()).toBeCloseTo(1.3225, 10)
  })

  it('没有强核力时不能凝聚弦模', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e12')
    expect(engine.canCondenseStringMode()).toBe(false)
    expect(engine.condenseStringMode()).toBe(false)
  })
})

describe('0D：粒子分组解锁与自动产生', () => {
  function enter0D() {
    const engine = createTestEngine()
    engine.setPhase('0D')
    return engine
  }

  it('按 G1 → G5 组序解锁，未到当前组时不可购买', () => {
    const engine = enter0D()
    engine.injectResource('energy', '1e13')
    engine.injectResource('stringModes', 18)

    expect(engine.getParticleUnlockState('up').reason).toBe('not-current-group')
    expect(engine.unlockParticle('up')).toBe(false)

    expect(engine.unlockParticle('darkMatter')).toBe(true)
    expect(engine.state.particles.darkMatter.eq(0)).toBe(true)
    expect(engine.getCurrentGroup()?.id).toBe('G2')
    expect(engine.getParticleUnlockState('up').canUnlock).toBe(true)
  })

  it('解锁消耗粒子价格与 1 弦模，但不直接增加库存', () => {
    const engine = enter0D()
    engine.injectResource('energy', '1e12')
    engine.injectResource('stringModes', 2)

    expect(engine.unlockParticle('darkMatter')).toBe(true)
    expect(engine.state.energy.eq('9e11')).toBe(true)
    expect(engine.state.stringModes).toBe(1)
    expect(engine.state.particles.darkMatter.eq(0)).toBe(true)
    expect(engine.state.unlockedParticles.darkMatter).toBe(true)
  })

  it('弦模不足或能量不足时不能解锁', () => {
    const engine = enter0D()
    engine.injectResource('energy', '1e12')
    expect(engine.getParticleUnlockState('darkMatter').reason).toBe('no-string-mode')
    expect(engine.unlockParticle('darkMatter')).toBe(false)

    engine.injectResource('stringModes', 1)
    engine.state.energy = engine.state.energy.mul(0)
    expect(engine.getParticleUnlockState('darkMatter').reason).toBe('not-enough-energy')
    expect(engine.unlockParticle('darkMatter')).toBe(false)
  })

  it('已解锁粒子自动产生，速率 = 能量产量 ÷ 2×10¹² × 1,000', () => {
    const engine = enter0D()
    engine.injectResource('energy', '1e11')
    engine.injectResource('stringModes', 1)
    engine.unlockParticle('darkMatter')

    expect(engine.getParticleAutoProductionRate().eq(50)).toBe(true)
    engine.simulate(20)
    expect(engine.state.particles.darkMatter.toNumber()).toBeGreaterThan(1000)
    expect(engine.state.phase).toBe('0D')
  })

  it('18 种粒子均达到 1 批后自动完成，能量清零', () => {
    const engine = enter0D()
    engine.injectResource('energy', '2e13')
    engine.injectResource('stringModes', 18)

    for (const group of GAME_CONFIG.particleGroups) {
      for (const particleId of group.particleIds) {
        expect(engine.unlockParticle(particleId), particleId).toBe(true)
      }
    }

    engine.simulate(20)
    expect(engine.state.phase).toBe('complete')
    expect(engine.state.energy.eq(0)).toBe(true)
    expect(engine.state.stats.phase0CompletedAtSeconds).not.toBeNull()
    for (const particle of GAME_CONFIG.particles) {
      expect(engine.state.particles[particle.id].gte(1000)).toBe(true)
    }
    expect(engine.getEnergyProduction().eq(0)).toBe(true)
  })

  it('暗物质每个提供 +0.002% 能量产量，最多 +20%', () => {
    const engine = enter0D()
    engine.state.particles.darkMatter = engine.state.particles.darkMatter.add(10000)
    expect(engine.getDarkMatterMultiplier().toNumber()).toBeCloseTo(1.2, 10)

    engine.state.particles.darkMatter = engine.state.particles.darkMatter.add(10000)
    expect(engine.getDarkMatterMultiplier().toNumber()).toBeCloseTo(1.2, 10)
  })

  it('0D 前保留导入的暗物质库存，但不提前结算加成', () => {
    const engine = createTestEngine()
    engine.state.particles.darkMatter = engine.state.particles.darkMatter.add(10000)
    expect(engine.getDarkMatterMultiplier().eq(1)).toBe(true)
    expect(engine.getEnergyProduction().eq(1)).toBe(true)
  })
})

describe('重置', () => {
  it('reset 回到 0A 初始状态', () => {
    const engine = createTestEngine()
    engine.setPhase('0D')
    engine.injectResource('energy', '1e12')
    engine.reset()
    expect(engine.state.phase).toBe('0A')
    expect(engine.state.energy.eq(0)).toBe(true)
    expect(engine.state.stringModes).toBe(0)
    expect(engine.state.gravityUnlocked).toBe(false)
    expect(engine.state.settings).toEqual({ autoSave: true, decimals: 2 })
  })
})
