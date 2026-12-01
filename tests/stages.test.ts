import { describe, expect, it } from 'vitest'
import { createTestEngine } from './fixtures'

describe('阶段推进', () => {
  it('达成目标后自动推进并解锁新升级', () => {
    const engine = createTestEngine()
    expect(engine.isUpgradeUnlocked('lateBoost')).toBe(false)

    engine.injectResource('particles', '100')

    expect(engine.state.stageId).toBe(1)
    expect(engine.isUpgradeUnlocked('lateBoost')).toBe(true)
    expect(engine.getStageProgress().stage.id).toBe(1)
    expect(engine.getStageProgress().reached).toBe(false)
  })

  it('未达目标时保持当前阶段', () => {
    const engine = createTestEngine()
    engine.injectResource('particles', '99')
    expect(engine.state.stageId).toBe(0)
    expect(engine.getStageProgress().reached).toBe(false)
  })

  it('最终阶段达成后不再推进', () => {
    const engine = createTestEngine()
    engine.injectResource('particles', '10000')

    expect(engine.state.stageId).toBe(1)
    const progress = engine.getStageProgress()
    expect(progress.reached).toBe(true)
    expect(progress.isFinal).toBe(true)
    expect(progress.nextStage).toBeNull()
  })

  it('进度比例在 0 到 1 之间', () => {
    const engine = createTestEngine()
    engine.injectResource('particles', '25')
    expect(engine.getStageProgress().ratio).toBeCloseTo(0.25)
  })

  it('超大资源导致比例溢出时仍饱和为 1', () => {
    const engine = createTestEngine()
    engine.injectResource('particles', '1e400')

    const progress = engine.getStageProgress()
    expect(progress.reached).toBe(true)
    expect(progress.ratio).toBe(1)
  })

  it('生产推动阶段目标', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '100')
    expect(engine.buyUpgrade('emitter')).toBe(true)

    engine.simulate(100)
    expect(engine.state.stageId).toBe(1)
  })
})
