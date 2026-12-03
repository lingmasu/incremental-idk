import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { ParamDef, VfxInstance, VfxModule } from '../core/types'
import { bool, num, str } from '../core/types'
import { clamp, easeInOutCubic, mulberry32, TAU } from '../core/math'
import { ShowClock } from '../core/showClock'

/**
 * VFX-15 · 三维体积时空（DeepSeek 美术方向）。
 *
 * 本轮不再靠「扩大平面 + 隐藏平面边缘」制造无限感，而是真正探索三维空间本身：
 *  - A 平面时空织物：沿用 VFX-14 的平面点阵作为对照；
 *  - B 三维体积点阵：采样点分布于 XYZ 三维空间，镜头可进入点阵内部自由观察；
 *  - C 包围式时空织物：点阵延伸至观察者四周，弱化地面/天空/地平线。
 *
 * 空间形变：所有结构共用同一套顶点波场——沿传播方向（平面=竖直、体积/包围=径向）
 * 施加带衰减的出射波，并叠加 cos(2θ) 四极调制，保留引力波「细腻、克制、清晰」的质感。
 * 复用 VFX-14 的分离式演出时钟（core/showClock）、参数/预设/运镜/调试体系。
 */

/* ---------- 点阵顶点着色器：以 position(归一化基座)*uExtent 为世界基座，施加三维波场 ---------- */
const LATTICE_VERT = `
uniform float uTime, uAmp, uWavelength, uWaveSpeed, uPointSize, uBrightness, uHueShift;
uniform float uFogStart, uFogEnd, uEdgeStart, uEdgeMode, uPlanar, uDispScale, uPhase0, uEnergy, uExtent;
varying vec3 vColor;
varying float vFade;

#define PI 3.14159265359

void main() {
  vec3 base = position * uExtent;
  float r = length(base);
  float az = atan(base.z, base.x);

  float t = uTime;
  float k = 2.0 * PI / max(uWavelength, 0.35);
  float omega = 5.0 * uWaveSpeed;
  float env = 1.0 / (r * 0.07 + 1.0);
  float field = sin(k * r - omega * t + uPhase0) * env;

  float strain;
  vec3 p = base;
  if (uPlanar > 0.5) {
    /* 平面：竖直起伏，四极（2θ）调制，最接近原版引力波织物 */
    strain = field * cos(2.0 * az);
    p.y += strain * 0.9 * uDispScale;
  } else {
    /* 体积 / 包围：沿径向呼吸的球面波前，叠加四极调制；提高增益让壳层压缩与波峰更清晰 */
    float quad = 0.55 + 0.45 * cos(2.0 * az);
    strain = field * quad * 1.7;
    vec3 dir = r > 0.0001 ? base / r : vec3(0.0, 1.0, 0.0);
    p += dir * strain * uDispScale;
  }

  float sAbs = abs(strain);
  float colBoost = uPlanar > 0.5 ? 0.55 : 0.85;
  float s = clamp(sAbs * colBoost, 0.0, 1.0);
  vec3 cFlat  = vec3(0.045, 0.085, 0.170);
  vec3 cCrest = vec3(0.28, 0.70, 0.92);
  vec3 cPeak  = vec3(1.0, 0.86, 0.66);
  vec3 col = mix(cFlat, cCrest, smoothstep(0.02, 0.55, s));
  col = mix(col, cPeak, smoothstep(0.72, 1.0, s));
  col = mix(col, col.gbr, uHueShift);
  if (uEnergy > 0.5) {
    float band = pow(max(0.0, sin(k * r - omega * t + uPhase0)), 6.0);
    col += band * vec3(0.10, 0.24, 0.34);
  }
  vColor = col * uBrightness;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  float depth = -mvPosition.z;

  float edge = 1.0;
  if (uEdgeMode > 0.5) {
    float rn = length(base.xz) / (uExtent * 0.5);
    edge = 1.0 - smoothstep(uEdgeStart, 1.0, rn);
  }
  float fog = 1.0 - smoothstep(uFogStart, uFogEnd, depth);
  vFade = clamp(edge * fog, 0.0, 1.0);

  float ps = uPointSize * (55.0 / max(depth, 0.1));
  gl_PointSize = min(max(ps, 0.35), 20.0);
  gl_Position = projectionMatrix * mvPosition;
}
`

