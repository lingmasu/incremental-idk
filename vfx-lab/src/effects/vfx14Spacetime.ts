import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { ParamDef, VfxInstance, VfxModule } from '../core/types'
import { bool, num, str } from '../core/types'
import { clamp, easeInOutCubic, mulberry32 } from '../core/math'
import { GLSL_NOISE } from '../core/gl'

/**
 * VFX-14 · 时空织物空间实验（DeepSeek 美术方向）。
 *
 * 目标不是叠加更多特效，而是把「点阵空间本身」做优秀：
 *  - 大幅延展的点阵 + 边缘消隐 + 深度雾 → 不再像有限尺寸的发光地毯，而是向黑暗无限延伸的时空薄片；
 *  - 保留 VFX-12 原版细腻的点阵与四极波动结构（同式 GPGPU 位置着色器，泛化空间范围）；
 *  - 统一克制的冷色调（深冷蓝→青→暖白三段渐变），避免彩虹；
 *  - 真实三维运镜，允许贴面/进入织物内部观察；
 *  - 能量光场降为辅助（贴面能量池，非球体，默认关闭）；
 *  - 高速光迹仅在特定镜头动作中淡入，不常驻铺满画面。
 *
 * 时钟分离式设计（见 ShowClock）：
 *  - 实时播放：playhead 按真实 dt×speed 推进，帧率无关；
 *  - 固定步长模拟：1/60 累加器推进 CPU 光迹；
 *  - 精确时间码采样：seek(T) 确定性重算。
 */

/* ---------- 引力波点阵位置着色器（与 VFX-12 同式，uExtent 泛化空间范围） ---------- */
const GW_POS = `
uniform vec3 uMouse;
uniform float uMouseActive;
uniform float uDt;
uniform float uSpeed;
uniform float uFrame;
uniform float uTime;
uniform float uAmp;
uniform float uWavelength;
uniform float uWaveSpeed;
uniform float uExtent;

#define PI 3.14159265359

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  float idx = gl_FragCoord.y * resolution.x + gl_FragCoord.x;

  float t = uTime * uSpeed;

  float gridSize = resolution.x;
  float gx = mod(idx, gridSize) / gridSize * uExtent - uExtent * 0.5;
  float gz = floor(idx / gridSize) / gridSize * uExtent - uExtent * 0.5;

  float cycle = 10.0;
  float phase = mod(t, cycle);
  float inspiral = max(0.5, 3.0 - phase * 0.3);
  float orbFreq = 1.0 / (inspiral * 0.5 + 0.3);

  float angle = t * orbFreq;
  float s1x = inspiral * cos(angle);
  float s1z = inspiral * sin(angle);

  float dist = length(vec2(gx, gz));
  float waveSpeed = 5.0 * uWaveSpeed;
  float amplitude = min(2.0 / (inspiral + 0.3), 3.0) * uAmp;
  float wavelength = (1.0 / orbFreq) * uWavelength;
  float retardedPhase = dist / waveSpeed;

  float strain = amplitude * sin(2.0 * angle - 2.0 * PI * dist / max(wavelength, 0.3))
               / (dist * 0.3 + 1.0);
  float theta = atan(gz, gx);
  strain *= cos(2.0 * theta);

  if (inspiral < 0.6) {
    float ringdown = exp(-(phase - 8.0) * 2.0);
    strain *= ringdown;
  }

  float height = strain * 0.8;
  float stretchX = gx + strain * 0.1 * cos(theta);
  float stretchZ = gz + strain * 0.1 * sin(theta);
  vec3 p = vec3(stretchX, height, stretchZ);

  if (uMouseActive > 0.01) {
    vec3 toMouse = uMouse - p;
    float mouseDist = length(toMouse);
    float mouseForce = uMouseActive * 0.3 / (mouseDist * mouseDist + 1.0);
    p += toMouse * mouseForce * uDt;
  }

  gl_FragColor = vec4(p, abs(strain));
}
`

