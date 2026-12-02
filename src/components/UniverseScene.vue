<script setup lang="ts">
import { NAMES } from '../config/names'
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import type { VisualSnapshot } from '../game/snapshot'
import {
  drawUniverse,
  phaseScene,
  smoothstep,
  type SceneKind,
  type SceneObject,
  type StageTransition,
} from './universeScene'

const props = defineProps<{ visual: VisualSnapshot; cinematic: boolean; catalogOpen: boolean }>()
const emit = defineEmits<{
  'transition-change': [effect: StageTransition | null, preview: boolean]
}>()

const canvas = ref<HTMLCanvasElement | null>(null)
const zoom = ref(1)
const selection = ref<number | null>(null)
const objects: SceneObject[] = []
const pointers = new Map<number, { x: number; y: number; moved: boolean }>()
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
const CAMERA_RETURN_MS = 620
let width = 0
let height = 0
let panX = 0
let panY = 0
let frameId = 0
let canvasAvailable = false
let lastFrame = 0
let energy = props.visual.energyIntensity
let modeCount = props.visual.stringCount
let growth = props.visual.spaceGrowth
let pulse: { x: number; y: number; since: number } | null = null
let activeTransition: {
  effect: StageTransition
  started: number
  duration: number
  preview: boolean
  sourceEnergy: number
  camera: { zoom: number; x: number; y: number }
  returnMs: number
} | null = null

const observer = new ResizeObserver(([entry]) => {
  if (!entry) return
  width = entry.contentRect.width
  height = entry.contentRect.height
  clampPan()
})

function playTransition(effect: StageTransition, preview = false, sourceEnergy = energy): boolean {
  if (!canvasAvailable || activeTransition && preview) return false
  for (const id of pointers.keys()) {
    if (canvas.value?.hasPointerCapture(id)) canvas.value.releasePointerCapture(id)
  }
  pointers.clear()
  selection.value = null
  pulse = null
  const reduced = motionPreference.matches
  if (reduced) {
    resetView()
    if (!preview) {
      finishTransition()
      return false
    }
  }
  activeTransition = {
    effect,
    started: performance.now(),
    duration: reduced ? 1100 : effect.durationMs,
    preview,
    sourceEnergy,
    camera: { zoom: zoom.value, x: panX, y: panY },
    returnMs: reduced ? 0 : CAMERA_RETURN_MS,
  }
  emit('transition-change', effect, preview)
  return true
}

defineExpose({ playTransition })

function finishTransition(): void {
  if (!activeTransition) return
  const { preview } = activeTransition
  activeTransition = null
  resetView()
  emit('transition-change', null, preview)
}

function onContextLost(): void {
  canvasAvailable = false
  finishTransition()
}

watch(() => props.visual.phase, () => {
  selection.value = null
})

function sceneBlend(scene: SceneKind): number {
  return scene === 'singularity' ? 0 : 1
}

