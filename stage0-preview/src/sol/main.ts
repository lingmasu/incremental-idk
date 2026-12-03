import { NAMES } from '../../../src/config/names'
import { clamp } from '../../../vfx-lab/src/core/math'
import { ShowClock } from '../../../vfx-lab/src/core/showClock'
import { DURATION, EXPANSION_CUE } from './direction'
import { createScene } from './scene'

const canvas = document.querySelector<HTMLCanvasElement>('#film')!
const playButton = document.querySelector<HTMLButtonElement>('#play')!
const replayButton = document.querySelector<HTMLButtonElement>('#replay')!
const slider = document.querySelector<HTMLInputElement>('#seek')!
const time = document.querySelector<HTMLOutputElement>('#time')!
const phase = document.querySelector<HTMLElement>('#phase')!
const quality = document.querySelector<HTMLSelectElement>('#quality')!
const calm = document.querySelector<HTMLInputElement>('#calm')!
const message = document.querySelector<HTMLElement>('#error')!
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)')

if (new URLSearchParams(location.search).has('clean')) document.body.classList.add('clean')

let scene: ReturnType<typeof createScene> | undefined
try {
  scene = createScene(canvas)
} catch {
  message.hidden = false
  document.querySelector('footer')!.hidden = true
}
if (scene) start(scene)

function start(activeScene: ReturnType<typeof createScene>) {
  const clock = new ShowClock()
  let playing = false
  let frameId = 0
  let lastFrame = 0
  let resumeWhenVisible = false
  slider.max = String(DURATION)
  calm.checked = motionPreference.matches

  function render() {
    activeScene.draw(clock.time, calm.checked)
    slider.value = String(clock.time)
    time.value = `${clock.time.toFixed(2)} / ${DURATION.toFixed(2)} s`
    phase.textContent = clock.time < EXPANSION_CUE ? `0A · ${NAMES.stages['0A']}`
      : clock.time < 7.65 ? NAMES.expansionStarted : `0B · ${NAMES.stages['0B']}`
  }

  function pause() {
    cancelAnimationFrame(frameId)
    playing = false
    playButton.textContent = '播放'
  }

  function frame(now: number) {
    const elapsed = Math.min(Math.max(0, (now - lastFrame) / 1000), DURATION - clock.time)
    lastFrame = now
    // ShowClock caps each advance. Consume the full visible frame interval even below 10 FPS.
    for (let remaining = elapsed; remaining > 0; remaining -= 0.1) clock.advance(remaining)
    if (clock.time >= DURATION - 0.000001) {
      clock.time = DURATION
      pause()
    }
    render()
    if (playing) frameId = requestAnimationFrame(frame)
  }

  function play() {
    if (playing || document.hidden) return
    if (clock.time >= DURATION) clock.reset()
    playing = true
    playButton.textContent = '暂停'
    lastFrame = performance.now()
    frameId = requestAnimationFrame(frame)
  }

  function seek(seconds: number) {
    pause()
    clock.reset()
    clock.time = clamp(seconds, 0, DURATION)
    render()
  }

  function replay() {
    seek(0)
    play()
  }

  function resize() {
    activeScene.resize(quality.value === 'low' ? 'low' : 'high')
    render()
  }

  playButton.addEventListener('click', () => playing ? pause() : play())
  replayButton.addEventListener('click', replay)
  slider.addEventListener('input', () => seek(slider.valueAsNumber))
  quality.addEventListener('change', resize)
  calm.addEventListener('change', render)
  motionPreference.addEventListener('change', (event) => {
    calm.checked = event.matches
    if (calm.checked) pause()
    render()
  })
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      resumeWhenVisible = playing
      pause()
    } else if (resumeWhenVisible) {
      resumeWhenVisible = false
      play()
    }
  })
  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault()
    pause()
    message.hidden = false
  })
  canvas.addEventListener('webglcontextrestored', () => {
    message.hidden = true
    resize()
  })
  window.addEventListener('pagehide', (event) => {
    if (!event.persisted) activeScene.dispose()
  })

  Object.assign(window, { __sol: { seek, play, pause, replay, time: () => clock.time, duration: DURATION, info: activeScene.info } })
  resize()
  if (!calm.checked && !new URLSearchParams(location.search).has('paused')) play()
}
