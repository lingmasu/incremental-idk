import { describe, expect, it } from 'vitest'
import { directShot, stageTransitions, stillDirection } from '../src/components/universeTimeline'

describe('阶段演出的镜头时间线', () => {
  const shots = Object.values(stageTransitions)

  it.each(shots)('$label 的起点和终点与常驻镜头连续', shot => {
    expect(directShot(shot, 0).mix).toBe(0)
    expect(directShot(shot, 1).mix).toBe(1)
    for (const progress of [0, 0.001, 0.999, 1]) {
      const view = directShot(shot, progress)
      expect(view.scale).toBeCloseTo(stillDirection.scale, 3)
      expect(view.tilt).toBeCloseTo(stillDirection.tilt, 3)
      expect(view.offset).toBeCloseTo(stillDirection.offset, 2)
      expect(view.cue).toBeCloseTo(stillDirection.cue, 3)
    }
  })

  it('各镜头有独立构图，过场混合和强度有界', () => {
    const middleFrames = shots.map(shot => directShot(shot, 0.5))
    expect(new Set(middleFrames.map(frame => JSON.stringify(frame))).size).toBe(shots.length)
    for (const shot of shots) {
      for (let step = 0; step <= 100; step++) {
        const frame = directShot(shot, step / 100)
        expect(frame.mix).toBeGreaterThanOrEqual(0)
        expect(frame.mix).toBeLessThanOrEqual(1)
        expect(frame.cue).toBeGreaterThanOrEqual(0)
        expect(frame.cue).toBeLessThanOrEqual(1)
        expect(frame.scale).toBeGreaterThan(0.75)
        expect(frame.scale).toBeLessThan(1.5)
      }
    }
  })
})
