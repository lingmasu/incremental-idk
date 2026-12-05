<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { NAMES } from '../../config/names'
import type { VisualSettings } from '../../config/visualSettings'
import type { UniverseTransition, UniverseVisual } from '../../game/snapshot'
import { films, UniverseDriver, type Caption, type Film } from './sceneDriver.js'

const props = defineProps<{
  visual: UniverseVisual
  preferences: VisualSettings
  event: UniverseTransition | null
  revision: number
  catalogOpen: boolean
  dev: boolean
}>()
const emit = defineEmits<{ transition: [active: boolean]; settings: [] }>()
const canvas = ref<HTMLCanvasElement>()
const status = ref('')
const fps = ref('')
const caption = shallowRef<Caption | null>(null)
const progress = ref<number | null>(null)
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
let driver: UniverseDriver | undefined
let raf: number | undefined
let last = 0
let windowFrames = 0
let windowSeconds = 0
let drag: { id: number; x: number; y: number; strafe: boolean } | null = null

function tick(now: number): void {
  raf = undefined
  if (!driver || document.hidden) return
  const dt = last ? Math.min(.25, (now - last) / 1000) : 0
  last = now
  try {
    const frame = driver.render(dt, props.visual, props.preferences, Boolean(drag), motion.matches)
    caption.value = frame.caption
    progress.value = frame.progress
    if (frame.finished || (motion.matches && progress.value !== null)) finish()
    if (dt > 0) {
      windowFrames++
      windowSeconds += dt
      if (windowSeconds >= .45) {
        fps.value = (windowFrames / windowSeconds).toFixed(0) + ' FPS · ' + (1000 * windowSeconds / windowFrames).toFixed(1) + ' ms'
        windowFrames = windowSeconds = 0
      }
    }
    raf = requestAnimationFrame(tick)
  } catch {
    disable('宇宙画面暂不可用，游戏仍可继续。')
  }
}

function visibility(): void {
  if (document.hidden) {
    stop()
    clearDrag()
  } else if (driver && raf === undefined) raf = requestAnimationFrame(tick)
}

function stop(): void {
  if (raf !== undefined) cancelAnimationFrame(raf)
  raf = undefined
  last = windowFrames = windowSeconds = 0
}

function finish(): void {
  driver?.end(props.visual, props.preferences)
  clearOverlay()
}

function clearOverlay(): void {
  if (progress.value !== null) emit('transition', false)
  progress.value = null
  caption.value = null
}

function disable(message: string): void {
  stop()
  clearOverlay()
  clearDrag()
  driver?.dispose()
  driver = undefined
  status.value = message
  fps.value = ''
}

function mountRenderer(): void {
  if (!canvas.value) return
  try {
    driver = new UniverseDriver(canvas.value, props.visual, props.preferences)
    status.value = ''
    visibility()
  } catch {
    disable('当前浏览器无法初始化宇宙画面，游戏仍可继续。')
  }
}

function contextLost(event: Event): void {
  event.preventDefault()
  disable('宇宙画面已暂停，正在等待图形上下文恢复。')
}

function begin(film: Film, source: UniverseVisual, destination: UniverseVisual, preview = false): void {
  if (!driver || document.hidden || motion.matches || progress.value !== null) return
  if (!driver.start(film, source, destination, props.preferences, preview)) return
  clearDrag()
  progress.value = 0
  emit('transition', true)
}

watch(() => [props.revision, props.event] as const, ([revision, event], [oldRevision, oldEvent]) => {
  if (revision !== oldRevision) {
    clearOverlay()
    driver?.synchronize(props.visual, props.preferences)
    return
  }
  if (!event?.source || event === oldEvent) return
  const film = films.find(item => item.from === event.from && item.to === event.to)
  if (film) begin(film, event.source, props.visual)
})

function preview(film: Film): void {
  if (!props.dev) return
  const from = film.from
  const warm = from === '0C'
  const source: UniverseVisual = {
    ...props.visual, phase: from, energy: 50, gravityUnlocked: true,
    curvatureLevel: from === '0A' ? 0 : 8, inflationPurchased: warm,
    reheatProgress: warm ? 1 : 0, scaleExponent: warm ? 26 : 0,
    unlockedParticles: [], producedParticles: [],
  }
  begin(film, source, { ...source, phase: film.to, curvatureLevel: from === '0A' ? 0 : 8 }, true)
}

function onDown(event: PointerEvent): void {
  if (drag || progress.value !== null || props.catalogOpen || (event.button !== 0 && event.button !== 2)) return
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, strafe: event.shiftKey || event.button === 2 }
  canvas.value?.setPointerCapture(event.pointerId)
}

function onMove(event: PointerEvent): void {
  if (!drag || drag.id !== event.pointerId || props.catalogOpen || progress.value !== null) return
  driver?.look(event.clientX - drag.x, event.clientY - drag.y, props.preferences, drag.strafe)
  drag.x = event.clientX
  drag.y = event.clientY
}

function clearDrag(): void {
  const id = drag?.id
  drag = null
  if (id !== undefined && canvas.value?.hasPointerCapture(id)) canvas.value.releasePointerCapture(id)
}

function onWheel(event: WheelEvent): void {
  if (progress.value !== null || props.catalogOpen) return
  const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? window.innerHeight : 1
  driver?.zoom(event.deltaY * unit, props.preferences)
}
function resetView(): void {
  if (progress.value === null) driver?.reset()
}

onMounted(() => {
  document.addEventListener('visibilitychange', visibility)
  mountRenderer()
})
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', visibility)
  disable('')
})
defineExpose({ resetView, preview })
</script>

<template>
  <canvas ref="canvas" class="unified-canvas" aria-label="实时宇宙景观"
    @pointerdown="onDown" @pointermove="onMove" @lostpointercapture="clearDrag" @pointercancel="clearDrag"
    @pointerup="clearDrag" @contextmenu.prevent @wheel.prevent="onWheel"
    @webglcontextlost="contextLost" @webglcontextrestored="mountRenderer"></canvas>
  <output v-if="preferences.showFps && fps" class="unified-fps">{{ fps }}</output>
  <p v-if="status" role="status" class="unified-status">{{ status }}</p>
  <section v-if="preferences.showCaptions && caption && caption.alpha > .01" class="unified-caption"
    :style="{ opacity: caption.alpha }" aria-label="阶段演出">
    <span>{{ caption.kicker }}</span><strong>{{ caption.title }}</strong><p>{{ caption.sub }}</p>
  </section>
  <div v-if="progress !== null" class="unified-cine-controls">
    <progress aria-label="演出进度" :value="progress" max="1"></progress>
    <button type="button" class="chrome-button" aria-label="演出期间画面设置" @click="emit('settings')">画面</button>
    <button type="button" class="chrome-button" @click="finish">{{ NAMES.skipCinematic }}</button>
  </div>
</template>