const LATTICE_FRAG = `
varying vec3 vColor;
varying float vFade;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float glow = exp(-d * d * 3.0);
  float core = exp(-d * d * 12.0);
  float alpha = (glow * 0.16 + core * 0.34) * vFade;
  if (alpha < 0.002) discard;
  vec3 col = vColor * (0.55 + 0.45 * vFade) + core * 0.12;
  gl_FragColor = vec4(col, alpha);
}
`

/* ---------- 类型 ---------- */
type Structure = 'planar' | 'volume' | 'envelope'
type Quality = 'low' | 'medium' | 'high'

const QUALITY: Record<Structure, Record<Quality, number>> = {
  planar: { low: 224, medium: 288, high: 352 },   // 平面网格边长
  volume: { low: 36, medium: 42, high: 48 },       // 立方体边长（立方点阵）
  envelope: { low: 36000, medium: 64000, high: 92000 }, // 目标点数
}

/* ---------- 基座点生成（归一化到单位域，extent 在着色器以 uniform 缩放）---------- */
function genPlanar(width: number): Float32Array {
  const n = width * width
  const arr = new Float32Array(n * 3)
  let o = 0
  const inv = 1 / (width - 1)
  for (let j = 0; j < width; j++) {
    const z = j * inv - 0.5
    for (let i = 0; i < width; i++) {
      arr[o++] = i * inv - 0.5
      arr[o++] = 0
      arr[o++] = z
    }
  }
  return arr
}

function genVolume(side: number): Float32Array {
  const n = side * side * side
  const arr = new Float32Array(n * 3)
  let o = 0
  const inv = 1 / (side - 1)
  for (let k = 0; k < side; k++) {
    const y = k * inv - 0.5
    for (let j = 0; j < side; j++) {
      const z = j * inv - 0.5
      for (let i = 0; i < side; i++) {
        arr[o++] = i * inv - 0.5
        arr[o++] = y
        arr[o++] = z
      }
    }
  }
  return arr
}

function genEnvelope(target: number): Float32Array {
  const shells = 14
  const rIn = 0.32
  const rOut = 0.92
  const latRes = 46
  const perShell = target / shells
  const eqLon = Math.max(24, Math.round(perShell / (latRes * 0.637)))
  const total = shells * latRes * eqLon
  const arr = new Float32Array(total * 3)
  let o = 0
  for (let s = 0; s < shells; s++) {
    const frac = rIn + (rOut - rIn) * ((s + 0.5) / shells)
    for (let i = 0; i < latRes; i++) {
      const phi = -Math.PI / 2 + (Math.PI * (i + 0.5)) / latRes
      const y = Math.sin(phi)
      const c = Math.cos(phi)
      const lon = Math.max(6, Math.round(eqLon * c))
      for (let j = 0; j < lon; j++) {
        const th = (Math.PI * 2 * j) / lon + s * 0.45
        arr[o++] = Math.cos(th) * c * frac
        arr[o++] = y * frac
        arr[o++] = Math.sin(th) * c * frac
      }
    }
  }
  return new Float32Array(arr.buffer, 0, o)
}

function genBase(structure: Structure, quality: Quality): Float32Array {
  const q = QUALITY[structure][quality]
  if (structure === 'planar') return genPlanar(q)
  if (structure === 'volume') return genVolume(q)
  return genEnvelope(q)
}

