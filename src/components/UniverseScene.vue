<script setup lang="ts">
import { NAMES } from '../config/names'
import { onMounted, onBeforeUnmount, ref, watch } from 'vue'
import type { VisualSnapshot } from '../game/snapshot'
import ChapterCard from './ChapterCard.vue'
import { createAmbientRenderer, type AmbientRenderer } from './ambient/ambientRenderer'
import { representativeStringCount } from './ambient/stringSlots'
import { directExpansion, directorDuration, directorStillDuration, drawDirectorExpansion } from './directorExpansion'
import type { ExperimentFrame, ExperimentRenderer } from './experimentField'
import ExpansionCinematic from './expansion/ExpansionCinematic.vue'
import { experimentEnvelope, phase0Chapter, prototypeFor, type ExperimentStatus, type PrototypeShot } from './universeExperiment'
import {
  drawUniverse,
  renderBudgets,
  type FeedbackKind,
  type SceneLayer,
  type SceneObject,
  type VisualQuality,
} from './universeScene'
import { clamp, directShot, phaseScene, smoothstep, stillDirection, type StageTransition } from './universeTimeline'

const props = defineProps<{
  visual: VisualSnapshot; cinematic: boolean; catalogOpen: boolean; quality: VisualQuality
  experimental: boolean; director: boolean
}>()
const emit = defineEmits<{
  'transition-change': [effect: StageTransition | null, preview: boolean]
  'experiment-status': [status: ExperimentStatus]
  'chapter-change': [visible: boolean]
  'director-caption': [opacity: number | null]
}>()

const canvas = ref<HTMLCanvasElement | null>(null)
const ambientCanvas = ref<HTMLCanvasElement | null>(null)
const fxCanvas = ref<HTMLCanvasElement | null>(null)
const ambientVisible = ref(false)
const experimentCanvas = ref<HTMLCanvasElement | null>(null)
const chapterStrength = ref(0)
const zoom = ref(1)
const selection = ref<number | null>(null)
const objects: SceneObject[] = []
const pointers = new Map<number, { x: number; y: number; moved: boolean }>()
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
const reducedMotion = ref(motionPreference.matches)
const skipButton = ref<HTMLButtonElement | null>(null)
const expansionState = ref<'centering' | 'loading' | 'playing' | 'revealing' | 'fallback' | null>(null)
const coarsePointer = window.matchMedia('(pointer: coarse)')
const CAMERA_RETURN_MS = 620
let width = 0
let height = 0
let panX = 0
let panY = 0
let frameId: number | null = null
let context: CanvasRenderingContext2D | null = null
let hiddenSince: number | null = null
let canvasAvailable = false
let lastFrame = 0
let lastCallback = 0
let slowTime = 0
let autoCeiling: Exclude<VisualQuality, 'auto'> = 'high'
let energy = props.visual.energyIntensity
let modeCount = props.visual.stringCount
let growth = props.visual.spaceGrowth
let storyTime = 0
let pulse: { x: number; y: number; since: number } | null = null
let feedback: { kind: FeedbackKind; since: number } | null = null
type Camera = { zoom: number; x: number; y: number }
type Comparison = { layer: SceneLayer; camera: Camera; time: number }
let comparisonSample: Comparison | null = null
let renderer: ExperimentRenderer | null = null
let experimentOpacity = 0
let ambient: AmbientRenderer | null = null
let ambientAttempted = false
let fxContext: CanvasRenderingContext2D | null = null
let fxDrawn = false
let activeTransition: {
  effect: StageTransition
  started: number
  duration: number
  preview: boolean
  source: SceneLayer
  camera: Camera
  returnMs: number
  prototype: PrototypeShot | null
  director: boolean
  sample: Comparison | null
} | null = null

const observer = new ResizeObserver(([entry]) => {
  if (!entry) return
  width = entry.contentRect.width
  height = entry.contentRect.height
  clampPan()
})

function readLayer(kind = phaseScene[props.visual.phase]): SceneLayer {
  return {
    kind, strength: 1, energy, modes: kind === 'expansion'
      ? representativeStringCount(props.visual.stringStock) : Math.max(0, modeCount), growth,
    curvature: props.visual.curvature,
    inflationLevel: props.visual.inflationLevel,
    reheatProgress: props.visual.reheatProgress,
    particles: props.visual.unlockedParticles,
  }
}

function clearPointers(): void {
  for (const id of pointers.keys()) {
    if (canvas.value?.hasPointerCapture(id)) canvas.value.releasePointerCapture(id)
  }
  pointers.clear()
}

