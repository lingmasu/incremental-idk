import type { ParamDef, VfxInstance, VfxModule } from '../core/types'
import { num, str } from '../core/types'
import { clamp, easeOutCubic, smoothstep } from '../core/math'
import { drawGLFallback, GLSL_NOISE, makeQuad, Program, QUAD_VS, tryGetGL } from '../core/gl'

const PARAMS: ParamDef[] = [
  { kind: 'select', key: 'variant', label: '场模式', group: '方案', default: 'burst', options: [
    { value: 'burst', label: 'A · 汇聚 → 释放' },
    { value: 'flow', label: 'B · 恒定流场' },
  ] },
  { kind: 'range', key: 'flow', label: '流动速度', group: '动力学', min: 0, max: 3, step: 0.05, default: 0.8 },
  { kind: 'range', key: 'converge', label: '汇聚时长', group: '动力学', min: 0.8, max: 5, step: 0.1, default: 2.4, unit: 's' },
  { kind: 'range', key: 'release', label: '释放强度', group: '动力学', min: 0.2, max: 2, step: 0.05, default: 0.9 },
  { kind: 'range', key: 'scale', label: '噪声尺度', group: '形态', min: 1, max: 10, step: 0.1, default: 3.2 },
  { kind: 'range', key: 'turb', label: '湍流强度', group: '形态', min: 0, max: 2, step: 0.05, default: 0.9 },
  { kind: 'range', key: 'oct', label: '体积层次', group: '形态', min: 2, max: 5, step: 1, default: 3 },
  { kind: 'range', key: 'intensity', label: '能量强度', group: '光学', min: 0.2, max: 3, step: 0.05, default: 1.2 },
  { kind: 'range', key: 'rays', label: '光芒数量', group: '光学', min: 3, max: 24, step: 1, default: 9 },
  { kind: 'range', key: 'rayI', label: '光芒强度', group: '光学', min: 0, max: 2, step: 0.05, default: 0.7 },
  { kind: 'color', key: 'colorCore', label: '核心色', group: '色彩', default: '#ffb347' },
  { kind: 'color', key: 'colorEdge', label: '边缘色', group: '色彩', default: '#7c5cff' },
  { kind: 'color', key: 'colorRing', label: '释放环色', group: '色彩', default: '#37e6ff' },
  { kind: 'range', key: 'bg', label: '背景亮度', group: '场景', min: 0, max: 0.5, step: 0.01, default: 0.05 },
]

const FS = `
precision highp float;
uniform vec2 uRes;
uniform float uTime, uFlow, uScale, uTurb, uIntensity, uRays, uRayI, uBg;
uniform float uConverge, uCharge, uRingR, uRingA, uPointerOn;
uniform int uVariant, uOct;
uniform vec2 uPointer;
uniform vec3 uColorCore, uColorEdge, uColorRing;
${GLSL_NOISE}

float energyField(vec2 q, float t) {
  vec2 w = vec2(
    fbm(q + vec2(t * 0.21, -t * 0.17), uOct),
    fbm(q + vec2(-t * 0.13, t * 0.19) + 5.2, uOct)
  );
  float n = fbm(q + (w - 0.5) * 2.0 * uTurb, uOct);
  float rid = 1.0 - abs(n * 2.0 - 1.0);
  return pow(rid, 3.0);
}

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 p = (frag - 0.5 * uRes) / uRes.y;
  float r = length(p);
  float a = atan(p.y, p.x);
  vec3 col = vec3(0.0);

  if (uVariant == 0) {
    float swirl = uConverge * 2.6 + uTime * 0.15;
    float aa = a + swirl * exp(-r * 1.4);
    float contract = mix(1.7, 0.75, uConverge);
    vec2 q = vec2(cos(aa), sin(aa)) * r * contract * uScale;
    float f1 = energyField(q, uTime * uFlow);
    float f2 = energyField(q * 2.3 + 9.1, uTime * uFlow * 1.4);
    float fil = f1 * 0.85 + f2 * 0.4;
    float rays = pow(abs(sin(a * uRays + f1 * 2.5 + uTime * 0.6)), 8.0) * exp(-r * 2.4);
    float coreR = mix(0.16, 0.07, uCharge);
    float core = exp(-r * r / (coreR * coreR));
    float halo = exp(-r * 3.2) * 0.4;
    col = uColorEdge * fil * (0.5 + uConverge * 0.8) * exp(-r * 1.1);
    col += uColorCore * (rays * uRayI * (0.4 + uCharge) + halo * (0.3 + uCharge));
    col += mix(uColorCore, vec3(1.0), 0.6) * core * (0.35 + uCharge * 1.6);
    float ring = exp(-pow((r - uRingR) / 0.045, 2.0)) * uRingA;
    col += uColorRing * ring * 1.4 + vec3(1.0) * ring * uRingA * 0.3;
  } else {
    vec2 q = p * uScale;
    vec2 pd = (uPointer - 0.5 * uRes) / uRes.y;
    vec2 d = p - pd;
    float pull = exp(-dot(d, d) * 7.0) * uPointerOn;
    q -= (d / max(length(d), 1e-3)) * pull * 0.8;
    float f = energyField(q + vec2(uTime * uFlow * 0.1, 0.0), uTime * uFlow);
    float f2 = energyField(q * 2.1 + 4.7, uTime * uFlow * 1.3);
    float v = f * 0.9 + f2 * 0.35;
    col = mix(uColorEdge * 0.25, uColorEdge, clamp(v * 1.4, 0.0, 1.0));
    col = mix(col, uColorCore, clamp(pow(v, 2.0) * 1.6, 0.0, 1.0));
    col = mix(col, vec3(1.0), clamp(pow(v, 5.0) * 1.2, 0.0, 1.0));
    col *= 0.55 + 0.45 * smoothstep(1.2, 0.2, r);
    col += uColorCore * pull * 0.5;
  }

  col *= uIntensity;
  col += vec3(0.012, 0.016, 0.045) + uBg * vec3(0.10, 0.12, 0.22);
  vec2 vq = frag / uRes;
  col *= 0.78 + 0.22 * smoothstep(1.15, 0.3, length(vq - 0.5) * 1.4);
  gl_FragColor = vec4(col, 1.0);
}
`

