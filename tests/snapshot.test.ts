import { describe, expect, it } from 'vitest'
import { GameEngine } from '../src/game/engine'
import { buildSnapshot } from '../src/game/snapshot'
import { D } from '../src/utils/bigNumber'
import { makeTestConfig } from './fixtures'

describe('界面快照', () => {
  it('格式化资源、阶段与升级，并标记临时数值', () => {
    const engine = new GameEngine(makeTestConfig())
    engine.injectResource('energy', '1234')

    const snapshot = buildSnapshot(engine, { dev: false })

    const energy = snapshot.resources.find((resource) => resource.id === 'energy')
    expect(energy?.amount).toBe('1,234')
    expect(energy?.perSecond).toBe('0')

    expect(snapshot.stage.index).toBe(1)
    expect(snapshot.stage.name).toBe('阶段零')
    expect(snapshot.stage.progress).toBe(0)
    expect(snapshot.click.gain).toBe('1')
    expect(snapshot.meta.temporaryBalance).toBe(true)
    expect(snapshot.dev).toBe(false)

    const click = snapshot.upgrades.find((upgrade) => upgrade.id === 'click')
    expect(click?.cost).toBe('10')
    expect(click?.currencyName).toBe('能量')
    expect(click?.canBuy).toBe(true)
    expect(click?.level).toBe(0)
  })

  it('未解锁的升级标记为锁定且不可购买', () => {
    const engine = new GameEngine(makeTestConfig())
    const snapshot = buildSnapshot(engine, { dev: true })

    const late = snapshot.upgrades.find((upgrade) => upgrade.id === 'lateBoost')
    expect(late?.unlocked).toBe(false)
    expect(late?.canBuy).toBe(false)
    expect(snapshot.dev).toBe(true)
  })

  it('快照反映最新状态', () => {
    const engine = new GameEngine(makeTestConfig())
    engine.injectResource('energy', '10')
    engine.buyUpgrade('click')
    engine.simulate(2)

    const snapshot = buildSnapshot(engine, { dev: false })
    const click = snapshot.upgrades.find((upgrade) => upgrade.id === 'click')
    expect(click?.level).toBe(1)
    expect(snapshot.meta.playTime).toBe('2 秒')
  })

  it('超大资源下可视化强度饱和为 1 而不是归零', () => {
    const engine = new GameEngine(makeTestConfig())
    engine.state.resources['energy'] = D('1e1e400')
    engine.state.resources['particles'] = D('1e1e400')

    const snapshot = buildSnapshot(engine, { dev: false })
    expect(snapshot.visual.energyIntensity).toBe(1)
    expect(snapshot.visual.particleCount).toBe(48)
  })
})
