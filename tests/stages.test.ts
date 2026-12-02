import { describe, expect, it } from 'vitest'
import { D } from '../src/utils/bigNumber'
import { createTestEngine } from './fixtures'

describe('第0阶段推进', () => {
  it('0A 能量达标后不自动推进，需手动触发膨胀', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '100')
    expect(engine.state.stageId).toBe(0)
    expect(engine.getStageProgress().reached).toBe(true)
    expect(engine.triggerExpansion()).toBe(true)
    expect(engine.state.stageId).toBe(1)
  })

  it('0A 未达目标时保持当前阶段', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '99')
    expect(engine.state.stageId).toBe(0)
    expect(engine.getStageProgress().reached).toBe(false)
  })

  it('0B 宇宙时间达到阈值后进入 0C 待开发', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e12')
    engine.triggerExpansion()
    // 买满 8 级时间压缩：流速 = 0.1 × 10^8 = 1e7 tₚ/秒
    for (let i = 0; i < 8; i++) engine.buyUpgrade('timeCompression')
    // 需要 1.855e7 tₚ，流速 1e7 → 约 1.855 秒
    engine.simulate(3)
    expect(engine.state.stageId).toBe(2)
  })

  it('0B 未达时间阈值时保持阶段 1', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '200')
    engine.triggerExpansion()
    engine.simulate(1)
    expect(engine.state.stageId).toBe(1)
  })

  it('0C 为最终阶段（待开发），不再推进', () => {
    const engine = createTestEngine()
    engine.setStage(2)
    const progress = engine.getStageProgress()
    expect(progress.isFinal).toBe(true)
    expect(progress.nextStage).toBeNull()
  })

  it('进度比例在 0 到 1 之间', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '25')
    expect(engine.getStageProgress().ratio).toBeCloseTo(0.25)
  })

  it('超大资源导致比例溢出时仍饱和为 1', () => {
    const engine = createTestEngine()
    engine.injectResource('energy', '1e400')
    const progress = engine.getStageProgress()
    expect(progress.reached).toBe(true)
    expect(progress.ratio).toBe(1)
  })

  it('自动产能推动 0A 目标', () => {
    const engine = createTestEngine()
    engine.simulate(100)
    expect(engine.state.stageId).toBe(0)
    expect(engine.getStageProgress().reached).toBe(true)
    expect(engine.triggerExpansion()).toBe(true)
    expect(engine.state.stageId).toBe(1)
  })
})
