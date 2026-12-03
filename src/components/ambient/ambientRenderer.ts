import * as THREE from 'three'
import { mulberry32, TAU } from '../../../vfx-lab/src/core/math'
import { GRID_FRAG, LATTICE_VERT, genGrid, makeGlowTexture } from '../expansion/lattice'
import type { SceneObject } from '../universeScene'
import { MAX_STRING_SLOTS as MAX_STRINGS, reconcileStringSlots, representativeStringCount } from './stringSlots'

/**
 * 0A / 0B 常驻三维场景。
 *
 * 与正式演出共用点阵着色器、配色与空间结构：
 *   0A 使用演出的开场机位与奇点辉光，能量积累表现为核心附近的局部空间扰动；
 *   0B 从演出收尾帧（相机、视角、点阵朝向、亮度、雾距）原地接管，缓慢呼吸，
 *      弦模各自经历凝聚伸展、漂移扭转与收缩成点/渐隐的独立生命周期；
 *      曲率升级触发向外扩散的波前。
 *
 * 只读取游戏快照的视觉字段，不写回任何数值；无后处理，按预算降分辨率。
 */

export interface AmbientBudget {
  dpr: number
  pixels: number
}

export interface AmbientFrame {
  phase: '0A' | '0B'
  width: number
  height: number
  zoom: number
  panX: number
  panY: number
  reduced: boolean
  energy: number
  modes: number
  growth: number
  curvature: number
  budget: AmbientBudget
}

export type AmbientPulse = 'gravity' | 'curvature'

export interface AmbientRenderer {
  draw(frame: AmbientFrame, dt: number, out: SceneObject[]): void
  enter(phase: '0A' | '0B'): void
  pulse(kind: AmbientPulse): void
  dispose(): void
}

const CLEAR = '#01020a'
const STRING_SEGMENTS = 18
const STRING_BEADS = 9

const smooth01 = (value: number): number => {
  const c = Math.min(1, Math.max(0, value))
  return c * c * (3 - 2 * c)
}

/* 演出收尾帧姿态（与 expansionRenderer 时间线 t=9 一致）。 */
const SHOW_END = {
  cam: [10, 10.5, 46] as const,
  target: [0, 3, -18] as const,
  fov: 56,
  rotation: [0.712, 1.15, 0.2] as const,
  extent: 148,
  amp: 0.85,
  wavelength: 18,
  waveSpeed: 0.8,
  brightness: 0.54,
  fogStart: 8,
  fogEnd: 82,
  dispScale: 1.2,
  timeOffset: 9,
  ringR: 150,
  ringGain: 0.12,
}

/* 减少动态效果时，演出收尾帧使用压缩后的机位与亮度（与 renderer 的 reduced 分支一致）。 */
const SHOW_END_REDUCED = {
  cam: [3.5, 5.755, 33] as const,
  target: [0, 1.05, -6.3] as const,
  fov: 49.5,
  rotation: [0.6067, 0.8575, 0.2] as const,
  extent: 148,
  amp: 0.85,
  wavelength: 18,
  waveSpeed: 0.8,
  brightness: 0.2808,
  fogStart: 8,
  fogEnd: 82,
  dispScale: 0.42,
  timeOffset: 3.15,
  ringR: 82.5,
  ringGain: 0.0624,
}

const SINGULARITY = {
  cam: [0, 3.2, 26] as const,
  target: [0, 0, 0] as const,
  fov: 46,
}

interface PulseState {
  kind: AmbientPulse
  age: number
}

type StringStyle = 'collapse' | 'fade'

/* 每条弦模独立经历 idle → live → dying → idle，参数在每次生成时重新采样。 */
interface StringMeta {
  assigned: boolean
  state: 0 | 1 | 2
  gen: number
  spawnIn: number
  age: number
  deathAge: number
  deathDur: number
  deathLife: number
  deathAlong: number
  lifetime: number
  growDur: number
  fadeDur: number
  style: StringStyle
  life: number
  along: number
  glow: number
  px: number; py: number; pz: number
  cx: number; cy: number; cz: number
  dx: number; dy: number; dz: number
  sx: number; sy: number; sz: number
  tx: number; ty: number; tz: number
  len: number
  phase: number
  omega: number
  ampScale: number
  freq1: number
  freq2: number
  mix: number
  twistSpeed: number
  driftAmp: number
  driftSpeed: number
  driftPhase: number
  breatheSpeed: number
  shimmerSpeed: number
  r: number; g: number; b: number
}

