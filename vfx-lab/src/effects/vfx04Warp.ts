import type { ParamDef, Params, VfxInstance, VfxModule } from '../core/types'
import { num, str } from '../core/types'
import { clamp, easeInCubic, hexToCss, mulberry32, TAU } from '../core/math'
import { drawGLFallback, GLSL_NOISE, makeQuad, Program, QUAD_VS, tryGetGL } from '../core/gl'

const PARAMS: ParamDef[] = [
  { kind: 'select', key: 'variant', label: '实现方式', group: '方案', default: 'streaks', options: [
    { value: 'streaks', label: 'A · Canvas2D 透视光迹' },
    { value: 'tunnel', label: 'B · WebGL 光隧道' },
  ] },
  { kind: 'range', key: 'speed', label: '巡航速度', group: '动力学', min: 0.5, max: 10, step: 0.1, default: 3.5 },
  { kind: 'range', key: 'accel', label: '起步加速时长', group: '动力学', min: 0.2, max: 3, step: 0.1, default: 1.2, unit: 's' },
  { kind: 'range', key: 'count', label: '粒子数量', group: '场景', min: 100, max: 2400, step: 50, default: 900 },
  { kind: 'range', key: 'depth', label: '空间纵深', group: '场景', min: 2, max: 14, step: 0.5, default: 6 },
  { kind: 'range', key: 'streak', label: '光迹长度', group: '光学', min: 0.2, max: 4, step: 0.1, default: 1.6 },
  { kind: 'range', key: 'brightness', label: '亮度', group: '光学', min: 0.2, max: 2.5, step: 0.05, default: 1 },
  { kind: 'range', key: 'turb', label: '镜头漂移', group: '动力学', min: 0, max: 1, step: 0.05, default: 0.25 },
  { kind: 'range', key: 'density', label: '隧道光纹密度', group: '场景', min: 2, max: 24, step: 1, default: 10 },
  { kind: 'color', key: 'colorCore', label: '近景光色', group: '色彩', default: '#9be8ff' },
  { kind: 'color', key: 'colorFar', label: '远景光色', group: '色彩', default: '#7c5cff' },
  { kind: 'range', key: 'bg', label: '背景亮度', group: '场景', min: 0, max: 0.5, step: 0.01, default: 0.05 },
]

export const vfx04: VfxModule = {
  id: 'vfx-04',
  index: '04',
  title: '高速空间穿梭',
  subtitle: '透视投影 · 近远景视差 · 高速光迹的速度感',
  tech: 'Canvas2D 3D 投影光迹 · WebGL 程序化隧道',
  hint: '点击画布触发一次冲刺加速',
  params: PARAMS,
  create(canvas, params) {
    return str(params, 'variant') === 'tunnel' ? createTunnel(canvas, params) : createStreaks(canvas, params)
  },
}

interface Star { x: number; y: number; z: number; layer: number }

