import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { ShowClock } from '../../vfx-lab/src/core/showClock'
import { clamp, easeInCubic, easeOutCubic, mulberry32, smoothstep, TAU } from '../../vfx-lab/src/core/math'
import { sampleNum, sampleVec3 } from './timeline'

/**
 * 0A → 0B · 宇宙初始空间展开（DS 版精修）
 *
 * 单一三维场景，一条 9 秒演出时间线，两个递进的高点：
 *   0.0–3.2  静默奇点：极暗空间织物凝聚成核，奇点辉光 + 真空涨落微颤，镜头缓慢推近；
 *   3.2–4.4  首次突破：波场骤增、镜头高速俯冲穿过核心，FOV 骤放，一次短促冲击抖动；
 *   4.4–5.4  穿越悬停：钻入织物内部短暂减速，为真正的释放重新蓄力；
 *   5.4–6.8  主高潮·空间释放：核心在身后炸开——空间波纹以暖金前缘、冷青尾迹扫过织物，
 *            双层冲击波壳掠过镜头，高速光迹径向掠过，镜头被反冲、快速拉远揭示尺度，
 *            第二次短促且自然衰减的镜头震动，亮度/Bloom 达到整段峰值；
 *   6.8–9.0  余波收束：回声波纹渐远、波场转为长波长缓慢起伏、暖色退回冷色，
 *            空间仍在呼吸，衔接 0B「膨胀启动」。
 *
 * 复用 vfx-lab：点阵波场着色器思路、分离式演出时钟（ShowClock）、three r160（MIT）。
 * 本文件不进入正式游戏构建。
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
  const ctx = c.getContext('2d')!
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
const DURATION = 9
const HOLD = 1.6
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
  { t: 4.2, v: 1.15 }, { t: 5.2, v: 0.75 }, { t: 5.6, v: 0.95 },
  { t: 5.9, v: 1.4 }, { t: 6.6, v: 1.05 }, { t: 8.0, v: 0.9 }, { t: 9.0, v: 0.85 },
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
  { t: 4.3, v: 0.88 }, { t: 5.2, v: 0.48 }, { t: 5.7, v: 0.16 }, { t: 5.95, v: 0.2 },
  { t: 6.7, v: 0.5 }, { t: 8.0, v: 0.54 }, { t: 9.0, v: 0.54 },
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
  { t: 5.75, v: 0.5 }, { t: 5.95, v: 0.62 }, { t: 6.7, v: 0.5 },
  { t: 8.0, v: 0.42 }, { t: 9.0, v: 0.4 },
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
  { t: 5.42, v: 0 }, { t: 5.62, v: 0.85 }, { t: 5.9, v: 1.0 }, { t: 6.8, v: 0.8 },
  { t: 7.8, v: 0.45 }, { t: 8.6, v: 0.2 }, { t: 9.0, v: 0.12 },
]
const RING_WARM = [
  { t: 5.42, v: 0.95 }, { t: 6.2, v: 0.62 }, { t: 7.2, v: 0.3 }, { t: 8.4, v: 0.12 }, { t: 9.0, v: 0.06 },
]
const RING_DISP = [
  { t: 5.42, v: 0 }, { t: 5.9, v: 14 }, { t: 6.6, v: 24 }, { t: 7.6, v: 12 }, { t: 8.8, v: 0 },
]
const BURST = [
  { t: 5.45, v: 0 }, { t: 5.6, v: 0.85 }, { t: 5.95, v: 1.0 },
  { t: 6.3, v: 0.62 }, { t: 6.9, v: 0.42 }, { t: 7.8, v: 0.26 }, { t: 8.8, v: 0 },
]
const FOG_END = [
  { t: 0, v: 70 }, { t: 4.3, v: 70 }, { t: 5.55, v: 36 }, { t: 6.5, v: 48 },
  { t: 7.6, v: 70 }, { t: 9.0, v: 82 },
]

/* ---------- 场景 ---------- */
const canvas = document.getElementById('stage') as HTMLCanvasElement
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setClearColor(new THREE.Color('#01020a'), 1)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 0.95
renderer.info.autoReset = false

const scene = new THREE.Scene()
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.1, 400)

const composer = new EffectComposer(renderer)
composer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
composer.setSize(window.innerWidth, window.innerHeight)
composer.addPass(new RenderPass(scene, camera))
const bloomPass = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.6, 0.55, 0.12)
composer.addPass(bloomPass)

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
const gridMat = new THREE.ShaderMaterial({
  uniforms,
  vertexShader: LATTICE_VERT,
  fragmentShader: GRID_FRAG,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
})
const grid = new THREE.LineSegments(new THREE.BufferGeometry(), gridMat)
grid.frustumCulled = false
grid.renderOrder = 1
scene.add(grid)

