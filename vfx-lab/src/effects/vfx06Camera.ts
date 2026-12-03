import type { ParamDef, VfxModule } from '../core/types'
import { bool, num, str } from '../core/types'
import { CameraRig } from '../core/cameraRig'
import { clamp, hexToCss, lerp, mulberry32, TAU, type EaseName } from '../core/math'

const PARAMS: ParamDef[] = [
  { kind: 'range', key: 'shakeAmp', label: '震动幅度', group: '震动', min: 0, max: 14, step: 0.5, default: 6, unit: 'px' },
  { kind: 'range', key: 'shakeFreq', label: '震动频率', group: '震动', min: 2, max: 14, step: 0.5, default: 9, unit: 'Hz' },
  { kind: 'range', key: 'shakeDur', label: '震动时长', group: '震动', min: 0.1, max: 0.8, step: 0.05, default: 0.35, unit: 's' },
  { kind: 'range', key: 'pushFactor', label: '推进倍率', group: '运动', min: 1.1, max: 2.4, step: 0.05, default: 1.5 },
  { kind: 'range', key: 'moveDur', label: '运动时长', group: '运动', min: 0.2, max: 3, step: 0.05, default: 0.9, unit: 's' },
  { kind: 'select', key: 'ease', label: '缓动曲线', group: '运动', default: 'smooth', options: [
    { value: 'smooth', label: '平滑 S 曲线' },
    { value: 'expo', label: '指数急停' },
    { value: 'back', label: '回弹过冲' },
    { value: 'linear', label: '线性' },
  ] },
  { kind: 'range', key: 'parallax', label: '视差纵深', group: '场景', min: 0, max: 2, step: 0.05, default: 1 },
  { kind: 'range', key: 'starCount', label: '星星数量', group: '场景', min: 100, max: 900, step: 20, default: 420 },
  { kind: 'toggle', key: 'drift', label: '待机漂移', group: '场景', default: true },
  { kind: 'range', key: 'bg', label: '背景亮度', group: '场景', min: 0, max: 0.5, step: 0.01, default: 0.07 },
]

const ACTIONS = [
  { id: 'shake', label: '短促震动' },
  { id: 'push', label: '推进' },
  { id: 'pull', label: '拉远' },
  { id: 'dash', label: '加速冲刺' },
  { id: 'glide', label: '减速滑行' },
  { id: 'recenter', label: '平滑归位' },
]

interface BgStar { x: number; y: number; r: number; ph: number; sp: number }