const LATTICE_VERT = `
uniform sampler2D uPositionTexture;
uniform float uHueShift;
uniform float uPointSize;
uniform float uScale;
uniform float uBrightness;
uniform float uExtent;
uniform float uEdgeStart;
uniform float uFogStart;
uniform float uFogEnd;
attribute vec2 aTexCoord;
varying vec3 vColor;
varying float vFade;

void main() {
  vec4 posData = texture2D(uPositionTexture, aTexCoord);
  vec3 pos = posData.xyz * uScale;
  float strain = posData.w;

  /* 克制三段色：平坦时空=深冷蓝，波峰=青，高应变=暖白 */
  float s = clamp(abs(strain) * 0.55, 0.0, 1.0);
  vec3 cFlat  = vec3(0.045, 0.085, 0.170);
  vec3 cCrest = vec3(0.28, 0.70, 0.92);
  vec3 cPeak  = vec3(1.0, 0.86, 0.66);
  vec3 col = mix(cFlat, cCrest, smoothstep(0.02, 0.55, s));
  col = mix(col, cPeak, smoothstep(0.72, 1.0, s));
  col = mix(col, col.gbr, uHueShift);
  vColor = col * uBrightness;

  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  float depth = -mvPosition.z;

  /* 边缘消隐：半径归一化 → 空间边界融入黑暗 */
  float rn = length(pos.xz) / (uExtent * 0.5);
  float edge = 1.0 - smoothstep(uEdgeStart, 1.0, rn);
  /* 深度雾：远处渐隐，强化无限纵深 */
  float fog = 1.0 - smoothstep(uFogStart, uFogEnd, depth);
  vFade = clamp(edge * fog, 0.0, 1.0);

  gl_PointSize = uPointSize * (55.0 / max(depth, 0.1));
  gl_PointSize = max(gl_PointSize, 0.35);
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

/* ---------- 能量光场（辅助）：贴面能量池，非球体 ---------- */
const ENERGY_VERT = `
varying vec2 vUv;
void main() {
  vUv = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

const ENERGY_FRAG = `
precision highp float;
uniform float uTime, uFlow, uIntensity, uCharge;
uniform vec3 uColorA, uColorB;
varying vec2 vUv;
${GLSL_NOISE}

void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  vec2 q = vUv * 2.6;
  vec2 w = vec2(
    fbm(q + vec2(uTime * 0.20, -uTime * 0.15), 3),
    fbm(q + 5.2, 3)
  );
  float n = fbm(q + (w - 0.5) * 1.7, 3);
  float rid = 1.0 - abs(n * 2.0 - 1.0);
  float field = pow(rid, 3.0);
  float mask = smoothstep(1.0, 0.12, r);
  float pulse = 0.7 + 0.3 * sin(uTime * 1.5) + uCharge * 0.7;
  vec3 col = mix(uColorA, uColorB, field);
  float a = field * mask * uIntensity * pulse * 0.55;
  gl_FragColor = vec4(col * a, a);
}
`

/* ---------- 背景渐变球 ---------- */
const SKY_VERT = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`
const SKY_FRAG = `
precision mediump float;
varying vec3 vDir;
void main() {
  float h = clamp(normalize(vDir).y * 0.5 + 0.5, 0.0, 1.0);
  vec3 low = vec3(0.004, 0.005, 0.016);
  vec3 high = vec3(0.022, 0.032, 0.075);
  gl_FragColor = vec4(mix(low, high, smoothstep(0.0, 1.0, h)), 1.0);
}
`

/* ---------- 分离式演出时钟 ---------- */
class ShowClock {
  time = 0
  speed = 1
  private accum = 0
  private readonly fixed = 1 / 60
  private readonly maxCatchUp = 6

  /** 实时推进：time 按真实 dt×speed 累计（帧率无关）；返回本帧应补算的固定步数 */
  advance(realDt: number): number {
    const scaled = clamp(realDt, 0, 0.1) * this.speed
    this.time += scaled
    this.accum += scaled
    let steps = 0
    while (this.accum >= this.fixed && steps < this.maxCatchUp) {
      this.accum -= this.fixed
      steps++
    }
    if (steps >= this.maxCatchUp) this.accum = 0
    return steps
  }

  get fixedStep() {
    return this.fixed
  }

  reset() {
    this.time = 0
    this.accum = 0
  }
}

/* ---------- 工具 ---------- */
function glowTexture() {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 64
  const ctx = cv.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,0.85)')
  g.addColorStop(0.35, 'rgba(200,235,255,0.26)')
  g.addColorStop(1, 'rgba(160,210,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  return new THREE.CanvasTexture(cv)
}

/* ---------- 参数 ---------- */
const PARAMS: ParamDef[] = [
  /* 空间（点阵主体） */
  { kind: 'select', key: 'density', label: '点阵密度', group: '空间', default: '320', options: [
    { value: '384', label: '细腻 · 147,456（384²）' },
    { value: '320', label: '标准 · 102,400（320²）' },
    { value: '256', label: '省显存 · 65,536（256²）' },
  ] },
  { kind: 'range', key: 'extent', label: '空间范围', group: '空间', min: 30, max: 80, step: 1, default: 46 },
  { kind: 'range', key: 'amp', label: '波动幅度', group: '空间', min: 0, max: 3, step: 0.05, default: 1 },
  { kind: 'range', key: 'wavelength', label: '波长', group: '空间', min: 0.2, max: 4, step: 0.05, default: 1 },
  { kind: 'range', key: 'waveSpeed', label: '传播速度', group: '空间', min: 0.2, max: 4, step: 0.05, default: 1 },
  { kind: 'range', key: 'brightness', label: '点阵亮度', group: '空间', min: 0.2, max: 3, step: 0.05, default: 1.1 },
  { kind: 'range', key: 'pointSize', label: '点粒大小', group: '空间', min: 0.5, max: 4, step: 0.1, default: 1.4 },
  { kind: 'range', key: 'edgeStart', label: '边缘消隐起点', group: '空间', min: 0.3, max: 0.95, step: 0.01, default: 0.6 },
  { kind: 'range', key: 'fog', label: '纵深雾浓度', group: '空间', min: 0, max: 1, step: 0.01, default: 0.55 },
  { kind: 'range', key: 'hueShift', label: '色相偏移', group: '空间', min: 0, max: 1, step: 0.01, default: 0 },

  /* 演出时钟 */
  { kind: 'range', key: 'speed', label: '演出速度', group: '时钟', min: 0, max: 3, step: 0.05, default: 1 },
  { kind: 'range', key: 'seed', label: '随机种子', group: '时钟', min: 1, max: 9999, step: 1, default: 7 },
  { kind: 'toggle', key: 'timecode', label: '时间码采样', group: '时钟', default: false },
  { kind: 'range', key: 'timecodeT', label: '采样时间码', group: '时钟', min: 0, max: 20, step: 0.05, default: 4, unit: 's' },

  /* 能量（辅助，默认关） */
  { kind: 'toggle', key: 'energyOn', label: '能量光场', group: '能量', default: false },
  { kind: 'range', key: 'energyFlow', label: '流动速度', group: '能量', min: 0, max: 3, step: 0.05, default: 0.6 },
  { kind: 'range', key: 'energyIntensity', label: '能量强度', group: '能量', min: 0.05, max: 1.5, step: 0.05, default: 0.35 },
  { kind: 'range', key: 'energyRadius', label: '能量半径', group: '能量', min: 2, max: 16, step: 0.5, default: 7 },

  /* 光迹（镜头动作触发） */
  { kind: 'toggle', key: 'streakLong', label: '常驻光迹', group: '光迹', default: false },
  { kind: 'range', key: 'streakCount', label: '光迹数量', group: '光迹', min: 100, max: 1500, step: 50, default: 350 },
  { kind: 'range', key: 'streakSpeed', label: '飞行速度', group: '光迹', min: 2, max: 40, step: 0.5, default: 16 },
  { kind: 'range', key: 'streakLen', label: '光迹长度', group: '光迹', min: 0.3, max: 6, step: 0.1, default: 2.0 },

  /* 镜头 */
  { kind: 'toggle', key: 'autoRotate', label: '自动环绕', group: '镜头', default: true },
  { kind: 'range', key: 'rotateSpeed', label: '环绕速度', group: '镜头', min: 0, max: 2, step: 0.05, default: 0.25 },
  { kind: 'range', key: 'fov', label: '视场角', group: '镜头', min: 35, max: 90, step: 1, default: 55, unit: '°' },

  /* 性能 */
  { kind: 'range', key: 'renderScale', label: '渲染倍率', group: '性能', min: 0.5, max: 1.5, step: 0.25, default: 1 },
  { kind: 'range', key: 'bloom', label: 'Bloom 强度', group: '性能', min: 0, max: 2.5, step: 0.05, default: 0.5 },
  { kind: 'toggle', key: 'stars', label: '远景星场', group: '性能', default: true },
]

const ACTIONS = [
  { id: 'approach', label: '推进' },
  { id: 'recede', label: '拉远' },
  { id: 'orbit', label: '环绕半周' },
  { id: 'close', label: '贴近点阵' },
  { id: 'inside', label: '进入空间' },
  { id: 'top', label: '俯视' },
  { id: 'warp', label: '光梭穿梭' },
  { id: 'reset', label: '恢复默认镜头' },
]

const DEFAULT_POS: [number, number, number] = [0, 7, 20]
const DEFAULT_TARGET: [number, number, number] = [0, 0.5, 0]
const STREAK_PALETTE = ['#5ad7ff', '#7fb0ff', '#e8f4ff', '#9d7bff']

export const vfx14Spacetime: VfxModule = {
  id: 'vfx-14-spacetime',
  index: '14',
  title: 'Spacetime Fabric · 时空织物',
  subtitle: '无限延展的时空点阵 · 贴面能量池 · 动作触发光迹 · 分离式演出时钟',
  tech: 'Three.js r160 · GPGPU 四极波点阵 + 边缘消隐/纵深雾 + UnrealBloom',
  hint: '拖拽环绕 · 滚轮推拉 · 右栏镜头动作可贴近/进入点阵内部。光迹在「推进/光梭穿梭」时淡入；时间码可精确采样。',
  params: PARAMS,
  actions: ACTIONS,
  create(canvas, params): VfxInstance {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    renderer.info.autoReset = false
    renderer.setClearColor('#03040a', 1)
    const scene = new THREE.Scene()

    const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.05, 900)
    camera.position.set(...DEFAULT_POS)

    const controls = new OrbitControls(camera, canvas)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.minDistance = 0.8
    controls.maxDistance = 160
    controls.maxPolarAngle = 1.55
    controls.target.set(...DEFAULT_TARGET)
    controls.autoRotateSpeed = 0.25

    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(640, 360), 0.5, 0.35, 0.82)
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

    /* ---------- 背景渐变球 ---------- */
    const skyMat = new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
    })
    const skyGeo = new THREE.SphereGeometry(400, 32, 16)
    const sky = new THREE.Mesh(skyGeo, skyMat)
    sky.renderOrder = -1
    scene.add(sky)

    /* ---------- 子系统 1：无限延展点阵 ---------- */
    let lattice: {
      gpu: any; posVar: any; points: any; geo: any; mat: any; width: number
    } | null = null

    function buildLattice(width: number) {
      disposeLattice()
      const gpu = new GPUComputationRenderer(width, width, renderer)
      const tex0 = gpu.createTexture()
      const data = tex0.image.data as Float32Array
      for (let i = 0; i < width * width; i++) {
        const idx = i * 4
        data[idx] = (i % width) / width - 0.5
        data[idx + 1] = 0
        data[idx + 2] = Math.floor(i / width) / width - 0.5
        data[idx + 3] = 0
      }
      const posVar = gpu.addVariable('texturePosition', GW_POS, tex0)
      gpu.setVariableDependencies(posVar, [posVar])
      const uid = (posVar.material as any).uniforms
      uid.uDt = { value: 0.016 }
      uid.uSpeed = { value: 1 }
      uid.uFrame = { value: 0 }
      uid.uTime = { value: 0 }
      uid.uMouse = { value: new THREE.Vector3(0, 0, -1000) }
      uid.uMouseActive = { value: 0 }
      uid.uAmp = { value: 1 }
      uid.uWavelength = { value: 1 }
      uid.uWaveSpeed = { value: 1 }
      uid.uExtent = { value: 46 }
      const err = gpu.init()
      if (err) console.error('[vfx-14] GPGPU init:', err)

      const count = width * width
      const geo = new THREE.BufferGeometry()
      const texCoords = new Float32Array(count * 2)
      for (let j = 0; j < width; j++) {
        for (let i = 0; i < width; i++) {
          const idx = (j * width + i) * 2
          texCoords[idx] = (i + 0.5) / width
          texCoords[idx + 1] = (j + 0.5) / width
        }
      }
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3))
      geo.setAttribute('aTexCoord', new THREE.BufferAttribute(texCoords, 2))
      const mat = new THREE.ShaderMaterial({
        vertexShader: LATTICE_VERT,
        fragmentShader: LATTICE_FRAG,
        uniforms: {
          uPositionTexture: { value: null },
          uHueShift: { value: 0 },
          uPointSize: { value: 1.4 },
          uScale: { value: 1 },
          uBrightness: { value: 1.1 },
          uExtent: { value: 46 },
          uEdgeStart: { value: 0.6 },
          uFogStart: { value: 34 },
          uFogEnd: { value: 120 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
      const points = new THREE.Points(geo, mat)
      points.frustumCulled = false
      scene.add(points)
      lattice = { gpu, posVar, points, geo, mat, width }
    }

    function disposeLattice() {
      if (!lattice) return
      scene.remove(lattice.points)
      lattice.geo.dispose()
      lattice.mat.dispose()
      lattice.gpu.dispose()
      lattice = null
    }

    /* ---------- 子系统 2：能量光场（辅助贴面池） ---------- */
    const energyGroup = new THREE.Group()
    scene.add(energyGroup)
    const energyUniforms = {
      uTime: { value: 0 },
      uFlow: { value: 0.6 },
      uIntensity: { value: 0.35 },
      uCharge: { value: 0 },
      uColorA: { value: new THREE.Color('#0a3a4a') },
      uColorB: { value: new THREE.Color('#8fe6ff') },
    }
    const energyMat = new THREE.ShaderMaterial({
      vertexShader: ENERGY_VERT,
      fragmentShader: ENERGY_FRAG,
      uniforms: energyUniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    })
    const energyGeo = new THREE.CircleGeometry(1, 96)
    const energyDisc = new THREE.Mesh(energyGeo, energyMat)
    energyDisc.rotation.x = -Math.PI / 2
    energyDisc.position.y = 0.02
    energyDisc.frustumCulled = false
    energyGroup.add(energyDisc)

    const glowTex = glowTexture()
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex, color: '#9fe8ff', transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.4,
    })
    const glow = new THREE.Sprite(glowMat)
    glow.position.y = 0.4
    glow.scale.setScalar(5)
    energyGroup.add(glow)

    /* ---------- 子系统 3：光迹（动作触发） ---------- */
    let rng = mulberry32(num(params, 'seed'))
    let streaks: {
      lines: any; heads: any; lineGeo: any; headGeo: any; lineMat: any; headMat: any
      base: Float32Array; dir: Float32Array; meta: Float32Array
      posAttr: any; colAttr: any; headPosAttr: any; headColAttr: any
      count: number
    } | null = null

    function spawnStreak(i: number) {
      const s = streaks!
      const th = rng() * Math.PI * 2
      const ph = Math.acos(2 * rng() - 1)
      let dx = Math.sin(ph) * Math.cos(th)
      let dy = Math.cos(ph) * 0.5
      let dz = Math.sin(ph) * Math.sin(th)
      const dl = Math.hypot(dx, dy, dz) || 1
      dx /= dl; dy /= dl; dz /= dl
      const ax = (rng() * 2 - 1) * 10
      const ay = rng() * 6 + 0.5
      const az = (rng() * 2 - 1) * 10
      const start = 34 + rng() * 26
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

    /* ---------- 远景星场 ---------- */
    const starGeo = new THREE.BufferGeometry()
    {
      const srng = mulberry32(42)
      const n = 1500
      const pos = new Float32Array(n * 3)
      const col = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        const th = srng() * Math.PI * 2
        const ph = Math.acos(2 * srng() - 1)
        const r = 170 + srng() * 90
        pos[i * 3] = r * Math.sin(ph) * Math.cos(th)
        pos[i * 3 + 1] = Math.abs(r * Math.cos(ph)) * 0.8 + 6
        pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th)
        const b = 0.18 + srng() * 0.5
        col[i * 3] = b * 0.72; col[i * 3 + 1] = b * 0.82; col[i * 3 + 2] = b
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    }
    const starMat = new THREE.PointsMaterial({
      size: 0.85, vertexColors: true, transparent: true, sizeAttenuation: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.8,
    })
    const stars = new THREE.Points(starGeo, starMat)
    stars.frustumCulled = false
    scene.add(stars)

    /* ---------- 时钟 / 光迹活动 / 镜头运镜 ---------- */
    const clock = new ShowClock()
    let showTime = 0
    let simT = 0
    let trail = 0
    let trailHold = 0
    let lastDensity = str(params, 'density') || '320'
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

    /* 时间码确定性采样：从 0 重算光迹到 T */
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

    buildLattice(parseInt(lastDensity, 10) || 320)
    buildStreaks(Math.round(lastCount))
    applySize()

    function burstCharge() {
      const phase = showTime % 10
      const inspiral = Math.max(0.5, 3.0 - phase * 0.3)
      return clamp(1.0 - (inspiral - 0.5) / 2.5, 0, 1)
    }

    const api: VfxInstance = {
      resize(w, h, dpr) {
        baseW = w; baseH = h; baseDpr = dpr
        camera.aspect = w / h
        camera.updateProjectionMatrix()
        applySize()
      },
      frame(_t, dt) {
        renderer.info.reset()

        /* 结构性参数变更 */
        const density = str(params, 'density') || '320'
        if (density !== lastDensity) {
          lastDensity = density
          buildLattice(parseInt(density, 10) || 320)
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

        /* 点阵更新 */
        const extent = num(params, 'extent')
        if (lattice) {
          const u = lattice.posVar.material.uniforms
          u.uTime.value = showTime
          u.uAmp.value = num(params, 'amp')
          u.uWavelength.value = num(params, 'wavelength')
          u.uWaveSpeed.value = num(params, 'waveSpeed')
          u.uExtent.value = extent
          lattice.gpu.compute()
          const m = lattice.mat.uniforms
          m.uPositionTexture.value = lattice.gpu.getCurrentRenderTarget(lattice.posVar).texture
          m.uBrightness.value = num(params, 'brightness')
          m.uPointSize.value = num(params, 'pointSize')
          m.uHueShift.value = num(params, 'hueShift')
          m.uExtent.value = extent
          m.uEdgeStart.value = num(params, 'edgeStart')
          const fogAmt = num(params, 'fog')
          m.uFogStart.value = extent * 0.35
          m.uFogEnd.value = extent * 0.35 + extent * (1.6 - fogAmt * 1.2)
        }

        /* 能量（辅助） */
        const energyOn = bool(params, 'energyOn')
        energyGroup.visible = energyOn
        if (energyOn) {
          const charge = burstCharge()
          energyUniforms.uTime.value = showTime
          energyUniforms.uFlow.value = num(params, 'energyFlow')
          energyUniforms.uIntensity.value = num(params, 'energyIntensity')
          energyUniforms.uCharge.value = charge
          const rad = num(params, 'energyRadius')
          energyDisc.scale.setScalar(rad)
          glow.scale.setScalar(rad * 0.8 * (0.8 + charge * 0.5))
          glowMat.opacity = 0.22 + charge * 0.35
        }

        /* 光迹活动（动作触发 / 常驻） */
        if (bool(params, 'streakLong')) {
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
        if (id === 'approach') { flyTo([0, 4.2, 12], [0, 0.6, 0], 1.5); triggerTrail(1.4) }
        else if (id === 'recede') flyTo([0, 9, 27], [0, 0.4, 0], 1.6)
        else if (id === 'orbit') orbitBy(Math.PI, 2.2)
        else if (id === 'close') flyTo([0, 1.4, 7], [0, 0.3, -5], 1.7)
        else if (id === 'inside') { flyTo([0, 1.1, 2.5], [0, 0.15, -20], 1.9); triggerTrail(1.6) }
        else if (id === 'top') flyTo([0, 32, 0.01], [0, 0, 0], 1.7)
        else if (id === 'warp') { flyTo([0, 3, 9], [0, 0.4, -6], 0.9); triggerTrail(2.4) }
        else if (id === 'reset') flyTo(DEFAULT_POS, DEFAULT_TARGET, 1.7)
      },
      dispose() {
        disposeLattice()
        disposeStreaks()
        scene.remove(sky, stars, energyGroup)
        skyGeo.dispose()
        skyMat.dispose()
        starGeo.dispose()
        starMat.dispose()
        energyGeo.dispose()
        energyMat.dispose()
        glowTex.dispose()
        glowMat.dispose()
        bloomPass.dispose()
        composer.dispose?.()
        controls.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        delete (window as any).__vfx14
      },
    }

    /* 只读诊断 */
    ;(window as any).__vfx14 = {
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
      /* 确定性指纹：同一 seed + 同一时间码 T 应得到完全一致的光迹状态 */
      fingerprint: () => {
        if (!streaks) return { simT, count: 0, sum: 0 }
        const pa = streaks.posAttr.array as Float32Array
        let sum = 0
        for (let i = 0; i < pa.length; i++) sum += pa[i] * (i + 1)
        return { simT, count: streaks.count, sum: Math.round(sum * 1e3) / 1e3 }
      },
      /* 逻辑等价比对：用实际 ShowClock 以不同帧率各推进 totalSec 秒，返回累计演出时间与固定步数 */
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
        lattice: lattice ? lattice.points.visible : false,
        energy: energyGroup.visible,
        streaks: streaks?.lines.visible ?? false,
        stars: stars.visible,
      }),
    }

    return api
  },
}