const STRING_PALETTE = ['#7fd8ff', '#a9c6ff', '#eaf6ff', '#ffcf9a'].map(value => new THREE.Color(value))

function buildStrings(): StringMeta[] {
  const meta: StringMeta[] = []
  for (let i = 0; i < MAX_STRINGS; i++) {
    meta.push({
      assigned: false, state: 0, gen: 0, spawnIn: Infinity, age: 0, deathAge: 0, deathDur: 1, lifetime: 1,
      deathLife: 0, deathAlong: 0, growDur: 1, fadeDur: 1.5, style: 'fade', life: 0, along: 0, glow: 0,
      px: 0, py: 0, pz: 0, cx: 0, cy: 0, cz: 0,
      dx: 0, dy: 0, dz: 1, sx: 1, sy: 0, sz: 0, tx: 0, ty: 1, tz: 0,
      len: 16, phase: 0, omega: 1, ampScale: 1, freq1: 7, freq2: 12, mix: 0.45,
      twistSpeed: 0, driftAmp: 0.8, driftSpeed: 0.1, driftPhase: 0,
      breatheSpeed: 0.2, shimmerSpeed: 0.8, r: 1, g: 1, b: 1,
    })
  }
  return meta
}

/* 按槽位与代数重采样，保证同一槽位每代都不同、但整体可复现。 */
function reseedString(item: StringMeta, index: number, reduced: boolean): void {
  const rng = mulberry32(4207 + index * 7919 + item.gen * 104729)
  item.gen++
  const th = rng() * TAU
  const ph = Math.acos(2 * rng() - 1)
  const rad = Math.cbrt(rng())
  let dx = rng() * 2 - 1
  let dy = rng() * 2 - 1
  let dz = rng() * 2 - 1
  const dl = Math.hypot(dx, dy, dz) || 1
  dx /= dl; dy /= dl; dz /= dl
  let sx = dy, sy = -dx, sz = 0
  let sl = Math.hypot(sx, sy, sz)
  if (sl < 0.2) {
    sx = 0; sy = dz; sz = -dy
    sl = Math.hypot(sx, sy, sz) || 1
  }
  sx /= sl; sy /= sl; sz /= sl
  const tx = dy * sz - dz * sy
  const ty = dz * sx - dx * sz
  const tz = dx * sy - dy * sx
  const color = STRING_PALETTE[Math.floor(rng() * STRING_PALETTE.length)]
  const bright = 0.62 + rng() * 0.38
  item.cx = Math.sin(ph) * Math.cos(th) * 34 * rad
  item.cy = Math.cos(ph) * 18 * rad + 2
  item.cz = Math.sin(ph) * Math.sin(th) * 28 * rad - 16
  item.dx = dx; item.dy = dy; item.dz = dz
  item.sx = sx; item.sy = sy; item.sz = sz
  item.tx = tx; item.ty = ty; item.tz = tz
  item.len = 10 + rng() * 17
  item.phase = rng() * TAU
  item.omega = 0.55 + rng() * 1.35
  item.ampScale = 0.65 + rng() * 0.65
  item.freq1 = 5.5 + rng() * 3.8
  item.freq2 = 9.5 + rng() * 6
  item.mix = 0.25 + rng() * 0.4
  item.twistSpeed = (rng() * 2 - 1) * 0.3
  item.driftAmp = 0.35 + rng() * 1.15
  item.driftSpeed = 0.05 + rng() * 0.11
  item.driftPhase = rng() * TAU
  item.breatheSpeed = 0.12 + rng() * 0.2
  item.shimmerSpeed = 0.5 + rng() * 0.7
  item.r = color.r * bright; item.g = color.g * bright; item.b = color.b * bright
  item.lifetime = 22 + rng() * 26
  item.growDur = (0.8 + rng() * 0.9) * (reduced ? 1.5 : 1)
  item.fadeDur = (1.3 + rng() * 1.1) * (reduced ? 1.4 : 1)
  item.style = !reduced && rng() < 0.34 ? 'collapse' : 'fade'
  item.px = item.cx; item.py = item.cy; item.pz = item.cz
  item.state = 1
  item.age = 0
  item.deathAge = 0
  item.life = 0
  item.along = 0.04
  item.glow = 0
}

