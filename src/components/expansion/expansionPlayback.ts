import type { ExpansionRenderer } from './expansionRenderer'

export const EXPANSION_SECONDS = 9
export const EXPANSION_REVEAL_AT = 8.55
export const EXPANSION_LOAD_TIMEOUT_MS = 2500

interface ExpansionPlaybackOptions {
  budget: { dpr: number; pixels: number }
  reducedMotion(): boolean
  onStart(): void
  onFrame(time: number): void
  onReveal(): void
  onComplete(): void
  onUnavailable(): void
}

export function createExpansionPlayback(canvas: HTMLCanvasElement, options: ExpansionPlaybackOptions) {
  let renderer: ExpansionRenderer | undefined
  let state: 'idle' | 'active' | 'stopped' = 'idle'
  let frameId: number | undefined
  let loadTimer: number | undefined
  let last: number | undefined
  let elapsed = 0
  let started = false
  let revealed = false

  function cancelFrame(): void {
    if (frameId !== undefined) window.cancelAnimationFrame(frameId)
    frameId = undefined
  }

  function stop(): void {
    if (state === 'stopped') return
    state = 'stopped'
    cancelFrame()
    window.clearTimeout(loadTimer)
    window.removeEventListener('resize', onResize)
    document.removeEventListener('visibilitychange', onVisibility)
    canvas.removeEventListener('webglcontextlost', onContextLost)
    renderer?.dispose()
    renderer = undefined
  }

  function finish(unavailable: boolean): void {
    if (state !== 'active') return
    stop()
    if (unavailable) options.onUnavailable()
    else options.onComplete()
  }

  function onResize(): void {
    try {
      renderer?.resize()
    } catch {
      finish(true)
    }
  }

  function onContextLost(): void {
    finish(true)
  }

  function onVisibility(): void {
    if (document.hidden) {
      last = undefined
      cancelFrame()
    } else {
      schedule()
    }
  }

  function schedule(): void {
    if (state !== 'active' || !renderer || document.hidden || frameId !== undefined) return
    frameId = window.requestAnimationFrame(frame)
  }

  function frame(now: number): void {
    frameId = undefined
    if (!renderer || document.hidden) return
    const dt = last === undefined ? 0 : (now - last) / 1000
    last = now
    elapsed = Math.min(EXPANSION_SECONDS, elapsed + dt)
    try {
      renderer.render(elapsed, dt, options.reducedMotion())
    } catch {
      finish(true)
      return
    }
    if (!started) {
      started = true
      options.onStart()
    }
    if (!revealed && elapsed >= EXPANSION_REVEAL_AT) {
      revealed = true
      options.onReveal()
    }
    options.onFrame(elapsed)
    if (elapsed >= EXPANSION_SECONDS) finish(false)
    else schedule()
  }

  async function start(): Promise<void> {
    if (state !== 'idle') return
    state = 'active'
    canvas.addEventListener('webglcontextlost', onContextLost)
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('resize', onResize)
    loadTimer = window.setTimeout(() => finish(true), EXPANSION_LOAD_TIMEOUT_MS)
    try {
      const { createExpansionRenderer } = await import('./expansionRenderer')
      if (state !== 'active') return
      renderer = createExpansionRenderer(canvas, options.budget)
      window.clearTimeout(loadTimer)
      onResize()
      schedule()
    } catch {
      finish(true)
    }
  }

  return { start, stop }
}
