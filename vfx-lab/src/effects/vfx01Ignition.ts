import type { ParamDef, Params, VfxInstance, VfxModule } from '../core/types'
import { bool, num, str } from '../core/types'
import { clamp, hexToCss, mulberry32 } from '../core/math'
import { drawGLFallback, Program, tryGetGL } from '../core/gl'

interface IgniteEvent {
  x: number
  y: number
  t0: number
}

const PARAMS: ParamDef[] = [
  { kind: 'select', key: 'variant', label: '实现方式', group: '方案', default: 'sprite', options: [
    { value: 'sprite', label: 'A · WebGL 光斑精灵' },
    { value: 'canvas', label: 'B · Canvas2D 辉光' },
  ] },
  { kind: 'range', key: 'brightness', label: '亮度', group: '光学', min: 0.2, max: 3, step: 0.05, default: 1.2 },
  { kind: 'range', key: 'coreSize', label: '核心半径', group: '光学', min: 2, max: 24, step: 0.5, default: 7, unit: 'px' },
  { kind: 'range', key: 'halo', label: '光晕范围', group: '光学', min: 20, max: 220, step: 2, default: 90, unit: 'px' },
  { kind: 'range', key: 'spread', label: '扩散速度', group: '动力学', min: 0, max: 400, step: 5, default: 160, unit: 'px/s' },
  { kind: 'range', key: 'duration', label: '持续时间', group: '动力学', min: 0.4, max: 4, step: 0.05, default: 1.6, unit: 's' },
  { kind: 'range', key: 'decay', label: '衰减系数', group: '动力学', min: 0.5, max: 6, step: 0.1, default: 2.2 },
  { kind: 'color', key: 'colorCore', label: '核心色', group: '色彩', default: '#ffffff' },
  { kind: 'color', key: 'colorHalo', label: '光晕色', group: '色彩', default: '#41d8ff' },
  { kind: 'color', key: 'colorRing', label: '扩散环色', group: '色彩', default: '#ff3fa4' },
  { kind: 'range', key: 'dust', label: '背景尘埃', group: '场景', min: 0, max: 400, step: 10, default: 140 },
  { kind: 'range', key: 'bg', label: '背景亮度', group: '场景', min: 0, max: 0.5, step: 0.01, default: 0.08 },
  { kind: 'toggle', key: 'autoLoop', label: '自动重燃', group: '节奏', default: true },
  { kind: 'range', key: 'interval', label: '重燃间隔', group: '节奏', min: 0.6, max: 5, step: 0.1, default: 2.2, unit: 's' },
]

const EVENT_VS = `
attribute vec2 aCorner;
attribute vec3 aEvent;
uniform vec2 uRes;
uniform float uTime, uHalo, uSpread, uDuration;
varying vec2 vLocal;
varying float vAge, vR;
void main() {
  float age = max(uTime - aEvent.z, 0.0);
  float R = uHalo * 2.2 + uSpread * min(age, uDuration * 1.2);
  vLocal = aCorner;
  vAge = age;
  vR = R;
  vec2 px = aEvent.xy + aCorner * R;
  gl_Position = vec4(px.x / uRes.x * 2.0 - 1.0, 1.0 - px.y / uRes.y * 2.0, 0.0, 1.0);
}
`

const EVENT_FS = `
precision highp float;
varying vec2 vLocal;
varying float vAge, vR;
uniform float uBrightness, uCore, uHalo, uSpread, uDuration, uDecay;
uniform vec3 uColorCore, uColorHalo, uColorRing;
void main() {
  float r = length(vLocal) * vR;
  float attack = smoothstep(0.0, 0.06, vAge);
  float env = attack * exp(-vAge * uDecay / uDuration);
  float core = exp(-r * r / (uCore * uCore)) * 1.5;
  float halo = exp(-r / (uHalo * 0.5)) * 0.5;
  float ringR = uSpread * vAge;
  float ringW = 5.0 + uHalo * 0.05;
  float ring = exp(-pow((r - ringR) / ringW, 2.0)) * exp(-vAge * 2.0 / uDuration) * 0.6;
  vec3 col = uColorCore * core + uColorHalo * halo + uColorRing * ring;
  gl_FragColor = vec4(col * uBrightness * env, 1.0);
}
`

