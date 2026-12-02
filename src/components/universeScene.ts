import { NAMES } from '../config/names'
import type { Phase } from '../config'

export type SceneKind = 'singularity' | 'expansion' | 'inflation' | 'reheat' | 'entry'

export const phaseScene: Record<Phase, SceneKind> = {
  '0A': 'singularity', '0B': 'expansion', '0C': 'inflation', '0D': 'reheat', complete: 'entry',
}

export interface StageTransition {
  from: SceneKind
  to: SceneKind
  durationMs: number
  label: string
  title: string
}

export const expansionTransition: StageTransition = {
  from: 'singularity',
  to: 'expansion',
  durationMs: 2900,
  label: '0A → 0B',
  title: NAMES.transitions.expansion,
}

export const stageTransitions: Record<Exclude<Phase, '0A'>, StageTransition> = {
  '0B': expansionTransition,
  '0C': { from: 'expansion', to: 'inflation', durationMs: 1400, label: '0B → 0C', title: NAMES.transitions.inflation },
  '0D': { from: 'inflation', to: 'reheat', durationMs: 1700, label: '0C → 0D', title: NAMES.transitions.reheat },
  complete: { from: 'reheat', to: 'entry', durationMs: 1400, label: '0D → ' + NAMES.nextStage, title: NAMES.transitions.settlement },
}

export interface SceneObject {
  id: number
  x: number
  y: number
}

export interface SceneFrame {
  width: number
  height: number
  zoom: number
  panX: number
  panY: number
  time: number
  energy: number
  modeCount: number
  growth: number
  expansion: number
  unfolding: number
  inflation: number
  reheat: number
  particleTypes: number
  selected: number | null
}

const TAU = Math.PI * 2
const SIGNAL_ID = -1
let spacetimeGrid: Path2D | undefined

export function smoothstep(start: number, end: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)))
  return t * t * (3 - 2 * t)
}

