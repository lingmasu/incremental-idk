import type { ParamDef, Params, VfxInstance, VfxModule } from '../core/types'
import { bool, num, str } from '../core/types'
import { clamp, hexToCss, lerp, mulberry32, TAU } from '../core/math'

interface Node {
  x: number
  y: number
  fire: number
  order: number
}
interface Link {
  a: number
  b: number
}

const PARAMS: ParamDef[] = [
  { kind: 'select', key: 'variant', label: '编排方式', group: '方案', default: 'chain', options: [
    { value: 'chain', label: 'A · 链式脉冲' },
    { value: 'grid', label: 'B · 矩阵扫描' },
  ] },
  { kind: 'range', key: 'nodes', label: '节点数量', group: '编排', min: 4, max: 28, step: 1, default: 10 },
  { kind: 'range', key: 'interval', label: '节奏间隔', group: '编排', min: 0.1, max: 1.2, step: 0.02, default: 0.3, unit: 's' },
  { kind: 'range', key: 'speed', label: '脉冲速度', group: '动力学', min: 100, max: 1600, step: 20, default: 560, unit: 'px/s' },
  { kind: 'range', key: 'decay', label: '余辉衰减', group: '动力学', min: 0.5, max: 5, step: 0.1, default: 1.8 },
  { kind: 'range', key: 'hold', label: '循环尾停留', group: '编排', min: 0.2, max: 3, step: 0.1, default: 1.2, unit: 's' },
  { kind: 'toggle', key: 'loop', label: '循环播放', group: '编排', default: true },
  { kind: 'range', key: 'glow', label: '光晕强度', group: '光学', min: 0.3, max: 2.5, step: 0.05, default: 1.1 },
  { kind: 'range', key: 'size', label: '节点大小', group: '光学', min: 3, max: 14, step: 0.5, default: 6, unit: 'px' },
  { kind: 'range', key: 'jitter', label: '路径起伏', group: '编排', min: 0, max: 1, step: 0.02, default: 0.3 },
  { kind: 'color', key: 'colorA', label: '信号主色', group: '色彩', default: '#37e6ff' },
  { kind: 'color', key: 'colorB', label: '信号副色', group: '色彩', default: '#ff3fa4' },
  { kind: 'range', key: 'bg', label: '背景亮度', group: '场景', min: 0, max: 0.5, step: 0.01, default: 0.06 },
]

export const vfx02: VfxModule = {
  id: 'vfx-02',
  index: '02',
  title: '连续信号激活',
  subtitle: '抽象量子信号按明确时序依次点亮 · 脉冲沿链路传播形成节奏',
  tech: 'Canvas2D 加法辉光 · 时序状态机',
  hint: '信号按节奏自动依次点亮，可调间隔与脉冲速度',
  params: PARAMS,
  create(canvas, params) {
    return createSignals(canvas, params)
  },
}