function createStreaks(canvas: HTMLCanvasElement, params: Params): VfxInstance {
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas2D 不可用')
  let w = 640
  let h = 360
  let dpr = 1
  let stars: Star[] = []
  let starCount = -1
  const rng = mulberry32(31337)
  let burst = 0

  const spawnStar = (s: Star, atDepth: number) => {
    s.x = (rng() - 0.5) * 7
    s.y = (rng() - 0.5) * 7
    s.z = atDepth
    s.layer = rng() < 0.18 ? 2 : rng() < 0.5 ? 1 : 0
  }

  const rebuild = () => {
    const count = Math.round(num(params, 'count'))
    if (count === starCount) return
    const depth = num(params, 'depth')
    while (stars.length < count) {
      const s: Star = { x: 0, y: 0, z: 0, layer: 0 }
      spawnStar(s, 0.1 + depth * Math.pow(rng(), 1.7))
      stars.push(s)
    }
    if (stars.length > count) stars.length = count
    starCount = count
  }

  return {
    resize(nw, nh, ndpr) {
      w = nw; h = nh; dpr = ndpr
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    },
    frame(t, dt) {
      rebuild()
      const depth = num(params, 'depth')
      const accel = num(params, 'accel')
      const ramp = easeInCubic(clamp(t / accel, 0, 1))
      burst = Math.max(0, burst - dt * 1.6)
      const mul = (0.08 + 0.92 * ramp) * (1 + burst * 2.4)
      const vz = num(params, 'speed') * mul
      const streakLen = num(params, 'streak')
      const brightness = num(params, 'brightness')
      const turb = num(params, 'turb')
      const bg = num(params, 'bg')
      const focal = h * 0.9
      const cx = w / 2 + Math.sin(t * 1.3) * turb * 26 + Math.sin(t * 0.7 + 2) * turb * 14
      const cy = h / 2 + Math.cos(t * 1.1 + 1) * turb * 20
      const cCore = str(params, 'colorCore')
      const cFar = str(params, 'colorFar')

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      const gBg = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.max(w, h) * 0.72)
      gBg.addColorStop(0, `rgb(${Math.round(6 + bg * 40)},${Math.round(7 + bg * 44)},${Math.round(20 + bg * 80)})`)
      gBg.addColorStop(1, `rgb(${Math.round(2 + bg * 14)},${Math.round(3 + bg * 16)},${Math.round(9 + bg * 34)})`)
      ctx.fillStyle = gBg
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'lighter'
      ctx.lineCap = 'round'

      for (const s of stars) {
        s.z -= vz * dt
        if (s.z <= 0.06) {
          spawnStar(s, depth)
          continue
        }
        // 光迹用固定时间窗而非 dt，保证高刷新率下拖尾长度一致
        const prevZ = s.z + vz * (0.02 + 0.05 * streakLen)
        const k = focal / s.z
        const kp = focal / prevZ
        const x1 = cx + s.x * k
        const y1 = cy + s.y * k
        const x0 = cx + s.x * kp
        const y0 = cy + s.y * kp
        if ((x1 < -80 && x0 < -80) || (x1 > w + 80 && x0 > w + 80) || (y1 < -80 && y0 < -80) || (y1 > h + 80 && y0 > h + 80)) continue
        const near = clamp(1.4 / s.z, 0.04, 1)
        const alpha = clamp(near * brightness * (s.layer === 2 ? 1 : s.layer === 1 ? 0.8 : 0.55), 0, 1)
        const col = s.layer === 2 ? cCore : s.layer === 1 ? cCore : cFar
        const grad = ctx.createLinearGradient(x0, y0, x1, y1)
        grad.addColorStop(0, hexToCss(col, 0))
        grad.addColorStop(1, hexToCss(col, alpha))
        ctx.strokeStyle = grad
        ctx.lineWidth = clamp((s.layer === 2 ? 2.6 : 1.6) / s.z, 0.35, 4)
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
        ctx.stroke()
        if (s.layer === 2 && near > 0.4) {
          ctx.fillStyle = hexToCss('#ffffff', alpha * 0.9)
          ctx.beginPath()
          ctx.arc(x1, y1, clamp(1.8 / s.z, 0.4, 3), 0, TAU)
          ctx.fill()
        }
      }

      // 中心速度辉光
      const gCenter = ctx.createRadialGradient(cx, cy, 0, cx, cy, h * 0.3)
      gCenter.addColorStop(0, hexToCss(cCore, 0.1 * brightness * mul))
      gCenter.addColorStop(1, hexToCss(cCore, 0))
      ctx.fillStyle = gCenter
      ctx.fillRect(0, 0, w, h)
      ctx.globalCompositeOperation = 'source-over'
    },
    replay() {
      burst = 0
    },
    pointer(_x, _y, type) {
      if (type === 'down') burst = 1
    },
    dispose() {
      stars = []
    },
  }
}

const TUNNEL_FS = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uSpeed, uDepth, uTurb, uBrightness, uBg, uDensity, uStreak;
uniform vec3 uColorCore, uColorFar;
${GLSL_NOISE}