export const vfx05: VfxModule = {
  id: 'vfx-05',
  index: '05',
  title: '能量光场',
  subtitle: '流动 · 汇聚 · 释放 · 透射的程序化体积能量场',
  tech: 'WebGL 片元着色器 · 域扭曲 FBM + 脊状噪声 + 径向光芒',
  hint: 'A 模式自动循环汇聚爆发 · B 模式指针牵引能量流',
  params: PARAMS,
  create(canvas, params) {
    const gl = tryGetGL(canvas)
    if (!gl) return fallback(canvas, '当前环境不支持 WebGL（本模块为纯 Shader 实现）')
    let prog: Program
    try {
      prog = new Program(gl, QUAD_VS, FS)
    } catch (err) {
      console.error('[vfx-05]', err)
      return fallback(canvas, 'Shader 编译失败，详见控制台')
    }
    const quad = makeQuad(gl)
    let dpr = 1
    let w = 640
    let h = 360
    let px = 320
    let py = 180
    let pointerOn = 0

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
        const variant = str(params, 'variant')
        let converge = 0
        let charge = 0
        let ringR = 0
        let ringA = 0
        if (variant === 'burst') {
          const convDur = num(params, 'converge')
          const relDur = 0.9
          const calm = 1.1
          const cycle = convDur + relDur + calm
          const lt = t % cycle
          if (lt < convDur) {
            converge = smoothstep(0, convDur, lt)
            charge = smoothstep(convDur * 0.7, convDur, lt)
          } else if (lt < convDur + relDur) {
            const rt = lt - convDur
            converge = 1 - smoothstep(0, relDur, rt) * 0.6
            charge = Math.exp(-rt * 4)
            ringR = easeOutCubic(clamp(rt / relDur, 0, 1)) * 1.5
            ringA = Math.exp(-rt * 3.2) * num(params, 'release')
          } else {
            const ct = lt - convDur - relDur
            converge = 0.4 * (1 - smoothstep(0, calm, ct))
          }
        }
        prog.use()
          .f2('uRes', canvas.width, canvas.height)
          .f1('uTime', t)
          .i1('uVariant', variant === 'burst' ? 0 : 1)
          .f1('uFlow', num(params, 'flow'))
          .f1('uScale', num(params, 'scale'))
          .f1('uTurb', num(params, 'turb'))
          .f1('uIntensity', num(params, 'intensity'))
          .f1('uRays', num(params, 'rays'))
          .f1('uRayI', num(params, 'rayI'))
          .f1('uBg', num(params, 'bg'))
          .i1('uOct', Math.round(num(params, 'oct')))
          .f1('uConverge', converge)
          .f1('uCharge', charge)
          .f1('uRingR', ringR)
          .f1('uRingA', ringA)
          .f2('uPointer', px * dpr, (h - py) * dpr)
          .f1('uPointerOn', pointerOn)
          .color('uColorCore', str(params, 'colorCore'))
          .color('uColorEdge', str(params, 'colorEdge'))
          .color('uColorRing', str(params, 'colorRing'))
        quad.draw()
      },
      replay() {},
      pointer(x, y, type) {
        px = x
        py = y
        if (type !== 'up') pointerOn = 1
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