export function createAmbientRenderer(canvas: HTMLCanvasElement): AmbientRenderer {
  const releases: (() => void)[] = []
  function own<T extends { dispose(): void }>(resource: T): T {
    releases.push(() => resource.dispose())
    return resource
  }
  let disposed = false

  function dispose(): void {
    if (disposed) return
    disposed = true
    while (releases.length) {
      try {
        releases.pop()?.()
      } catch (error) {
        console.warn('常驻场景资源释放失败', error)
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

    const renderer = own(new THREE.WebGLRenderer({ canvas, context: gl, ...attributes }))
    renderer.setClearColor(new THREE.Color(CLEAR), 1)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 0.95
    renderer.debug.onShaderError = () => { throw new Error('Ambient shader failed to compile') }

    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(SINGULARITY.fov, 1, 0.1, 600)
    const glowTex = own(makeGlowTexture())

    /* ---------- 点阵 ---------- */
    const uniforms = {
      uTime: { value: 0 },
      uAmp: { value: 0.2 },
      uWavelength: { value: 9 },
      uWaveSpeed: { value: 0.3 },
      uPointSize: { value: 1.25 },
      uBrightness: { value: 0.2 },
      uHueShift: { value: 0 },
      uFogStart: { value: 6 },
      uFogEnd: { value: 34 },
      uDispScale: { value: 1.1 },
      uPhase0: { value: (7 * 0.7331) % TAU },
      uExtent: { value: 12 },
      uGain: { value: 0.3 },
      uRingR: { value: 0 },
      uRingW: { value: 5 },
      uRingGain: { value: 0 },
      uRingWarm: { value: 0 },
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
    grid.rotation.set(0.55, 0.7, 0.2)
    scene.add(grid)

    /* ---------- 远处星点：静默虚空中的距离参照 ---------- */
    const STAR_N = 420
    const starGeo = own(new THREE.BufferGeometry())
    const starPositions = new Float32Array(STAR_N * 3)
    const starColors = new Float32Array(STAR_N * 3)
    const starRng = mulberry32(911)
    for (let i = 0; i < STAR_N; i++) {
      const th = starRng() * TAU
      const ph = Math.acos(2 * starRng() - 1)
      const radius = 55 + starRng() * 140
      starPositions[i * 3] = Math.sin(ph) * Math.cos(th) * radius
      starPositions[i * 3 + 1] = Math.cos(ph) * radius
      starPositions[i * 3 + 2] = Math.sin(ph) * Math.sin(th) * radius
      const tint = 0.42 + starRng() * 0.42
      starColors[i * 3] = tint * 0.72
      starColors[i * 3 + 1] = tint * 0.86
      starColors[i * 3 + 2] = tint
    }
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3))
    starGeo.setAttribute('color', new THREE.BufferAttribute(starColors, 3))
    const starMat = own(new THREE.PointsMaterial({
      size: 1.2, map: glowTex, alphaTest: 0.02, vertexColors: true,
      transparent: true, opacity: 0.3, sizeAttenuation: true,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    const stars = new THREE.Points(starGeo, starMat)
    stars.frustumCulled = false
    stars.renderOrder = 0
    scene.add(stars)

    /* ---------- 奇点辉光 ---------- */
    const glowMat = own(new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color('#cfeaff'),
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
      opacity: 0,
    }))
    const glow = new THREE.Sprite(glowMat)
    glow.scale.set(3.4, 3.4, 1)
    glow.renderOrder = 5
    scene.add(glow)

    /* ---------- 弦模光丝：单批线段 + 单批光点 ---------- */
    const stringMeta = buildStrings()
    const stringGeo = own(new THREE.BufferGeometry())
    const stringPositions = new THREE.BufferAttribute(
      new Float32Array(MAX_STRINGS * STRING_SEGMENTS * 2 * 3), 3,
    )
    stringPositions.setUsage(THREE.DynamicDrawUsage)
    const stringColors = new THREE.BufferAttribute(
      new Float32Array(MAX_STRINGS * STRING_SEGMENTS * 2 * 3), 3,
    )
    stringColors.setUsage(THREE.DynamicDrawUsage)
    stringGeo.setAttribute('position', stringPositions)
    stringGeo.setAttribute('color', stringColors)
    const stringMat = own(new THREE.LineBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.92,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    const stringLines = new THREE.LineSegments(stringGeo, stringMat)
    stringLines.frustumCulled = false
    stringLines.renderOrder = 2
    stringLines.visible = false
    scene.add(stringLines)

    const beadGeo = own(new THREE.BufferGeometry())
    const beadPositions = new THREE.BufferAttribute(new Float32Array(MAX_STRINGS * STRING_BEADS * 3), 3)
    beadPositions.setUsage(THREE.DynamicDrawUsage)
    const beadColors = new THREE.BufferAttribute(new Float32Array(MAX_STRINGS * STRING_BEADS * 3), 3)
    beadColors.setUsage(THREE.DynamicDrawUsage)
    beadGeo.setAttribute('position', beadPositions)
    beadGeo.setAttribute('color', beadColors)
    const beadMat = own(new THREE.PointsMaterial({
      size: 2.1, map: glowTex, alphaTest: 0.02, vertexColors: true,
      transparent: true, opacity: 0.95, sizeAttenuation: true,
      blending: THREE.AdditiveBlending, depthWrite: false,
    }))
    const beads = new THREE.Points(beadGeo, beadMat)
    beads.frustumCulled = false
    beads.renderOrder = 3
    beads.visible = false
    scene.add(beads)

    const lineArray = stringPositions.array as Float32Array
    const lineColorArray = stringColors.array as Float32Array
    const beadArray = beadPositions.array as Float32Array
    const beadColorArray = beadColors.array as Float32Array
    const samples = new Float32Array((STRING_SEGMENTS + 1) * 3)

    /* ---------- 状态 ---------- */
    let mode: '0A' | '0B' | null = null
    let clock = 0
    let pulses: PulseState[] = []
    let spawnRng = mulberry32(90210)
    let lastFlare = -10
    let lastWidth = 0
    let lastHeight = 0
    let lastDensity = 0
    const tmpCam = new THREE.Vector3()
    const tmpTarget = new THREE.Vector3()
    const tmpVec = new THREE.Vector3()
    const tmpRight = new THREE.Vector3()
    const tmpUp = new THREE.Vector3()
    const baseVec = new THREE.Vector3()

    function enter(phase: '0A' | '0B'): void {
      if (mode === phase) return
      mode = phase
      clock = 0
      lastFlare = -10
      pulses = []
      if (phase === '0B') {
        grid.rotation.set(SHOW_END.rotation[0], SHOW_END.rotation[1], SHOW_END.rotation[2])
        spawnRng = mulberry32(90210)
        /* 入场后弦模错峰凝聚，而不是整批同时出现 */
        for (let i = 0; i < stringMeta.length; i++) {
          const item = stringMeta[i]
          item.assigned = false
          item.state = 0
          item.life = 0
          item.spawnIn = 0.4 + (i % 12) * 0.32 + spawnRng() * 0.6
        }
      } else {
        grid.rotation.set(0.55, 0.7, 0.2)
      }
    }

    function pulse(kind: AmbientPulse): void {
      pulses.push({ kind, age: 0 })
      if (pulses.length > 3) pulses.shift()
    }

    function resize(width: number, height: number, budget: AmbientBudget): void {
      const maxPixels = Math.min(budget.pixels, 2_400_000)
      const density = Math.min(window.devicePixelRatio || 1, budget.dpr, Math.sqrt(maxPixels / (width * height)))
      if (width === lastWidth && height === lastHeight && density === lastDensity) return
      lastWidth = width
      lastHeight = height
      lastDensity = density
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(density)
      renderer.setSize(width, height, false)
    }

    function beginDeath(item: StringMeta, time: number, reduced: boolean): void {
      item.state = 2
      item.deathAge = 0
      item.deathLife = item.life
      item.deathAlong = item.along
      /* 收缩成光点是最抢眼的收尾，限制同时发光的数量，避免密集闪烁 */
      if (item.style === 'collapse' && (reduced || item.life < 0.95 || time - lastFlare < 1.1)) item.style = 'fade'
      if (item.style === 'collapse') {
        item.deathDur = 0.9 + (item.gen % 4) * 0.09
        lastFlare = time
      } else {
        item.deathDur = item.fadeDur
      }
    }

    function updateStrings(stock: number, dt: number, time: number, curvature: number, kick: number, reduced: boolean): void {
      const motion = reduced ? 0.3 : 1
      reconcileStringSlots(stringMeta, representativeStringCount(stock), (item, index, delay) => {
        reseedString(item, index, reduced)
        item.age = -Math.min(reduced ? 1.4 : 0.9, delay * (reduced ? 0.16 : 0.1))
      }, item => {
        if (item.state === 1 && item.life > 0) beginDeath(item, time, reduced)
        else if (item.state === 1) item.state = 0
      })

      for (let i = 0; i < MAX_STRINGS; i++) {
        const item = stringMeta[i]
        if (item.state === 1) {
          item.age += dt
          if (item.age >= item.lifetime) beginDeath(item, time, reduced)
        } else if (item.state === 2) {
          item.deathAge += dt
          if (item.deathAge >= item.deathDur) {
            item.state = 0
            item.life = 0
            item.spawnIn = 0.2 + spawnRng() * 0.7
          }
        } else if (item.assigned) {
          item.spawnIn -= dt
          if (item.spawnIn <= 0) reseedString(item, i, reduced)
        }
      }

      let visibleCount = 0
      for (let i = 0; i < MAX_STRINGS; i++) {
        const item = stringMeta[i]
        let life = 0
        let along = 0
        let glow = 0
        if (item.state === 1) {
          const g = Math.min(1, item.age / item.growDur)
          const ge = smooth01(g)
          life = ge
          along = 0.04 + 0.96 * ge
        } else if (item.state === 2) {
          const p = Math.min(1, item.deathAge / Math.max(0.001, item.deathDur))
          if (item.style === 'collapse' && !reduced) {
            along = item.deathAlong * (1 - p * p * p)
            life = item.deathLife * (1 - smooth01((p - 0.86) / 0.14))
            glow = smooth01(p / 0.55) * (1 - smooth01((p - 0.8) / 0.2)) * 0.85
          } else {
            const f = smooth01(p)
            life = item.deathLife * (1 - f)
            along = item.deathAlong * (1 - 0.35 * f)
          }
        }
        item.life = life
        item.along = along
        item.glow = glow

        if (life <= 0.0005) continue
        const drift = item.driftAmp * Math.sin(time * item.driftSpeed + item.driftPhase)
        const cx = item.cx + item.dx * drift
        const cy = item.cy + item.dy * drift
        const cz = item.cz + item.dz * drift
        item.px = cx
        item.py = cy
        item.pz = cz

        {
          const breathe = 1 + 0.14 * Math.sin(time * item.breatheSpeed + item.phase)
          const shimmer = 1 + 0.1 * Math.sin(time * item.shimmerSpeed + item.phase * 1.3)
          const amp = (0.55 + 1.7 * curvature + kick) * motion * item.ampScale * breathe
          const sway = amp * life * Math.min(1, along * 2.2)
          const ang = time * item.twistSpeed + item.phase
          const ca = Math.cos(ang)
          const sa = Math.sin(ang)
          const sx = item.sx * ca + item.tx * sa
          const sy = item.sy * ca + item.ty * sa
          const sz = item.sz * ca + item.tz * sa
          const tx = item.tx * ca - item.sx * sa
          const ty = item.ty * ca - item.sy * sa
          const tz = item.tz * ca - item.sz * sa
          const alongLen = item.len * along
          for (let j = 0; j <= STRING_SEGMENTS; j++) {
            const u = j / STRING_SEGMENTS
            const env = Math.sin(Math.PI * u)
            const wave1 = Math.sin(u * item.freq1 + time * item.omega + item.phase)
            const wave2 = Math.sin(u * item.freq2 - time * item.omega * 0.7 + item.phase * 1.7)
            const a = (u - 0.5) * alongLen
            samples[j * 3] = cx + item.dx * a + (sx * wave1 + tx * wave2 * item.mix) * sway * env
            samples[j * 3 + 1] = cy + item.dy * a + (sy * wave1 + ty * wave2 * item.mix) * sway * env
            samples[j * 3 + 2] = cz + item.dz * a + (sz * wave1 + tz * wave2 * item.mix) * sway * env
          }
          const lineBoost = (1 + 1.2 * glow) * shimmer
          const beadBoost = 1.25 * life * (1 + 2.4 * glow) * shimmer
          const base = visibleCount * STRING_SEGMENTS * 6
          for (let s = 0; s < STRING_SEGMENTS; s++) {
            const o = base + s * 6
            lineArray[o] = samples[s * 3]
            lineArray[o + 1] = samples[s * 3 + 1]
            lineArray[o + 2] = samples[s * 3 + 2]
            lineArray[o + 3] = samples[s * 3 + 3]
            lineArray[o + 4] = samples[s * 3 + 4]
            lineArray[o + 5] = samples[s * 3 + 5]
            const fade = (0.16 + 0.84 * Math.sin(Math.PI * (s + 0.5) / STRING_SEGMENTS)) * life * lineBoost
            const cr = item.r * fade
            const cg = item.g * fade
            const cb = item.b * fade
            lineColorArray[o] = cr
            lineColorArray[o + 1] = cg
            lineColorArray[o + 2] = cb
            lineColorArray[o + 3] = cr
            lineColorArray[o + 4] = cg
            lineColorArray[o + 5] = cb
          }
          const beadBase = visibleCount * STRING_BEADS * 3
          for (let b = 0; b < STRING_BEADS; b++) {
            const index = Math.round((b + 1) / (STRING_BEADS + 1) * STRING_SEGMENTS) * 3
            const o = beadBase + b * 3
            beadArray[o] = samples[index]
            beadArray[o + 1] = samples[index + 1]
            beadArray[o + 2] = samples[index + 2]
            beadColorArray[o] = item.r * beadBoost
            beadColorArray[o + 1] = item.g * beadBoost
            beadColorArray[o + 2] = item.b * beadBoost
          }
        }
        visibleCount++
      }
      const vertices = visibleCount * STRING_SEGMENTS * 2
      const points = visibleCount * STRING_BEADS
      stringGeo.setDrawRange(0, vertices)
      beadGeo.setDrawRange(0, points)
      stringLines.visible = beads.visible = visibleCount > 0
      if (!visibleCount) return
      markUpdated(stringPositions, vertices * 3)
      markUpdated(stringColors, vertices * 3)
      markUpdated(beadPositions, points * 3)
      markUpdated(beadColors, points * 3)
    }

    function markUpdated(attribute: {
      clearUpdateRanges(): void; addUpdateRange(start: number, count: number): void; needsUpdate: boolean
    }, count: number): void {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, count)
      attribute.needsUpdate = true
    }

    function draw(frame: AmbientFrame, dt: number, out: SceneObject[]): void {
      if (disposed) return
      out.length = 0
      enter(frame.phase)
      resize(frame.width, frame.height, frame.budget)

      const reduced = frame.reduced
      const raw = Math.min(0.12, Math.max(0, dt))
      clock += raw * (reduced ? 0.15 : 1)
      const t = clock
      const phaseB = frame.phase === '0B'

      /* ---------- 相机：演出机位 + 缓慢漂移 + 观测缩放/拖动 ---------- */
      const endPose = reduced ? SHOW_END_REDUCED : SHOW_END
      const baseCam = phaseB ? endPose.cam : SINGULARITY.cam
      const baseTarget = phaseB ? endPose.target : SINGULARITY.target
      baseVec.set(baseCam[0] - baseTarget[0], baseCam[1] - baseTarget[1], baseCam[2] - baseTarget[2])
      const distance0 = baseVec.length()
      const zoom = Math.min(3, Math.max(0.65, frame.zoom))
      tmpTarget.set(baseTarget[0], baseTarget[1], baseTarget[2])
      tmpCam.copy(tmpTarget).addScaledVector(baseVec, 1 / zoom)
      if (!reduced) {
        if (phaseB) {
          tmpCam.x += 1.2 * Math.sin(t * 0.05)
          tmpCam.y += 0.6 * Math.sin(t * 0.037)
          tmpCam.z += 0.8 * Math.sin(t * 0.021)
          tmpTarget.x += 0.8 * Math.sin(t * 0.03)
          tmpTarget.y += 0.4 * Math.sin(t * 0.045)
        } else {
          tmpCam.x += 0.28 * Math.sin(t * 0.09)
          tmpCam.y += 0.12 * Math.sin(t * 0.065)
          tmpTarget.x += 0.12 * Math.sin(t * 0.05)
          tmpTarget.y += 0.07 * Math.sin(t * 0.04)
        }
      }
      const fov = phaseB ? endPose.fov : SINGULARITY.fov
      const distance = distance0 / zoom
      if (camera.fov !== fov) {
        camera.fov = fov
        camera.updateProjectionMatrix()
      }
      camera.up.set(0, 1, 0)
      camera.position.copy(tmpCam)
      camera.lookAt(tmpTarget)
      camera.updateMatrixWorld()
      if (frame.panX || frame.panY) {
        const perPixel = 2 * distance * Math.tan(fov * Math.PI / 360) / Math.max(1, frame.height)
        tmpRight.setFromMatrixColumn(camera.matrixWorld, 0)
        tmpUp.setFromMatrixColumn(camera.matrixWorld, 1)
        tmpCam.addScaledVector(tmpRight, -frame.panX * perPixel).addScaledVector(tmpUp, frame.panY * perPixel)
        camera.position.copy(tmpCam)
        camera.updateMatrixWorld()
      }

      /* ---------- 波场 ---------- */
      const energy = Math.min(1, Math.max(0, frame.energy))
      const curvature = Math.min(1, Math.max(0, frame.curvature))
      const growth = Math.min(1, Math.max(0, frame.growth))
      let kick = 0
      let ringR = 0
      let ringW = 5
      let ringGain = 0
      let ringWarm = 0
      let ringDisp = 0
      if (phaseB) {
        uniforms.uExtent.value = endPose.extent + growth * 55 + (reduced ? 0 : 2.2 * Math.sin(t * 0.02))
        uniforms.uAmp.value = endPose.amp + (reduced ? 0 : 0.1 * Math.sin(t * 0.11)) + curvature * 0.35
        uniforms.uWavelength.value = endPose.wavelength
        uniforms.uWaveSpeed.value = endPose.waveSpeed
        uniforms.uBrightness.value = (reduced ? endPose.brightness : 0.6) + curvature * 0.04
        uniforms.uHueShift.value = 0
        uniforms.uFogStart.value = endPose.fogStart
        uniforms.uFogEnd.value = endPose.fogEnd + growth * 8
        uniforms.uDispScale.value = endPose.dispScale
        uniforms.uGain.value = 1
        uniforms.uPointSize.value = 1.25
        ringR = endPose.ringR + t * (reduced ? 1 : 2.5)
        ringW = 28
        ringGain = endPose.ringGain * Math.max(0, 1 - t / 8)
        ringWarm = 0.06
        grid.rotation.set(
          endPose.rotation[0] + (reduced ? 0 : t * 0.006),
          endPose.rotation[1] + (reduced ? 0 : t * 0.02),
          endPose.rotation[2],
        )
      } else {
        /* 与演出开场（t=0）同机位、同点阵尺度与低照度，让常驻画面成为演出的前奏 */
        uniforms.uExtent.value = 8 + energy * 5 + (reduced ? 0 : 0.3 * Math.sin(t * 0.13))
        uniforms.uAmp.value = 0.12 + energy * 0.18
        uniforms.uWavelength.value = 8.5
        uniforms.uWaveSpeed.value = 0.55
        uniforms.uBrightness.value = 0.2 + energy * 0.14
        uniforms.uHueShift.value = 0
        uniforms.uFogStart.value = 8
        uniforms.uFogEnd.value = 58 + energy * 12
        uniforms.uDispScale.value = 1.1
        uniforms.uGain.value = 0.22 + energy * 0.5
        uniforms.uPointSize.value = 1.25
        ringW = 3.4 + energy * 2.2
        ringGain = 0.08 + energy * 0.22
        ringDisp = (1.2 + energy * 3.4) * (reduced ? 0.6 : 0.8 + 0.2 * Math.sin(t * 0.7))
        grid.rotation.set(
          0.55 + (reduced ? 0 : t * 0.004),
          0.7 + (reduced ? 0 : t * 0.01),
          0.2,
        )
      }
      /* 交互反馈波前：0A 引力购得、0B 曲率升级 */
      for (let i = pulses.length - 1; i >= 0; i--) {
        const item = pulses[i]
        item.age += raw
        const duration = item.kind === 'gravity' ? 1.9 : 2.8
        if (item.age >= duration) {
          pulses.splice(i, 1)
          continue
        }
        const p = item.age / duration
        const fade = Math.pow(1 - p, 1.6)
        const response = fade * (reduced ? 0.5 : 1)
        const gain = (item.kind === 'gravity' ? 0.5 : 0.55) * response
        if (item.kind === 'curvature') kick += 0.9 * fade * fade
        if (gain <= ringGain) continue
        ringGain = gain
        ringWarm = item.kind === 'gravity' ? 0.16 : 0.3
        if (item.kind === 'gravity') {
          ringR = 36 * p
          ringW = 3 + 9 * p
          ringDisp = 4.5 * response
        } else {
          ringR = 20 + 118 * p
          ringW = 6 + 16 * p
          ringDisp = 12 * response
        }
      }
      uniforms.uRingR.value = ringR
      uniforms.uRingW.value = ringW
      uniforms.uRingGain.value = ringGain
      uniforms.uRingWarm.value = ringWarm
      uniforms.uRingDisp.value = ringDisp
      uniforms.uTime.value = phaseB ? endPose.timeOffset + t : t

      /* ---------- 辉光与星点 ---------- */
      if (phaseB) {
        glowMat.opacity = 0
        glow.visible = false
        starMat.opacity = 0.24 * Math.min(1, t / 4)
        updateStrings(frame.modes, raw, t, curvature, kick, reduced)
      } else {
        glow.visible = true
        glowMat.opacity = (0.72 + energy * 0.22) * (reduced ? 0.9 : 0.92 + 0.08 * Math.sin(t * 0.9))
        const scale = 4.2 + energy * 1.2 + (reduced ? 0 : 0.2 * Math.sin(t * 0.8))
        glow.scale.set(scale, scale, 1)
        starMat.opacity = 0.18
        stringLines.visible = false
        beads.visible = false
      }

      renderer.render(scene, camera)

      /* ---------- 可观测对象：核心 / 弦模 ---------- */
      if (!phaseB) {
        tmpVec.set(0, 0, 0).project(camera)
        out.push({
          id: -1,
          x: (tmpVec.x * 0.5 + 0.5) * frame.width,
          y: (-tmpVec.y * 0.5 + 0.5) * frame.height,
        })
      } else {
        for (let i = 0; i < MAX_STRINGS; i++) {
          const item = stringMeta[i]
          if (!item.assigned || item.state !== 1 || item.life < 0.2) continue
          tmpVec.set(item.px, item.py, item.pz).project(camera)
          if (tmpVec.z < -1 || tmpVec.z > 1) continue
          const x = (tmpVec.x * 0.5 + 0.5) * frame.width
          const y = (-tmpVec.y * 0.5 + 0.5) * frame.height
          if (x < 0 || x > frame.width || y < 0 || y > frame.height) continue
          out.push({ id: i, x, y })
        }
      }
    }

    return { draw, enter, pulse, dispose }
  } catch (error) {
    dispose()
    throw error
  }
}
