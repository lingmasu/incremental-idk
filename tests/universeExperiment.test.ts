import { describe, expect, it } from 'vitest'
import { experimentEnvelope, prototypeFor } from '../src/components/universeExperiment'
import { stageTransitions } from '../src/components/universeTimeline'

describe('实验过场', () => {
  it('仅将再加热和最终落幕映射到 B 原型', () => {
    expect(Object.values(stageTransitions).map(prototypeFor)).toEqual([null, null, 'thermal', 'finale'])
  })

  it('再加热光场在原镜头时间线内淡入和交回', () => {
    expect(experimentEnvelope('thermal', 0, 0, false).field).toBe(0)
    expect(experimentEnvelope('thermal', 0.55, 0, false)).toEqual({ field: 1, title: 0, quiet: 0 })
    expect(experimentEnvelope('thermal', 1, 0, false).field).toBe(0)
  })

  it('最终过场先归于平静，再展示并淡出章节标题', () => {
    expect(experimentEnvelope('finale', 0.8, 0, false).quiet).toBeGreaterThan(0)
    expect(experimentEnvelope('finale', 1, 0, false)).toEqual({ field: 1, title: 0, quiet: 1 })
    expect(experimentEnvelope('finale', 1, 0.3, false)).toEqual({ field: 1, title: 1, quiet: 1 })
    expect(experimentEnvelope('finale', 1, 1, false)).toEqual({ field: 0, title: 0, quiet: 1 })
  })

  it('减少动态效果时章节为静止画面', () => {
    for (const chapter of [0.02, 0.5, 0.95]) {
      expect(experimentEnvelope('finale', 1, chapter, true)).toEqual({ field: 1, title: 1, quiet: 1 })
    }
  })
})
