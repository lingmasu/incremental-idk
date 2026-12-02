import { describe, expect, it } from 'vitest'
import { GameEngine } from '../src/game/engine'
import { buildSnapshot } from '../src/game/snapshot'
import { D } from '../src/utils/bigNumber'
import { makeTestConfig } from './fixtures'

describe('界面快照', () => {
  it('格式化资源、阶段与升级，并标记占位数值', () => {
    const engine = new GameEngine(makeTestConfig())
    engine.injectResource('energy', '1234')

    const snapshot = buildSnapshot(engine, { dev: false })

    const energy = snapshot.resources.find((resource) => resource.id === 'energy')
    expect(energy?.amount).toBe('1,234')
    expect(energy?.perSecond).toBe('1')

    expect(snapshot.stage.index).toBe(1)
    expect(snapshot.stage.name).toBe('奇点／普朗克时期')
    expect(snapshot.meta.temporaryBalance).toBe(true)
    expect(snapshot.dev).toBe(false)

    const gravity = snapshot.upgrades.find((upgrade) => upgrade.id === 'gravity')
    expect(gravity?.cost).toBe('10')
    expect(gravity?.currencyName).toBe('能量')
    expect(gravity?.canBuy).toBe(true)
    expect(gravity?.level).toBe(0)
  })

  it('未解锁的升级标记为锁定且不可购买', () => {
    const engine = new GameEngine(makeTestConfig())
    const snapshot = buildSnapshot(engine, { dev: true })

    const tc = snapshot.upgrades.find((upgrade) => upgrade.id === 'timeCompression')
    expect(tc?.unlocked).toBe(false)
    expect(tc?.canBuy).toBe(false)
    expect(snapshot.dev).toBe(true)
  })

  it('时空曲率在引力解锁前标记前置需求', () => {
    const engine = new GameEngine(makeTestConfig())
    engine.injectResource('energy', '1000')
    const before = buildSnapshot(engine, { dev: false })
    const curvature = before.upgrades.find((upgrade) => upgrade.id === 'spacetimeCurvature')
    expect(curvature?.unlocked).toBe(false)
    expect(curvature?.canBuy).toBe(false)
    expect(curvature?.requiresUpgradeName).toBe('引力解锁')

    engine.buyUpgrade('gravity')
    const after = buildSnapshot(engine, { dev: false })
    const unlocked = after.upgrades.find((upgrade) => upgrade.id === 'spacetimeCurvature')
    expect(unlocked?.unlocked).toBe(true)
    expect(unlocked?.canBuy).toBe(true)
  })

  it('快照反映最新状态', () => {
    const engine = new GameEngine(makeTestConfig())
    engine.injectResource('energy', '100')
    engine.buyUpgrade('gravity')
    engine.simulate(2)

    const snapshot = buildSnapshot(engine, { dev: false })
    const gravity = snapshot.upgrades.find((upgrade) => upgrade.id === 'gravity')
    expect(gravity?.level).toBe(1)
    expect(snapshot.meta.playTime).toBe('2 秒')
  })

  it('宇宙信息面板包含时间和流速', () => {
    const engine = new GameEngine(makeTestConfig())
    engine.injectResource('energy', '200')
    engine.triggerExpansion()
    engine.simulate(5)

    const snapshot = buildSnapshot(engine, { dev: false })
    expect(snapshot.universe.expansionTriggered).toBe(true)
    expect(snapshot.universe.timeDisplay).not.toBe('0 秒（奇点前）')
    expect(snapshot.universe.timeFlowDisplay).toContain('tₚ/秒')
  })

  it('0B 进度条展示宇宙时间进度而非资源目标', () => {
    const engine = new GameEngine(makeTestConfig())
    engine.injectResource('energy', '200')
    engine.triggerExpansion()
    engine.simulate(5)

    const snapshot = buildSnapshot(engine, { dev: false })
    expect(snapshot.stage.currentAmount).toContain('tₚ')
    expect(snapshot.stage.goalAmount).toContain('tₚ')
    expect(snapshot.stage.progress).toBeGreaterThan(0)
    expect(snapshot.stage.progress).toBeLessThan(1)
  })

  it('超大资源下可视化强度饱和为 1 而不是归零', () => {
    const engine = new GameEngine(makeTestConfig())
    engine.state.resources['energy'] = D('1e1e400')
    engine.state.resources['stringModes'] = D('1e1e400')

    const snapshot = buildSnapshot(engine, { dev: false })
    expect(snapshot.visual.energyIntensity).toBe(1)
    expect(snapshot.visual.particleCount).toBe(48)
  })
})
