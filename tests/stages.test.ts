import { describe, expect, it } from 'vitest'
import { PARTICLES } from '../src/config'
import { GameEngine } from '../src/game/engine'
import { computeDarkMatterMultiplier, computeUniverseTime } from '../src/game/production'
import { getStarterLevels, getTotalParticles, isBreakthroughReady } from '../src/game/stages'
import { D } from '../src/utils/bigNumber'
import { makeTestConfig } from './fixtures'

const create = () => new GameEngine(makeTestConfig())

describe('子阶段与大阶段推进', () => {
  it('手动模式仍会在进度到 100% 后转入 0D，只在边界清零并结算剩余帧', () => {
    const engine = create()
    engine.setAdvancementMode('manual')
    engine.setDevPhase('0C')
    engine.injectResource('energy', '1e12')
    engine.injectResource('stringModes', '18')
    engine.simulate(18_001)
    expect(engine.state.phase).toBe('0D')
    expect(computeUniverseTime(engine.state, engine.config).eq('1e-32')).toBe(true)
    expect(engine.state.reheatProgress.eq(1)).toBe(true)
    expect(engine.state.resources.energy.eq('1e11')).toBe(true)
    expect(engine.state.resources.stringModes.eq(18)).toBe(true)
    expect(engine.state.autoCondense).toBe(false)
    engine.simulate(1)
    expect(engine.state.resources.energy.eq('2e11')).toBe(true)
  })

  it('0C 到 0D 转移时关闭自动凝聚，能量充足也不能绕过首次购买的弦模门槛', () => {
    const engine = create()
    engine.setDevPhase('0C')
    engine.setAutoCondense(true)
    engine.state.reheatProgress = D(1)
    engine.simulate(5)
    expect(engine.state.phase).toBe('0D')
    expect(engine.state.resources.stringModes.eq(0)).toBe(true)
    expect(engine.condenseManually(1)).toBe(false)
    engine.setAutoCondense(true)
    expect(engine.state.autoCondense).toBe(false)
    expect(engine.buyParticle('photon')).toBe(false)
    engine.simulate(0.1)
    const energy = engine.state.resources.energy
    expect(engine.getParticleQuote('photon').missingEnergy.eq(0)).toBe(true)
    expect(engine.getParticleQuote('photon').missingStrings.eq(1)).toBe(true)
    expect(engine.buyParticle('photon')).toBe(false)
    expect(engine.state.resources.energy.eq(energy)).toBe(true)
    expect(engine.state.resources.stringModes.eq(0)).toBe(true)
    expect(engine.state.particles.photon.eq(0)).toBe(true)
    expect(engine.state.unlockedParticles.photon).toBe(false)
    expect(engine.state.firstParticle).toBeNull()
  })

  it('首次购买耗尽弦模后，重复购买仍只消耗既定能量', () => {
    const engine = create()
    engine.setDevPhase('0D')
    engine.injectResource('energy', '2.5e12')
    engine.injectResource('stringModes', 1)
    expect(engine.buyParticle('photon')).toBe(true)
    expect(engine.state.resources.energy.eq('2e12')).toBe(true)
    expect(engine.state.resources.stringModes.eq(0)).toBe(true)
    expect(engine.buyParticle('photon')).toBe(true)
    expect(engine.state.resources.energy.eq(0)).toBe(true)
    expect(engine.state.particles.photon.eq(2000)).toBe(true)
  })

  it.each(['auto', 'manual'] as const)('%s 购买全部 18 种，重复购买、库存、首个有效粒子与幂等结算', mode => {
    const engine = create()
    engine.setDevPhase('0D')
    engine.setAdvancementMode(mode)
    engine.injectResource('energy', '1e14')
    engine.injectResource('stringModes', '25')
    expect(engine.breakthrough()).toBe(false)
    expect(engine.buyParticle('charm')).toBe(true)
    expect(engine.state.firstParticle).toBeNull()
    expect(engine.buyParticle('photon')).toBe(true)
    expect(engine.state.firstParticle).toBe('photon')
    const beforeRepeat = engine.state.resources.energy
    expect(engine.buyParticle('photon')).toBe(true)
    expect(beforeRepeat.sub(engine.state.resources.energy).eq('2e12')).toBe(true)
    expect(engine.state.resources.stringModes.eq(23)).toBe(true)
    for (const { id } of PARTICLES.filter(({ id }) => id !== 'charm' && id !== 'photon')) {
      const cost = engine.state.resources.energy
      const strings = engine.state.resources.stringModes
      expect(engine.getParticleQuote(id).energy.eq('5e11')).toBe(true)
      expect(engine.buyParticle(id)).toBe(true)
      expect(engine.state.particles[id].eq(1000)).toBe(true)
      expect(engine.state.unlockedParticles[id]).toBe(true)
      if (engine.state.phase === '0D') {
        expect(cost.sub(engine.state.resources.energy).eq('5e11')).toBe(true)
        expect(strings.sub(engine.state.resources.stringModes).eq(1)).toBe(true)
      }
    }
    if (mode === 'manual') {
      expect(isBreakthroughReady(engine.state, engine.config)).toBe(true)
      expect(engine.state.phase).toBe('0D')
      const energy = engine.state.resources.energy
      engine.simulate(1)
      expect(engine.state.resources.energy.gt(energy)).toBe(true)
      expect(engine.buyParticle('electron')).toBe(true)
      expect(engine.breakthrough()).toBe(true)
    }
    expect(engine.state.phase).toBe('complete')
    expect(engine.state.resources.energy.eq(0)).toBe(true)
    expect(engine.state.resources.stringModes.eq(0)).toBe(true)
    expect(getStarterLevels(engine.state)).toEqual({ photon: 2, electron: 1, up: 1, down: 1 })
    expect(getTotalParticles(engine.state).eq(mode === 'manual' ? 20_000 : 19_000)).toBe(true)
    expect(engine.buyParticle('photon')).toBe(false)
    const duration = engine.state.stats.playTimeSeconds
    engine.simulate(1)
    expect(engine.breakthrough()).toBe(false)
    expect(engine.state.resources.energy.eq('1.02e11')).toBe(true)
    expect(engine.state.stats.playTimeSeconds).toBe(duration)
  })

  it('暗物质按完整批数取整，库存加成上限 20%，0D 采用表列基础产能', () => {
    const engine = create()
    engine.setDevPhase('0D')
    engine.state.particles.darkMatter = D(1999)
    expect(computeDarkMatterMultiplier(engine.state, engine.config).eq('1.02')).toBe(true)
    engine.state.particles.darkMatter = D('1e400')
    expect(computeDarkMatterMultiplier(engine.state, engine.config).eq('1.2')).toBe(true)
    expect(engine.getEnergyRate().eq('1e11')).toBe(true)
  })

  it('开发者跳转拒绝未知阶段及伪造完成态', () => {
    const engine = create()
    expect(engine.setDevPhase('missing' as never)).toBe(false)
    expect(engine.setDevPhase('complete')).toBe(false)
    expect(engine.state.phase).toBe('0A')
    expect(engine.setDevPhase('0D')).toBe(true)
    expect(engine.state.reheatProgress.eq(1)).toBe(true)
  })
})