function captureComparison(enabled: boolean): void {
  comparisonSample = enabled ? {
    layer: readLayer(), time: storyTime, camera: { zoom: zoom.value, x: panX, y: panY },
  } : null
}

function clearFx(): void {
  const element = fxCanvas.value
  const ctx = fxContext
  if (element && ctx && fxDrawn) {
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.clearRect(0, 0, element.width, element.height)
  }
  fxDrawn = false
}

function setAmbientVisible(visible: boolean): void {
  ambientVisible.value = visible
  if (!visible) clearFx()
}

function drawFx(now: number): void {
  if (pulse && now - pulse.since >= 480) pulse = null
  if (selection.value === null && !pulse) {
    clearFx()
    return
  }
  const element = fxCanvas.value
  if (!element) return
  fxContext ??= element.getContext('2d')
  const ctx = fxContext
  if (!ctx) return
  const { dpr, pixels } = renderBudgets[renderTier()]
  const density = Math.min(window.devicePixelRatio || 1, dpr, Math.sqrt(pixels / (width * height)))
  const pixelWidth = Math.max(1, Math.floor(width * density))
  const pixelHeight = Math.max(1, Math.floor(height * density))
  if (element.width !== pixelWidth || element.height !== pixelHeight) {
    element.width = pixelWidth
    element.height = pixelHeight
  }
  ctx.setTransform(density, 0, 0, density, 0, 0)
  ctx.clearRect(0, 0, width, height)
  fxDrawn = true
  const selected = selection.value === null ? undefined : objects.find(({ id }) => id === selection.value)
  if (selected) {
    ctx.beginPath()
    ctx.arc(selected.x, selected.y, 15, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(255,181,141,0.75)'
    ctx.lineWidth = 1
    ctx.stroke()
  }
  if (pulse) {
    const elapsed = clamp((now - pulse.since) / 480)
    ctx.beginPath()
    ctx.arc(pulse.x, pulse.y, reducedMotion.value ? 9 : 5 + elapsed * 13, 0, Math.PI * 2)
    ctx.strokeStyle = 'rgba(255,181,141,' + (1 - elapsed) * 0.66 + ')'
    ctx.lineWidth = 1
    ctx.stroke()
  }
}

function dropAmbient(): void {
  const current = ambient
  ambient = null
  setAmbientVisible(false)
  try {
    current?.dispose()
  } catch (error) {
    console.warn('常驻场景资源释放失败', error)
  }
}

function onAmbientContextLost(event: Event): void {
  event.preventDefault()
  dropAmbient()
  if (expansionState.value === 'revealing') paintFallbackDestination()
  else if (!canvasAvailable && expansionState.value !== 'playing') finishTransition()
  scheduleCanvas()
}

function prepareAmbient(): void {
  const element = ambientCanvas.value
  if (!element || ambientAttempted) return
  ambientAttempted = true
  try {
    ambient = createAmbientRenderer(element)
  } catch {
    // The same canvas can retry after a genuine WebGL restoration event.
  }
}

watch(ambientCanvas, element => {
  dropAmbient()
  ambientAttempted = false
  if (element) prepareAmbient()
  else if (fxCanvas.value) {
    fxCanvas.value.width = 1
    fxCanvas.value.height = 1
  }
  scheduleCanvas()
})

function onAmbientContextRestored(): void {
  ambientAttempted = false
  if (!activeTransition) prepareAmbient()
  scheduleCanvas()
}

function drawAmbient(now: number, dtMs: number, phase: '0A' | '0B', sourceEnergy = energy): boolean {
  if (!ambient || !width || !height) return false
  try {
    ambient.draw({
      phase,
      width,
      height,
      zoom: zoom.value,
      panX,
      panY,
      reduced: motionPreference.matches,
      energy: sourceEnergy,
      modes: props.visual.stringStock,
      growth,
      curvature: props.visual.curvature,
      budget: renderBudgets[renderTier()],
    }, dtMs / 1000, objects)
  } catch (error) {
    console.warn('常驻三维场景已中断，降级为 Canvas 场景', error)
    dropAmbient()
    return false
  }
  if (selection.value !== null && !objects.some(({ id }) => id === selection.value)) {
    selection.value = null
  }
  drawFx(now)
  return true
}

function playGravityFeedback(): void {
  ambient?.pulse('gravity')
}

function playTransition(effect: StageTransition, preview = false, sourceEnergy = energy): boolean {
  if ((!canvasAvailable && !ambient) || activeTransition && preview) return false
  if (activeTransition) finishTransition()
  clearPointers()
  selection.value = null
  pulse = null
  feedback = null
  setExperimentOpacity(0)
  const formalExpansion = !preview && effect.from === 'singularity' && effect.to === 'expansion'
  if (!formalExpansion) setAmbientVisible(false)
  else clearFx()
  showChapter(0)
  const prototype = renderer && props.experimental && !formalExpansion ? prototypeFor(effect) : null
  const director = preview && props.director && effect.to === 'expansion'
  const reduced = motionPreference.matches
  if (reduced) {
    resetView()
    if (!preview && !formalExpansion && prototype !== 'finale') return false
  }
  const sample = preview ? comparisonSample : null
  const source = sample ? { ...sample.layer, kind: effect.from } : readLayer(effect.from)
  if (!sample) source.energy = sourceEnergy
  if (source.kind !== 'reheat') source.particles = []
  activeTransition = {
    effect,
    started: hiddenSince ?? performance.now(),
    duration: director ? (reduced ? directorStillDuration : directorDuration) :
      reduced ? (preview ? 1300 : 0) : effect.durationMs,
    preview,
    source,
    camera: sample && !reduced ? sample.camera : { zoom: zoom.value, x: panX, y: panY },
    returnMs: reduced ? 0 : CAMERA_RETURN_MS,
    prototype,
    director,
    sample,
  }
  if (formalExpansion) expansionState.value = 'centering'
  emit('director-caption', director ? (reduced ? 1 : 0) : null)
  emit('transition-change', effect, preview)
  return true
}

function playCondensation(): void {
  if (!activeTransition) feedback = { kind: 'condense', since: performance.now() }
}

defineExpose({ playTransition, playCondensation, playGravityFeedback, captureComparison, resetView })

function finishTransition(): void {
  if (!activeTransition) return
  const { preview } = activeTransition
  const wasRevealed = expansionState.value === 'revealing'
  activeTransition = null
  expansionState.value = null
  setExperimentOpacity(0)
  showChapter(0)
  emit('director-caption', null)
  resetView()
  emit('transition-change', null, preview)
  const phase = props.visual.phase
  if (!wasRevealed && (phase === '0A' || phase === '0B')) {
    setAmbientVisible(drawAmbient(performance.now(), 0, phase))
  }
  scheduleCanvas()
}

function onExpansionStart(): void {
  if (expansionState.value !== 'loading') return
  expansionState.value = 'playing'
  setAmbientVisible(false)
  stopCanvas()
}

function onExpansionReveal(): void {
  if (expansionState.value !== 'playing') return
  expansionState.value = 'revealing'
  // Paint the destination once under the final fade.
  if (props.visual.phase === '0B') {
    resetView()
    if (drawAmbient(performance.now(), 0, '0B')) {
      setAmbientVisible(true)
      return
    }
  }
  paintFallbackDestination()
}

function paintFallbackDestination(): void {
  if (!context || !canvasAvailable) return
  try {
    const now = performance.now()
    lastFrame = now - 100
    render(context, now)
  } catch {
    onContextLost()
  }
}

function onExpansionUnavailable(): void {
  if (!activeTransition) return
  if (expansionState.value !== 'loading') {
    finishTransition()
    return
  }
  expansionState.value = 'fallback'
  setAmbientVisible(false)
  activeTransition.started = (hiddenSince ?? performance.now()) - activeTransition.returnMs
  activeTransition.duration = motionPreference.matches ? 1100 : activeTransition.effect.durationMs
}

function onMotionChange(event: MediaQueryListEvent): void {
  reducedMotion.value = event.matches
}

watch(skipButton, button => button?.focus({ preventScroll: true }), { flush: 'post' })

function setExperimentOpacity(opacity: number): void {
  if (experimentOpacity === opacity) return
  experimentOpacity = opacity
  if (experimentCanvas.value) experimentCanvas.value.style.opacity = String(opacity)
}

function showChapter(strength: number): void {
  if (Boolean(chapterStrength.value) !== Boolean(strength)) emit('chapter-change', strength > 0)
  chapterStrength.value = strength
}

function disableExperiment(): void {
  renderer?.dispose()
  renderer = null
  setExperimentOpacity(0)
  showChapter(0)
  emit('experiment-status', 'fallback')
  if (activeTransition) activeTransition.prototype = null
}

watch(experimentCanvas, async (element, _, onCleanup) => {
  if (!element) return
  let cancelled = false
  onCleanup(() => {
    cancelled = true
    renderer?.dispose()
    renderer = null
  })
  emit('experiment-status', 'loading')
  try {
    const { createExperimentRenderer } = await import('./experimentField')
    if (cancelled) return
    renderer = createExperimentRenderer(element)
    emit('experiment-status', renderer ? 'ready' : 'fallback')
  } catch (error) {
    if (cancelled) return
    disableExperiment()
    console.warn('实验性光场初始化失败', error)
  }
})

function drawExperiment(frame: ExperimentFrame, opacity: number): boolean {
  if (!renderer || opacity < 0.005) {
    setExperimentOpacity(0)
    return false
  }
  try {
    if (renderer.draw(frame)) {
      setExperimentOpacity(opacity)
      return opacity > 0.995
    }
  } catch (error) {
    console.warn('实验性光场已中断', error)
  }
  disableExperiment()
  return false
}

watch(() => props.visual, (visual, previous) => {
  if (visual.phase !== previous.phase) {
    selection.value = null
    return
  }
  if (activeTransition) return
  let kind: FeedbackKind | undefined
  if (visual.phase === '0B' && visual.curvature > previous.curvature) kind = 'curvature'
  if (visual.phase === '0C' && visual.inflationLevel > previous.inflationLevel) kind = 'inflation'
  if (visual.phase === '0D' && visual.unlockedParticles.length > previous.unlockedParticles.length) kind = 'particle'
  if (kind) {
    feedback = { kind, since: performance.now() }
    if (kind === 'curvature') ambient?.pulse('curvature')
  }
})

watch(() => props.quality, () => {
  autoCeiling = 'high'
  slowTime = 0
})

function renderTier(): Exclude<VisualQuality, 'auto'> {
  if (props.quality !== 'auto') return props.quality
  if (autoCeiling === 'high' && (width < 720 || coarsePointer.matches)) return 'medium'
  return autoCeiling
}

function monitorCadence(now: number): void {
  const gap = now - lastCallback
  lastCallback = now
  if (props.quality !== 'auto' || motionPreference.matches || autoCeiling === 'low') return
  // A single slow paint must not change the quality. Sustained load lowers the cap
  // for this session without bouncing between two resolutions.
  slowTime = gap > 25 && gap < 200 ? slowTime + gap : Math.max(0, slowTime - gap * 2)
  if (slowTime < 500) return
  autoCeiling = renderTier() === 'high' ? 'medium' : 'low'
  slowTime = 0
}

function render(ctx: CanvasRenderingContext2D | null, now: number): void {
  if (!width || !height) return
  const budget = renderBudgets[renderTier()]
  const reduced = motionPreference.matches
  const dt = now - lastFrame
  if (dt < (reduced ? 95 : budget.interval)) return
  lastFrame = now

  const smoothing = reduced ? 1 : 1 - Math.exp(-dt / 210)
  energy += (props.visual.energyIntensity - energy) * smoothing
  modeCount += (props.visual.stringCount - modeCount) * smoothing
  growth += (props.visual.spaceGrowth - growth) * smoothing
  storyTime += Math.min(65, dt) / 1000
  const phase = props.visual.phase
  if (!activeTransition && (phase === '0A' || phase === '0B')) {
    prepareAmbient()
    if (drawAmbient(now, dt, phase)) {
      setAmbientVisible(true)
      return
    }
  }
  if (!activeTransition) {
    setAmbientVisible(false)
  }
  const live = readLayer()
  let direction = stillDirection
  let shot: Parameters<typeof drawUniverse>[1]['shot'] = null
  let layers = [live]
  let time = reduced ? 0 : storyTime
  let covered = false
  let directed: { t: number; energy: number; frame: ReturnType<typeof directExpansion> } | null = null
  if (activeTransition && expansionState.value !== 'revealing') {
    const { effect, started, duration, preview, source, camera, returnMs, prototype, sample, director } = activeTransition
    const elapsed = now - started
    if (sample && !reduced) time = sample.time + elapsed / 1000
    const chapterDuration = prototype === 'finale' ? (reduced ? phase0Chapter.stillDuration : phase0Chapter.duration) : 0
    const remainingCamera = 1 - (returnMs === 0 || reduced ? 1 : smoothstep(0, returnMs, elapsed))
    zoom.value = 1 + (camera.zoom - 1) * remainingCamera
    panX = camera.x * remainingCamera
    panY = camera.y * remainingCamera
    clampPan()
    const shotElapsed = elapsed - returnMs
    const progress = duration > 0 ? clamp(shotElapsed / duration) : 1
    if (expansionState.value === 'centering' || expansionState.value === 'loading') {
      layers = [source]
      if (elapsed >= returnMs || reduced) expansionState.value = 'loading'
      if (drawAmbient(now, dt, '0A', source.energy)) {
        setAmbientVisible(true)
        return
      }
    } else if (shotElapsed >= duration + chapterDuration || reduced && returnMs > 0 && !expansionState.value) {
      finishTransition()
    } else if (director && elapsed >= returnMs) {
      const destination = { ...(sample?.layer ?? live), kind: effect.to }
      const t = shotElapsed / 1000
      if (reduced) {
        layers = [destination]
      } else {
        const frame = directExpansion(t)
        const revealed = smoothstep(4.87, 5.89, t)
        const restore = smoothstep(6.62, 7, t)
        layers = [
          { ...source, strength: 1 - revealed },
          { ...destination, strength: revealed * (1 - restore) },
          { ...live, strength: restore },
        ]
        directed = { t, energy: source.energy, frame }
        emit('director-caption', frame.caption)
      }
    } else if (elapsed >= returnMs) {
      direction = reduced ? {
        ...stillDirection, mix: expansionState.value === 'fallback' ? smoothstep(0, 1, progress) : 1,
      } : directShot(effect, progress)
      if (!reduced) shot = { to: effect.to, progress }
      const restore = preview && !reduced ? smoothstep(0.83, 1, progress) : 0
      const destination = sample ? { ...sample.layer, kind: effect.to } : readLayer(effect.to)
      // The final successful unlock can be published on the same frame as settlement.
      if (effect.to === 'entry') source.particles = destination.particles
      layers = [
        { ...source, strength: (1 - direction.mix) * (1 - restore) },
        { ...destination, strength: direction.mix * (1 - restore) },
        { ...(sample?.layer ?? live), strength: restore },
      ]
      if (prototype) {
        const chapter = chapterDuration ? clamp((shotElapsed - duration) / chapterDuration) : 0
        const { field, title, quiet } = experimentEnvelope(prototype, progress, chapter, reduced)
        const pixels = budget.detail > 0.9 ? 300_000 : budget.detail > 0.6 ? 180_000 : 95_000
        covered = drawExperiment({
          width, height, pixels, depthSamples: budget.detail > 0.9 ? 24 : budget.detail > 0.6 ? 17 : 12,
          shot: prototype, progress: reduced && chapter === 0 ? 0.7 : progress,
          quiet, time, direction, source, destination,
        }, field)
        if (renderer) showChapter(title)
      }
    } else if (!preview) {
      layers = [source]
    } else {
      // A preview from a different stage blends into the first shot during recentering.
      const mix = smoothstep(0.32, 1, 1 - remainingCamera)
      layers = [{ ...(sample?.layer ?? live), strength: 1 - mix }, { ...source, strength: mix }]
    }
  }

  if (covered || !ctx) return
  const density = Math.min(window.devicePixelRatio || 1, budget.dpr, Math.sqrt(budget.pixels / (width * height)))
  const pixelWidth = Math.max(1, Math.floor(width * density))
  const pixelHeight = Math.max(1, Math.floor(height * density))
  if (ctx.canvas.width !== pixelWidth || ctx.canvas.height !== pixelHeight) {
    ctx.canvas.width = pixelWidth
    ctx.canvas.height = pixelHeight
  }
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0)

  if (fxDrawn) clearFx()
  if (feedback && now - feedback.since > (reduced ? 320 : 1050)) feedback = null
  if (!directed || directed.frame.cover < 0.999) drawUniverse(ctx, {
    width, height, zoom: zoom.value, panX, panY,
    time,
    detail: budget.detail,
    direction, shot, layers, selected: selection.value,
    feedback: feedback && { kind: feedback.kind, strength: reduced ? 0.38 :
      1 - smoothstep(0, 1050, now - feedback.since) },
  }, objects)
  if (directed) {
    drawDirectorExpansion(ctx, width, height, directed.t, directed.frame, budget.detail, directed.energy)
  }

  if (selection.value !== null && !objects.some(({ id }) => id === selection.value)) {
    selection.value = null
  }
  if (pulse) {
    const elapsed = clamp((now - pulse.since) / 480)
    if (elapsed >= 1) pulse = null
    else {
      ctx.beginPath()
      ctx.arc(pulse.x, pulse.y, reduced ? 9 : 5 + elapsed * 13, 0, Math.PI * 2)
      ctx.strokeStyle = 'rgba(255,181,141,' + (1 - elapsed) * 0.66 + ')'
      ctx.lineWidth = 1
      ctx.stroke()
    }
  }
}