export const vfx06: VfxModule = {
  id: 'vfx-06',
  index: '06',
  title: '镜头控制',
  subtitle: '短促震动 / 推进 / 拉远 / 加速 / 减速 / 平滑归位 · 可复用 CameraRig',
  tech: 'Canvas2D 视差场景 · 独立镜头补间 + 衰减震动 rig',
  hint: '拖拽平移 · 滚轮缩放 · 右侧按钮触发镜头动作',
  params: PARAMS,
  actions: ACTIONS,
  create(canvas, params) {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas2D 不可用')
    const rig = new CameraRig()
    let w = 640
    let h = 360
    let dpr = 1
    let layers: BgStar[][] = []
    let starKey = ''
    let dragging = false
    let lastX = 0
    let lastY = 0

    const nebulae = ['#7c5cff', '#2bb8e6', '#ff3fa4'].map((color) => {
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 256
      const g = c.getContext('2d')!
      const grad = g.createRadialGradient(128, 128, 0, 128, 128, 128)
      grad.addColorStop(0, hexToCss(color, 0.5))
      grad.addColorStop(0.5, hexToCss(color, 0.16))
      grad.addColorStop(1, hexToCss(color, 0))
      g.fillStyle = grad
      g.fillRect(0, 0, 256, 256)
      return c
    })
    const nebPos = [
      { x: -420, y: -220, s: 760 },
      { x: 460, y: 180, s: 680 },
      { x: 60, y: 420, s: 560 },
    ]

    const rebuildStars = () => {
      const count = Math.round(num(params, 'starCount'))
      const key = `${count}`
      if (key === starKey) return
      starKey = key
      const rng = mulberry32(2026)
      layers = [0.35, 0.65, 1].map((_, li) => {
        const n = Math.round(count * (li === 0 ? 0.45 : li === 1 ? 0.35 : 0.2))
        return Array.from({ length: n }, () => ({
          x: (rng() - 0.5) * 2600,
          y: (rng() - 0.5) * 1800,
          r: 0.5 + rng() * (li === 2 ? 2 : 1.2),
          ph: rng() * TAU,
          sp: 0.5 + rng() * 2,
        }))
      })
    }

    const ease = (): EaseName => {
      const e = str(params, 'ease')
      return e === 'expo' || e === 'back' || e === 'linear' ? e : 'smooth'
    }

    return {
      resize(nw, nh, ndpr) {
        w = nw; h = nh; dpr = ndpr
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
      },
      frame(t, dt) {
        rebuildStars()
        const cam = rig.update(dt)
        const parallax = num(params, 'parallax')
        const bg = num(params, 'bg')
        const driftX = bool(params, 'drift') ? Math.sin(t * 0.11) * 16 : 0
        const driftY = bool(params, 'drift') ? Math.cos(t * 0.09) * 12 : 0

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.globalCompositeOperation = 'source-over'
        ctx.fillStyle = `rgb(${Math.round(3 + bg * 26)},${Math.round(4 + bg * 31)},${Math.round(12 + bg * 56)})`
        ctx.fillRect(0, 0, w, h)
        ctx.globalCompositeOperation = 'lighter'

        // 远景星云（最浅视差层）
        const nd = 0.22 * parallax
        ctx.save()
        ctx.translate(w / 2 + (cam.x + driftX) * nd, h / 2 + (cam.y + driftY) * nd)
        const nz = lerp(1, cam.zoom, nd)
        ctx.scale(nz, nz)
        ctx.globalAlpha = 0.45 + bg
        nebPos.forEach((np, i) => {
          ctx.drawImage(nebulae[i], np.x - np.s / 2, np.y - np.s / 2, np.s, np.s)
        })
        ctx.globalAlpha = 1
        ctx.restore()

        // 三层星野
        layers.forEach((stars, li) => {
          const depth = [0.35, 0.65, 1][li] * parallax
          ctx.save()
          ctx.translate(w / 2 + (cam.x + driftX) * depth, h / 2 + (cam.y + driftY) * depth)
          const z = lerp(1, cam.zoom, clamp(depth, 0, 1))
          ctx.scale(z, z)
          ctx.rotate(cam.rot * depth)
          for (const s of stars) {
            const tw = 0.45 + 0.55 * Math.sin(t * s.sp + s.ph)
            ctx.fillStyle = li === 2 ? `rgba(220,235,255,${(tw * 0.95).toFixed(3)})` : `rgba(150,170,230,${(tw * 0.6).toFixed(3)})`
            ctx.beginPath()
            ctx.arc(s.x, s.y, s.r, 0, TAU)
            ctx.fill()
          }
          ctx.restore()
        })

        // 中央观测体（通用抽象对象，非正式宇宙场景）
        ctx.save()
        ctx.translate(w / 2 + (cam.x + driftX) * parallax, h / 2 + (cam.y + driftY) * parallax)
        const oz = lerp(1, cam.zoom, clamp(parallax, 0, 1))
        ctx.scale(oz, oz)
        ctx.rotate(cam.rot * parallax)
        const pulse = 0.85 + 0.15 * Math.sin(t * 1.4)
        const gCore = ctx.createRadialGradient(0, 0, 0, 0, 0, 90 * pulse)
        gCore.addColorStop(0, 'rgba(255,240,210,0.95)')
        gCore.addColorStop(0.18, hexToCss('#ffb347', 0.7))
        gCore.addColorStop(0.5, hexToCss('#ff3fa4', 0.18))
        gCore.addColorStop(1, hexToCss('#7c5cff', 0))
        ctx.fillStyle = gCore
        ctx.beginPath()
        ctx.arc(0, 0, 90 * pulse, 0, TAU)
        ctx.fill()
        ctx.strokeStyle = hexToCss('#37e6ff', 0.5)
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.ellipse(0, 0, 120, 42, t * 0.12, 0, TAU)
        ctx.stroke()
        ctx.strokeStyle = hexToCss('#ff3fa4', 0.35)
        ctx.beginPath()
        ctx.ellipse(0, 0, 150, 58, -t * 0.08 + 1.2, 0, TAU)
        ctx.stroke()
        for (let i = 0; i < 3; i++) {
          const a = t * (0.5 + i * 0.22) + i * 2.1
          const rx = 120 + i * 16
          const ry = 42 + i * 8
          const rot = t * 0.12 * (i === 0 ? 1 : -0.7)
          const px = Math.cos(a) * rx * Math.cos(rot) - Math.sin(a) * ry * Math.sin(rot)
          const py = Math.cos(a) * rx * Math.sin(rot) + Math.sin(a) * ry * Math.cos(rot)
          ctx.fillStyle = hexToCss(i === 1 ? '#ff3fa4' : '#37e6ff', 0.9)
          ctx.beginPath()
          ctx.arc(px, py, 2.6, 0, TAU)
          ctx.fill()
        }
        ctx.restore()
        ctx.globalCompositeOperation = 'source-over'
      },
      replay() {
        rig.reset(0.05)
      },
      action(id) {
        const amp = num(params, 'shakeAmp')
        const freq = num(params, 'shakeFreq')
        const shakeDur = num(params, 'shakeDur')
        const factor = num(params, 'pushFactor')
        const dur = num(params, 'moveDur')
        const e = ease()
        switch (id) {
          case 'shake':
            rig.shake({ amp, freq, dur: shakeDur })
            break
          case 'push':
            rig.to({ zoom: rig.base.zoom * factor }, dur, e)
            break
          case 'pull':
            rig.to({ zoom: rig.base.zoom / factor }, dur, e)
            break
          case 'dash':
            rig.to({ zoom: rig.base.zoom * factor }, dur * 0.45, 'expo')
            rig.shake({ amp: amp * 0.45, freq, dur: Math.min(shakeDur, 0.3) })
            break
          case 'glide':
            rig.to({ zoom: 1, x: rig.base.x * 0.3, y: rig.base.y * 0.3 }, dur * 1.7, 'smooth')
            break
          case 'recenter':
            rig.reset(dur, e)
            break
        }
      },
      pointer(x, y, type) {
        if (type === 'down') {
          dragging = true
          lastX = x
          lastY = y
        } else if (type === 'move' && dragging) {
          rig.panBy(x - lastX, y - lastY)
          lastX = x
          lastY = y
        } else if (type === 'up') {
          dragging = false
        }
      },
      wheel(deltaY) {
        rig.zoomBy(Math.exp(clamp(-deltaY * 0.0012, -0.2, 0.2)))
      },
      dispose() {
        rig.dispose()
        layers = []
      },
    }
  },
}