const DUST_VS = `
attribute vec2 aPos;
attribute float aSeed;
uniform vec2 uRes;
uniform float uDpr, uTime;
varying float vTw;
void main() {
  vTw = 0.55 + 0.45 * sin(uTime * (0.6 + aSeed) + aSeed * 40.0);
  gl_PointSize = (1.2 + aSeed * 2.2) * uDpr;
  gl_Position = vec4(aPos.x / uRes.x * 2.0 - 1.0, 1.0 - aPos.y / uRes.y * 2.0, 0.0, 1.0);
}
`

const DUST_FS = `
precision mediump float;
varying float vTw;
uniform float uBg;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.2, d) * vTw * uBg * 1.6;
  gl_FragColor = vec4(vec3(0.55, 0.66, 1.0) * a, 1.0);
}
`

export const vfx01: VfxModule = {
  id: 'vfx-01',
  index: '01',
  title: '局部光点激活',
  subtitle: '黑暗中的光点骤亮 · 明亮核心 / 柔和光晕 / 扩散环 / 指数衰减',
  tech: 'WebGL 加法混合精灵 · Canvas2D 径向渐变',
  hint: '点击画布任意位置点燃光点',
  params: PARAMS,
  create(canvas, params) {
    return str(params, 'variant') === 'canvas' ? createCanvas(canvas, params) : createSprite(canvas, params)
  },
}

function makeLogic(params: Params, size: () => { w: number; h: number }) {
  const events: IgniteEvent[] = []
  const rng = mulberry32(77)
  let nextAuto = num(params, 'interval')
  let lastPointer = -1
  const ignite = (x: number, y: number, t: number) => {
    events.push({ x, y, t0: t })
    if (events.length > 48) events.shift()
  }
  return {
    events,
    replay() {
      events.length = 0
      const { w, h } = size()
      ignite(w / 2, h / 2, 0)
      nextAuto = num(params, 'interval')
      lastPointer = -1
    },
    tick(t: number) {
      const duration = num(params, 'duration')
      for (let i = events.length - 1; i >= 0; i--) {
        if (t - events[i].t0 > duration * 2.5) events.splice(i, 1)
      }
      if (bool(params, 'autoLoop') && t >= nextAuto) {
        const { w, h } = size()
        ignite(w * (0.25 + rng() * 0.5), h * (0.25 + rng() * 0.5), t)
        nextAuto = t + Math.max(0.6, num(params, 'interval'))
      }
    },
    pointer(x: number, y: number, type: string, t: number) {
      if (type !== 'down') return
      if (t - lastPointer < 0.12) return
      lastPointer = t
      ignite(x, y, t)
    },
  }
}