function scheduleCanvas(): void {
  if (frameId !== null || (!canvasAvailable && !ambient) || document.hidden ||
      expansionState.value === 'playing' || expansionState.value === 'revealing') return
  frameId = requestAnimationFrame(now => {
    frameId = null
    if (canvasAvailable && context?.isContextLost?.()) onContextLost()
    try {
      monitorCadence(now)
      render(canvasAvailable ? context : null, now)
    } catch (error) {
      onContextLost()
      console.warn('宇宙场景渲染已中断', error)
    }
    scheduleCanvas()
  })
}

function stopCanvas(): void {
  if (frameId !== null) cancelAnimationFrame(frameId)
  frameId = null
}

function onVisibilityChange(): void {
  const now = performance.now()
  if (document.hidden) {
    hiddenSince ??= now
    stopCanvas()
    return
  }
  if (hiddenSince !== null && activeTransition) activeTransition.started += now - hiddenSince
  hiddenSince = null
  lastFrame = now
  lastCallback = now
  slowTime = 0
  scheduleCanvas()
}

function onContextLost(): void {
  canvasAvailable = false
  clearPointers()
  if (!ambient && expansionState.value !== 'playing' && expansionState.value !== 'revealing') {
    stopCanvas()
    finishTransition()
  }
}

function onContextRestored(): void {
  canvasAvailable = Boolean(context)
  scheduleCanvas()
}

