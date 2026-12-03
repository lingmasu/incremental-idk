import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { clamp, easeInCubic, easeOutCubic, mulberry32, smoothstep, TAU } from '../../../vfx-lab/src/core/math'
import { sampleNum, sampleVec3 } from '../../../stage0-preview/src/timeline'

/**
 * 0A → 0B · 宇宙初始空间展开（DS 版精修）
 *
 * 单一三维场景，一条 9 秒演出时间线，两个递进的高点：
 *   0.0–3.2  静默奇点：极暗空间织物凝聚成核，奇点辉光 + 真空涨落微颤，镜头缓慢推近；
 *   3.2–4.4  首次突破：波场骤增、镜头高速俯冲穿过核心，FOV 骤放，一次短促冲击抖动；
 *   4.4–5.4  穿越悬停：钻入织物内部短暂减速，为真正的释放重新蓄力；
 *   5.4–6.8  主高潮·空间释放：核心在身后炸开——空间波纹以暖金前缘、冷青尾迹扫过织物，
 *            双层冲击波壳掠过镜头，高速光迹径向掠过，镜头被反冲、快速拉远揭示尺度；
 *            爆发瞬间加入全屏爆闪、曝光/Bloom 峰值、FOV 弹开，以及预震—主震—余震三段镜头震动；
 *   6.8–9.0  余波收束：回声波纹渐远、中心余晖渐熄、波场转为长波长缓慢起伏、暖色退回冷色，
 *            空间仍在呼吸，衔接 0B「膨胀启动」。
 *
 * 复用 vfx-lab：点阵波场着色器思路、分离式演出时钟（ShowClock）、three r160（MIT）。
 * 美术参数来自 stage0-preview 中已验收的 DS 精修版。
 */

/* ---------- 点阵顶点着色器：空间即织物，波场 + 扩散波纹沿径向推挤 ---------- */
const LATTICE_VERT = `
uniform float uTime, uAmp, uWavelength, uWaveSpeed, uPointSize, uBrightness, uHueShift;
uniform float uFogStart, uFogEnd, uDispScale, uPhase0, uExtent, uGain;
uniform float uRingR, uRingW, uRingGain, uRingWarm, uRingDisp;
varying vec3 vColor;
varying float vFade;

#define PI 3.14159265359

void main() {
  vec3 base = position * uExtent;
  float r = max(length(base), 0.0001);
  float az = atan(base.z, base.x);

  float t = uTime;
  float k = 2.0 * PI / max(uWavelength, 0.35);
  float omega = 5.0 * uWaveSpeed;
  float env = 1.0 / (r * 0.07 + 1.0);
  float field = sin(k * r - omega * t + uPhase0) * env;

  float quad = 0.55 + 0.45 * cos(2.0 * az);
  float strain = field * quad * 1.7;
  vec3 dir = base / r;

  /* 扩散波纹：波前经过时把织物向外顶起，前缘暖金、尾迹冷青 */
  float ring = exp(-pow((r - uRingR) / max(uRingW, 0.5), 2.0));
  float ringTail = exp(-pow((r - (uRingR - uRingW * 1.7)) / (uRingW * 1.5), 2.0));
  float ringPush = ring * uRingDisp;

  vec3 p = base + dir * (strain * (uAmp * uDispScale) + ringPush);

  float s = clamp(abs(strain) * 0.85, 0.0, 1.0);
  vec3 cFlat  = vec3(0.035, 0.070, 0.150);
  vec3 cCrest = vec3(0.26, 0.70, 0.95);
  vec3 cPeak  = vec3(1.00, 0.84, 0.62);
  vec3 col = mix(cFlat, cCrest, smoothstep(0.02, 0.55, s));
  col = mix(col, cPeak, smoothstep(0.74, 1.0, s));
  col = mix(col, col.gbr, uHueShift);

  vec3 ringCool = vec3(0.24, 0.62, 1.00);
  vec3 ringWarm = vec3(1.00, 0.56, 0.22);
  vec3 ringCol = mix(ringCool, ringWarm, clamp(uRingWarm, 0.0, 1.0));
  vColor = col * uBrightness;
  vColor += ringCol * ring * uRingGain * 3.0;
  vColor += ringCool * ringTail * uRingGain * 0.6;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  float depth = -mvPosition.z;

  float fog = 1.0 - smoothstep(uFogStart, uFogEnd, depth);
  float nearFade = smoothstep(0.25, 1.8, depth);
  float rr = r / max(uExtent * 0.5, 0.001);
  float shell = 1.0 - smoothstep(1.05, 1.6, rr);
  vFade = clamp(fog * nearFade * uGain * shell, 0.0, 1.0);

  float ps = uPointSize * (55.0 / max(depth, 0.1));
  gl_PointSize = min(max(ps, 0.3), 14.0);
  gl_Position = projectionMatrix * mvPosition;
}
`

const GRID_FRAG = `
varying vec3 vColor;
varying float vFade;
void main() {
  if (vFade < 0.003) discard;
  float a = vFade;
  vec3 col = vColor + vec3(0.012, 0.030, 0.080) * vFade;
  gl_FragColor = vec4(col, a);
}
`

/* ---------- 冲击波光壳：膨胀球面的边缘光，暖金前缘 → 冷青尾迹 ---------- */
const SHELL_VERT = `
varying vec3 vN;
varying vec3 vW;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vW = wp.xyz;
  vN = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`