function draw(ctx: CanvasRenderingContext2D, now: number): void {
  frameId = requestAnimationFrame((time) => draw(ctx, time))
  const reduced = motionPreference.matches
  const dt = now - lastFrame
  if (!canvasAvailable || !width || !height || dt < (reduced ? 90 : 14)) return
  lastFrame = now

  const density = Math.max(1, Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(4_000_000 / (width * height))))
  const pixelWidth = Math.round(width * density)
  const pixelHeight = Math.round(height * density)
  if (ctx.canvas.width !== pixelWidth || ctx.canvas.height !== pixelHeight) {
    ctx.canvas.width = pixelWidth
    ctx.canvas.height = pixelHeight
  }
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0)

  const smoothing = reduced ? 1 : 1 - Math.exp(-dt / 190)
  energy += (props.visual.energyIntensity - energy) * smoothing
  modeCount += (props.visual.stringCount - modeCount) * smoothing
  growth += (props.visual.spaceGrowth - growth) * smoothing

  const live = phaseScene[props.visual.phase]
  const liveExpansion = sceneBlend(live)
  let expansion = liveExpansion
  let inflation = Number(live === 'inflation')
  let reheat = Number(live === 'reheat' || live === 'entry')
  let unfolding = liveExpansion
  let visibleEnergy = energy
  let visibleModes = modeCount
  let visibleGrowth = growth
  if (activeTransition) {
    const { effect, started, duration, preview, sourceEnergy, camera, returnMs } = activeTransition
    const elapsed = now - started
    const cameraProgress = reduced || returnMs === 0 ? 1 : smoothstep(0, returnMs, elapsed)
    const remainingCamera = 1 - cameraProgress
    zoom.value = 1 + (camera.zoom - 1) * remainingCamera
    panX = camera.x * remainingCamera
    panY = camera.y * remainingCamera
    clampPan()
    const progress = reduced && returnMs > 0 ? 1 : Math.max(0, Math.min(1, (elapsed - returnMs) / duration))
    if (progress === 1) {
      finishTransition()
    } else {
      const blend = reduced ? 1 : smoothstep(0.21, 0.69, progress)
      expansion = sceneBlend(effect.from) * (1 - blend) + sceneBlend(effect.to) * blend
      unfolding = effect.from === 'singularity' && !reduced ? smoothstep(0.12, 0.93, progress) : 1
      inflation = Number(effect.from === 'inflation') * (1 - blend) + Number(effect.to === 'inflation') * blend
      reheat = Number(effect.from === 'reheat') * (1 - blend) + Number(effect.to === 'reheat' || effect.to === 'entry') * blend
      if (effect.from === 'reheat' && effect.to === 'entry') reheat = 1
      visibleEnergy = sourceEnergy * (1 - blend) + energy * blend
      if (preview) {
        const restore = reduced ? 0 : smoothstep(0.82, 1, progress)
        expansion += (liveExpansion - expansion) * restore
        inflation = Number(live === 'inflation') * restore
        reheat = Number(live === 'reheat' || live === 'entry') * restore
        visibleModes = 11 * (1 - restore) + modeCount * restore
        visibleGrowth = 0.3 * (1 - restore) + growth * restore
        if (elapsed < returnMs) {
          const original = 1 - smoothstep(0.55, 1, cameraProgress)
          expansion += (liveExpansion - expansion) * original
          inflation = Number(live === 'inflation') * original
          reheat = Number(live === 'reheat' || live === 'entry') * original
          unfolding += (liveExpansion - unfolding) * original
          visibleModes += (modeCount - visibleModes) * original
          visibleGrowth += (growth - visibleGrowth) * original
        }
      }
    }
  }

  drawUniverse(ctx, {
    width,
    height,
    zoom: zoom.value,
    panX,
    panY,
    time: reduced ? 0 : now / 1000,
    energy: visibleEnergy,
    modeCount: visibleModes < 0.005 ? 0 : visibleModes,
    growth: visibleGrowth,
    expansion,
    unfolding,
    inflation,
    reheat,
    particleTypes: props.visual.particleTypes,
    selected: selection.value,
  }, objects)

  if (selection.value !== null && !objects.some(({ id }) => id === selection.value)) {
    selection.value = null
  }
  if (pulse) {
    const elapsed = (now - pulse.since) / 480
    if (elapsed >= 1) {
      pulse = null
    } else {
      ctx.beginPath()
      ctx.arc(pulse.x, pulse.y, reduced ? 9 : 5 + elapsed * 13, 0, Math.PI * 2)
      ctx.strokeStyle = `rgba(255,181,141,${(1 - elapsed) * 0.66})`
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
}

onMounted(() => {
  const element = canvas.value
  const ctx = element?.getContext('2d', { alpha: false })
  if (!element || !ctx) return
  canvasAvailable = ctx.isContextLost?.() !== true
  observer.observe(element)
  lastFrame = performance.now()
  frameId = requestAnimationFrame((now) => draw(ctx, now))
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frameId)
  observer.disconnect()
  pointers.clear()
  finishTransition()
})

function clampPan(): void {
  panX = Math.min(width * 0.44, Math.max(-width * 0.44, panX))
  panY = Math.min(height * 0.38, Math.max(-height * 0.38, panY))
}

function setZoom(next: number, x = width / 2, y = height / 2): void {
  if (activeTransition) return
  const clamped = Math.min(3, Math.max(0.65, next))
  const ratio = clamped / zoom.value
  panX += (x - (width / 2 + panX)) * (1 - ratio)
  panY += (y - (height / 2 + panY)) * (1 - ratio)
  zoom.value = clamped
  clampPan()
}

function resetView(): void {
  zoom.value = 1
  panX = 0
  panY = 0
  selection.value = null
}

function localPoint(event: MouseEvent): { x: number; y: number } {
  const bounds = canvas.value?.getBoundingClientRect()
  return { x: event.clientX - (bounds?.left ?? 0), y: event.clientY - (bounds?.top ?? 0) }
}

function onWheel(event: WheelEvent): void {
  if (activeTransition) return
  const { x, y } = localPoint(event)
  const delta = Math.max(-100, Math.min(100, event.deltaY * (event.deltaMode === 0 ? 1 : 16)))
  setZoom(zoom.value * Math.exp(-delta * 0.002), x, y)
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0 || activeTransition || pointers.size >= 2) return
  const point = localPoint(event)
  canvas.value?.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, { ...point, moved: false })
  if (pointers.size === 2) pointers.forEach((pointer) => { pointer.moved = true })
}

function onPointerMove(event: PointerEvent): void {
  const previous = pointers.get(event.pointerId)
  if (!previous || activeTransition) return
  const point = localPoint(event)
  const dx = point.x - previous.x
  const dy = point.y - previous.y
  if (!previous.moved && Math.hypot(dx, dy) < 5) return
  previous.moved = true
  const other = [...pointers.values()].find((pointer) => pointer !== previous)
  if (other) {
    const distance = Math.hypot(previous.x - other.x, previous.y - other.y)
    if (distance > 2) {
      setZoom(zoom.value * Math.hypot(point.x - other.x, point.y - other.y) / distance,
        (previous.x + other.x) / 2, (previous.y + other.y) / 2)
    }
  }
  panX += other ? dx / 2 : dx
  panY += other ? dy / 2 : dy
  clampPan()
  Object.assign(previous, point)
}

