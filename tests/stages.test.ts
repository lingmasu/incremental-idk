import { describe, expect, it } from 'vitest'
import { PARTICLES, PARTICLE_GROUPS } from '../src/config'
import { GameEngine } from '../src/game/engine'
import { computeDarkMatterMultiplier, computeParticleTier, computeUniverseTime } from '../src/game/production'
import { getCurrentParticleGroup, getStarterLevels, getTotalParticles } from '../src/game/stages'
import { D } from '../src/utils/bigNumber'
import { makeTestConfig } from './fixtures'

const create = () => new GameEngine(makeTestConfig())

describe('再加热阶段', () => {
  it('在 0C 边界清零并结算剩余帧，进入 0D 后只开放手动凝聚', () => {
    const engine = create()
    engine.setDevPhase('0C')
    engine.setAutoCondense(true)
    engine.state.reheatProgress = D(1)
    engine.simulate(1)
    expect(engine.state.phase).toBe('0D')
    expect(computeUniverseTime(engine.state, engine.config).eq('1e-32')).toBe(true)
    expect(engine.state.reheatProgress.eq(1)).toBe(true)
    expect(engine.state.resources.energy.eq('1e11')).toBe(true)
    expect(engine.state.resources.stringModes.eq(0)).toBe(true)
    engine.setAutoCondense(true)
    expect(engine.state.autoCondense).toBe(false)
    expect(engine.condenseManually(10)).toBe(true)
    expect(engine.state.resources.energy.eq('99999999900')).toBe(true)
    expect(engine.state.resources.stringModes.eq(10)).toBe(true)
  })

  it('组序和双资源门槛失败均不扣费，成功后固定首批且禁止重复解锁', () => {
    const engine = create()
    engine.setDevPhase('0D')
    engine.simulate(1)
    expect(engine.condenseManually(1)).toBe(true)
    const energy = engine.state.resources.energy
    expect(engine.unlockParticle('darkMatter')).toBe(false)
    expect(engine.state.resources.energy.eq(energy)).toBe(true)
    expect(engine.state.resources.stringModes.eq(1)).toBe(true)
    engine.simulate(20)
    expect(engine.unlockParticle('photon')).toBe(false)
    expect(engine.unlockParticle('unknown' as never)).toBe(false)
    expect(engine.unlockParticle('darkMatter')).toBe(true)
    expect(engine.state.particles.darkMatter.eq(1000)).toBe(true)
    const charged = engine.state.resources.energy
    expect(engine.unlockParticle('darkMatter')).toBe(false)
    expect(engine.unlockParticle('photon')).toBe(false)
    expect(engine.state.resources.energy.eq(charged)).toBe(true)
    expect(engine.state.resources.stringModes.eq(0)).toBe(true)
  })

  it('严格按组顺序，允许每组倒序解锁，达标即一次结算', () => {
    const engine = create()
    engine.setDevPhase('0D')
    engine.injectResource('energy', '1e14')
    engine.condenseManually(10)
    engine.condenseManually(10)
    for (const [index, group] of PARTICLE_GROUPS.entries()) {
      expect(getCurrentParticleGroup(engine.state)?.id).toBe(group.id)
      const later = PARTICLE_GROUPS[index + 1]?.particles[0]
      if (later) expect(engine.unlockParticle(later)).toBe(false)
      for (const id of [...group.particles].reverse()) {
        const energy = engine.state.resources.energy
        const strings = engine.state.resources.stringModes
        expect(engine.unlockParticle(id)).toBe(true)
        expect(engine.state.particles[id].eq(1000)).toBe(true)
        if (engine.state.phase === '0D') {
          expect(energy.sub(engine.state.resources.energy).eq(group.price)).toBe(true)
          expect(strings.sub(engine.state.resources.stringModes).eq(1)).toBe(true)
        }
      }
    }
    expect(engine.state.phase).toBe('complete')
    expect(engine.state.resources.energy.eq(0)).toBe(true)
    expect(engine.state.resources.stringModes.eq(0)).toBe(true)
    expect(getStarterLevels(engine.state)).toEqual({ photon: 1, electron: 1, up: 1, down: 1 })
    expect(getTotalParticles(engine.state).eq(PARTICLES.length * 1000)).toBe(true)
    engine.simulate(1)
    expect(engine.completeReheat()).toBe(false)
    expect(engine.state.resources.energy.eq('1.02e11')).toBe(true)
    expect(engine.state.particles.darkMatter.eq(1000)).toBe(true)
  })

  it('产量从下一帧开始，在线与离线跨暗物质档位一致，无自动解锁或额外扣费', () => {
    const online = create()
    online.setDevPhase('0D')
    online.simulate(3)
    online.condenseManually(1)
    online.unlockParticle('darkMatter')
    const offline = create()
    offline.loadState({ ...online.state, resources: { ...online.state.resources }, particles: { ...online.state.particles } })
    online.simulate(210)
    const result = offline.settleOffline(210)!
    expect(result.particlesGained.eq(10500)).toBe(true)
    expect(result.energyGained.eq('2.1e13')).toBe(true)
    expect(online.state.resources.energy.eq(offline.state.resources.energy)).toBe(true)
    expect(online.state.resources.stringModes.eq(0)).toBe(true)
    expect(online.state.particles.darkMatter.eq(offline.state.particles.darkMatter)).toBe(true)
    expect(online.state.particles.photon.eq(0)).toBe(true)
    expect(offline.state.phase).toBe('0D')
    expect(computeDarkMatterMultiplier(online.state, online.config).eq('1.2')).toBe(true)
    expect(online.getEnergyRate().eq('1e11')).toBe(true)
    expect(computeParticleTier(online.state, online.config, 'darkMatter')).toBe(10)
    online.state.unlockedParticles.charm = true
    online.state.particles.charm = D(5999)
    expect(computeParticleTier(online.state, online.config, 'charm')).toBe(5)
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