function buildGrid(n: number) {
  const arr = genGrid(n)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(arr, 3))
  grid.geometry.dispose()
  grid.geometry = geo
}
buildGrid(18) // 3*17*18*18 = 16,524 条线段，构成全三维空间网格
grid.rotation.set(0.55, 0.7, 0.2)

/* 冲击波光壳：主波前 + 回声波前 */
const shellGeo = new THREE.SphereGeometry(1, 48, 32)
function makeShell() {
  const mat = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 }, uWarm: { value: 0 }, uTime: { value: 0 } },
    vertexShader: SHELL_VERT,
    fragmentShader: SHELL_FRAG,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  })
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
const glowTex = makeGlowTexture()
const glowMat = new THREE.SpriteMaterial({
  map: glowTex,
  color: new THREE.Color('#cfeaff'),
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  depthTest: false,
  opacity: 1,
})
const glow = new THREE.Sprite(glowMat)
glow.scale.set(4.4, 4.4, 1)
glow.renderOrder = 5
scene.add(glow)

/* 爆发光迹 */
const STREAK_N = 480
const STREAK_PALETTE = ['#7fd8ff', '#a9c6ff', '#eaf6ff', '#9d7bff']
const streakBase = new Float32Array(STREAK_N * 3)
const streakDir = new Float32Array(STREAK_N * 3)
const streakMeta = new Float32Array(STREAK_N * 3)
let streakRng = mulberry32(SEED * 31 + 7)

const lineGeo = new THREE.BufferGeometry()
const linePos = new THREE.BufferAttribute(new Float32Array(STREAK_N * 6), 3)
linePos.setUsage(THREE.DynamicDrawUsage)
const lineCol = new THREE.BufferAttribute(new Float32Array(STREAK_N * 6), 3)
lineGeo.setAttribute('position', linePos)
lineGeo.setAttribute('color', lineCol)
const lineMat = new THREE.LineBasicMaterial({
  vertexColors: true, transparent: true, opacity: 0,
  blending: THREE.AdditiveBlending, depthWrite: false,
})
const lines = new THREE.LineSegments(lineGeo, lineMat)
lines.frustumCulled = false
lines.visible = false
lines.renderOrder = 2

const headGeo = new THREE.BufferGeometry()
const headPos = new THREE.BufferAttribute(new Float32Array(STREAK_N * 3), 3)
headPos.setUsage(THREE.DynamicDrawUsage)
const headCol = new THREE.BufferAttribute(new Float32Array(STREAK_N * 3), 3)
headGeo.setAttribute('position', headPos)
headGeo.setAttribute('color', headCol)
const headMat = new THREE.PointsMaterial({
  size: 0.55, map: glowTex, alphaTest: 0.02, vertexColors: true, transparent: true, opacity: 0,
  sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false,
})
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

const burstGeo = new THREE.BufferGeometry()
const burstPos = new THREE.BufferAttribute(new Float32Array(BURST_N * 6), 3)
burstPos.setUsage(THREE.DynamicDrawUsage)
const burstCol = new THREE.BufferAttribute(new Float32Array(BURST_N * 6), 3)
burstGeo.setAttribute('position', burstPos)
burstGeo.setAttribute('color', burstCol)
const burstMat = new THREE.LineBasicMaterial({
  vertexColors: true, transparent: true, opacity: 0,
  blending: THREE.AdditiveBlending, depthWrite: false,
})
const burstLines = new THREE.LineSegments(burstGeo, burstMat)
burstLines.frustumCulled = false
burstLines.visible = false
burstLines.renderOrder = 2

const burstHeadGeo = new THREE.BufferGeometry()
const burstHeadPos = new THREE.BufferAttribute(new Float32Array(BURST_N * 3), 3)
burstHeadPos.setUsage(THREE.DynamicDrawUsage)
const burstHeadCol = new THREE.BufferAttribute(new Float32Array(BURST_N * 3), 3)
burstHeadGeo.setAttribute('position', burstHeadPos)
burstHeadGeo.setAttribute('color', burstHeadCol)
const burstHeadMat = new THREE.PointsMaterial({
  size: 0.8, map: glowTex, alphaTest: 0.02, vertexColors: true, transparent: true, opacity: 0,
  sizeAttenuation: true, blending: THREE.AdditiveBlending, depthWrite: false,
})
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

