import { afterEach, describe, expect, it, vi } from 'vitest'
import { createExpansionPlayback, EXPANSION_LOAD_TIMEOUT_MS } from '../src/components/expansion/expansionPlayback'
import { createExpansionRenderer } from '../src/components/expansion/expansionRenderer'

vi.mock('../src/components/expansion/expansionRenderer', () => ({ createExpansionRenderer: vi.fn() }))

function setup() {
  vi.useFakeTimers()
  const win = Object.assign(new EventTarget(), {
    setTimeout,
    clearTimeout,
    requestAnimationFrame: vi.fn(),
    cancelAnimationFrame: vi.fn(),
  })
  const doc = Object.assign(new EventTarget(), { hidden: false })
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  const canvas = new EventTarget() as HTMLCanvasElement
  const render = { resize: vi.fn(), render: vi.fn(), dispose: vi.fn() }
  const options = {
    budget: { dpr: 1, pixels: 1_000_000 },
    reducedMotion: vi.fn(() => false),
    onStart: vi.fn(),
    onFrame: vi.fn(),
    onReveal: vi.fn(),
    onComplete: vi.fn(),
    onUnavailable: vi.fn(),
  }
  const playback = createExpansionPlayback(canvas, options)
  let next: FrameRequestCallback | undefined
  win.requestAnimationFrame.mockImplementation((callback: FrameRequestCallback) => {
    next = callback
    return 1
  })
  win.cancelAnimationFrame.mockImplementation(() => { next = undefined })
  vi.mocked(createExpansionRenderer).mockReturnValue(render)
  return {
    canvas, win, doc, render, playback, options,
    frame(now: number) {
      const callback = next
      next = undefined
      if (!callback) throw new Error('No scheduled frame')
      callback(now)
    },
  }
}

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('正式膨胀演出生命周期', () => {
  it('真实时间 9 秒结束一次，收束前准备下一阶段画面，再次挂载从头播放', async () => {
    const run = setup()
    await run.playback.start()
    await run.playback.start()
    run.frame(0)
    run.frame(8550)
    expect(run.options.onStart).toHaveBeenCalledTimes(1)
    expect(run.options.onReveal).toHaveBeenCalledTimes(1)
    expect(run.options.onComplete).not.toHaveBeenCalled()
    run.frame(9000)
    expect(run.render.render).toHaveBeenLastCalledWith(9, 0.45, false)
    expect(run.options.onComplete).toHaveBeenCalledTimes(1)
    expect(run.render.dispose).toHaveBeenCalledTimes(1)
    run.canvas.dispatchEvent(new Event('webglcontextlost'))
    run.win.dispatchEvent(new Event('resize'))
    expect(run.options.onUnavailable).not.toHaveBeenCalled()
    expect(run.render.resize).toHaveBeenCalledTimes(1)
    const replay = createExpansionPlayback(run.canvas, run.options)
    await replay.start()
    run.frame(10000)
    expect(run.render.render).toHaveBeenLastCalledWith(0, 0, false)
    replay.stop()
  })

  it('隐藏期间暂停，恢复后读取实时减少动态偏好，跳过取消帧并释放资源', async () => {
    const run = setup()
    await run.playback.start()
    run.frame(0)
    run.frame(4000)
    run.doc.hidden = true
    run.doc.dispatchEvent(new Event('visibilitychange'))
    expect(run.win.cancelAnimationFrame).toHaveBeenCalledTimes(1)
    run.options.reducedMotion.mockReturnValue(true)
    run.doc.hidden = false
    run.doc.dispatchEvent(new Event('visibilitychange'))
    run.frame(14000)
    expect(run.render.render).toHaveBeenLastCalledWith(4, 0, true)
    run.win.dispatchEvent(new Event('resize'))
    expect(run.render.resize).toHaveBeenCalledTimes(2)
    run.playback.stop()
    run.playback.stop()
    expect(run.render.dispose).toHaveBeenCalledTimes(1)
    expect(run.win.cancelAnimationFrame).toHaveBeenCalledTimes(2)
    expect(run.options.onComplete).not.toHaveBeenCalled()
    expect(run.options.onUnavailable).not.toHaveBeenCalled()
  })

  it.each(['初始化', '绘制', '上下文丢失', '加载超时'] as const)('%s失败时只通知一次降级', async failure => {
    const run = setup()
    if (failure === '初始化') vi.mocked(createExpansionRenderer).mockImplementationOnce(() => { throw new Error() })
    const starting = run.playback.start()
    if (failure === '加载超时') vi.advanceTimersByTime(EXPANSION_LOAD_TIMEOUT_MS)
    await starting
    if (failure === '绘制') {
      run.render.render.mockImplementationOnce(() => { throw new Error() })
      run.frame(0)
    }
    if (failure === '上下文丢失') {
      run.frame(0)
      run.canvas.dispatchEvent(new Event('webglcontextlost'))
    }
    run.canvas.dispatchEvent(new Event('webglcontextlost'))
    expect(run.options.onUnavailable).toHaveBeenCalledTimes(1)
    expect(run.options.onComplete).not.toHaveBeenCalled()
    expect(run.render.dispose).toHaveBeenCalledTimes(failure === '绘制' || failure === '上下文丢失' ? 1 : 0)
  })
})