function createSprite(canvas: HTMLCanvasElement, params: Params): VfxInstance {
  const gl = tryGetGL(canvas)
  if (!gl) return fallbackInstance(canvas, '当前环境不支持 WebGL，可切换 B · Canvas2D 辉光')
  let w = 640
  let h = 360
  let dpr = 1
  const logic = makeLogic(params, () => ({ w, h }))
  let eventProg: Program
  let dustProg: Program
  try {
    eventProg = new Program(gl, EVENT_VS, EVENT_FS, ['aCorner', 'aEvent'])
    dustProg = new Program(gl, DUST_VS, DUST_FS, ['aPos', 'aSeed'])
  } catch (err) {
    console.error('[vfx-01]', err)
    return fallbackInstance(canvas, 'Shader 编译失败，详见控制台；可切换 B 方案')
  }
  const eventBuf = gl.createBuffer()
  const dustBuf = gl.createBuffer()
  let dustCount = -1
  let clock = 0

  const rebuildDust = () => {
    const count = Math.round(num(params, 'dust'))
    if (count === dustCount) return
    dustCount = count
    const rng = mulberry32(1234)
    const data = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      data[i * 3] = rng() * w
      data[i * 3 + 1] = rng() * h
      data[i * 3 + 2] = rng()
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf)
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
  }

  return {
    resize(nw, nh, ndpr) {
      w = nw; h = nh; dpr = ndpr
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      gl.viewport(0, 0, canvas.width, canvas.height)
      dustCount = -1
    },
    frame(t) {
      clock = t
      logic.tick(t)
      rebuildDust()
      const bg = num(params, 'bg')
      gl.clearColor(0.012 + bg * 0.1, 0.016 + bg * 0.12, 0.045 + bg * 0.22, 1)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)

      if (dustCount > 0) {
        dustProg.use()
          .f2('uRes', w, h)
          .f1('uDpr', dpr)
          .f1('uTime', t)
          .f1('uBg', bg)
        gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf)
        gl.enableVertexAttribArray(0)
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 12, 0)
        gl.enableVertexAttribArray(1)
        gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 12, 8)
        gl.drawArrays(gl.POINTS, 0, dustCount)
        gl.disableVertexAttribArray(1)
      }

      const halo = num(params, 'halo')
      const spread = num(params, 'spread')
      const duration = num(params, 'duration')
      const evs = logic.events
      if (evs.length > 0) {
        const data = new Float32Array(evs.length * 6 * 5)
        const corners = [-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]
        let o = 0
        for (const ev of evs) {
          for (let v = 0; v < 6; v++) {
            data[o++] = corners[v * 2]
            data[o++] = corners[v * 2 + 1]
            data[o++] = ev.x
            data[o++] = ev.y
            data[o++] = ev.t0
          }
        }
        eventProg.use()
          .f2('uRes', w, h)
          .f1('uTime', t)
          .f1('uHalo', halo)
          .f1('uSpread', spread)
          .f1('uDuration', duration)
          .f1('uBrightness', num(params, 'brightness'))
          .f1('uCore', num(params, 'coreSize'))
          .f1('uDecay', num(params, 'decay'))
          .color('uColorCore', str(params, 'colorCore'))
          .color('uColorHalo', str(params, 'colorHalo'))
          .color('uColorRing', str(params, 'colorRing'))
        gl.bindBuffer(gl.ARRAY_BUFFER, eventBuf)
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW)
        gl.enableVertexAttribArray(0)
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0)
        gl.enableVertexAttribArray(1)
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 20, 8)
        gl.drawArrays(gl.TRIANGLES, 0, evs.length * 6)
        gl.disableVertexAttribArray(1)
      }
    },
    replay() {
      logic.replay()
    },
    pointer(x, y, type) {
      logic.pointer(x, y, type, clock)
    },
    dispose() {
      eventProg.dispose()
      dustProg.dispose()
      gl.deleteBuffer(eventBuf)
      gl.deleteBuffer(dustBuf)
    },
  }
}