/* ---------- 参数 ---------- */
const PARAMS: ParamDef[] = [
  /* 结构 */
  { kind: 'select', key: 'structure', label: '空间结构', group: '结构', default: 'volume', options: [
    { value: 'planar', label: 'A · 平面时空织物（对照）' },
    { value: 'volume', label: 'B · 三维体积点阵' },
    { value: 'envelope', label: 'C · 包围式时空织物' },
  ] },
  { kind: 'select', key: 'quality', label: '点阵密度', group: '结构', default: 'medium', options: [
    { value: 'low', label: '低 · 省显存' },
    { value: 'medium', label: '中 · 标准' },
    { value: 'high', label: '高 · 细腻' },
  ] },
  { kind: 'range', key: 'extent', label: '空间尺度', group: '结构', min: 24, max: 80, step: 1, default: 46 },
  { kind: 'range', key: 'amp', label: '形变幅度', group: '结构', min: 0, max: 3, step: 0.05, default: 1.2 },
  { kind: 'range', key: 'wavelength', label: '波前间距', group: '结构', min: 0.5, max: 6, step: 0.1, default: 3 },
  { kind: 'range', key: 'waveSpeed', label: '传播速度', group: '结构', min: 0.2, max: 4, step: 0.05, default: 1 },
  { kind: 'range', key: 'dispScale', label: '位移增益', group: '结构', min: 0.2, max: 4, step: 0.1, default: 1.6 },
  { kind: 'range', key: 'brightness', label: '点阵亮度', group: '结构', min: 0.2, max: 3, step: 0.05, default: 1.1 },
  { kind: 'range', key: 'pointSize', label: '点粒大小', group: '结构', min: 0.5, max: 4, step: 0.1, default: 1.2 },
  { kind: 'range', key: 'fog', label: '纵深雾浓度', group: '结构', min: 0, max: 1, step: 0.01, default: 0.6 },
  { kind: 'range', key: 'hueShift', label: '色相偏移', group: '结构', min: 0, max: 1, step: 0.01, default: 0 },

  /* 演出时钟 */
  { kind: 'range', key: 'speed', label: '演出速度', group: '时钟', min: 0, max: 3, step: 0.05, default: 1 },
  { kind: 'range', key: 'seed', label: '随机种子', group: '时钟', min: 1, max: 9999, step: 1, default: 7 },
  { kind: 'toggle', key: 'timecode', label: '时间码采样', group: '时钟', default: false },
  { kind: 'range', key: 'timecodeT', label: '采样时间码', group: '时钟', min: 0, max: 20, step: 0.05, default: 4, unit: 's' },

  /* 能量（默认关，无几何体：点亮行进波前） */
  { kind: 'toggle', key: 'energyOn', label: '能量波前', group: '能量', default: false },

  /* 光迹（默认关，仅穿越/推进时淡入） */
  { kind: 'toggle', key: 'streakOn', label: '常驻光迹', group: '光迹', default: false },
  { kind: 'range', key: 'streakCount', label: '光迹数量', group: '光迹', min: 100, max: 1500, step: 50, default: 400 },
  { kind: 'range', key: 'streakSpeed', label: '飞行速度', group: '光迹', min: 2, max: 40, step: 0.5, default: 16 },
  { kind: 'range', key: 'streakLen', label: '光迹长度', group: '光迹', min: 0.3, max: 6, step: 0.1, default: 2.0 },

  /* 镜头 */
  { kind: 'toggle', key: 'autoRotate', label: '自动环绕', group: '镜头', default: true },
  { kind: 'range', key: 'rotateSpeed', label: '环绕速度', group: '镜头', min: 0, max: 2, step: 0.05, default: 0.25 },
  { kind: 'range', key: 'fov', label: '视场角', group: '镜头', min: 35, max: 100, step: 1, default: 58, unit: '°' },

  /* 性能 */
  { kind: 'range', key: 'renderScale', label: '渲染倍率', group: '性能', min: 0.5, max: 1.5, step: 0.25, default: 1 },
  { kind: 'range', key: 'bloom', label: 'Bloom 强度', group: '性能', min: 0, max: 2, step: 0.05, default: 0.4 },
]

const ACTIONS = [
  { id: 'approach', label: '推进' },
  { id: 'recede', label: '拉远' },
  { id: 'orbit', label: '环绕半周' },
  { id: 'traverse', label: '穿越' },
  { id: 'inside', label: '进入中心' },
  { id: 'reset', label: '镜头复位' },
]

const STRUCTURE_DEFAULTS: Record<Structure, { pos: [number, number, number]; target: [number, number, number] }> = {
  planar: { pos: [0, 7, 20], target: [0, 0.5, 0] },
  volume: { pos: [8, 6, 13], target: [0, 0, -6] },
  envelope: { pos: [0, 2, 10], target: [0, 0, 0] },
}