const SHELL_FRAG = `
uniform float uOpacity, uWarm, uTime;
varying vec3 vN;
varying vec3 vW;
void main() {
  vec3 V = normalize(cameraPosition - vW);
  float rim = pow(1.0 - abs(dot(normalize(vN), V)), 5.0);
  float ang = atan(vW.z, vW.x);
  float modu = 0.62 + 0.38 * sin(ang * 3.0 + uTime * 1.2);
  vec3 cool = vec3(0.30, 0.66, 1.00);
  vec3 warm = vec3(1.00, 0.62, 0.30);
  vec3 col = mix(cool, warm, clamp(uWarm * (0.45 + 0.55 * rim), 0.0, 1.0));
  float a = rim * modu * uOpacity;
  if (a < 0.002) discard;
  gl_FragColor = vec4(col, a);
}
`

/* ---------- 全屏爆闪：高潮瞬间的短促闪光，中心更强、边缘收敛 ---------- */
const FLASH_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

const FLASH_FRAG = `
uniform float uOpacity;
uniform vec3 uColor;
varying vec2 vUv;
void main() {
  float d = distance(vUv, vec2(0.5));
  float fall = 1.0 - smoothstep(0.05, 0.82, d);
  float a = uOpacity * (0.2 + 0.8 * fall);
  if (a < 0.002) discard;
  gl_FragColor = vec4(uColor, a);
}
`

/* ---------- 基座：三维立方网格（线段），构成“空间织物”而非星点 ---------- */
function genGrid(n: number): Float32Array {
  const segs = 3 * (n - 1) * n * n
  const arr = new Float32Array(segs * 2 * 3)
  let o = 0
  const inv = 1 / (n - 1)
  const put = (a: number, b: number, c: number) => {
    arr[o++] = a * inv - 0.5
    arr[o++] = b * inv - 0.5
    arr[o++] = c * inv - 0.5
  }
  for (let axis = 0; axis < 3; axis++) {
    for (let a = 0; a < n - 1; a++) {
      for (let b = 0; b < n; b++) {
        for (let c = 0; c < n; c++) {
          if (axis === 0) { put(a, b, c); put(a + 1, b, c) }
          else if (axis === 1) { put(b, a, c); put(b, a + 1, c) }
          else { put(b, c, a); put(b, c, a + 1) }
        }
      }
    }
  }
  return arr
}

