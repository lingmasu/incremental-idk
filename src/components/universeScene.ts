import { PARTICLES, type ParticleId } from '../config'
import { clamp, smoothstep, type FrameDirection, type SceneKind } from './universeTimeline'

export type VisualQuality = 'auto' | 'low' | 'medium' | 'high'

interface RenderBudget {
  detail: number
  interval: number
  dpr: number
  pixels: number
}

export const renderBudgets: Record<Exclude<VisualQuality, 'auto'>, RenderBudget> = {
  low: { detail: 0.48, interval: 29, dpr: 1, pixels: 760_000 },
  medium: { detail: 0.74, interval: 15, dpr: 1.5, pixels: 1_650_000 },
  high: { detail: 1, interval: 15, dpr: 2, pixels: 3_200_000 },
}

export interface SceneObject { id: number; x: number; y: number }

export interface SceneLayer {
  kind: SceneKind
  strength: number
  energy: number
  modes: number
  growth: number
  curvature: number
  inflationLevel: number
  reheatProgress: number
  particles: readonly ParticleId[]
}

export interface SceneFrame {
  width: number
  height: number
  zoom: number
  panX: number
  panY: number
  time: number
  detail: number
  direction: FrameDirection
  shot: { to: SceneKind; progress: number } | null
  layers: readonly SceneLayer[]
  feedback: { kind: FeedbackKind; strength: number } | null
  selected: number | null
}

export type FeedbackKind = 'condense' | 'curvature' | 'inflation' | 'particle'

const TAU = Math.PI * 2
const INKS = {
  pearl: '#dadbf0', ice: '#58bfff', teal: '#66e3e6', iris: '#9a82ff',
  gold: '#ffbc79', heat: '#ff713d', lavender: '#c38eff', mint: '#9bf7c9',
}
type Ink = keyof typeof INKS

// Shared immutable samples keep successive frames coherent and cap drawing work.
let seed = 47013
function random(): number {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0
  return seed / 4294967296
}
const samples = Array.from({ length: 460 }, () => [random(), random(), random(), random()] as const)
const particleSlots = new Map(PARTICLES.map(({ id }, slot) => [id, slot] as const))
const sprites = new Map<Ink, HTMLCanvasElement>()

function glow(ctx: CanvasRenderingContext2D, ink: Ink, x: number, y: number, rx: number, ry = rx): void {
  let sprite = sprites.get(ink)
  if (!sprite) {
    sprite = document.createElement('canvas')
    sprite.width = sprite.height = 128
    const paint = sprite.getContext('2d')
    if (!paint) return
    const gradient = paint.createRadialGradient(64, 64, 0, 64, 64, 64)
    gradient.addColorStop(0, INKS[ink])
    gradient.addColorStop(0.27, INKS[ink] + '62')
    gradient.addColorStop(0.64, INKS[ink] + '13')
    gradient.addColorStop(1, INKS[ink] + '00')
    paint.fillStyle = gradient
    paint.fillRect(0, 0, 128, 128)
    sprites.set(ink, sprite)
  }
  ctx.drawImage(sprite, x - rx, y - ry, rx * 2, ry * 2)
}

function stroke(ctx: CanvasRenderingContext2D, color: string | CanvasGradient, width: number): void {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.stroke()
}

function rim(r: number, t: number, drift: number): number {
  return r * (1 + drift * (Math.sin(t * 3 + r * 0.054) + 0.47 * Math.sin(t * 7 - r * 0.04)))
}