float tunnelField(vec2 tuv, float t) {
  float n = fbm(vec2(tuv.x * 1.6, tuv.y * uDensity), 4);
  float fil = pow(smoothstep(0.35, 0.95, n), 2.0);
  float bands = pow(abs(sin(tuv.x * 3.0 - t * 0.5)), 12.0) * 0.4;
  return fil + bands;
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  float t = uTime;
  float r = length(p);
  float a = atan(p.y, p.x);
  a += sin(t * 0.6 + r * 4.0) * uTurb * 0.35;
  float rr = r + sin(a * 3.0 + t * 0.8) * uTurb * 0.03;
  float travel = t * uSpeed * 0.55;
  vec2 tuv = vec2(uDepth * 0.32 / max(rr, 0.015) + travel, a / 6.2831853 + 0.5);

  float ca = 0.012 * uStreak;
  float fR = tunnelField(tuv + vec2(ca, 0.0), t);
  float fG = tunnelField(tuv, t);
  float fB = tunnelField(tuv - vec2(ca, 0.0), t);
  vec3 fil = vec3(fR, fG, fB);

  float depthFade = smoothstep(0.0, 0.25, rr);
  vec3 col = mix(uColorFar, uColorCore, clamp(fG * 1.2, 0.0, 1.0)) * fil;
  col *= uBrightness * (0.35 + 0.65 * depthFade);
  col += uColorCore * exp(-rr * 7.0) * 0.9 * uBrightness;
  col += vec3(0.012, 0.016, 0.045) + uBg * vec3(0.10, 0.12, 0.22);
  col *= 0.55 + 0.45 * smoothstep(1.25, 0.25, r);
  gl_FragColor = vec4(col, 1.0);
}
`

function createTunnel(canvas: HTMLCanvasElement, params: Params): VfxInstance {
  const gl = tryGetGL(canvas)
  if (!gl) return fallback(canvas, '当前环境不支持 WebGL，可切换 A · Canvas2D 透视光迹')
  let prog: Program
  try {
    prog = new Program(gl, QUAD_VS, TUNNEL_FS)
  } catch (err) {
    console.error('[vfx-04]', err)
    return fallback(canvas, 'Shader 编译失败，详见控制台；可切换 A 方案')
  }
  const quad = makeQuad(gl)
  let dpr = 1
  let boost = 0

  return {
    resize(nw, nh, ndpr) {
      dpr = ndpr
      canvas.width = Math.round(nw * dpr)
      canvas.height = Math.round(nh * dpr)
      gl.viewport(0, 0, canvas.width, canvas.height)
    },
    frame(t, dt) {
      boost = Math.max(0, boost - dt * 1.4)
      const accel = num(params, 'accel')
      const ramp = easeInCubic(clamp(t / accel, 0, 1))
      const speed = num(params, 'speed') * (0.1 + 0.9 * ramp) * (1 + boost * 2)
      prog.use()
        .f2('uRes', canvas.width, canvas.height)
        .f1('uTime', t)
        .f1('uSpeed', speed)
        .f1('uDepth', num(params, 'depth'))
        .f1('uTurb', num(params, 'turb'))
        .f1('uBrightness', num(params, 'brightness'))
        .f1('uBg', num(params, 'bg'))
        .f1('uDensity', num(params, 'density'))
        .f1('uStreak', num(params, 'streak'))
        .color('uColorCore', str(params, 'colorCore'))
        .color('uColorFar', str(params, 'colorFar'))
      quad.draw()
    },
    replay() {
      boost = 0
    },
    pointer(_x, _y, type) {
      if (type === 'down') boost = 1
    },
    dispose() {
      prog.dispose()
      quad.dispose()
    },
  }
}

function fallback(canvas: HTMLCanvasElement, message: string): VfxInstance {
  const paint = () => drawGLFallback(canvas, message)
  paint()
  return { resize: paint, frame() {}, replay() {}, dispose() {} }
}