function createSignals(canvas: HTMLCanvasElement, params: Params): VfxInstance {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas2D 不可用')
  let w = 640
  let h = 360
  let dpr = 1
  let nodes: Node[] = []
  let links: Link[] = []
  let layoutKey = ''
  let cycleLen = 1

  const rebuildLayout = () => {
    const n = Math.round(num(params, 'nodes'))
    const variant = str(params, 'variant')
    const jitter = num(params, 'jitter')
    const interval = num(params, 'interval')
    const key = `${variant}|${n}|${w.toFixed(0)}|${h.toFixed(0)}|${jitter}|${interval}`
    if (key === layoutKey) return
    layoutKey = key
    nodes = []
    links = []
    const rng = mulberry32(4242)
    if (variant === 'chain') {
      const mx = w * 0.1
      for (let i = 0; i < n; i++) {
        const k = n === 1 ? 0.5 : i / (n - 1)
        const x = lerp(mx, w - mx, k)
        const y = h / 2
          + Math.sin(k * Math.PI * 2.2 + 0.6) * h * 0.24 * jitter
          + Math.sin(k * Math.PI * 5.1) * h * 0.07 * jitter
          + (rng() - 0.5) * h * 0.04 * jitter
        nodes.push({ x, y, fire: i * interval, order: i })
        if (i > 0) links.push({ a: i - 1, b: i })
      }
    } else {
      const cols = Math.max(2, Math.round(Math.sqrt(n * (w / Math.max(h, 1)))))
      const rows = Math.max(2, Math.ceil(n / cols))
      const gx = (w * 0.76) / Math.max(cols - 1, 1)
      const gy = (h * 0.68) / Math.max(rows - 1, 1)
      const ox = w * 0.12
      const oy = h * 0.16
      let idx = 0
      for (let r = 0; r < rows && idx < n; r++) {
        for (let c = 0; c < cols && idx < n; c++) {
          const x = ox + c * gx + (rng() - 0.5) * gx * 0.24 * jitter
          const y = oy + r * gy + (rng() - 0.5) * gy * 0.24 * jitter
          nodes.push({ x, y, fire: (c + r) * interval * 0.72, order: c + r })
          const cur = idx
          if (c > 0) links.push({ a: cur - 1, b: cur })
          if (r > 0 && cur - cols >= 0) links.push({ a: cur - cols, b: cur })
          idx++
        }
      }
    }
    const maxFire = nodes.reduce((m, nd) => Math.max(m, nd.fire), 0)
    cycleLen = maxFire + num(params, 'hold') + 0.6
  }

  const drawNodeGlyph = (nd: Node, age: number, t: number, glow: number, size: number, cA: string, cB: string, idx: number) => {
    const mix = nodes.length > 1 ? idx / (nodes.length - 1) : 0
    const col = mix < 0.5 ? cA : cB
    const attack = clamp(age / 0.05, 0, 1)
    const flash = age >= 0 ? attack * Math.exp(-age * num(params, 'decay')) : 0
    const lit = age >= 0 ? 0.3 * Math.exp(-age * 0.25) : 0
    const base = 0.1

    const haloR = size * (3.2 + flash * 5.5) * glow
    if (flash > 0.01 || lit > 0.02) {
      const g = ctx.createRadialGradient(nd.x, nd.y, 0, nd.x, nd.y, haloR)
      g.addColorStop(0, hexToCss(col, clamp((flash * 0.75 + lit * 0.3) * glow, 0, 1)))
      g.addColorStop(1, hexToCss(col, 0))
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(nd.x, nd.y, haloR, 0, TAU)
      ctx.fill()
    }

    // 抽象信号符：旋转六边形外框
    const rot = t * 0.5 + idx * 0.7
    const ringR = size * (1.9 + flash * 0.9)
    ctx.strokeStyle = hexToCss(col, clamp(base + lit + flash * 0.9, 0, 1))
    ctx.lineWidth = 1
    ctx.beginPath()
    for (let i = 0; i < 6; i++) {
      const a = rot + (i / 6) * TAU
      const px = nd.x + Math.cos(a) * ringR
      const py = nd.y + Math.sin(a) * ringR
      if (i === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.stroke()

    const coreA = clamp(base * 1.6 + lit * 1.4 + flash, 0, 1)
    ctx.fillStyle = flash > 0.25 ? `rgba(255,255,255,${coreA.toFixed(3)})` : hexToCss(col, coreA)
    ctx.beginPath()
    ctx.arc(nd.x, nd.y, size * (0.55 + flash * 0.5), 0, TAU)
    ctx.fill()
  }

  return {
    resize(nw, nh, ndpr) {
      w = nw; h = nh; dpr = ndpr
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      layoutKey = ''
    },
    frame(t) {
      rebuildLayout()
      const loop = bool(params, 'loop')
      const lt = loop ? t % cycleLen : Math.min(t, cycleLen)
      const bg = num(params, 'bg')
      const glow = num(params, 'glow')
      const size = num(params, 'size')
      const speed = num(params, 'speed')
      const interval = num(params, 'interval')
      const cA = str(params, 'colorA')
      const cB = str(params, 'colorB')

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = `rgb(${Math.round(3 + bg * 26)},${Math.round(4 + bg * 31)},${Math.round(12 + bg * 56)})`
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'

      // 基础链路
      ctx.lineWidth = 1
      for (const lk of links) {
        const a = nodes[lk.a]
        const b = nodes[lk.b]
        const fired = lt >= a.fire
        ctx.strokeStyle = hexToCss(fired ? cA : '#3a4370', fired ? 0.16 : 0.1)
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
      }

      // 传播脉冲
      for (const lk of links) {
        const a = nodes[lk.a]
        const b = nodes[lk.b]
        const dist = Math.hypot(b.x - a.x, b.y - a.y)
        const travel = Math.min(dist / speed, interval * 0.95)
        const k = (lt - a.fire) / travel
        if (k < 0 || k > 1.15) continue
        const kc = clamp(k, 0, 1)
        const px = lerp(a.x, b.x, kc)
        const py = lerp(a.y, b.y, kc)
        const fade = k > 1 ? clamp(1 - (k - 1) / 0.15, 0, 1) : 1
        const tailK = clamp(kc - 0.18, 0, 1)
        const tx = lerp(a.x, b.x, tailK)
        const ty = lerp(a.y, b.y, tailK)
        const grad = ctx.createLinearGradient(tx, ty, px, py)
        grad.addColorStop(0, hexToCss(cA, 0))
        grad.addColorStop(1, hexToCss(cA, 0.85 * fade * glow))
        ctx.strokeStyle = grad
        ctx.lineWidth = 2.2
        ctx.beginPath()
        ctx.moveTo(tx, ty)
        ctx.lineTo(px, py)
        ctx.stroke()

        const g = ctx.createRadialGradient(px, py, 0, px, py, size * 3.4 * glow)
        g.addColorStop(0, hexToCss('#ffffff', 0.9 * fade))
        g.addColorStop(0.3, hexToCss(cA, 0.55 * fade * glow))
        g.addColorStop(1, hexToCss(cA, 0))
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(px, py, size * 3.4 * glow, 0, TAU)
        ctx.fill()
      }

      nodes.forEach((nd, i) => drawNodeGlyph(nd, lt - nd.fire, t, glow, size, cA, cB, i))
      ctx.globalCompositeOperation = 'source-over'
    },
    replay() {},
    dispose() {
      nodes = []
      links = []
    },
  }
}