function vacuum(
  ctx: CanvasRenderingContext2D, layer: SceneLayer, time: number, detail: number, cue: number,
): void {
  const { strength } = layer
  const charge = clamp(layer.energy * 3.2)
  const radius = 24 + charge * 22 - cue * 14
  const t = time * 0.21
  ctx.globalAlpha = strength * (0.11 + charge * 0.12 + cue * 0.2)
  glow(ctx, 'iris', -23, 10, 190, 129)
  glow(ctx, 'pearl', 0, 0, radius * 2.1)
  ctx.globalAlpha = strength
  const rimLight = ctx.createLinearGradient(-radius, -radius, radius, radius)
  rimLight.addColorStop(0, '#fde4c3d9')
  rimLight.addColorStop(0.42, '#b8c8f22b')
  rimLight.addColorStop(0.73, '#e2dafa90')
  rimLight.addColorStop(1, '#85749c18')
  const bands = 5 + Math.round(10 * detail)
  for (let j = bands; j >= 0; j--) {
    const r = radius + j * (1.5 + j * 0.19)
    ctx.globalAlpha = strength * (0.19 + charge * 0.43 + cue * 0.37) * (1 - j / (bands + 2))
    ctx.beginPath()
    for (let i = 0; i <= 80; i++) {
      const a = i * TAU / 80
      const w = rim(r, a + t, 0.033 + j * 0.005)
      const x = w * Math.cos(a)
      const y = (0.9 * w + j * 0.4) * Math.sin(a) - x * 0.17
      if (i === 0) ctx.moveTo(x, y)
      else ctx.lineTo(x, y)
    }
    stroke(ctx, rimLight, j === 0 ? 1.65 : 0.66)
  }
  const count = Math.round((90 + charge * 240 + cue * 80) * detail)
  for (let band = 0; band < 3; band++) {
    ctx.beginPath()
    for (let i = band; i < count; i += 3) {
      const [a, depth, fleck, drift] = samples[i]!
      const angle = a * TAU + t * (0.47 + depth) + 0.27 * Math.sin(depth * 19 + t)
      const r = radius + Math.pow(depth, 1.9) * (42 + charge * 149 + cue * 110)
      const x = Math.cos(angle) * r
      const y = Math.sin(angle) * r * (0.74 + 0.35 * drift) - x * 0.11
      const tail = fleck * fleck * (1 + cue * 8 + depth * 6)
      ctx.moveTo(x, y)
      ctx.lineTo(x + Math.cos(angle + 0.5) * tail + 0.5, y + Math.sin(angle + 0.5) * tail)
    }
    ctx.globalAlpha = strength * (0.16 + charge * 0.48 + cue * 0.34) * (1 - band * 0.22)
    stroke(ctx, ['#f4e2cd', '#c6c6e9', '#818eb8'][band]!, 0.8 + band * 0.18)
  }
  ctx.globalAlpha = strength
  const eclipse = ctx.createRadialGradient(0, 0, radius * 0.42, 0, 0, radius * 0.95)
  eclipse.addColorStop(0, '#03040a')
  eclipse.addColorStop(0.72, '#03040af0')
  eclipse.addColorStop(1, '#03040a00')
  ctx.fillStyle = eclipse
  ctx.fillRect(-radius, -radius, radius * 2, radius * 2)
}