onMounted(() => {
  const element = canvas.value
  if (!element) return
  context = element.getContext('2d', { alpha: false })
  canvasAvailable = Boolean(context && !context.isContextLost?.())
  observer.observe(element)
  motionPreference.addEventListener('change', onMotionChange)
  document.addEventListener('visibilitychange', onVisibilityChange)
  onVisibilityChange()
})

onBeforeUnmount(() => {
  canvasAvailable = false
  motionPreference.removeEventListener('change', onMotionChange)
  document.removeEventListener('visibilitychange', onVisibilityChange)
  stopCanvas()
  observer.disconnect()
  clearPointers()
  dropAmbient()
  finishTransition()
  fxContext = null
  context = null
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
      @contextrestored="onContextRestored"
      @keydown="onKeydown"
    >
      当前浏览器无法显示 Canvas 宇宙场景。
    </canvas>
    <canvas
      v-if="visual.phase === '0A' || visual.phase === '0B'"
      ref="ambientCanvas"
      class="ambient-field"
      :style="{ opacity: ambientVisible ? 1 : 0 }"
      aria-hidden="true"
      @webglcontextlost="onAmbientContextLost"
      @webglcontextrestored="onAmbientContextRestored"
    ></canvas>
    <canvas ref="fxCanvas" class="fx-field" aria-hidden="true"></canvas>
    <canvas v-if="experimental" ref="experimentCanvas" class="experiment-field" aria-hidden="true"
      @webglcontextlost="disableExperiment"></canvas>
    <ExpansionCinematic
      v-if="expansionState === 'loading' || expansionState === 'playing' || expansionState === 'revealing'"
      :budget="renderBudgets[renderTier()]"
      :reduced="reducedMotion"
      @start="onExpansionStart"
      @reveal="onExpansionReveal"
      @complete="finishTransition"
      @unavailable="onExpansionUnavailable"
    />
    <button v-if="expansionState" ref="skipButton" class="chrome-button expansion-skip" type="button"
      @click="finishTransition" @keydown.esc.stop.prevent="finishTransition">{{ NAMES.skipCinematic }}</button>
    <ChapterCard v-if="chapterStrength > 0" :copy="phase0Chapter.copy" :strength="chapterStrength" />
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
canvas.experiment-field { opacity: 0; pointer-events: none; }
canvas.ambient-field { opacity: 0; pointer-events: none; transition: opacity 220ms linear; }
canvas.fx-field { pointer-events: none; }
@media (prefers-reduced-motion: reduce) {
  canvas.ambient-field { transition: none; }
}
.expansion-skip {
  position: fixed;
  z-index: 5;
  top: max(14px, env(safe-area-inset-top));
  right: max(14px, env(safe-area-inset-right));
  pointer-events: auto;
}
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
