import type { ParamDef, VfxInstance, VfxModule } from '../core/types'
import { bool, num, str } from '../core/types'
import { mulberry32 } from '../core/math'
import { drawGLFallback, GLSL_NOISE, makeQuad, Program, QUAD_VS, tryGetGL } from '../core/gl'

const PARAMS: ParamDef[] = [
  { kind: 'select', key: 'variant', label: '扰动类型', group: '方案', default: 'ripple', options: [
    { value: 'ripple', label: 'A · 冲击波纹' },
    { value: 'turbulence', label: 'B · 湍流折射' },
    { value: 'lens', label: 'C · 引力透镜' },
  ] },
  { kind: 'range', key: 'amp', label: '扰动强度', group: '动力学', min: 0, max: 60, step: 1, default: 26, unit: 'px' },
  { kind: 'range', key: 'speed', label: '扩散速度', group: '动力学', min: 40, max: 900, step: 10, default: 320, unit: 'px/s' },
  { kind: 'range', key: 'width', label: '波纹宽度', group: '动力学', min: 8, max: 160, step: 2, default: 46, unit: 'px' },
  { kind: 'range', key: 'decay', label: '衰减时间', group: '动力学', min: 0.4, max: 4, step: 0.1, default: 1.6, unit: 's' },
  { kind: 'range', key: 'noise', label: '噪声强度', group: '湍流', min: 0, max: 0.08, step: 0.005, default: 0.025 },
  { kind: 'range', key: 'noiseScale', label: '噪声尺度', group: '湍流', min: 1, max: 12, step: 0.5, default: 4 },
  { kind: 'range', key: 'ca', label: '色散强度', group: '光学', min: 0, max: 1, step: 0.05, default: 0.35 },
  { kind: 'range', key: 'stars', label: '星星密度', group: '场景', min: 0, max: 1, step: 0.05, default: 0.55 },
  { kind: 'range', key: 'bg', label: '背景亮度', group: '场景', min: 0, max: 0.6, step: 0.01, default: 0.12 },
  { kind: 'toggle', key: 'grid', label: '参考网格', group: '场景', default: true },
  { kind: 'toggle', key: 'auto', label: '自动波纹', group: '节奏', default: true },
]

const FS = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uAmp, uSpeed, uWidth, uDecay, uNoise, uNoiseScale, uCA, uStars, uBg, uGrid, uPointerOn;
uniform int uVariant, uRippleCount;
uniform vec2 uPointer;
uniform vec3 uRipples[6];
${GLSL_NOISE}