function updateBurst(t: number, wave: number) {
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
      const r = Math.min(age * burstSpeed[i], burstMax[i])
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

/* ---------- 状态与 UI ---------- */
const clock = new ShowClock()
let playing = true
let loop = true
let fps = 0

const el = {
  fade: document.getElementById('fade') as HTMLDivElement,
  phase: document.getElementById('phase') as HTMLDivElement,
  replay: document.getElementById('replay') as HTMLButtonElement,
  toggle: document.getElementById('toggle') as HTMLButtonElement,
  loop: document.getElementById('loop') as HTMLInputElement,
  scrub: document.getElementById('scrub') as HTMLInputElement,
  time: document.getElementById('time') as HTMLSpanElement,
  fps: document.getElementById('fps') as HTMLSpanElement,
}

function syncToggle() {
  el.toggle.textContent = playing ? '暂停' : '播放'
}

function doReplay() {
  clock.reset()
  resetStreaks()
  playing = true
  syncToggle()
  el.scrub.value = '0'
}

el.replay.addEventListener('click', doReplay)
el.toggle.addEventListener('click', () => {
  playing = !playing
  syncToggle()
})
el.loop.addEventListener('change', () => { loop = el.loop.checked })
el.scrub.addEventListener('input', () => {
  playing = false
  syncToggle()
  clock.reset()
  clock.time = clamp(parseFloat(el.scrub.value), 0, DURATION)
})
syncToggle()

function onResize() {
  const w = window.innerWidth
  const h = window.innerHeight
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  renderer.setSize(w, h)
  composer.setSize(w, h)
  bloomPass.setSize(w, h)
}
window.addEventListener('resize', onResize)

/* ---------- 每帧 ---------- */
const camPos: [number, number, number] = [0, 0, 0]
const camTgt: [number, number, number] = [0, 0, 0]
let last = performance.now()

function frame(now: number) {
  const rawDt = Math.min((now - last) / 1000, 0.1)
  last = now
  if (playing) clock.advance(rawDt)

  let t = clock.time
  if (t > DURATION + HOLD) {
    if (loop) { doReplay(); t = 0 } else { playing = false; syncToggle(); t = DURATION + HOLD }
  }
  const tEff = Math.min(t, DURATION)

  /* 相机 */
  const p = sampleVec3(POS, tEff)
  camPos[0] = p[0]; camPos[1] = p[1]; camPos[2] = p[2]
  const tgt = sampleVec3(TGT, tEff)
  camTgt[0] = tgt[0]; camTgt[1] = tgt[1]; camTgt[2] = tgt[2]
  const roll = sampleNum(ROLL, tEff)
  const shakeA = 0.08 * (smoothstep(3.62, 4.02, tEff) - smoothstep(4.02, 4.55, tEff))
  const shakeB = 0.55 * (smoothstep(5.52, 5.62, tEff) - smoothstep(5.62, 6.18, tEff))
  camPos[0] += Math.sin(tEff * 57.3) * shakeA + Math.sin(tEff * 37.7) * shakeB * 0.4
  camPos[1] += Math.cos(tEff * 63.1) * shakeA + Math.cos(tEff * 41.3) * shakeB * 0.4
  camTgt[0] += Math.sin(tEff * 47.9) * shakeB
  camTgt[1] += Math.cos(tEff * 53.7) * shakeB
  camera.position.set(camPos[0], camPos[1], camPos[2])
  camera.up.set(Math.sin(roll), Math.cos(roll), 0)
  camera.lookAt(camTgt[0], camTgt[1], camTgt[2])
  camera.fov = sampleNum(FOV, tEff)
  camera.updateProjectionMatrix()

  /* 场 */
  const extent = sampleNum(EXTENT, tEff)
  const vac = 1 + 0.06 * Math.sin(tEff * 11.3) * (1 - smoothstep(2.4, 3.4, tEff))
  uniforms.uTime.value = t
  uniforms.uExtent.value = extent
  uniforms.uAmp.value = sampleNum(AMP, tEff) * vac
  uniforms.uWavelength.value = sampleNum(WAVELEN, tEff)
  uniforms.uWaveSpeed.value = sampleNum(WAVESPEED, tEff)
  uniforms.uBrightness.value = sampleNum(BRIGHT, tEff)
  uniforms.uDispScale.value = sampleNum(DISP, tEff)
  uniforms.uHueShift.value = sampleNum(HUE, tEff)
  uniforms.uGain.value = sampleNum(GAIN, tEff)
  uniforms.uPointSize.value = 1.25
  uniforms.uRingR.value = sampleNum(RING_R, tEff)
  uniforms.uRingW.value = sampleNum(RING_W, tEff)
  uniforms.uRingGain.value = sampleNum(RING_GAIN, tEff)
  uniforms.uRingWarm.value = sampleNum(RING_WARM, tEff)
  uniforms.uRingDisp.value = sampleNum(RING_DISP, tEff)
  const rotKick = 0.12 * (smoothstep(5.5, 5.9, tEff) - smoothstep(5.9, 7.6, tEff))
  grid.rotation.set(0.55 + tEff * 0.018, 0.7 + tEff * 0.05 + rotKick, 0.2)

  uniforms.uFogStart.value = 8
  uniforms.uFogEnd.value = sampleNum(FOG_END, tEff)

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
  const bOp = clamp(sampleNum(BURST, tEff), 0, 1)
  burstMat.opacity = bOp
  burstHeadMat.opacity = bOp
  const burstOn = bOp > 0.01
  burstLines.visible = burstOn
  burstHeads.visible = burstOn
  if (burstOn) updateBurst(tEff, ringR)

  /* 辉光 */
  const glowI = clamp(sampleNum(GLOW, tEff) * (1 + 0.1 * Math.sin(tEff * 7.5)), 0, 1)
  glowMat.opacity = glowI
  glow.visible = glowI > 0.01
  const gs = 4.2 + 0.5 * Math.sin(tEff * 6.7)
  glow.scale.set(gs, gs, 1)

  /* 光迹 */
  const sOp = clamp(sampleNum(STREAK, tEff), 0, 1)
  lineMat.opacity = sOp
  headMat.opacity = sOp
  lines.visible = sOp > 0.01
  heads.visible = sOp > 0.01
  if (sOp > 0.01) stepStreaks(rawDt, sampleNum(STREAK_SPD, tEff))

  /* 后处理 */
  bloomPass.strength = sampleNum(BLOOM, tEff)
  renderer.toneMappingExposure = 0.95 + 0.08 * (smoothstep(5.5, 5.72, tEff) - smoothstep(5.72, 6.4, tEff))

  /* 淡入淡出与文字 */
  const fadeIn = 1 - smoothstep(0, 0.85, t)
  const fadeOut = loop ? smoothstep(DURATION + 0.25, DURATION + HOLD, t) : 0
  el.fade.style.opacity = String(clamp(Math.max(fadeIn, fadeOut), 0, 1))
  const phaseText = tEff < 3.3 ? '0A · 奇点／普朗克时期' : tEff < 5.5 ? '宇宙开始膨胀' : '0B · 膨胀启动'
  if (el.phase.textContent !== phaseText) el.phase.textContent = phaseText
  el.phase.style.opacity = String(smoothstep(0.5, 1.3, t) * 0.8 * (1 - fadeOut))

  el.scrub.value = String(clamp(tEff, 0, DURATION))
  el.time.textContent = `${tEff.toFixed(2)} / ${DURATION.toFixed(2)}s`

  renderer.info.reset()
  composer.render()

  if (rawDt > 0) fps = fps * 0.9 + (1 / rawDt) * 0.1
  el.fps.textContent = `${Math.round(fps)} FPS`

  requestAnimationFrame(frame)
}

requestAnimationFrame((n) => {
  last = n
  requestAnimationFrame(frame)
})

;(window as unknown as { __stage0: unknown }).__stage0 = {
  time: () => clock.time,
  duration: DURATION,
  seek: (v: number) => {
    clock.reset()
    clock.time = clamp(v, 0, DURATION)
    playing = false
    syncToggle()
  },
  play: () => { playing = true; syncToggle() },
  pause: () => { playing = false; syncToggle() },
  replay: doReplay,
  uniforms: () => ({
    extent: uniforms.uExtent.value,
    amp: uniforms.uAmp.value,
    wavelength: uniforms.uWavelength.value,
    brightness: uniforms.uBrightness.value,
    bloom: bloomPass.strength,
    exposure: renderer.toneMappingExposure,
    streak: lineMat.opacity,
    glow: glowMat.opacity,
    ringR: uniforms.uRingR.value,
    ringGain: uniforms.uRingGain.value,
    burst: burstMat.opacity,
  }),
  camera: () => ({ pos: [...camPos], target: [...camTgt], fov: camera.fov }),
  info: () => ({
    calls: renderer.info.render.calls,
    points: renderer.info.render.points,
    lines: renderer.info.render.lines,
    programs: renderer.info.programs ? renderer.info.programs.length : 0,
    geometries: renderer.info.memory.geometries,
    textures: renderer.info.memory.textures,
    fps,
  }),
}