const STREAK_PALETTE = ['#5ad7ff', '#7fb0ff', '#e8f4ff', '#9d7bff']

export const vfx15Volumetric: VfxModule = {
  id: 'vfx-15-volumetric',
  index: '15',
  title: 'Volumetric Spacetime · 三维体积时空',
  subtitle: 'A 平面 / B 体积 / C 包围 三种空间结构 · 三维波场形变 · 分离式演出时钟',
  tech: 'Three.js r160 · 顶点着色器三维波场点阵 + 纵深雾 + UnrealBloom',
  hint: '拖拽环绕 · 滚轮推拉 · 右栏切换 A/B/C 结构；「穿越/进入中心」可进入点阵内部。能量与光迹默认关闭。',
  params: PARAMS,
  actions: ACTIONS,
  create(canvas, params): VfxInstance {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    renderer.info.autoReset = false
    renderer.setClearColor('#02030a', 1)
    const scene = new THREE.Scene()

    const camera = new THREE.PerspectiveCamera(58, 16 / 9, 0.05, 1400)
    const controls = new OrbitControls(camera, canvas)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.minDistance = 0.5
    controls.maxDistance = 220
    controls.maxPolarAngle = 1.75
    controls.autoRotateSpeed = 0.25

    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(640, 360), 0.4, 0.4, 0.82)
    composer.addPass(bloomPass)

    let baseW = 640
    let baseH = 360
    let baseDpr = 1
    function applySize() {
      const pr = Math.min(2, baseDpr * num(params, 'renderScale'))
      renderer.setPixelRatio(pr)
      renderer.setSize(baseW, baseH, false)
      composer.setPixelRatio(pr)
      composer.setSize(baseW, baseH)
    }

    /* ---------- 点阵（单一材质；结构/密度变化时仅换几何） ---------- */
    const latticeMat = new THREE.ShaderMaterial({
      vertexShader: LATTICE_VERT,
      fragmentShader: LATTICE_FRAG,
      uniforms: {
        uTime: { value: 0 },
        uAmp: { value: 1.2 },
        uWavelength: { value: 3 },
        uWaveSpeed: { value: 1 },
        uPointSize: { value: 1.2 },
        uBrightness: { value: 1.1 },
        uHueShift: { value: 0 },
        uFogStart: { value: 16 },
        uFogEnd: { value: 57 },
        uEdgeStart: { value: 0.6 },
        uEdgeMode: { value: 0 },
        uPlanar: { value: 0 },
        uDispScale: { value: 1.6 },
        uPhase0: { value: 0 },
        uEnergy: { value: 0 },
        uExtent: { value: 46 },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const points = new THREE.Points(new THREE.BufferGeometry(), latticeMat)
    points.frustumCulled = false
    scene.add(points)
    let latticeCount = 0

    function buildGeometry(structure: Structure, quality: Quality) {
      const arr = genBase(structure, quality)
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3))
      points.geometry.dispose()
      points.geometry = geo
      latticeCount = arr.length / 3
    }

    /* ---------- 光迹（默认关，穿越/推进时淡入） ---------- */
    let rng = mulberry32(num(params, 'seed'))
    let streaks: {
      lines: any; heads: any; lineGeo: any; headGeo: any; lineMat: any; headMat: any
      base: Float32Array; dir: Float32Array; meta: Float32Array
      posAttr: any; colAttr: any; headPosAttr: any; headColAttr: any
      count: number
    } | null = null

    function spawnStreak(i: number) {
      const s = streaks!
      const th = rng() * TAU
      const ph = Math.acos(2 * rng() - 1)
      let dx = Math.sin(ph) * Math.cos(th)
      let dy = Math.cos(ph)
      let dz = Math.sin(ph) * Math.sin(th)
      const dl = Math.hypot(dx, dy, dz) || 1
      dx /= dl; dy /= dl; dz /= dl
      const R = num(params, 'extent') * 0.55
      const ax = (rng() * 2 - 1) * R
      const ay = (rng() * 2 - 1) * R
      const az = (rng() * 2 - 1) * R
      const start = R * 1.4 + rng() * R * 1.8
      s.base[i * 3] = ax; s.base[i * 3 + 1] = ay; s.base[i * 3 + 2] = az
      s.dir[i * 3] = dx; s.dir[i * 3 + 1] = dy; s.dir[i * 3 + 2] = dz
      s.meta[i * 3] = start
      s.meta[i * 3 + 1] = rng() * start * 2
      s.meta[i * 3 + 2] = 0.6 + rng() * 0.8
      const c = new THREE.Color(STREAK_PALETTE[Math.floor(rng() * STREAK_PALETTE.length)])
      const b = 0.5 + s.meta[i * 3 + 2] * 0.5
      const ca = s.colAttr.array as Float32Array
      ca[i * 6] = c.r * b; ca[i * 6 + 1] = c.g * b; ca[i * 6 + 2] = c.b * b
      ca[i * 6 + 3] = c.r * b * 0.03; ca[i * 6 + 4] = c.g * b * 0.03; ca[i * 6 + 5] = c.b * b * 0.03
      const ha = s.headColAttr.array as Float32Array
      ha[i * 3] = c.r * b; ha[i * 3 + 1] = c.g * b; ha[i * 3 + 2] = c.b * b
    }

    function buildStreaks(count: number) {
      disposeStreaks()
      const lineGeo = new THREE.BufferGeometry()
      const posAttr = new THREE.BufferAttribute(new Float32Array(count * 6), 3)
      posAttr.setUsage(THREE.DynamicDrawUsage)
      const colAttr = new THREE.BufferAttribute(new Float32Array(count * 6), 3)
      lineGeo.setAttribute('position', posAttr)
      lineGeo.setAttribute('color', colAttr)
      const lineMat = new THREE.LineBasicMaterial({
        vertexColors: true, transparent: true, opacity: 0,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
      const lines = new THREE.LineSegments(lineGeo, lineMat)
      lines.frustumCulled = false
      lines.visible = false

      const headGeo = new THREE.BufferGeometry()
      const headPosAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
      headPosAttr.setUsage(THREE.DynamicDrawUsage)
      const headColAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
      headGeo.setAttribute('position', headPosAttr)
      headGeo.setAttribute('color', headColAttr)
      const headMat = new THREE.PointsMaterial({
        size: 0.24, vertexColors: true, transparent: true, opacity: 0, sizeAttenuation: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
      const heads = new THREE.Points(headGeo, headMat)
      heads.frustumCulled = false
      heads.visible = false
      scene.add(lines, heads)
      streaks = {
        lines, heads, lineGeo, headGeo, lineMat, headMat,
        base: new Float32Array(count * 3), dir: new Float32Array(count * 3), meta: new Float32Array(count * 3),
        posAttr, colAttr, headPosAttr, headColAttr, count,
      }
      for (let i = 0; i < count; i++) spawnStreak(i)
      colAttr.needsUpdate = true
      headColAttr.needsUpdate = true
    }

    function disposeStreaks() {
      if (!streaks) return
      scene.remove(streaks.lines, streaks.heads)
      streaks.lineGeo.dispose()
      streaks.headGeo.dispose()
      streaks.lineMat.dispose()
      streaks.headMat.dispose()
      streaks = null
    }

    function stepStreaks(dt: number, refreshColors: boolean) {
      if (!streaks) return
      const s = streaks
      const spd = num(params, 'streakSpeed')
      const len = num(params, 'streakLen')
      const pa = s.posAttr.array as Float32Array
      const hp = s.headPosAttr.array as Float32Array
      for (let i = 0; i < s.count; i++) {
        const start = s.meta[i * 3]
        let prog = s.meta[i * 3 + 1] + spd * s.meta[i * 3 + 2] * dt
        if (prog > start * 2) {
          spawnStreak(i)
          s.meta[i * 3 + 1] = 0
          prog = 0
          if (refreshColors) {
            s.colAttr.needsUpdate = true
            s.headColAttr.needsUpdate = true
          }
        }
        s.meta[i * 3 + 1] = prog
        const off = prog - start
        const dx = s.dir[i * 3], dy = s.dir[i * 3 + 1], dz = s.dir[i * 3 + 2]
        const hx = s.base[i * 3] + dx * off
        const hy = s.base[i * 3 + 1] + dy * off
        const hz = s.base[i * 3 + 2] + dz * off
        pa[i * 6] = hx; pa[i * 6 + 1] = hy; pa[i * 6 + 2] = hz
        pa[i * 6 + 3] = hx - dx * len; pa[i * 6 + 4] = hy - dy * len; pa[i * 6 + 5] = hz - dz * len
        hp[i * 3] = hx; hp[i * 3 + 1] = hy; hp[i * 3 + 2] = hz
      }
      s.posAttr.needsUpdate = true
      s.headPosAttr.needsUpdate = true
    }

    /* ---------- 时钟 / 运镜 / 状态 ---------- */
    const clock = new ShowClock()
    let showTime = 0
    let simT = 0
    let trail = 0
    let trailHold = 0
    let lastStructure = (str(params, 'structure') as Structure) || 'volume'
    let lastQuality = (str(params, 'quality') as Quality) || 'medium'
    let lastSeed = num(params, 'seed')
    let lastCount = num(params, 'streakCount')
    let lastTc = -1

    const tw = {
      active: false, orbit: false, t: 0, dur: 1.6,
      fromP: new THREE.Vector3(), toP: new THREE.Vector3(),
      fromT: new THREE.Vector3(), toT: new THREE.Vector3(),
      sph: new THREE.Spherical(), dTheta: 0,
    }

    function flyTo(p: number[], t: number[], dur = 1.6) {
      tw.orbit = false
      tw.fromP.copy(camera.position)
      tw.fromT.copy(controls.target)
      tw.toP.set(p[0], p[1], p[2])
      tw.toT.set(t[0], t[1], t[2])
      tw.t = 0
      tw.dur = dur
      tw.active = true
      controls.enabled = false
    }

    function orbitBy(dTheta: number, dur = 2.0) {
      tw.orbit = true
      tw.sph.setFromVector3(camera.position.clone().sub(controls.target))
      tw.dTheta = dTheta
      tw.t = 0
      tw.dur = dur
      tw.active = true
      controls.enabled = false
    }

    function triggerTrail(dur: number) {
      trailHold = Math.max(trailHold, dur)
    }

    function applyStructureDefaults(structure: Structure) {
      const d = STRUCTURE_DEFAULTS[structure]
      tw.active = false
      controls.enabled = true
      camera.position.set(d.pos[0], d.pos[1], d.pos[2])
      controls.target.set(d.target[0], d.target[1], d.target[2])
      camera.lookAt(controls.target)
      controls.update()
    }

    function seekTo(T: number) {
      rng = mulberry32(num(params, 'seed'))
      if (streaks) {
        for (let i = 0; i < streaks.count; i++) spawnStreak(i)
        streaks.colAttr.needsUpdate = true
        streaks.headColAttr.needsUpdate = true
      }
      simT = 0
      const total = Math.min(Math.round(T / clock.fixedStep), 6000)
      for (let k = 0; k < total; k++) {
        stepStreaks(clock.fixedStep, false)
        simT += clock.fixedStep
      }
    }

    function resetSim() {
      clock.reset()
      rng = mulberry32(num(params, 'seed'))
      simT = 0
      trail = 0
      trailHold = 0
      lastTc = -1
      showTime = 0
      if (streaks) {
        for (let i = 0; i < streaks.count; i++) spawnStreak(i)
        streaks.colAttr.needsUpdate = true
        streaks.headColAttr.needsUpdate = true
      }
    }

    function actionFor(structure: Structure, id: string) {
      if (id === 'reset') {
        const d = STRUCTURE_DEFAULTS[structure]
        flyTo(d.pos, d.target, 1.6)
        return
      }
      if (id === 'orbit') { orbitBy(Math.PI, 2.2); return }
      if (structure === 'planar') {
        if (id === 'approach') { flyTo([0, 3.5, 12], [0, 0.6, 0], 1.5); triggerTrail(1.2) }
        else if (id === 'recede') flyTo([0, 10, 30], [0, 0.4, 0], 1.6)
        else if (id === 'traverse') { flyTo([0, 2, -20], [0, 1, -42], 2.4); triggerTrail(2.2) }
        else if (id === 'inside') { flyTo([0, 1.1, 2], [0, 0.15, -18], 1.9); triggerTrail(1.4) }
      } else if (structure === 'volume') {
        const E = num(params, 'extent')
        if (id === 'approach') { flyTo([12, 9, 15], [0, 0, 0], 1.5); triggerTrail(1.2) }
        else if (id === 'recede') flyTo([34, 26, 44], [0, 0, 0], 1.6)
        else if (id === 'traverse') { flyTo([0, E * 0.05, -E * 0.3], [0, 0, 0], 2.6); triggerTrail(2.4) }
        else if (id === 'inside') { flyTo([0, 0, 0], [0, 0, -E * 0.25], 1.9); triggerTrail(1.6) }
      } else {
        const E = num(params, 'extent')
        if (id === 'approach') { flyTo([0, 0, 4], [0, 0, -1], 1.5); triggerTrail(1.2) }
        else if (id === 'recede') flyTo([0, 12, 38], [0, 0, 0], 1.7)
        else if (id === 'traverse') { flyTo([0, 0, -E * 0.24], [0, 0, 0], 2.6); triggerTrail(2.4) }
        else if (id === 'inside') { flyTo([0, 0, 0], [0, 0, -E * 0.2], 1.6); triggerTrail(1.6) }
      }
    }

    /* 初始化 */
    buildGeometry(lastStructure, lastQuality)
    buildStreaks(Math.round(lastCount))
    applyStructureDefaults(lastStructure)
    applySize()

    const api: VfxInstance = {
      resize(w, h, dpr) {
        baseW = w; baseH = h; baseDpr = dpr
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        applySize()
      },
      frame(_t, dt) {
        renderer.info.reset()

        const structure = (str(params, 'structure') as Structure) || 'volume'
        const quality = (str(params, 'quality') as Quality) || 'medium'
        if (structure !== lastStructure || quality !== lastQuality) {
          const structureChanged = structure !== lastStructure
          lastStructure = structure
          lastQuality = quality
          buildGeometry(structure, quality)
          if (structureChanged) applyStructureDefaults(structure)
        }

        const seed = num(params, 'seed')
        if (seed !== lastSeed) {
          lastSeed = seed
          rng = mulberry32(seed)
          lastTc = -1
          if (streaks) {
            for (let i = 0; i < streaks.count; i++) spawnStreak(i)
            streaks.colAttr.needsUpdate = true
            streaks.headColAttr.needsUpdate = true
          }
        }
        const count = Math.round(num(params, 'streakCount'))
        if (count !== lastCount) {
          lastCount = count
          buildStreaks(count)
        }

        /* 时钟：实时 / 时间码 分离 */
        clock.speed = num(params, 'speed')
        const tcOn = bool(params, 'timecode')
        if (tcOn) {
          const T = clamp(num(params, 'timecodeT'), 0, 20)
          if (T !== lastTc) {
            seekTo(T)
            lastTc = T
          }
          showTime = T
        } else {
          const steps = clock.advance(dt)
          showTime = clock.time
          if (steps > 0) {
            for (let k = 0; k < steps; k++) {
              stepStreaks(clock.fixedStep, true)
              simT += clock.fixedStep
            }
          }
        }

        /* 点阵 uniform */
        const extent = num(params, 'extent')
        const u = latticeMat.uniforms
        u.uTime.value = showTime
        u.uAmp.value = num(params, 'amp')
        u.uWavelength.value = num(params, 'wavelength')
        u.uWaveSpeed.value = num(params, 'waveSpeed')
        u.uPointSize.value = num(params, 'pointSize')
        u.uBrightness.value = num(params, 'brightness')
        u.uHueShift.value = num(params, 'hueShift')
        u.uDispScale.value = num(params, 'dispScale')
        u.uExtent.value = extent
        u.uPlanar.value = structure === 'planar' ? 1 : 0
        u.uEdgeMode.value = structure === 'planar' ? 1 : 0
        u.uEdgeStart.value = 0.6
        u.uPhase0.value = (num(params, 'seed') * 0.7331) % TAU
        u.uEnergy.value = bool(params, 'energyOn') ? 1 : 0
        const fogAmt = num(params, 'fog')
        u.uFogStart.value = extent * 0.35
        u.uFogEnd.value = extent * 0.35 + extent * (1.5 - fogAmt)

        /* 光迹活动 */
        if (bool(params, 'streakOn')) {
          trail = 1
        } else if (trailHold > 0) {
          trailHold -= dt
          trail = Math.min(1, trail + dt * 4)
        } else {
          trail = Math.max(0, trail - dt * 1.1)
        }
        if (streaks) {
          const vis = trail > 0.01
          streaks.lines.visible = vis
          streaks.heads.visible = vis
          if (vis) {
            streaks.lineMat.opacity = trail
            streaks.headMat.opacity = trail
          }
        }

        /* 镜头 */
        const fov = num(params, 'fov')
        if (camera.fov !== fov) {
          camera.fov = fov
          camera.updateProjectionMatrix()
        }
        controls.autoRotate = bool(params, 'autoRotate') && !tw.active && !tcOn
        controls.autoRotateSpeed = num(params, 'rotateSpeed')
        if (tw.active) {
          tw.t += dt
          const k = easeInOutCubic(clamp(tw.t / tw.dur, 0, 1))
          if (tw.orbit) {
            const sph = new THREE.Spherical(tw.sph.radius, tw.sph.phi, tw.sph.theta + tw.dTheta * k)
            camera.position.copy(controls.target).add(new THREE.Vector3().setFromSpherical(sph))
            camera.lookAt(controls.target)
          } else {
            camera.position.lerpVectors(tw.fromP, tw.toP, k)
            controls.target.lerpVectors(tw.fromT, tw.toT, k)
            camera.lookAt(controls.target)
          }
          if (tw.t >= tw.dur) {
            tw.active = false
            controls.enabled = true
          }
        } else {
          controls.update()
        }

        bloomPass.strength = num(params, 'bloom')
        bloomPass.enabled = num(params, 'bloom') > 0.001
        composer.render()
      },
      replay() {
        resetSim()
      },
      action(id) {
        actionFor(lastStructure, id)
      },
      dispose() {
        points.geometry.dispose()
        latticeMat.dispose()
        disposeStreaks()
        bloomPass.dispose()
        composer.dispose?.()
        controls.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        delete (window as any).__vfx15
      },
    }

    /* 只读诊断 */
    ;(window as any).__vfx15 = {
      info: () => ({
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
        programs: renderer.info.programs?.length ?? 0,
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        points: renderer.info.render.points,
        lines: renderer.info.render.lines,
      }),
      time: () => showTime,
      clockT: () => clock.time,
      simT: () => simT,
      trail: () => trail,
      structure: () => lastStructure,
      count: () => latticeCount,
      fingerprint: () => {
        if (!streaks) return { simT, count: 0, sum: 0 }
        const pa = streaks.posAttr.array as Float32Array
        let sum = 0
        for (let i = 0; i < pa.length; i++) sum += pa[i] * (i + 1)
        return { simT, count: streaks.count, sum: Math.round(sum * 1e3) / 1e3 }
      },
      probeClock: (fps: number, totalSec: number) => {
        const c = new ShowClock()
        c.speed = 1
        const dt = 1 / fps
        const frames = Math.round(totalSec * fps)
        let steps = 0
        for (let i = 0; i < frames; i++) steps += c.advance(dt)
        return { fps, frames, time: c.time, steps }
      },
      gpu: () => {
        const gl = renderer.getContext()
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
      },
      camera: () => ({
        pos: camera.position.toArray(),
        target: controls.target.toArray(),
        dist: camera.position.distanceTo(controls.target),
      }),
      visible: () => ({
        lattice: points.visible,
        streaks: streaks?.lines.visible ?? false,
      }),
    }

    return api
  },
}
