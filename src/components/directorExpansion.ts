import { clamp, smoothstep } from './universeTimeline'

export const directorDuration = 7000
export const directorStillDuration = 1600

// Uneven gaps accelerate into the reveal. Each marker is fixed in the same metric.
const responses = [
  { at: 1.2, x: 0, y: 0, depth: 1.0, size: 2.5 },
  { at: 1.82, x: -0.31, y: -0.17, depth: 0.67, size: 1.5 },
  { at: 2.29, x: 0.35, y: 0.19, depth: 1.09, size: 2.15 },
  { at: 2.68, x: 0.20, y: -0.31, depth: 0.78, size: 1.65 },
  { at: 3.0, x: -0.52, y: 0.24, depth: 1.30, size: 2.28 },
  { at: 3.25, x: 0.57, y: -0.09, depth: 0.93, size: 1.85 },
] as const

export function directExpansion(t: number) {
  const show = smoothstep(3.45, 3.95, t)
  const release = smoothstep(3.52, 4.47, t)
  const settle = smoothstep(4.4, 5.55, t)
  const impulse = clamp((t - 1.2) / 0.19)
  const shake = Math.sin(impulse * Math.PI * 3) * (1 - impulse) ** 3
  const close = smoothstep(5.74, 6.64, t)
  return {
    cover: smoothstep(0, 0.66, t) * (1 - close),
    push: 1 + 0.22 * smoothstep(0, 3.5, t) - 0.38 * release + 0.16 * settle,
    metric: 0.57 + 0.18 * smoothstep(0, 3.5, t) + 1.78 * release + 0.12 * settle,
    shake: t > 1.2 && t < 1.39 ? shake : 0,
    membrane: show * (1 - 0.46 * settle),
    speed: smoothstep(3.49, 3.86, t) * (1 - smoothstep(4.09, 4.98, t)),
    caption: smoothstep(5.04, 5.92, t) * (1 - smoothstep(6.72, 7, t)),
    responses: responses.filter(signal => t >= signal.at),
  }
}

const tau = 2 * Math.PI
const sheets = [
  { hue: '62,83,242', edge: '144,180,255', height: -0.31, slope: -0.51, phase: 0.03, thickness: 0.29 },
  { hue: '109,59,224', edge: '190,144,255', height: 0.22, slope: 0.69, phase: 1.0, thickness: 0.20 },
  { hue: '68,112,255', edge: '164,216,255', height: 0.08, slope: -0.17, phase: 1.96, thickness: 0.31 },
  { hue: '217,138,65', edge: '255,216,156', height: -0.08, slope: 0.40, phase: 3.95, thickness: 0.16 },
  { hue: '103,75,249', edge: '176,168,255', height: -0.15, slope: -0.26, phase: 4.48, thickness: 0.20 },
]

function rgba(rgb: string, alpha: number) {
  return 'rgba(' + rgb + ',' + clamp(alpha) + ')'
}