vec3 scene(vec2 p) {
  vec3 col = vec3(0.012, 0.016, 0.045) + uBg * vec3(0.10, 0.12, 0.22);
  float neb = fbm(p * 2.3 + vec2(uTime * 0.015, -uTime * 0.01), 3);
  float neb2 = fbm(p * 4.1 - vec2(uTime * 0.02, 0.0) + 5.0, 3);
  col += vec3(0.30, 0.16, 0.62) * pow(neb, 2.2) * (0.35 + uBg);
  col += vec3(0.05, 0.35, 0.50) * pow(neb2, 2.6) * (0.30 + uBg);
  if (uGrid > 0.5) {
    vec2 g = abs(fract(p * 6.0) - 0.5);
    float line = smoothstep(0.47, 0.5, max(g.x, g.y));
    col += vec3(0.16, 0.22, 0.45) * line * 0.35;
  }
  if (uStars > 0.01) {
    float scale = 12.0 + uStars * 46.0;
    vec2 cell = floor(p * scale);
    vec2 f = fract(p * scale);
    float h = hash21(cell);
    if (h > 0.55) {
      vec2 sp = vec2(hash21(cell + 1.3), hash21(cell + 2.7));
      float d = length(f - sp);
      float tw = 0.6 + 0.4 * sin(uTime * (1.0 + h * 3.0) + h * 40.0);
      float star = smoothstep(0.09, 0.0, d) * tw * (h - 0.55) * 2.2;
      col += vec3(0.8, 0.88, 1.0) * star * (0.4 + uStars);
    }
  }
  return col;
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - 0.5 * uRes) / uRes.y;
  vec2 off = vec2(0.0);
  float ringGlow = 0.0;

  if (uVariant == 0) {
    for (int i = 0; i < 6; i++) {
      if (i >= uRippleCount) break;
      vec3 rp = uRipples[i];
      float age = uTime - rp.z;
      if (age < 0.0) continue;
      vec2 src = (rp.xy - 0.5 * uRes) / uRes.y;
      vec2 d = p - src;
      float r = length(d);
      float ringR = uSpeed * age / uRes.y;
      float w = uWidth / uRes.y;
      float g = exp(-pow((r - ringR) / w, 2.0));
      float decay = exp(-age / uDecay);
      off += (d / max(r, 1e-4)) * g * decay * (uAmp / uRes.y);
      ringGlow += g * decay;
    }
  } else if (uVariant == 1) {
    vec2 q = p * uNoiseScale;
    off = (vec2(
      fbm(q + vec2(uTime * 0.3, 0.0), 3),
      fbm(q + vec2(0.0, uTime * 0.27) + 7.0, 3)
    ) - 0.5) * 2.0 * uNoise;
    vec2 pd = (uPointer - 0.5 * uRes) / uRes.y;
    vec2 d = p - pd;
    float fall = exp(-dot(d, d) * 16.0) * uPointerOn;
    off += vec2(-d.y, d.x) * fall * uNoise * 4.0;
  } else {
    vec2 center = mix(vec2(0.0), (uPointer - 0.5 * uRes) / uRes.y, uPointerOn);
    vec2 d = p - center;
    float r = length(d);
    float strength = uAmp * 2.4 / uRes.y;
    float bend = strength * exp(-r * r * 5.0) * r / (r + 0.12);
    off -= (d / max(r, 1e-4)) * bend;
    ringGlow = exp(-pow((r - strength * 1.6) / 0.015, 2.0)) * 0.6;
  }

  float ca = uCA * 0.35;
  vec3 col;
  col.r = scene(p + off * (1.0 + ca)).r;
  col.g = scene(p + off).g;
  col.b = scene(p + off * (1.0 - ca)).b;
  col += vec3(0.25, 0.75, 1.0) * ringGlow * 0.35;
  vec2 vq = frag / uRes;
  col *= 0.75 + 0.25 * smoothstep(1.1, 0.3, length(vq - 0.5) * 1.4);
  gl_FragColor = vec4(col, 1.0);
}
`

interface Ripple { x: number; y: number; t0: number }

export const vfx03: VfxModule = {
  id: 'vfx-03',
  index: '03',
  title: '空间扰动',
  subtitle: '局部波纹 · 光线折射 · 空间扭曲与扰动传播',
  tech: 'WebGL 全屏片元着色器 · UV 偏移折射 + 程序化星野背景',
  hint: '点击画布产生波纹 · 移动指针影响湍流 / 透镜',
  params: PARAMS,
  create(canvas, params) {
    const gl = tryGetGL(canvas)
    if (!gl) return fallback(canvas, '当前环境不支持 WebGL（本模块为纯 Shader 实现）')
    let prog: Program
    try {
      prog = new Program(gl, QUAD_VS, FS)
    } catch (err) {
      console.error('[vfx-03]', err)
      return fallback(canvas, 'Shader 编译失败，详见控制台')
    }
    const quad = makeQuad(gl)
    let w = 640
    let h = 360
    let dpr = 1
    let clock = 0
    const ripples: Ripple[] = []
    const rng = mulberry32(99)
    let nextAuto = 0
    let px = 0
    let py = 0
    let pointerOn = 0
    const rippleData = new Float32Array(18)

    const spawn = (x: number, y: number, t: number) => {
      ripples.push({ x, y, t0: t })
      if (ripples.length > 6) ripples.shift()
    }

    return {
      resize(nw, nh, ndpr) {
        w = nw; h = nh; dpr = ndpr
        canvas.width = Math.round(w * dpr)
        canvas.height = Math.round(h * dpr)
        gl.viewport(0, 0, canvas.width, canvas.height)
        px = w / 2
        py = h / 2
      },
      frame(t) {
        clock = t
        const variant = str(params, 'variant')
        const decay = num(params, 'decay')
        for (let i = ripples.length - 1; i >= 0; i--) {
          if (t - ripples[i].t0 > decay * 5) ripples.splice(i, 1)
        }
        if (variant === 'ripple' && bool(params, 'auto') && t >= nextAuto) {
          spawn(w * (0.2 + rng() * 0.6), h * (0.2 + rng() * 0.6), t)
          nextAuto = t + 2.4
        }
        rippleData.fill(0)
        ripples.forEach((rp, i) => {
          rippleData[i * 3] = rp.x * dpr
          rippleData[i * 3 + 1] = (h - rp.y) * dpr
          rippleData[i * 3 + 2] = rp.t0
        })
        prog.use()
          .f2('uRes', canvas.width, canvas.height)
          .f1('uTime', t)
          .i1('uVariant', variant === 'ripple' ? 0 : variant === 'turbulence' ? 1 : 2)
          .f1('uAmp', num(params, 'amp'))
          .f1('uSpeed', num(params, 'speed'))
          .f1('uWidth', num(params, 'width'))
          .f1('uDecay', decay)
          .f1('uNoise', num(params, 'noise'))
          .f1('uNoiseScale', num(params, 'noiseScale'))
          .f1('uCA', num(params, 'ca'))
          .f1('uStars', num(params, 'stars'))
          .f1('uBg', num(params, 'bg'))
          .f1('uGrid', bool(params, 'grid') ? 1 : 0)
          .f2('uPointer', px * dpr, (h - py) * dpr)
          .f1('uPointerOn', pointerOn)
          .i1('uRippleCount', ripples.length)
          .fv3('uRipples', rippleData)
        quad.draw()
      },
      replay() {
        ripples.length = 0
        spawn(w / 2, h / 2, 0)
        nextAuto = 2.4
      },
      pointer(x, y, type) {
        px = x
        py = y
        pointerOn = 1
        if (type === 'down' && str(params, 'variant') === 'ripple') spawn(x, y, clock)
      },
      dispose() {
        prog.dispose()
        quad.dispose()
      },
    }
  },
}

function fallback(canvas: HTMLCanvasElement, message: string): VfxInstance {
  const paint = () => drawGLFallback(canvas, message)
  paint()
  return { resize: paint, frame() {}, replay() {}, dispose() {} }
}