function onPointerUp(event: PointerEvent): void {
  const previous = pointers.get(event.pointerId)
  pointers.delete(event.pointerId)
  if (!previous || previous.moved || activeTransition) return
  const { x, y } = localPoint(event)
  let closest: SceneObject | undefined
  let distance = 24
  for (const object of objects) {
    const current = Math.hypot(object.x - x, object.y - y)
    if (current >= distance) continue
    closest = object
    distance = current
  }
  selection.value = closest?.id ?? null
  pulse = { x, y, since: performance.now() }
}

function onKeydown(event: KeyboardEvent): void {
  if (activeTransition) return
  switch (event.key) {
    case '+': case '=': setZoom(zoom.value * 1.2); break
    case '-': setZoom(zoom.value / 1.2); break
    case '0': resetView(); break
    case 'ArrowLeft': panX -= 24; break
    case 'ArrowRight': panX += 24; break
    case 'ArrowUp': panY -= 24; break
    case 'ArrowDown': panY += 24; break
    case 'Enter': case ' ': {
      const visible = objects.filter(({ x, y }) => x >= 0 && y >= 0 && x <= width && y <= height)
      const index = visible.findIndex(({ id }) => id === selection.value)
      selection.value = visible[(index + 1) % visible.length]?.id ?? null
      break
    }
    default: return
  }
  event.preventDefault()
  clampPan()
}
</script>

<template>
  <div class="scene-surface" :class="{ 'camera-locked': cinematic || catalogOpen }">
    <canvas
      ref="canvas"
      tabindex="0"
      :inert="cinematic || catalogOpen"
      aria-label="宇宙观测画面"
      aria-describedby="scene-keys"
      @wheel.prevent="onWheel"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerUp"
      @pointercancel="pointers.delete($event.pointerId)"
      @lostpointercapture="pointers.delete($event.pointerId)"
      @contextlost="onContextLost"
      @contextrestored="canvasAvailable = true"
      @keydown="onKeydown"
    >
      当前浏览器无法显示 Canvas 宇宙场景。
    </canvas>
    <p id="scene-keys" class="sr-only">方向键移动视角，加减键缩放，0 重置视角，回车观测画面中的信号。</p>
    <slot />
    <div v-show="!catalogOpen" class="observation-controls scene-overlay" :inert="cinematic">
      <p v-if="selection !== null" class="observation-label" role="status">
        {{ '观测中 · ' + (selection === -1 ? NAMES.observations.vacuumFluctuation : selection >= 100 ? NAMES.observations.particleTrace : `${NAMES.resources.stringModes} ${selection + 1}`) }}
      </p>
      <div class="view-controls" aria-label="观测视角">
        <button type="button" aria-label="缩小" title="缩小" :disabled="zoom <= 0.65" @click="setZoom(zoom / 1.2)">−</button>
        <button type="button" class="view-reset" aria-label="重置视角" title="重置视角" @click="resetView">
          {{ Math.round(zoom * 100) }}%
        </button>
        <button type="button" aria-label="放大" title="放大" :disabled="zoom >= 3" @click="setZoom(zoom * 1.2)">+</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.scene-surface {
  position: absolute;
  inset: 0;
  pointer-events: none;
}
canvas {
  position: fixed;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  display: block;
  pointer-events: auto;
  cursor: grab;
  touch-action: none;
}
.camera-locked canvas { pointer-events: none; }
canvas:active { cursor: grabbing; }
canvas:focus-visible { outline-offset: -3px; }
.observation-controls {
  position: absolute;
  right: var(--scene-inset);
  bottom: var(--scene-inset);
  display: grid;
  justify-items: end;
  gap: 0.45rem;
}
.observation-label {
  pointer-events: auto;
  margin: 0;
  padding: 0.4rem 0.65rem;
  border: 1px solid #674435;
  border-radius: 5px;
  background: var(--bg-soft);
  color: var(--accent);
  font-size: 0.75rem;
}
.view-controls {
  display: flex;
  pointer-events: auto;
  align-items: stretch;
  min-height: 36px;
  background: #10121acc;
  border: 1px solid var(--border);
  border-radius: 6px;
}
.view-controls button {
  min-width: 37px;
  border: 0;
  padding: 0 0.45rem;
  background: transparent;
  color: var(--text);
  cursor: pointer;
}
.view-controls .view-reset {
  min-width: 55px;
  border-left: 1px solid var(--border);
  border-right: 1px solid var(--border);
  font: 0.75rem var(--mono);
}
.view-controls button:not(:disabled):hover { background: var(--panel); }
.view-controls button:disabled { color: var(--muted); cursor: default; }
</style>