function createCanvas(canvas: HTMLCanvasElement, params: Params): VfxInstance {
  const ctx = canvas.getContext('2d')
  if (!ctx) return fallbackInstance(canvas, 'Canvas2D 不可用')
  let w = 640
  let h = 360
  let dpr = 1
  const logic = makeLogic(params, () => ({ w, h }))
  let clock = 0
  let dustSeed: { x: number; y: number; s: number }[] = []
  let dustCount = -1

  return {
    resize(nw, nh, ndpr) {
      w = nw; h = nh; dpr = ndpr
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      dustCount = -1
    },
    frame(t) {
      clock = t
      logic.tick(t)
      const bg = num(params, 'bg')
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.globalCompositeOperation = 'source-over'
      ctx.fillStyle = `rgb(${Math.round(3 + bg * 26)},${Math.round(4 + bg * 31)},${Math.round(12 + bg * 56)})`
      ctx.fillRect(0, 0, w, h)

      const count = Math.round(num(params, 'dust'))
      if (count !== dustCount) {
        dustCount = count
        const rng = mulberry32(1234)
        dustSeed = Array.from({ length: count }, () => ({ x: rng() * w, y: rng() * h, s: rng() }))
      }
      ctx.globalCompositeOperation = 'lighter'
      for (const d of dustSeed) {
        const tw = 0.55 + 0.45 * Math.sin(t * (0.6 + d.s) + d.s * 40)
        ctx.fillStyle = `rgba(140,168,255,${(bg * 1.4 * tw).toFixed(3)})`
        ctx.beginPath()
        ctx.arc(d.x, d.y, 0.6 + d.s * 1.6, 0, Math.PI * 2)
        ctx.fill()
      }

      const brightness = num(params, 'brightness')
      const core = num(params, 'coreSize')
      const halo = num(params, 'halo')
      const spread = num(params, 'spread')
      const duration = num(params, 'duration')
      const decay = num(params, 'decay')
      const cCore = str(params, 'colorCore')
      const cHalo = str(params, 'colorHalo')
      const cRing = str(params, 'colorRing')

      for (const ev of logic.events) {
        const age = Math.max(0, t - ev.t0)
        const attack = clamp(age / 0.06, 0, 1)
        const env = attack * Math.exp((-age * decay) / duration) * brightness
        if (env < 0.004) continue

        const gHalo = ctx.createRadialGradient(ev.x, ev.y, 0, ev.x, ev.y, halo * 1.6)
        gHalo.addColorStop(0, hexToCss(cHalo, clamp(0.5 * env, 0, 1)))
        gHalo.addColorStop(0.4, hexToCss(cHalo, clamp(0.18 * env, 0, 1)))
        gHalo.addColorStop(1, hexToCss(cHalo, 0))
        ctx.fillStyle = gHalo
        ctx.beginPath()
        ctx.arc(ev.x, ev.y, halo * 1.6, 0, Math.PI * 2)
        ctx.fill()

        const ringR = spread * age
        const ringEnv = Math.exp((-age * 2) / duration) * env
        if (ringR > 1 && ringEnv > 0.01) {
          ctx.strokeStyle = hexToCss(cRing, clamp(ringEnv * 0.6, 0, 1))
          ctx.lineWidth = 4 + halo * 0.04
          ctx.shadowBlur = 16
          ctx.shadowColor = cRing
          ctx.beginPath()
          ctx.arc(ev.x, ev.y, ringR, 0, Math.PI * 2)
          ctx.stroke()
          ctx.shadowBlur = 0
        }

        const gCore = ctx.createRadialGradient(ev.x, ev.y, 0, ev.x, ev.y, core * 3)
        gCore.addColorStop(0, hexToCss(cCore, clamp(env, 0, 1)))
        gCore.addColorStop(0.35, hexToCss(cCore, clamp(env * 0.5, 0, 1)))
        gCore.addColorStop(1, hexToCss(cCore, 0))
        ctx.fillStyle = gCore
        ctx.beginPath()
        ctx.arc(ev.x, ev.y, core * 3, 0, Math.PI * 2)
        ctx.fill()
      }
      ctx.globalCompositeOperation = 'source-over'
    },
    replay() {
      logic.replay()
    },
    pointer(x, y, type) {
      logic.pointer(x, y, type, clock)
    },
    dispose() {
      logic.events.length = 0
    },
  }
}

function fallbackInstance(canvas: HTMLCanvasElement, message: string): VfxInstance {
  const paint = () => drawGLFallback(canvas, message)
  paint()
  return {
    resize: paint,
    frame() {},
    replay() {},
    dispose() {},
  }
}