function glow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rgb: string,
  opacity: number,
): void {
  const color = ctx.createRadialGradient(x, y, 0, x, y, radius)
  color.addColorStop(0, `rgba(${rgb}, ${opacity})`)
  color.addColorStop(0.34, `rgba(${rgb}, ${opacity * 0.28})`)
  color.addColorStop(1, `rgba(${rgb}, 0)`)
  ctx.fillStyle = color
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

function traceSignal(ctx: CanvasRenderingContext2D, time: number, energy: number): void {
  ctx.beginPath()
  for (let x = -135; x <= 135; x += 1.5) {
    const envelope = Math.exp(-Math.pow(x / (25 + energy * 11), 2))
    const carrier = Math.sin(x * 0.27 - time * 1.35)
    const beat = 0.7 + 0.22 * Math.sin(x * 0.14 + time * 1.6)
    const y = carrier * envelope * beat * (13 + 24 * energy)
    if (x === -135) ctx.moveTo(x, y)
    else ctx.lineTo(x, y)
  }
  ctx.stroke()
}

function drawSingularity(ctx: CanvasRenderingContext2D, frame: SceneFrame): void {
  const { time, energy, unfolding } = frame
  ctx.save()
  ctx.globalAlpha = 1 - frame.expansion
  ctx.scale(1 + unfolding * 0.22, 1 + unfolding * 0.22)
  glow(ctx, 0, 0, 179, '97, 49, 45', 0.29 + energy * 0.23)
  glow(ctx, 0, 0, 78, '174, 77, 47', 0.11 + energy * 0.27)

  // Gapped instrument rings frame the localized vacuum signal.
  for (const [index, radius] of [39, 74, 115, 151].entries()) {
    ctx.beginPath()
    for (let quadrant = 0; quadrant < 4; quadrant += 1) {
      const start = quadrant * TAU / 4
      ctx.moveTo(radius * Math.cos(start + 0.07), radius * Math.sin(start + 0.07))
      ctx.arc(0, 0, radius, start + 0.07, start + TAU / 4 - 0.07)
    }
    ctx.strokeStyle = index < 2 ? '#543638' : '#30303a'
    ctx.lineWidth = 0.75
    ctx.stroke()
  }

  ctx.beginPath()
  for (let tick = 0; tick < 72; tick += 1) {
    const angle = tick * TAU / 72
    const outer = tick % 9 === 0 ? 165 : 158
    ctx.moveTo(Math.cos(angle) * 155, Math.sin(angle) * 155)
    ctx.lineTo(Math.cos(angle) * outer, Math.sin(angle) * outer)
  }
  ctx.strokeStyle = '#4b4146'
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(-177, 0)
  ctx.lineTo(-152, 0)
  ctx.moveTo(152, 0)
  ctx.lineTo(177, 0)
  ctx.moveTo(0, -177)
  ctx.lineTo(0, -152)
  ctx.moveTo(0, 152)
  ctx.lineTo(0, 177)
  ctx.strokeStyle = '#876760'
  ctx.stroke()

  ctx.rotate(-0.085)
  const ink = ctx.createLinearGradient(-135, 0, 135, 0)
  ink.addColorStop(0, 'rgba(240,132,102,0)')
  ink.addColorStop(0.22, 'rgba(241,140,108,.40)')
  ink.addColorStop(0.5, '#ffe0b5')
  ink.addColorStop(0.78, 'rgba(241,140,108,.40)')
  ink.addColorStop(1, 'rgba(240,132,102,0)')
  ctx.strokeStyle = ink
  ctx.shadowColor = '#ff9162'
  ctx.shadowBlur = 11 + energy * 11
  ctx.lineWidth = 1.15 + energy
  traceSignal(ctx, time, energy)
  ctx.restore()
}

function project(u: number, v: number): { x: number; y: number } {
  const warp = Math.exp(-(u * u + v * v) / 30)
  return {
    x: u + v * 0.42 - u * warp * 0.19,
    y: v * 0.63 - u * 0.19 + warp * 1.20,
  }
}

function createSpacetimeGrid(): Path2D {
  const path = new Path2D()
  for (let line = -11; line <= 11; line += 1) {
    for (const horizontal of [true, false]) {
      for (let step = -12; step <= 12; step += 0.5) {
        const point = horizontal ? project(step, line) : project(line, step)
        if (step === -12) path.moveTo(point.x, point.y)
        else path.lineTo(point.x, point.y)
      }
    }
  }
  return path
}

function drawExpansion(
  ctx: CanvasRenderingContext2D,
  frame: SceneFrame,
  objects: SceneObject[],
  centerX: number,
  centerY: number,
  screenScale: number,
): void {
  const { time, energy, modeCount, growth, expansion, unfolding } = frame
  const spacing = 31 * (0.56 + 0.44 * unfolding) * (1 + growth * 0.71)
  ctx.save()
  ctx.globalAlpha = expansion
  glow(ctx, 0, 18, 310, '33, 87, 107', 0.28)
  if (frame.inflation > 0) glow(ctx, 0, 25, 270, '87, 71, 139', frame.inflation * 0.38)
  if (frame.reheat > 0) glow(ctx, 0, 26, 255, '169, 105, 73', frame.reheat * 0.30)
  // The same coordinates are projected farther apart as the metric grows.
  spacetimeGrid ??= createSpacetimeGrid()
  ctx.save()
  ctx.scale(spacing, spacing)
  const gridInk = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 12)
  gridInk.addColorStop(0, 'rgba(92,173,188,.50)')
  gridInk.addColorStop(0.65, 'rgba(63,110,136,.34)')
  gridInk.addColorStop(1, 'rgba(63,110,136,0)')
  ctx.strokeStyle = gridInk
  ctx.lineWidth = 0.8 / spacing
  ctx.stroke(spacetimeGrid)
  ctx.restore()

  for (let index = 0; index < Math.ceil(modeCount); index += 1) {
    const angle = index * 2.399963 + 1.8
    const radius = 1.35 + 0.86 * Math.sqrt(index)
    const point = project(Math.cos(angle) * radius, Math.sin(angle) * radius)
    const x = point.x * spacing
    const y = point.y * spacing
    const phase = time * (1.5 + (index % 5) * 0.2) + index * 2.4
    const visibility = Math.min(1, modeCount - index)
    const strength = (0.72 + 0.28 * Math.sin(phase * 0.43)) * visibility

    ctx.save()
    ctx.translate(x, y)
    ctx.rotate(-0.55 + (index % 6) * 0.34)
    ctx.globalAlpha = expansion * strength
    ctx.strokeStyle = index % 3 === 0 ? '#ffe0b5' : '#a5e9e8'
    ctx.shadowColor = index % 3 === 0 ? '#ed9c71' : '#5cc9ec'
    ctx.shadowBlur = 7
    ctx.lineWidth = frame.selected === index ? 2.15 : 1.25
    ctx.beginPath()
    for (let step = -10; step <= 10; step += 1) {
      const envelope = 1 - (step / 10) ** 2
      const vibration = Math.sin(step * 0.52 + phase) * envelope * (2.1 + 1.4 * energy)
      if (step === -10) ctx.moveTo(step, vibration)
      else ctx.lineTo(step, vibration)
    }
    ctx.stroke()
    ctx.restore()
    if (visibility > 0.08 && expansion > 0.5) {
      objects.push({ id: index, x: centerX + x * screenScale, y: centerY + y * screenScale })
    }
  }
  if (frame.reheat > 0) {
    const radius = 52 + 90 * frame.reheat
    ctx.strokeStyle = '#f5ad7c'
    ctx.globalAlpha = frame.reheat * 0.25
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(0, 30, radius, radius * 0.47, -0.22, 0.2, Math.PI * 1.85)
    ctx.stroke()
    for (let index = 0; index < frame.particleTypes; index += 1) {
      const phase = index * 2.399963 + time * 0.14
      const radius = 1.8 + 1.08 * Math.sqrt(index)
      const point = project(Math.cos(phase) * radius, Math.sin(phase) * radius)
      const x = point.x * spacing
      const y = point.y * spacing
      ctx.globalAlpha = frame.reheat * (0.68 + 0.28 * Math.sin(index * 4 + time))
      ctx.strokeStyle = index % 2 ? '#ffba88' : '#a9e7e2'
      ctx.beginPath()
      ctx.moveTo(x - 6, y + 2)
      ctx.lineTo(x + 6, y - 2)
      ctx.stroke()
      if (frame.reheat > 0.5) objects.push({ id: 100 + index, x: centerX + x * screenScale, y: centerY + y * screenScale })
    }
  }
  ctx.restore()
}

export function drawUniverse(ctx: CanvasRenderingContext2D, frame: SceneFrame, objects: SceneObject[]): void {
  const { width, height, panX, panY, zoom, expansion } = frame
  const centerX = width * 0.5 + panX
  const centerY = height / 2 + panY
  const screenScale = zoom * Math.min(1.32, width / 515, height / 390)
  ctx.fillStyle = '#08090e'
  ctx.fillRect(0, 0, width, height)
  objects.length = 0

  ctx.save()
  ctx.translate(centerX, centerY)
  ctx.scale(screenScale, screenScale)
  if (expansion < 1) {
    drawSingularity(ctx, frame)
    if (expansion < 0.5) objects.push({ id: SIGNAL_ID, x: centerX, y: centerY })
  }
  if (expansion > 0) drawExpansion(ctx, frame, objects, centerX, centerY, screenScale)
  ctx.restore()

  const selected = objects.find(({ id }) => id === frame.selected)
  if (!selected) return
  ctx.beginPath()
  ctx.setLineDash([3, 4])
  ctx.arc(selected.x, selected.y, 17, 0, TAU)
  ctx.strokeStyle = '#ffb58d'
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.setLineDash([])
}