function halo(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, rgb: string, strength: number,
) {
  const ink = ctx.createRadialGradient(x, y, 0, x, y, radius)
  ink.addColorStop(0, rgba(rgb, strength))
  ink.addColorStop(0.22, rgba(rgb, strength * 0.38))
  ink.addColorStop(0.56, rgba(rgb, strength * 0.07))
  ink.addColorStop(1, rgba(rgb, 0))
  ctx.fillStyle = ink
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

function membranes(
  ctx: CanvasRenderingContext2D, width: number, height: number, t: number,
  frame: ReturnType<typeof directExpansion>, detail: number, charge: number,
) {
  const { membrane, push, speed } = frame
  if (membrane <= 0.001) return
  const reach = width * (0.61 + 0.20 * smoothstep(3.45, 4.65, t)) / push
  ctx.globalCompositeOperation = 'screen'
  halo(ctx, 0, height * 0.03, height * 0.55, '63,60,180', membrane * 0.25)
  halo(ctx, -width * 0.06, -height * 0.032, height * 0.27, '172,101,47', membrane * (0.18 + 0.19 * speed))
  halo(ctx, width * 0.24, height * 0.07, height * 0.27, '59,101,221', membrane * 0.14)
  for (const sheet of sheets) {
    const steps = 54
    const strips = detail > 0.7 ? 22 : 15
    const lift = (0.14 + 0.86 * smoothstep(3.38, 4.50, t))
    const moving = (t - 3.5) * 0.36 + sheet.phase
    const spine: number[] = []
    const breadth: number[] = []
    for (let i = 0; i <= steps; i++) {
      const u = i / steps * 2 - 1
      const fold = Math.sin(u * 4.1 + moving) * 0.19 + Math.sin(u * 7 - moving * 0.73) * 0.066
      const shape = 0.21 + Math.abs(u) ** 0.76 * 0.79
      spine.push(height * push * (sheet.height * 0.29 + lift * (u * sheet.slope * 0.8 + fold * shape)))
      breadth.push(height * sheet.thickness * lift * shape * (0.25 + 0.75 * Math.abs(Math.sin(u * 3.0 + moving))))
    }
    const gradient = ctx.createLinearGradient(-reach, 0, reach, 0)
    gradient.addColorStop(0, rgba(sheet.hue, 0.27))
    gradient.addColorStop(0.18, rgba(sheet.hue, 0.70))
    gradient.addColorStop(0.34, rgba(sheet.edge, 0.86))
    gradient.addColorStop(0.52, rgba(sheet.edge, 1))
    gradient.addColorStop(0.73, rgba(sheet.hue, 0.82))
    gradient.addColorStop(1, rgba(sheet.hue, 0.44))
    ctx.fillStyle = gradient
    const strip = (lower: number, upper: number, opacity: number) => {
      ctx.beginPath()
      for (let i = 0; i <= steps; i++) {
        const x = reach * (2 * i / steps - 1)
        const y = spine[i]! + breadth[i]! * lower
        if (i === 0) ctx.moveTo(x, y)
        else ctx.lineTo(x, y)
      }
      for (let i = steps; i >= 0; i--) {
        ctx.lineTo(reach * (2 * i / steps - 1), spine[i]! + breadth[i]! * upper)
      }
      ctx.closePath()
      ctx.globalAlpha = membrane * opacity
      ctx.fill()
    }
    strip(-0.5, 0.5, 0.155)
    for (let band = 0; band < strips; band++) {
      const u = band / strips
      const scatter = Math.sin(Math.PI * (u + 0.025)) ** 0.65
      const glancing = Math.exp(-((u - 0.81) ** 2) / 0.004)
      strip(u - 0.5, (band + 1.03) / strips - 0.5, scatter * 0.13 + glancing * (0.40 + charge * 0.2))
    }
    ctx.globalAlpha = 1

    const glint = Math.round(steps * (0.37 + 0.25 * Math.sin(sheet.phase * 1.6 + t * 0.75)))
    const x = reach * (2 * glint / steps - 1)
    const y = spine[glint]! + breadth[glint]! * 0.31
    halo(ctx, x, y, Math.min(width, height) * 0.082, sheet.edge, membrane * (0.055 + speed * 0.17))
  }
  ctx.globalCompositeOperation = 'source-over'
}

export function drawDirectorExpansion(
  ctx: CanvasRenderingContext2D, width: number, height: number, t: number,
  frame: ReturnType<typeof directExpansion>, detail: number, energy: number,
) {
  if (frame.cover < 0.001) return
  const size = Math.min(width, height)
  const charge = clamp(energy * 3.5)
  ctx.save()
  ctx.globalAlpha = frame.cover
  ctx.fillStyle = '#03040a'
  ctx.fillRect(0, 0, width, height)
  ctx.restore()

  ctx.save()
  ctx.translate(width * 0.5 + size * frame.shake * 0.005,
    height * 0.48 - size * frame.shake * 0.003)
  membranes(ctx, width, height, t, frame, detail, charge)
  const murmur = (0.022 + 0.017 * charge) * (1 - smoothstep(1.12, 1.43, t))
  if (murmur > 0) {
    const breathing = 1 + 0.21 * Math.sin(t * 3.7)
    halo(ctx, 0, 0, size * 0.026 * frame.push * breathing, '164,158,220', murmur)
    halo(ctx, 0, 0, 3.2 * frame.push, '219,215,245', murmur * 1.75)
  }

  for (const signal of frame.responses) {
    const age = t - signal.at
    const first = signal === responses[0]
    const fall = Math.exp(-age * (first ? 4.7 : 2.95))
    const onset = smoothstep(0, first ? 0.026 : 0.048, age)
    const strength = onset * (fall + (first ? 0.036 : 0.13) * (1 - smoothstep(4.61, 5.23, t)))
    if (strength < 0.002) continue
    const scale = frame.metric * frame.push * signal.depth
    const x = signal.x * size * scale * 0.62
    const y = signal.y * size * scale * 0.62
    const radius = signal.size * (0.7 + frame.push * 0.38)
    const warm = first || signal === responses[2] || signal === responses[4]
    const ink = warm ? '255,190,132' : '151,175,255'
    halo(ctx, x, y, radius * (5 + Math.min(age, 0.6) * 8), ink, strength * 0.84)
    ctx.fillStyle = rgba(warm ? '255,239,216' : '228,238,255', strength * 1.1)
    ctx.beginPath()
    ctx.arc(x, y, radius, 0, tau)
    ctx.fill()

    const ripple = onset * (1 - smoothstep(0.08, 0.55, age))
    if (ripple > 0) {
      ctx.strokeStyle = rgba(ink, ripple * 0.41)
      ctx.lineWidth = 0.85
      ctx.beginPath()
      ctx.ellipse(x, y, radius * (2.0 + age * 17), radius * (1.6 + age * 11), -0.21, 0, tau)
      ctx.stroke()
    }
  }

  if (frame.speed > 0.008) {
    const cut = smoothstep(3.46, 4.82, t)
    // Fixed off-axis disturbances move past the edge as the projection changes.
    for (let lane = 0; lane < (detail > 0.65 ? 14 : 9); lane++) {
      const u = (lane * 0.618034) % 1
      const side = lane % 2 ? -1 : 1
      const x = side * width * (0.19 + cut * (0.23 + u * 0.30) + 0.08 * u)
      const y = height * (u - 0.43) * (0.68 + 0.57 * cut)
      const tail = width * (0.014 + 0.039 * u) * frame.speed
      const rgb = lane % 3 ? '161,177,255' : '255,196,130'
      const streak = ctx.createLinearGradient(x - side * tail, y * 0.96, x, y)
      streak.addColorStop(0, rgba(rgb, 0))
      streak.addColorStop(1, rgba(rgb, frame.speed * (0.35 + 0.45 * u)))
      ctx.strokeStyle = streak
      ctx.lineWidth = 0.7 + u * 1.3
      ctx.beginPath()
      ctx.moveTo(x - side * tail, y * 0.96)
      ctx.lineTo(x, y)
      ctx.stroke()
    }
  }
  ctx.restore()
}