function makeGlowTexture() {
  const size = 256
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Cannot create the expansion glow texture')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(224,244,255,0.85)')
  g.addColorStop(0.14, 'rgba(170,220,255,0.5)')
  g.addColorStop(0.42, 'rgba(64,140,230,0.16)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

/* ---------- 时间线关键帧（时间单位：秒） ---------- */
const SEED = 7

const POS = [
  { t: 0.0, v: [0, 3.2, 26] as [number, number, number] },
  { t: 2.2, v: [0, 2.6, 18] as [number, number, number] },
  { t: 3.2, v: [0, 2.0, 9] as [number, number, number], ease: easeInCubic },
  { t: 4.2, v: [0.5, 1.2, -5] as [number, number, number], ease: easeOutCubic },
  { t: 5.4, v: [1.5, 2.0, -11] as [number, number, number] },
  { t: 5.66, v: [2.0, 2.4, -6.5] as [number, number, number] },
  { t: 6.6, v: [8.5, 7.5, 30] as [number, number, number], ease: easeOutCubic },
  { t: 7.8, v: [10.5, 9.5, 40] as [number, number, number] },
  { t: 9.0, v: [10.0, 10.5, 46] as [number, number, number], ease: easeOutCubic },
]
const TGT = [
  { t: 0.0, v: [0, 0, 0] as [number, number, number] },
  { t: 2.2, v: [0, 0, -1] as [number, number, number] },
  { t: 3.2, v: [0, 0, -6] as [number, number, number] },
  { t: 4.2, v: [0, 0, -20] as [number, number, number] },
  { t: 5.4, v: [0, 0.5, -30] as [number, number, number] },
  { t: 5.66, v: [0, 1.0, -31] as [number, number, number] },
  { t: 6.6, v: [0, 2.0, -20] as [number, number, number] },
  { t: 7.8, v: [0, 2.6, -19] as [number, number, number] },
  { t: 9.0, v: [0, 3.0, -18] as [number, number, number], ease: easeOutCubic },
]
const FOV = [
  { t: 0, v: 46 }, { t: 2.2, v: 48 }, { t: 3.2, v: 54 },
  { t: 4.2, v: 72 }, { t: 5.2, v: 62, ease: easeOutCubic }, { t: 5.55, v: 58 },
  { t: 5.8, v: 84, ease: easeOutCubic }, { t: 6.6, v: 66 }, { t: 7.8, v: 58 }, { t: 9.0, v: 56 },
]
/* 爆发瞬间的 FOV 弹开：短促、快速回稳，不改变末尾机位。 */
const FOV_KICK = [
  { t: 5.3, v: 0 }, { t: 5.38, v: 1.4 }, { t: 5.46, v: 10.5, ease: easeOutCubic },
  { t: 5.68, v: 4.2, ease: easeOutCubic }, { t: 6.05, v: 0.6, ease: easeOutCubic }, { t: 6.5, v: 0 },
]
const FOV_KICK_EARLY = [
  { t: 3.56, v: 0 }, { t: 3.82, v: 3.2, ease: easeOutCubic }, { t: 4.35, v: 0.4, ease: easeOutCubic }, { t: 4.8, v: 0 },
]
const FLASH = [
  { t: 5.36, v: 0 }, { t: 5.41, v: 0.06 }, { t: 5.46, v: 0.52, ease: easeOutCubic },
  { t: 5.56, v: 0.3, ease: easeOutCubic }, { t: 5.78, v: 0.1, ease: easeOutCubic }, { t: 6.2, v: 0 },
]
const CORE = [
  { t: 5.4, v: 0 }, { t: 5.48, v: 0.56, ease: easeOutCubic }, { t: 5.95, v: 0.46 },
  { t: 6.7, v: 0.27 }, { t: 7.8, v: 0.1 }, { t: 8.8, v: 0 },
]
const ROLL = [
  { t: 0, v: 0 }, { t: 3.2, v: 0 }, { t: 4.0, v: 0.13 }, { t: 5.2, v: 0.05 },
  { t: 5.5, v: 0 }, { t: 5.95, v: 0.24 }, { t: 6.8, v: 0.10 }, { t: 8.2, v: 0 }, { t: 9.0, v: 0 },
]

const EXTENT = [
  { t: 0, v: 8 }, { t: 2.2, v: 11 }, { t: 3.2, v: 16 },
  { t: 4.2, v: 40 }, { t: 5.4, v: 80 }, { t: 5.85, v: 100 },
  { t: 6.6, v: 128 }, { t: 7.6, v: 142 }, { t: 9.0, v: 148 },
]
const AMP = [
  { t: 0, v: 0.12 }, { t: 2.2, v: 0.3 }, { t: 3.2, v: 0.7 },
  { t: 4.2, v: 1.15 }, { t: 5.2, v: 0.75 }, { t: 5.6, v: 1.0 },
  { t: 5.9, v: 1.58 }, { t: 6.6, v: 1.08 }, { t: 8.0, v: 0.9 }, { t: 9.0, v: 0.85 },
]
const WAVELEN = [
  { t: 0, v: 8.0 }, { t: 2.2, v: 6.5 }, { t: 3.2, v: 5.0 },
  { t: 4.2, v: 4.5 }, { t: 5.2, v: 6.5 }, { t: 5.9, v: 4.6 },
  { t: 6.7, v: 9.0 }, { t: 8.0, v: 15.0 }, { t: 9.0, v: 18.0 },
]
const WAVESPEED = [
  { t: 0, v: 0.6 }, { t: 3.2, v: 1.0 }, { t: 4.2, v: 1.5 },
  { t: 5.2, v: 0.9 }, { t: 5.9, v: 2.3 }, { t: 6.7, v: 1.1 },
  { t: 8.0, v: 0.85 }, { t: 9.0, v: 0.8 },
]
const BRIGHT = [
  { t: 0, v: 0.2 }, { t: 1.6, v: 0.32 }, { t: 2.6, v: 0.52 }, { t: 3.3, v: 0.7 },
  { t: 4.3, v: 0.88 }, { t: 5.2, v: 0.45 }, { t: 5.45, v: 0.52 }, { t: 5.75, v: 0.5 },
  { t: 6.0, v: 0.47 }, { t: 6.7, v: 0.58 }, { t: 8.0, v: 0.56 }, { t: 9.0, v: 0.54 },
]
const GAIN = [
  { t: 0, v: 0 }, { t: 1.0, v: 0.05 }, { t: 2.0, v: 0.2 }, { t: 2.8, v: 0.5 },
  { t: 3.4, v: 0.85 }, { t: 4.2, v: 1.0 }, { t: 9.0, v: 1.0 },
]
const DISP = [
  { t: 0, v: 1.1 }, { t: 3.3, v: 1.3 }, { t: 4.3, v: 1.6 },
  { t: 5.2, v: 1.3 }, { t: 5.9, v: 1.8 }, { t: 6.7, v: 1.35 }, { t: 9.0, v: 1.2 },
]
const BLOOM = [
  { t: 0, v: 0.25 }, { t: 3.3, v: 0.5 }, { t: 4.3, v: 0.8 }, { t: 5.2, v: 0.4 },
  { t: 5.42, v: 0.55 }, { t: 5.62, v: 0.82 }, { t: 5.9, v: 0.84 }, { t: 6.3, v: 0.66 },
  { t: 6.7, v: 0.54 }, { t: 8.0, v: 0.42 }, { t: 9.0, v: 0.4 },
]
const GLOW = [
  { t: 0, v: 0.8 }, { t: 1.4, v: 0.85 }, { t: 2.8, v: 0.5 }, { t: 4.0, v: 0.2 }, { t: 4.6, v: 0 },
]
const STREAK = [
  { t: 0, v: 0 }, { t: 3.5, v: 0 }, { t: 3.9, v: 0.8 }, { t: 5.0, v: 0.85 },
  { t: 5.5, v: 0.65 }, { t: 5.9, v: 0.25 }, { t: 6.2, v: 0 },
]
const STREAK_SPD = [
  { t: 0, v: 1 }, { t: 3.5, v: 1.3 }, { t: 4.4, v: 2.4 }, { t: 5.4, v: 1.7 }, { t: 6.2, v: 1 },
]
const HUE = [
  { t: 0, v: 0 }, { t: 3.3, v: 0.03 }, { t: 4.3, v: 0.08 }, { t: 5.2, v: 0.04 },
  { t: 5.9, v: 0.1 }, { t: 6.8, v: 0.03 }, { t: 9.0, v: 0 },
]

/* 主高潮：扩散波纹（世界单位） */
const RING_R = [
  { t: 5.42, v: 0 }, { t: 5.9, v: 14 }, { t: 6.8, v: 52 },
  { t: 7.8, v: 100 }, { t: 9.0, v: 150 },
]
const RING_W = [
  { t: 5.42, v: 5 }, { t: 6.2, v: 8 }, { t: 7.2, v: 14 }, { t: 8.4, v: 22 }, { t: 9.0, v: 28 },
]
const RING_GAIN = [
  { t: 5.42, v: 0 }, { t: 5.6, v: 0.95 }, { t: 5.9, v: 1.18 }, { t: 6.8, v: 0.86 },
  { t: 7.8, v: 0.48 }, { t: 8.6, v: 0.22 }, { t: 9.0, v: 0.12 },
]
const RING_WARM = [
  { t: 5.42, v: 0.95 }, { t: 6.2, v: 0.62 }, { t: 7.2, v: 0.3 }, { t: 8.4, v: 0.12 }, { t: 9.0, v: 0.06 },
]
const RING_DISP = [
  { t: 5.42, v: 0 }, { t: 5.9, v: 20 }, { t: 6.6, v: 34 }, { t: 7.6, v: 16 }, { t: 8.8, v: 0 },
]
const BURST = [
  { t: 5.45, v: 0 }, { t: 5.6, v: 0.85 }, { t: 5.95, v: 1.0 },
  { t: 6.3, v: 0.62 }, { t: 6.9, v: 0.42 }, { t: 7.8, v: 0.26 }, { t: 8.8, v: 0 },
]
const FOG_END = [
  { t: 0, v: 70 }, { t: 4.3, v: 70 }, { t: 5.55, v: 36 }, { t: 6.5, v: 48 },
  { t: 7.6, v: 70 }, { t: 9.0, v: 82 },
]

export interface ExpansionRenderer {
  resize(): void
  render(time: number, dt: number, reduced: boolean): void
  dispose(): void
}

export function createExpansionRenderer(canvas: HTMLCanvasElement, budget: { dpr: number; pixels: number }): ExpansionRenderer {
  const releases: (() => void)[] = []
  function own<T extends { dispose(): void }>(resource: T): T {
    releases.push(() => resource.dispose())
    return resource
  }

  function dispose(): void {
    while (releases.length) {
      try {
        releases.pop()?.()
      } catch (error) {
        console.warn('膨胀演出资源释放失败', error)
      }
    }
  }

  try {
    const attributes = { alpha: false, antialias: true, powerPreference: 'high-performance' } as const
    const gl = canvas.getContext('webgl2', attributes) as WebGL2RenderingContext | null
    if (!gl) throw new Error('WebGL 2 is unavailable')
    releases.push(() => {
      if (!gl.isContextLost()) gl.getExtension('WEBGL_lose_context')?.loseContext()
    })
    if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('WebGL floating-point render targets are unavailable')

    const renderer = own(new THREE.WebGLRenderer({ canvas, context: gl, ...attributes }))
    renderer.setClearColor(new THREE.Color('#01020a'), 1)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.debug.onShaderError = () => { throw new Error('Expansion shader failed to compile') }

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 400)
    const composer = own(new EffectComposer(renderer))
    composer.addPass(new RenderPass(scene, camera))
    const bloomPass = own(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.6, 0.55, 0.12))
    // The r160 pass does not dispose its separately allocated high-pass material.
    own(bloomPass.materialHighPassFilter)
    composer.addPass(bloomPass)

    function resize(): void {
      const width = Math.max(1, canvas.clientWidth)
      const height = Math.max(1, canvas.clientHeight)
      const maxPixels = Math.min(budget.pixels, 2_073_600)
      const density = Math.min(window.devicePixelRatio || 1, budget.dpr, Math.sqrt(maxPixels / (width * height)))
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(density)
      renderer.setSize(width, height, false)
      composer.setPixelRatio(density)
      composer.setSize(width, height)
    }

    /* 点阵 */
    const uniforms = {
      uTime: { value: 0 },
      uAmp: { value: 0.2 },
      uWavelength: { value: 8 },
      uWaveSpeed: { value: 0.7 },
      uPointSize: { value: 1.25 },
      uBrightness: { value: 0.4 },
      uHueShift: { value: 0 },
      uFogStart: { value: 18 },
      uFogEnd: { value: 80 },
      uDispScale: { value: 1.4 },
      uPhase0: { value: (SEED * 0.7331) % TAU },
      uExtent: { value: 9 },
      uGain: { value: 0 },
      uRingR: { value: 0 },
      uRingW: { value: 5 },
      uRingGain: { value: 0 },
      uRingWarm: { value: 1 },
      uRingDisp: { value: 0 },
    }
    const gridMat = own(new THREE.ShaderMaterial({
      uniforms,
      vertexShader: LATTICE_VERT,
      fragmentShader: GRID_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }))
    const gridGeo = own(new THREE.BufferGeometry())
    gridGeo.setAttribute('position', new THREE.BufferAttribute(genGrid(18), 3))
    const grid = new THREE.LineSegments(gridGeo, gridMat)
    grid.frustumCulled = false
    grid.renderOrder = 1
    scene.add(grid)

    grid.rotation.set(0.55, 0.7, 0.2)

    /* 冲击波光壳：主波前 + 回声波前 */
    const shellGeo = own(new THREE.SphereGeometry(1, 48, 32))
    function makeShell() {
      const mat = own(new THREE.ShaderMaterial({
        uniforms: { uOpacity: { value: 0 }, uWarm: { value: 0 }, uTime: { value: 0 } },
        vertexShader: SHELL_VERT,
        fragmentShader: SHELL_FRAG,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      }))
      const mesh = new THREE.Mesh(shellGeo, mat)
      mesh.frustumCulled = false
      mesh.visible = false
      mesh.renderOrder = 3
      scene.add(mesh)
      return mesh
    }
    const shellMain = makeShell()
    const shellEcho = makeShell()

    /* 奇点辉光 */
    const glowTex = own(makeGlowTexture())
    const glowMat = own(new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color('#cfeaff'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      opacity: 1,
    }))
    const glow = new THREE.Sprite(glowMat)
    glow.scale.set(4.4, 4.4, 1)
    glow.renderOrder = 5
    scene.add(glow)

    /* 中心余晖：爆炸后留在原点的暖色光核，随余波缓慢熄灭 */
    const coreMat = own(new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color('#ffe2bd'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      opacity: 0,
    }))
    const core = new THREE.Sprite(coreMat)
    core.position.set(0, 0, 0)
    core.scale.set(6, 6, 1)
    core.renderOrder = 4
    core.visible = false
    scene.add(core)

    /* 全屏爆闪：直接写入裁剪空间，叠加在整段画面上 */
    const flashGeo = own(new THREE.PlaneGeometry(2, 2))
    const flashMat = own(new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0 },
        uColor: { value: new THREE.Color('#e9f6ff') },
      },
      vertexShader: FLASH_VERT,
      fragmentShader: FLASH_FRAG,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: false,
      depthWrite: false,
    }))
    const flash = new THREE.Mesh(flashGeo, flashMat)
    flash.frustumCulled = false
    flash.renderOrder = 20
    flash.visible = false
    scene.add(flash)

    const shakeForward = new THREE.Vector3()
    const shakeRight = new THREE.Vector3()
    const shakeUp = new THREE.Vector3()
    const worldUp = new THREE.Vector3(0, 1, 0)

    /* 爆发光迹 */
    const STREAK_N = 480
    const STREAK_PALETTE = ['#7fd8ff', '#a9c6ff', '#eaf6ff', '#9d7bff']
    const streakBase = new Float32Array(STREAK_N * 3)
    const streakDir = new Float32Array(STREAK_N * 3)
    const streakMeta = new Float32Array(STREAK_N * 3)
    let streakRng = mulberry32(SEED * 31 + 7)

    const lineGeo = own(new THREE.BufferGeometry())
    const linePos = new THREE.BufferAttribute(new Float32Array(STREAK_N * 6), 3)
    linePos.setUsage(THREE.DynamicDrawUsage)
    const lineCol = new THREE.BufferAttribute(new Float32Array(STREAK_N * 6), 3)
    lineGeo.setAttribute('position', linePos)
    lineGeo.setAttribute('color', lineCol)
    const lineMat = own(new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    const lines = new THREE.LineSegments(lineGeo, lineMat)
    lines.frustumCulled = false
    lines.visible = false
    lines.renderOrder = 2

    const headGeo = own(new THREE.BufferGeometry())
    const headPos = new THREE.BufferAttribute(new Float32Array(STREAK_N * 3), 3)
    headPos.setUsage(THREE.DynamicDrawUsage)
    const headCol = new THREE.BufferAttribute(new Float32Array(STREAK_N * 3), 3)
    headGeo.setAttribute('position', headPos)
    headGeo.setAttribute('color', headCol)
    const headMat = own(new THREE.PointsMaterial({
      size: 0.55, map: glowTex, alphaTest: 0.02, vertexColors: true, transparent: true, opacity: 0,
      sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    const heads = new THREE.Points(headGeo, headMat)
    heads.frustumCulled = false
    heads.visible = false
    heads.renderOrder = 2
    scene.add(lines, heads)

    const STREAK_R = 34
    const STREAK_LEN = 2.6
    const STREAK_SPEED = 16

    function spawnStreak(i: number) {
      const th = streakRng() * TAU
      const ph = Math.acos(2 * streakRng() - 1)
      let dx = Math.sin(ph) * Math.cos(th)
      let dy = Math.cos(ph)
      let dz = Math.sin(ph) * Math.sin(th)
      const dl = Math.hypot(dx, dy, dz) || 1
      dx /= dl; dy /= dl; dz /= dl
      streakBase[i * 3] = (streakRng() * 2 - 1) * STREAK_R
      streakBase[i * 3 + 1] = (streakRng() * 2 - 1) * STREAK_R
      streakBase[i * 3 + 2] = (streakRng() * 2 - 1) * STREAK_R
      streakDir[i * 3] = dx
      streakDir[i * 3 + 1] = dy
      streakDir[i * 3 + 2] = dz
      streakMeta[i * 3] = STREAK_R * 0.6 + streakRng() * STREAK_R
      streakMeta[i * 3 + 1] = streakRng() * STREAK_R * 1.2
      streakMeta[i * 3 + 2] = 0.6 + streakRng() * 0.9
      const c = new THREE.Color(STREAK_PALETTE[Math.floor(streakRng() * STREAK_PALETTE.length)])
      const b = 0.55 + streakMeta[i * 3 + 2] * 0.5
      const ca = lineCol.array as Float32Array
      ca[i * 6] = c.r * b; ca[i * 6 + 1] = c.g * b; ca[i * 6 + 2] = c.b * b
      ca[i * 6 + 3] = c.r * b * 0.03; ca[i * 6 + 4] = c.g * b * 0.03; ca[i * 6 + 5] = c.b * b * 0.03
      const ha = headCol.array as Float32Array
      ha[i * 3] = c.r * b; ha[i * 3 + 1] = c.g * b; ha[i * 3 + 2] = c.b * b
    }

    function resetStreaks() {
      streakRng = mulberry32(SEED * 31 + 7)
      for (let i = 0; i < STREAK_N; i++) spawnStreak(i)
      lineCol.needsUpdate = true
      headCol.needsUpdate = true
    }
    resetStreaks()

    function stepStreaks(dt: number, speedMul: number) {
      const pa = linePos.array as Float32Array
      const hp = headPos.array as Float32Array
      const len = STREAK_LEN
      for (let i = 0; i < STREAK_N; i++) {
        const start = streakMeta[i * 3]
        let prog = streakMeta[i * 3 + 1] + STREAK_SPEED * streakMeta[i * 3 + 2] * speedMul * dt
        if (prog > start * 2) {
          spawnStreak(i)
          streakMeta[i * 3 + 1] = 0
          prog = 0
          lineCol.needsUpdate = true
          headCol.needsUpdate = true
        }
        streakMeta[i * 3 + 1] = prog
        const off = prog - start
        const dx = streakDir[i * 3], dy = streakDir[i * 3 + 1], dz = streakDir[i * 3 + 2]
        const hx = streakBase[i * 3] + dx * off
        const hy = streakBase[i * 3 + 1] + dy * off
        const hz = streakBase[i * 3 + 2] + dz * off
        pa[i * 6] = hx; pa[i * 6 + 1] = hy; pa[i * 6 + 2] = hz
        pa[i * 6 + 3] = hx - dx * len; pa[i * 6 + 4] = hy - dy * len; pa[i * 6 + 5] = hz - dz * len
        hp[i * 3] = hx; hp[i * 3 + 1] = hy; hp[i * 3 + 2] = hz
      }
      linePos.needsUpdate = true
      headPos.needsUpdate = true
    }

    /* ---------- 主高潮光迹：自由飞掠 + 附着在波前上的径向光丝（确定性，可回放） ---------- */
    const BURST_TRAILS = 700
    const BURST_N = 2200
    const BURST_T0 = 5.42
    const burstDir = new Float32Array(BURST_N * 3)
    const burstSpeed = new Float32Array(BURST_N)
    const burstMax = new Float32Array(BURST_N)
    const burstDelay = new Float32Array(BURST_N)
    const burstJitter = new Float32Array(BURST_N)
    const burstLag = new Float32Array(BURST_N)
    const burstHeadLen = new Float32Array(BURST_N)

    const burstGeo = own(new THREE.BufferGeometry())
    const burstPos = new THREE.BufferAttribute(new Float32Array(BURST_N * 6), 3)
    burstPos.setUsage(THREE.DynamicDrawUsage)
    const burstCol = new THREE.BufferAttribute(new Float32Array(BURST_N * 6), 3)
    burstGeo.setAttribute('position', burstPos)
    burstGeo.setAttribute('color', burstCol)
    const burstMat = own(new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    const burstLines = new THREE.LineSegments(burstGeo, burstMat)
    burstLines.frustumCulled = false
    burstLines.visible = false
    burstLines.renderOrder = 2

    const burstHeadGeo = own(new THREE.BufferGeometry())
    const burstHeadPos = new THREE.BufferAttribute(new Float32Array(BURST_N * 3), 3)
    burstHeadPos.setUsage(THREE.DynamicDrawUsage)
    const burstHeadCol = new THREE.BufferAttribute(new Float32Array(BURST_N * 3), 3)
    burstHeadGeo.setAttribute('position', burstHeadPos)
    burstHeadGeo.setAttribute('color', burstHeadCol)
    const burstHeadMat = own(new THREE.PointsMaterial({
      size: 0.8, map: glowTex, alphaTest: 0.02, vertexColors: true, transparent: true, opacity: 0,
      sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    const burstHeads = new THREE.Points(burstHeadGeo, burstHeadMat)
    burstHeads.frustumCulled = false
    burstHeads.visible = false
    burstHeads.renderOrder = 2
    scene.add(burstLines, burstHeads)

    function buildBurst() {
      const rng = mulberry32(SEED * 97 + 13)
      const cool = ['#8fdcff', '#a9c6ff', '#dff4ff']
      const warm = ['#ffcf9a', '#ff9a5c']
      const lc = burstCol.array as Float32Array
      const hc = burstHeadCol.array as Float32Array
      for (let i = 0; i < BURST_N; i++) {
        const th = rng() * TAU
        const ph = Math.acos(2 * rng() - 1)
        burstDir[i * 3] = Math.sin(ph) * Math.cos(th)
        burstDir[i * 3 + 1] = Math.cos(ph)
        burstDir[i * 3 + 2] = Math.sin(ph) * Math.sin(th)
        burstDelay[i] = rng() * 0.2
        const isShell = i >= BURST_TRAILS
        if (isShell) {
          burstJitter[i] = 0.9 + rng() * 0.2
          burstLag[i] = 12 + rng() * 36
          burstHeadLen[i] = 4 + rng() * 18
        } else {
          burstSpeed[i] = 55 + rng() * 70
          burstMax[i] = 70 + rng() * 90
        }
        const palette = isShell ? (rng() < 0.6 ? warm : cool) : (rng() < 0.22 ? warm : cool)
        const c = new THREE.Color(palette[Math.floor(rng() * palette.length)])
        const b = isShell ? 0.7 + rng() * 0.3 : 0.75 + rng() * 0.5
        lc[i * 6] = c.r * b; lc[i * 6 + 1] = c.g * b; lc[i * 6 + 2] = c.b * b
        const tailK = isShell ? 0.12 : 0.06
        lc[i * 6 + 3] = c.r * b * tailK; lc[i * 6 + 4] = c.g * b * tailK; lc[i * 6 + 5] = c.b * b * tailK
        hc[i * 3] = c.r * b; hc[i * 3 + 1] = c.g * b; hc[i * 3 + 2] = c.b * b
      }
      burstCol.needsUpdate = true
      burstHeadCol.needsUpdate = true
    }
    buildBurst()

    function updateBurst(t: number, wave: number, speed: number) {
      const pa = burstPos.array as Float32Array
      const hp = burstHeadPos.array as Float32Array
      const age0 = t - BURST_T0
      for (let i = 0; i < BURST_N; i++) {
        const age = age0 - burstDelay[i]
        const j = i * 3
        if (age <= 0) {
          pa[i * 6] = 0; pa[i * 6 + 1] = 0; pa[i * 6 + 2] = 0
          pa[i * 6 + 3] = 0; pa[i * 6 + 4] = 0; pa[i * 6 + 5] = 0
          hp[j] = 0; hp[j + 1] = 0; hp[j + 2] = 0
          continue
        }
        let rh: number
        let rt: number
        if (i >= BURST_TRAILS) {
          rh = wave * burstJitter[i] + burstHeadLen[i]
          rt = Math.max(rh - burstLag[i], 0)
        } else {
          const r = Math.min(age * burstSpeed[i] * speed, burstMax[i])
          rh = r
          rt = Math.max(r - Math.min(3 + r * 0.22, 22), 0)
        }
        const dx = burstDir[j], dy = burstDir[j + 1], dz = burstDir[j + 2]
        pa[i * 6] = dx * rh; pa[i * 6 + 1] = dy * rh; pa[i * 6 + 2] = dz * rh
        pa[i * 6 + 3] = dx * rt; pa[i * 6 + 4] = dy * rt; pa[i * 6 + 5] = dz * rt
        hp[j] = dx * rh; hp[j + 1] = dy * rh; hp[j + 2] = dz * rh
      }
      burstPos.needsUpdate = true
      burstHeadPos.needsUpdate = true
    }

    function render(t: number, dt: number, reduced: boolean): void {
      /* 相机 */
      const camPos = sampleVec3(POS, t)
      const camTgt = sampleVec3(TGT, t)
      const motion = reduced ? 0.35 : 1
      const light = reduced ? 0.52 : 1
      if (reduced) {
        camPos[0] *= motion
        camPos[1] = 3.2 + (camPos[1] - 3.2) * motion
        camPos[2] = 26 + (camPos[2] - 26) * motion
        camTgt[0] *= motion
        camTgt[1] *= motion
        camTgt[2] *= motion
      }
      const roll = reduced ? 0 : sampleNum(ROLL, t)
      const early = reduced ? 0 : 0.16 * (smoothstep(3.64, 3.82, t) - smoothstep(3.82, 4.5, t))
      const pre = reduced ? 0 : 0.2 * smoothstep(5.14, 5.4, t) * (1 - smoothstep(5.4, 5.52, t))
      const attack = reduced ? 0 : smoothstep(5.38, 5.455, t)
      const impact = attack * Math.exp(-Math.max(0, t - 5.455) / 0.4)
      const after = reduced ? 0 : 0.3 * smoothstep(5.98, 6.2, t) * (1 - smoothstep(6.2, 7.35, t))
        * Math.exp(-Math.max(0, t - 6.2) / 0.75)
      const amp = early + pre + impact * 1.4 + after
      let shakeRoll = 0
      if (!reduced) {
        const nx = Math.sin(t * 63.7 + 1.7) * 0.62 + Math.sin(t * 101.3 + 4.2) * 0.26 + Math.sin(t * 27.1 + 2.4) * 0.12
        const ny = Math.cos(t * 57.9 + 0.6) * 0.62 + Math.cos(t * 93.1 + 3.1) * 0.26 + Math.cos(t * 31.9 + 5.3) * 0.12
        const nz = Math.sin(t * 41.7 + 2.9) * 0.6 + Math.cos(t * 73.3 + 1.1) * 0.4
        if (amp > 0.0001) {
          shakeForward.set(camTgt[0] - camPos[0], camTgt[1] - camPos[1], camTgt[2] - camPos[2]).normalize()
          shakeRight.crossVectors(shakeForward, worldUp)
          if (shakeRight.lengthSq() < 1e-6) shakeRight.set(1, 0, 0)
          else shakeRight.normalize()
          shakeUp.crossVectors(shakeRight, shakeForward).normalize()
          const ox = nx * amp
          const oy = ny * amp
          const oz = nz * amp * 0.35
          camPos[0] += shakeRight.x * ox + shakeUp.x * oy + shakeForward.x * oz
          camPos[1] += shakeRight.y * ox + shakeUp.y * oy + shakeForward.y * oz
          camPos[2] += shakeRight.z * ox + shakeUp.z * oy + shakeForward.z * oz
          /* 目标点同步偏移并略放大，产生“被冲击到”的旋转分量 */
          camTgt[0] += (shakeRight.x * ox + shakeUp.x * oy) * 1.35 + shakeForward.x * oz * 0.4
          camTgt[1] += (shakeRight.y * ox + shakeUp.y * oy) * 1.35 + shakeForward.y * oz * 0.4
          camTgt[2] += (shakeRight.z * ox + shakeUp.z * oy) * 1.35 + shakeForward.z * oz * 0.4
        }
        shakeRoll = 0.052 * impact * Math.sin(t * 77.1 + 2.2) + 0.012 * early * Math.sin(t * 61.3)
      }
      camera.position.set(camPos[0], camPos[1], camPos[2])
      camera.up.set(Math.sin(roll + shakeRoll), Math.cos(roll + shakeRoll), 0)
      camera.lookAt(camTgt[0], camTgt[1], camTgt[2])
      const fovKick = reduced ? 0 : sampleNum(FOV_KICK, t) + sampleNum(FOV_KICK_EARLY, t)
      camera.fov = (reduced ? 46 + (sampleNum(FOV, t) - 46) * motion : sampleNum(FOV, t)) + fovKick
      camera.updateProjectionMatrix()

      /* 场 */
      const extent = sampleNum(EXTENT, t)
      const impactPulse = reduced ? 0 : attack * Math.exp(-Math.max(0, t - 5.455) / 0.5)
        * (1 - smoothstep(6.4, 7.2, t))
      const vac = 1 + (reduced ? 0 : 0.06) * Math.sin(t * 11.3) * (1 - smoothstep(2.4, 3.4, t))
      uniforms.uTime.value = t * motion
      uniforms.uExtent.value = extent
      uniforms.uAmp.value = sampleNum(AMP, t) * vac * (1 + 0.18 * impactPulse)
      uniforms.uWavelength.value = sampleNum(WAVELEN, t)
      uniforms.uWaveSpeed.value = sampleNum(WAVESPEED, t)
      uniforms.uBrightness.value = sampleNum(BRIGHT, t) * light
      uniforms.uDispScale.value = sampleNum(DISP, t) * motion
      uniforms.uHueShift.value = sampleNum(HUE, t)
      uniforms.uGain.value = sampleNum(GAIN, t)
      uniforms.uPointSize.value = 1.25
      uniforms.uRingR.value = sampleNum(RING_R, t) * (reduced ? 0.55 : 1)
      uniforms.uRingW.value = sampleNum(RING_W, t)
      uniforms.uRingGain.value = sampleNum(RING_GAIN, t) * light
      uniforms.uRingWarm.value = sampleNum(RING_WARM, t)
      uniforms.uRingDisp.value = sampleNum(RING_DISP, t) * motion
      const rotKick = reduced ? 0 : 0.12 * (smoothstep(5.5, 5.9, t) - smoothstep(5.9, 7.6, t)) + 0.11 * impactPulse
      grid.rotation.set(0.55 + t * 0.018 * motion, 0.7 + t * 0.05 * motion + rotKick, 0.2)
      /* 爆发瞬间的空间膨胀：网格短暂外撑，随后回位，末尾严格回到 1 */
      grid.scale.setScalar(1 + 0.055 * impactPulse)

      uniforms.uFogStart.value = 8
      uniforms.uFogEnd.value = sampleNum(FOG_END, t)

      /* 冲击波光壳 */
      const ringR = uniforms.uRingR.value
      const ringGain = uniforms.uRingGain.value
      const ringWarm = uniforms.uRingWarm.value
      const shellOn = ringGain > 0.004
      shellMain.visible = shellOn
      shellEcho.visible = shellOn
      if (shellOn) {
        shellMain.scale.setScalar(Math.max(ringR, 0.001))
        shellMain.material.uniforms.uOpacity.value = ringGain * 0.06
        shellMain.material.uniforms.uWarm.value = ringWarm
        shellMain.material.uniforms.uTime.value = t
        shellEcho.scale.setScalar(Math.max(ringR * 0.66, 0.001))
        shellEcho.material.uniforms.uOpacity.value = ringGain * 0.025
        shellEcho.material.uniforms.uWarm.value = 0.05
        shellEcho.material.uniforms.uTime.value = t
      }

      /* 主高潮径向光迹 */
      const bOp = clamp(sampleNum(BURST, t), 0, 1) * light
      burstMat.opacity = bOp
      burstHeadMat.opacity = bOp
      const burstOn = bOp > 0.01
      burstLines.visible = burstOn
      burstHeads.visible = burstOn
      if (burstOn) updateBurst(t, ringR, motion)

      /* 辉光 */
      const glowI = clamp(sampleNum(GLOW, t) * (1 + (reduced ? 0 : 0.1) * Math.sin(t * 7.5)), 0, 1) * light
      glowMat.opacity = glowI
      glow.visible = glowI > 0.01
      const gs = 4.2 + (reduced ? 0 : 0.5) * Math.sin(t * 6.7)
      glow.scale.set(gs, gs, 1)

      /* 中心余晖：爆发后留在原点的暖色光核 */
      const coreAge = Math.max(0, t - 5.42)
      const coreI = clamp(sampleNum(CORE, t), 0, 1) * light
      coreMat.opacity = coreI
      core.visible = coreI > 0.01
      const cs = 5 + 11 * (1 - Math.exp(-coreAge / 0.9)) + 2 * Math.exp(-coreAge / 0.3)
      core.scale.set(cs, cs, 1)

      /* 全屏爆闪 */
      const flashI = clamp(sampleNum(FLASH, t), 0, 1) * (reduced ? 0.22 : 1)
      flashMat.uniforms.uOpacity.value = flashI
      flash.visible = flashI > 0.002

      /* 光迹 */
      const sOp = clamp(sampleNum(STREAK, t), 0, 1) * light
      lineMat.opacity = sOp
      headMat.opacity = sOp
      lines.visible = sOp > 0.01
      heads.visible = sOp > 0.01
      if (sOp > 0.01) stepStreaks(Math.min(dt, 0.1), sampleNum(STREAK_SPD, t) * motion)

      /* 后处理 */
      bloomPass.strength = sampleNum(BLOOM, t) * light
      const expoKick = reduced ? 0 : 0.2 * impactPulse
        + 0.05 * (smoothstep(3.64, 3.82, t) - smoothstep(3.82, 4.4, t))
      renderer.toneMappingExposure = 0.95 + expoKick
      composer.render(dt)
    }

    return { resize, render, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