function fabric(
  ctx: CanvasRenderingContext2D, layer: SceneLayer, time: number, detail: number, cue: number,
  mark: (id: number, x: number, y: number) => void,
): void {
  const { strength, curvature } = layer
  const t = time * 0.45
  const spread = 0.72 + layer.growth * 1.65 + cue * 0.47
  ctx.globalAlpha = strength * 0.29
  glow(ctx, 'ice', -142, 24, 304, 165)
  glow(ctx, 'iris', 151, -36, 300, 140)
  ctx.globalAlpha = strength * (0.12 + curvature * 0.09)
  glow(ctx, 'gold', 30, -8, 176, 118)
  const bands = Math.round(5 + detail * 12)
  for (let band = 0; band < 3; band++) {
    ctx.beginPath()
    const a = [-0.35, 0.28, -0.08][band]!
    for (let i = 0; i < bands; i++) {
      const lane = (i / (bands - 1) - 0.5) * 105
      for (let j = 0; j <= 52; j++) {
        const u = j / 52
        const x = (u - 0.5) * 790 * spread
        const envelope = Math.sin(Math.PI * u) ** 0.9
        const y = x * a + 0.28 * lane + envelope * (
          lane * (1.1 + Math.cos(7 * u - band * 1.9 + t * 0.64) * 0.65) +
          Math.sin(u * (6.4 + 4 * curvature) + band * 2.1 + t * 0.45) * (25 + 59 * curvature) +
          Math.sin(26 * u + t + lane * 0.017) * (5 + 11 * curvature)
        )
        if (j === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
    }
    const gradient = ctx.createLinearGradient(-375 * spread, 0, 375 * spread, 0)
    for (const [stop, value] of [[0, '#17214700'], [0.23, '#3058b5'],
      [0.52, ['#88e8fb', '#c6b0ff', '#ffca89'][band]!], [0.77, '#4b65b9'], [1, '#17214700']] as const) {
      gradient.addColorStop(stop, value)
    }
    ctx.globalAlpha = strength * (0.11 + curvature * 0.17 + cue * 0.12)
    stroke(ctx, gradient, band === 2 ? 3.4 : 5)
    ctx.globalAlpha = strength * (0.34 + curvature * 0.26 + cue * 0.12)
    stroke(ctx, gradient, band === 2 ? 0.69 : 0.82)
  }
  const modes = layer.modes
  for (let i = 0; i < modes; i++) {
    const [a, b, c] = samples[i + 65]!
    const x = (a - 0.5) * 580 * spread
    const y = (b - 0.5) * 212 + Math.sin(x * 0.017 + t * 0.68) * 27
    const angle = c * Math.PI + t * 0.22
    const sine = Math.sin(angle)
    const cosine = Math.cos(angle)
    const warm = i % 4 === 0
    ctx.globalAlpha = strength * (0.5 + 0.23 * Math.sin(t + c * TAU))
    glow(ctx, warm ? 'gold' : 'teal', x, y, 12)
    ctx.beginPath()
    for (let j = -8; j <= 8; j++) {
      const wave = (1 - (j / 8) ** 2) * Math.sin(j * 0.65 + t * (2 + curvature * 2) + i) * 4.8
      const sx = x + j * cosine - wave * sine
      const sy = y + j * sine + wave * cosine
      if (j === -8) ctx.moveTo(sx, sy)
      else ctx.lineTo(sx, sy)
    }
    stroke(ctx, warm ? '#ffe0ab' : '#a8f4fc', 1.15)
    if (strength > 0.58) mark(i, x, y)
  }
}

function throat(
  ctx: CanvasRenderingContext2D, layer: SceneLayer, time: number, detail: number, cue: number,
): void {
  const { strength, growth, inflationLevel: level, reheatProgress } = layer
  const metric = clamp((growth - 0.23) / 0.77)
  const spread = 0.21 + metric * 0.79
  const t = time * 0.52
  const endX = 245 + metric * 170
  const reach = endX + 300
  const radius = (u: number) => 15 + u * (33 + 32 * metric) + u ** (2.7 - 0.6 * metric) * (64 + 117 * metric)
  const axis = (u: number) => 65 - 123 * u + Math.sin(u * 4.9 + t * 0.23) * (10 + 15 * metric)
  ctx.globalAlpha = strength * (0.26 + 0.22 * metric)
  glow(ctx, 'ice', endX * 0.65, -40, 350, 215)
  glow(ctx, 'iris', -122, 45, 245, 120)
  ctx.globalAlpha = strength * (0.11 + reheatProgress * 0.35 + cue * 0.19)
  glow(ctx, 'gold', -250, 60, 130, 83)
  const bands = 1 + Number(level >= 2) + Number(level >= 3)
  const rings = Math.round(8 + detail * 11)
  const guideCount = Math.round(10 + detail * 17)
  const gradient = ctx.createLinearGradient(-323, 42, endX, -39)
  gradient.addColorStop(0, '#cf94e62b')
  gradient.addColorStop(0.27, '#857dcc')
  gradient.addColorStop(0.69, '#70c5f7')
  gradient.addColorStop(1, '#a4f1ffd9')
  for (let sheet = bands - 1; sheet >= 0; sheet--) {
    const fringe = sheet * (0.18 + metric * 0.12)
    const shift = (-1) ** sheet * 57 * sheet
    ctx.beginPath()
    for (let i = 0; i < guideCount; i++) {
      const a = i * TAU / guideCount
      for (let j = 0; j <= 30; j++) {
        const u = j / 30
        const r = radius(u) * (1 + fringe)
        const angle = a + u * (0.85 + spread) + t * (0.15 + sheet * 0.03)
        const x = -300 + reach * u + Math.cos(angle) * r * (0.09 + 0.2 * spread)
        const y = axis(u) + Math.sin(angle) * r * (0.7 + 0.17 * Math.cos(angle)) + shift * u * u
        if (j === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
    }
    ctx.globalAlpha = strength * (sheet ? 0.16 : 0.46) * (0.78 + cue * 0.22)
    stroke(ctx, gradient, sheet ? 0.65 : 0.9)
    ctx.globalAlpha = strength * (sheet ? 0.11 : 0.52)
    ctx.beginPath()
    for (let i = 0; i < rings; i++) {
      const u = ((i + t * (0.53 + 0.72 * spread)) / rings % 1) ** 1.23
      const r = radius(u) * (1 + fringe)
      const x = -300 + reach * u
      const y = axis(u) + shift * u * u
      const rx = r * (0.125 + 0.22 * spread)
      const ry = r * 0.77
      ctx.moveTo(x + rx * Math.cos(0.16), y + rx * Math.sin(0.16))
      ctx.ellipse(x, y, rx, ry, 0.16, 0, TAU)
    }
    stroke(ctx, gradient, sheet ? 0.7 : 1.25)
  }
  ctx.beginPath()
  const flecks = Math.round((73 + 135 * metric) * detail)
  for (let i = 0; i < flecks; i++) {
    const [a, b, c] = samples[155 + i]!
    const u = (b + t * (0.08 + 0.1 * metric) + cue * 0.12) % 1
    const r = radius(u) * (0.68 + 0.28 * c)
    const angle = a * TAU + u + t * 0.19
    const x = -300 + reach * u + Math.cos(angle) * r * 0.23
    const y = axis(u) + Math.sin(angle) * r * 0.76
    ctx.moveTo(x, y)
    ctx.lineTo(x - (1 + cue * 13 + metric * 6) * c, y + 0.93)
  }
  ctx.globalAlpha = strength * (0.46 + 0.31 * cue)
  stroke(ctx, '#a1dcff', 1.1)
  const crest = -300 + reach * (0.58 + 0.24 * metric)
  ctx.globalAlpha = strength * (0.18 + 0.29 * reheatProgress + 0.22 * cue)
  glow(ctx, level >= 2 ? 'teal' : 'ice', crest, axis(0.66), 110 + 35 * metric, 91 + 91 * metric)
  if (level >= 3) {
    ctx.globalAlpha = strength * (0.33 + cue * 0.38)
    glow(ctx, 'teal', endX, axis(1), 156, 225)
  }
}

function trackInk(slot: number): Ink {
  if (slot < 6) return 'lavender'
  if (slot < 12) return 'mint'
  if (slot < 16) return 'gold'
  return slot === 16 ? 'pearl' : 'iris'
}

function tracks(
  ctx: CanvasRenderingContext2D, layer: SceneLayer, time: number, cue: number, registered: boolean,
  mark: (id: number, x: number, y: number) => void,
): void {
  for (const particle of layer.particles) {
    const slot = particleSlots.get(particle)!
    const [a, b, c, d] = samples[slot + 18]!
    const ink = trackInk(slot)
    const angle = slot * 2.39996 + (registered ? 0 : time * 0.067)
    const radius = registered ? 80 + 39 * (slot % 4) : 62 + 135 * b
    const x = Math.cos(angle) * radius * 1.64
    const y = Math.sin(angle) * radius * (registered ? 0.73 : 0.51) - x * 0.2
    const tx = Math.cos(angle + 0.83) * (28 + d * 54)
    const ty = Math.sin(angle + 0.83) * (22 + c * 24)
    ctx.globalAlpha = layer.strength * (0.29 + cue * 0.24)
    glow(ctx, ink, x, y, 27 + cue * 18)
    ctx.globalAlpha = layer.strength * (0.61 + 0.23 * Math.sin(time * 1.44 + a * TAU))
    ctx.beginPath()
    ctx.moveTo(x - tx, y - ty)
    if (slot < 6 || slot >= 16) {
      ctx.quadraticCurveTo(x - ty * 0.8, y + tx * 0.65, x, y)
    } else if (slot < 12) {
      ctx.lineTo(x - tx * 0.37, y - ty * 0.25)
      ctx.lineTo(x, y)
      ctx.moveTo(x - tx * 0.78, y - ty * 0.7)
      ctx.lineTo(x - tx * 0.71, y - ty * 0.42)
    } else {
      ctx.lineTo(x - tx * 0.57, y - ty * 0.55)
      ctx.moveTo(x - tx * 0.45, y - ty * 0.45)
      ctx.lineTo(x, y)
    }
    stroke(ctx, INKS[ink], 1.24 + cue * 0.5)
    ctx.beginPath()
    if (slot < 6) {
      ctx.moveTo(x - 3, y + 2)
      ctx.lineTo(x + 2, y - 4)
      ctx.lineTo(x + 4, y + 3)
      ctx.closePath()
    } else if (slot < 12) {
      ctx.moveTo(x - 3, y + 2)
      ctx.lineTo(x + 3, y - 2)
    } else if (slot < 16) {
      ctx.rect(x - 2.4, y - 2.4, 4.8, 4.8)
    } else {
      ctx.arc(x, y, 3, 0, TAU)
    }
    stroke(ctx, INKS[ink], 1.2)
    if (layer.strength > 0.58) mark(100 + slot, x, y)
  }
}

function thermal(
  ctx: CanvasRenderingContext2D, layer: SceneLayer, time: number, detail: number, cue: number,
): void {
  const { strength, energy } = layer
  const t = time * 0.41
  ctx.globalAlpha = strength * (0.35 + energy * 0.12 + cue * 0.14)
  glow(ctx, 'heat', -93, 26, 408, 181)
  glow(ctx, 'ice', 175, -52, 304, 138)
  glow(ctx, 'gold', -37, 12, 136 + cue * 54, 95)
  const bands = Math.round(12 + 14 * detail)
  const fine = detail > 0.6 ? 86 : 60
  const gradient = ctx.createLinearGradient(-370, 93, 376, -104)
  gradient.addColorStop(0, '#421e4b00')
  gradient.addColorStop(0.24, '#ff6545')
  gradient.addColorStop(0.47, '#ffd4a1')
  gradient.addColorStop(0.59, '#c0d9ff')
  gradient.addColorStop(0.8, '#6779c3')
  gradient.addColorStop(1, '#6f46bc00')
  // Broken caustics on one tilted thermal front, lit from opposite sides.
  for (let family = 0; family < 3; family++) {
    ctx.beginPath()
    for (let i = family; i < bands; i += 3) {
      const depth = i / bands
      const radius = 0.9 + 1.4 * depth
      for (let j = 0; j <= fine; j++) {
        const a = j / fine * TAU - 0.8 + t * (0.19 + depth * 0.21)
        const curl = 1 + 0.15 * Math.sin(3 * a + t * 0.9 + depth * 4) +
          0.11 * Math.sin(7 * a - t + i * 0.41) + 0.047 * Math.sin(16 * a + i * 0.44 + t)
        const x = -23 + 173 * Math.cos(a) * radius * curl
        const y = (49 + 24 * depth) * Math.sin(a) * radius * curl - 0.2 * x +
          17 * Math.sin(x * 0.014 + depth * 2.6 - t * 0.5)
        if (j === 0 || (j + i * 3) % 27 === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
    }
    ctx.globalAlpha = strength * (0.08 + cue * 0.09)
    stroke(ctx, gradient, 7.5)
    ctx.globalAlpha = strength * (0.27 + 0.18 * energy + cue * 0.28)
    stroke(ctx, gradient, 0.68 + family * 0.32)
  }
  const count = Math.round((123 + energy * 122 + cue * 80) * detail)
  for (let band = 0; band < 3; band++) {
    ctx.beginPath()
    for (let i = band; i < count; i += 3) {
      const [a, b, c, d] = samples[i]!
      const front = (a + t * (0.09 + 0.12 * d)) % 1
      const p = b * TAU + t * 0.19
      const r = 27 + front ** 0.82 * 334
      const x = Math.cos(p) * r - 27
      const y = Math.sin(p) * r * (0.26 + c * 0.39) - x * 0.24
      const tail = (1 + d * (8 + cue * 11)) * (0.5 + front)
      ctx.moveTo(x, y)
      ctx.lineTo(x - tail * Math.cos(p), y - tail * (0.41 * Math.sin(p) - 0.24 * Math.cos(p)))
    }
    ctx.globalAlpha = strength * (0.26 + energy * 0.24 + cue * 0.26)
    stroke(ctx, ['#ffb28a', '#92cffe', '#e1a3d5'][band]!, 0.77)
  }
}

function registration(ctx: CanvasRenderingContext2D, strength: number, cue: number): void {
  ctx.globalAlpha = strength * (0.36 + cue * 0.23)
  glow(ctx, 'ice', 0, 0, 350, 204)
  ctx.globalAlpha = strength * (0.39 + cue * 0.22)
  ctx.beginPath()
  for (let i = 0; i < 7; i++) {
    const r = 58 + i * 28
    const ry = 0.52 * r
    const tilt = -0.27
    for (let j = 0; j < 4; j++) {
      const a = j * TAU / 4 + 0.052
      const x = r * Math.cos(a)
      const y = ry * Math.sin(a)
      ctx.moveTo(x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt))
      ctx.ellipse(0, 0, r, ry, tilt, a, a + 1.43)
    }
  }
  stroke(ctx, '#73a4d7', 0.84)
  ctx.beginPath()
  ctx.moveTo(-262, 72)
  ctx.lineTo(262, -72)
  ctx.moveTo(-33, -133)
  ctx.lineTo(33, 133)
  stroke(ctx, '#576f94', 0.65)
}

function response(ctx: CanvasRenderingContext2D, { kind, strength }: NonNullable<SceneFrame['feedback']>): void {
  const radius = 30 + (1 - strength) * (kind === 'condense' ? 81 : 172)
  const ink = { condense: 'teal', curvature: 'iris', inflation: 'ice', particle: 'gold' }[kind] as Ink
  ctx.globalAlpha = strength * (kind === 'condense' ? 0.31 : 0.45)
  glow(ctx, ink, kind === 'inflation' ? 126 : 0, 0, radius * 1.7, radius * 0.69)
  ctx.beginPath()
  ctx.ellipse(0, 0, radius, radius * 0.4, -0.24, 0.23, 2.75)
  ctx.ellipse(0, 0, radius * 0.9, radius * 0.35, -0.24, 3.33, 6.02)
  stroke(ctx, INKS[ink], 1.07)
}

function shotAccent(
  ctx: CanvasRenderingContext2D, { to, progress: p }: NonNullable<SceneFrame['shot']>,
): void {
  const light = smoothstep(0.22, 0.49, p) * (1 - smoothstep(0.56, 0.88, p))
  if (light < 0.008) return
  ctx.save()
  ctx.globalAlpha = light * 0.6
  switch (to) {
    case 'expansion': {
      // A localized contour opens into two opposite folds of the nascent fabric.
      const fold = smoothstep(0.2, 0.81, p)
      const radius = 23 + fold * 209
      const gradient = ctx.createLinearGradient(-radius, -35, radius, 35)
      gradient.addColorStop(0, '#98bdfb00')
      gradient.addColorStop(0.38, '#b8d8ff')
      gradient.addColorStop(0.59, '#ffe9d1')
      gradient.addColorStop(1, '#f7c8b200')
      ctx.beginPath()
      ctx.moveTo(-radius, radius * 0.68)
      ctx.bezierCurveTo(-radius * 0.33, -radius, radius * 0.27, radius * 0.35, radius, -radius * 0.64)
      ctx.moveTo(-radius, -radius * 0.48)
      ctx.bezierCurveTo(-radius * 0.2, radius * 0.46, radius * 0.26, -radius * 0.92, radius, radius * 0.43)
      stroke(ctx, gradient, 1.7)
      glow(ctx, 'pearl', 0, 0, 71, 49)
      break
    }
    case 'inflation': {
      // Three coherent pulses ride along the converging strands into the throat.
      for (let i = 0; i < 3; i++) {
        const sweep = smoothstep(0.15 + i * 0.055, 0.78 + i * 0.05, p)
        const x = -240 + sweep * 440
        const y = 55 - 112 * sweep
        glow(ctx, i ? 'ice' : 'gold', x, y, 67 + i * 11, 18 + i * 7)
        ctx.beginPath()
        ctx.moveTo(x - 93, y + 29)
        ctx.quadraticCurveTo(x - 43, y - 6, x + 8, y)
        stroke(ctx, i ? '#a2d9fd' : '#ffe4b5', 1.34)
      }
      break
    }
    case 'reheat': {
      // A traveling shear line separates the receding geometry from the thermal front.
      const x = 181 - 330 * smoothstep(0.25, 0.72, p)
      const gradient = ctx.createLinearGradient(0, -142, 0, 143)
      gradient.addColorStop(0, '#7da7ec00')
      gradient.addColorStop(0.3, '#92d6ff')
      gradient.addColorStop(0.56, '#ffe1ab')
      gradient.addColorStop(1, '#ff723800')
      glow(ctx, 'heat', x, 0, 130, 193)
      for (let i = 0; i < 4; i++) {
        const shift = i * 17
        ctx.beginPath()
        ctx.moveTo(x + 55 + shift, -155)
        ctx.bezierCurveTo(x - 74 + shift, -75, x + 39 + shift, 36, x - 108 + shift, 158)
        stroke(ctx, gradient, i === 0 ? 2.1 : 0.88)
      }
      break
    }
    case 'entry': {
      const scan = 264 * smoothstep(0.29, 0.83, p) + 18
      ctx.rotate(-0.27)
      ctx.beginPath()
      ctx.ellipse(0, 0, scan, scan * 0.52, 0, 0.06, TAU - 0.14)
      stroke(ctx, '#bcf5fa', 1.1)
      for (let i = 0; i < 8; i++) {
        const a = TAU * i / 8
        const x = Math.cos(a) * scan
        const y = Math.sin(a) * scan * 0.52
        glow(ctx, 'teal', x, y, 13)
      }
      break
    }
  }
  ctx.restore()
}

export function drawUniverse(ctx: CanvasRenderingContext2D, frame: SceneFrame, objects: SceneObject[]): void {
  const { width, height, panX, panY, zoom, time, detail, direction } = frame
  const centerX = width * 0.5 + panX
  const centerY = height * 0.49 + panY
  const base = Math.min(2.15, width / 680, height / 420)
  const scale = base * zoom * direction.scale
  const offsetX = direction.offset * base
  const tilt = direction.tilt
  const cue = direction.cue
  const mark = (id: number, x: number, y: number) => {
    objects.push({
      id, x: centerX + offsetX + (x * Math.cos(tilt) - y * Math.sin(tilt)) * scale,
      y: centerY + (x * Math.sin(tilt) + y * Math.cos(tilt)) * scale,
    })
  }
  ctx.fillStyle = '#060811'
  ctx.fillRect(0, 0, width, height)
  objects.length = 0
  ctx.save()
  ctx.translate(centerX, centerY)
  ctx.scale(scale, scale)
  ctx.translate(offsetX / scale, 0)
  ctx.rotate(tilt)
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  for (const layer of frame.layers) {
    if (layer.strength < 0.004) continue
    switch (layer.kind) {
      case 'singularity':
        vacuum(ctx, layer, time, detail, cue)
        if (layer.strength > 0.58) mark(-1, 0, 0)
        break
      case 'expansion': fabric(ctx, layer, time, detail, cue, mark); break
      case 'inflation': throat(ctx, layer, time, detail, cue); break
      case 'reheat':
        thermal(ctx, layer, time, detail, cue)
        tracks(ctx, layer, time, cue, false, mark)
        break
      case 'entry':
        registration(ctx, layer.strength, cue)
        tracks(ctx, layer, time, cue, true, mark)
        break
    }
  }
  if (frame.shot) shotAccent(ctx, frame.shot)
  if (frame.feedback) response(ctx, frame.feedback)
  ctx.restore()

  // Fixed edge falloff keeps HUD legible even in the hottest sequence.
  const vignette = ctx.createRadialGradient(width * 0.5, height * 0.49, Math.min(width, height) * 0.19,
    width * 0.5, height * 0.49, Math.hypot(width, height) * 0.52)
  vignette.addColorStop(0, '#03050a00')
  vignette.addColorStop(0.67, '#03050a30')
  vignette.addColorStop(1, '#03050ac4')
  ctx.fillStyle = vignette
  ctx.fillRect(0, 0, width, height)

  const selected = objects.find(({ id }) => id === frame.selected)
  if (!selected) return
  ctx.beginPath()
  ctx.setLineDash([3, 4])
  ctx.arc(selected.x, selected.y, 17, 0, TAU)
  stroke(ctx, '#ffcfad', 1)
  ctx.setLineDash([])
}
