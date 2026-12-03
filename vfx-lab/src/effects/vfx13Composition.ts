import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { GPUComputationRenderer } from 'three/addons/misc/GPUComputationRenderer.js'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import type { ParamDef, VfxInstance, VfxModule } from '../core/types'
import { bool, num, str } from '../core/types'
import { clamp, easeOutCubic, smoothstep } from '../core/math'
import { GLSL_NOISE } from '../core/gl'

/**
 * VFX-13 · 3D Composition：统一三维空间组合实验。
 * 单一 Scene / WebGLRenderer / PerspectiveCamera / 演出时钟 / 后处理管线，
 * 三个子系统共享世界坐标：
 *  - 引力波点阵：VFX-12 的 GPGPU 波动 shader 原式（密度泛化版，MIT danlex）；
 *  - 能量光场：VFX-05 域扭曲 FBM 公式适配到球壳能量核 + 冲击波环（世界空间对象）；
 *  - 高速光迹：参考 VFX-04/07 的真实三维线段运动（非屏幕空间缩放）。
 */

/* ---------- 引力波点阵 shader（与 ports/danlex/gravitational-waves.html 同式） ---------- */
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

#define PI 3.14159265359

void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  float idx = gl_FragCoord.y * resolution.x + gl_FragCoord.x;

  float t = uTime * uSpeed;

  float gridSize = resolution.x;
  float gx = mod(idx, gridSize) / gridSize * 24.0 - 12.0;
  float gz = floor(idx / gridSize) / gridSize * 24.0 - 12.0;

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

const GW_VERT = `
uniform sampler2D uPositionTexture;
uniform float uHueShift;
uniform float uPointSize;
uniform float uScale;
uniform float uBrightness;
attribute vec2 aTexCoord;
varying vec3 vColor;

vec3 hsl2rgb(float h, float s, float l) {
  float c = (1.0 - abs(2.0 * l - 1.0)) * s;
  float h6 = h * 6.0;
  float x = c * (1.0 - abs(mod(h6, 2.0) - 1.0));
  float m = l - c * 0.5;
  vec3 rgb;
  if (h6 < 1.0) rgb = vec3(c, x, 0.0);
  else if (h6 < 2.0) rgb = vec3(x, c, 0.0);
  else if (h6 < 3.0) rgb = vec3(0.0, c, x);
  else if (h6 < 4.0) rgb = vec3(0.0, x, c);
  else if (h6 < 5.0) rgb = vec3(x, 0.0, c);
  else rgb = vec3(c, 0.0, x);
  return rgb + m;
}

void main() {
  vec4 posData = texture2D(uPositionTexture, aTexCoord);
  vec3 pos = posData.xyz * uScale;
  float strain = posData.w;
  float hue = fract(0.6 - abs(strain) * 0.2 + uHueShift);
  float saturation = 0.5 + strain * 0.3;
  float lightness = 0.08 + min(abs(strain) * 0.2, 0.3);
  vColor = hsl2rgb(hue, saturation, lightness) * uBrightness;
  vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
  gl_PointSize = uPointSize * (55.0 / -mvPosition.z);
  gl_PointSize = max(gl_PointSize, 0.3);
  gl_Position = projectionMatrix * mvPosition;
}
`

const GW_FRAG = `
varying vec3 vColor;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float glow = exp(-d * d * 3.0);
  float core = exp(-d * d * 12.0);
  float alpha = (glow * 0.15 + core * 0.3);
  vec3 col = vColor + core * 0.15;
  gl_FragColor = vec4(col, alpha);
}
`

/* ---------- 能量光场：VFX-05 的 energyField 原式搬到球壳 ---------- */
const ENERGY_VERT = `
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vPos = position;
  vNormal = normalMatrix * normal;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = -mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`

const ENERGY_FRAG = `
precision highp float;
uniform float uTime, uFlow, uScale, uTurb, uIntensity, uCharge;
uniform vec3 uCore, uEdge;
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vView;
${GLSL_NOISE}

float energyField(vec2 q, float t) {
  vec2 w = vec2(
    fbm(q + vec2(t * 0.21, -t * 0.17), 3),
    fbm(q + vec2(-t * 0.13, t * 0.19) + 5.2, 3)
  );
  float n = fbm(q + (w - 0.5) * 2.0 * uTurb, 3);
  float rid = 1.0 - abs(n * 2.0 - 1.0);
  return pow(rid, 3.0);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vView);
  float fres = pow(1.0 - abs(dot(n, v)), 2.2);
  float u = atan(vPos.z, vPos.x) / 6.2831853 + 0.5;
  float vv = vPos.y * 0.5 + 0.5;
  vec2 q = vec2(u * 8.0, vv * 4.0) * uScale * 0.35;
  float f1 = energyField(q, uTime * uFlow);
  float f2 = energyField(q * 2.3 + 9.1, uTime * uFlow * 1.4);
  float fil = f1 * 0.85 + f2 * 0.4;
  vec3 col = mix(uEdge * 0.3, uEdge, clamp(fil * 1.4, 0.0, 1.0));
  col = mix(col, uCore, clamp(pow(fil, 2.0) * 1.6, 0.0, 1.0));
  col = mix(col, vec3(1.0), clamp(pow(fil, 5.0) * 1.2, 0.0, 1.0));
  col += uCore * fres * (0.5 + uCharge * 1.2);
  col *= uIntensity * (0.55 + uCharge * 0.9);
  float alpha = clamp(fil * 0.9 + fres * 0.5, 0.0, 1.0);
  gl_FragColor = vec4(col, alpha);
}
`

/* ---------- 工具 ---------- */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function glowTexture() {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 64
  const ctx = cv.getContext('2d')!
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  g.addColorStop(0, 'rgba(255,255,255,0.9)')
  g.addColorStop(0.35, 'rgba(255,255,255,0.28)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 64, 64)
  const tex = new THREE.CanvasTexture(cv)
  return tex
}

/* ---------- 参数 ---------- */
const PARAMS: ParamDef[] = [
  { kind: 'select', key: 'solo', label: '对照模式', group: '组合', default: 'off', options: [
    { value: 'off', label: '组合（全部子系统）' },
    { value: 'lattice', label: '独奏 · 仅引力波点阵' },
    { value: 'energy', label: '独奏 · 仅能量光场' },
    { value: 'streaks', label: '独奏 · 仅高速光迹' },
  ] },
  { kind: 'toggle', key: 'latticeOn', label: '引力波点阵', group: '组合', default: true },
  { kind: 'toggle', key: 'energyOn', label: '能量光场', group: '组合', default: true },
  { kind: 'toggle', key: 'streaksOn', label: '高速光迹', group: '组合', default: true },
  { kind: 'range', key: 'speed', label: '演出时钟速度', group: '组合', min: 0, max: 3, step: 0.05, default: 1 },
  { kind: 'range', key: 'seed', label: '随机种子', group: '组合', min: 1, max: 9999, step: 1, default: 7 },
  { kind: 'toggle', key: 'fixedDt', label: '固定时间采样（1/60s）', group: '组合', default: true },

  { kind: 'select', key: 'density', label: '点阵密度', group: '引力波点阵', default: '256', options: [
    { value: '256', label: '高 · 65,536（原版 256²）' },
    { value: '192', label: '中 · 36,864（192²）' },
    { value: '128', label: '低 · 16,384（128²）' },
  ] },
  { kind: 'range', key: 'amp', label: '波动幅度', group: '引力波点阵', min: 0, max: 3, step: 0.05, default: 1 },
  { kind: 'range', key: 'wavelength', label: '波长', group: '引力波点阵', min: 0.2, max: 4, step: 0.05, default: 1 },
  { kind: 'range', key: 'waveSpeed', label: '传播速度', group: '引力波点阵', min: 0.2, max: 4, step: 0.05, default: 1 },
  { kind: 'range', key: 'latticeBright', label: '点阵亮度', group: '引力波点阵', min: 0.2, max: 3, step: 0.05, default: 1 },
  { kind: 'range', key: 'latticeSize', label: '点粒大小', group: '引力波点阵', min: 0.5, max: 4, step: 0.1, default: 1.5 },
  { kind: 'range', key: 'latticeHue', label: '点阵色相', group: '引力波点阵', min: 0, max: 1, step: 0.01, default: 0 },
  { kind: 'range', key: 'latticeScale', label: '点阵尺度', group: '引力波点阵', min: 0.4, max: 2.5, step: 0.05, default: 1 },
  { kind: 'range', key: 'latticeY', label: '点阵高度', group: '引力波点阵', min: -6, max: 6, step: 0.1, default: 0 },

  { kind: 'range', key: 'energyFlow', label: '流动速度', group: '能量光场', min: 0, max: 3, step: 0.05, default: 0.8 },
  { kind: 'range', key: 'energyScale', label: '噪声尺度', group: '能量光场', min: 1, max: 10, step: 0.1, default: 3.2 },
  { kind: 'range', key: 'energyTurb', label: '湍流强度', group: '能量光场', min: 0, max: 2, step: 0.05, default: 0.9 },
  { kind: 'range', key: 'energyIntensity', label: '能量强度', group: '能量光场', min: 0.2, max: 3, step: 0.05, default: 1.2 },
  { kind: 'range', key: 'energySize', label: '核心半径', group: '能量光场', min: 0.8, max: 5, step: 0.1, default: 2.2 },
  { kind: 'toggle', key: 'burst', label: '汇聚→释放循环', group: '能量光场', default: true },
  { kind: 'color', key: 'colorCore', label: '核心色', group: '能量光场', default: '#ffb347' },
  { kind: 'color', key: 'colorEdge', label: '边缘色', group: '能量光场', default: '#7c5cff' },
  { kind: 'color', key: 'colorRing', label: '冲击波色', group: '能量光场', default: '#37e6ff' },

  { kind: 'range', key: 'streakCount', label: '光迹数量', group: '高速光迹', min: 100, max: 2000, step: 50, default: 700 },
  { kind: 'range', key: 'streakSpeed', label: '飞行速度', group: '高速光迹', min: 2, max: 40, step: 0.5, default: 14 },
  { kind: 'range', key: 'streakLen', label: '光迹长度', group: '高速光迹', min: 0.3, max: 6, step: 0.1, default: 2.2 },
  { kind: 'range', key: 'streakBright', label: '光迹亮度', group: '高速光迹', min: 0.2, max: 3, step: 0.05, default: 1 },

  { kind: 'toggle', key: 'autoRotate', label: '自动环绕', group: '镜头', default: true },
  { kind: 'range', key: 'rotateSpeed', label: '环绕速度', group: '镜头', min: 0, max: 2, step: 0.05, default: 0.4 },
  { kind: 'range', key: 'fov', label: '视场角', group: '镜头', min: 35, max: 90, step: 1, default: 60, unit: '°' },

  { kind: 'range', key: 'renderScale', label: '渲染倍率', group: '性能', min: 0.5, max: 1.5, step: 0.25, default: 1 },
  { kind: 'range', key: 'bloom', label: 'Bloom 强度', group: '性能', min: 0, max: 2.5, step: 0.05, default: 0.55 },
  { kind: 'toggle', key: 'stars', label: '远景星场', group: '性能', default: true },
]

const ACTIONS = [
  { id: 'dolly-in', label: '推进' },
  { id: 'dolly-out', label: '拉远' },
  { id: 'close', label: '近景' },
  { id: 'far', label: '远景' },
  { id: 'top', label: '俯视' },
  { id: 'reset-cam', label: '恢复默认镜头' },
]

const DEFAULT_POS: [number, number, number] = [0, 14, 24]
const DEFAULT_TARGET: [number, number, number] = [0, 1, 0]
const STREAK_PALETTE = ['#37e6ff', '#7c5cff', '#ffffff', '#ffb347', '#5b9dff']

export const vfx13Composition: VfxModule = {
  id: 'vfx-13-3d-composition',
  index: '13',
  title: '3D Composition · 统一空间',
  subtitle: '引力波点阵 × 能量光场 × 高速光迹 · 共享场景 / 镜头 / 演出时钟',
  tech: 'Three.js r160 · GPGPU 点阵 + 域扭曲 FBM 能量核 + 3D 光迹 · UnrealBloom',
  hint: '拖拽环绕 · 滚轮推拉 · 右栏镜头动作平滑运镜。独奏模式对照单模块；固定种子 + 固定步长便于重复对比。',
  params: PARAMS,
  actions: ACTIONS,
  create(canvas, params): VfxInstance {
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    renderer.info.autoReset = false
    renderer.setClearColor('#05060f', 1)
    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#05060f')
    scene.fog = new THREE.FogExp2('#05060f', 0.006)
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500)
    camera.position.set(...DEFAULT_POS)

    const controls = new OrbitControls(camera, canvas)
    controls.enableDamping = true
    controls.dampingFactor = 0.06
    controls.minDistance = 4
    controls.maxDistance = 120
    controls.maxPolarAngle = 1.52
    controls.target.set(...DEFAULT_TARGET)
    controls.autoRotateSpeed = 0.4

    const composer = new EffectComposer(renderer)
    composer.addPass(new RenderPass(scene, camera))
    const bloomPass = new UnrealBloomPass(new THREE.Vector2(640, 360), 0.55, 0.3, 0.85)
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

    /* ---------- 子系统 1：引力波点阵 ---------- */
    const latticeGroup = new THREE.Group()
    scene.add(latticeGroup)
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
        data[idx] = (i % width) / width * 24.0 - 12.0
        data[idx + 1] = 0
        data[idx + 2] = Math.floor(i / width) / width * 24.0 - 12.0
        data[idx + 3] = 0
      }
      const posVar = gpu.addVariable('texturePosition', GW_POS, tex0)
      gpu.setVariableDependencies(posVar, [posVar])
      posVar.material.uniforms.uDt = { value: 0.016 }
      posVar.material.uniforms.uSpeed = { value: 1 }
      posVar.material.uniforms.uFrame = { value: 0 }
      posVar.material.uniforms.uTime = { value: 0 }
      posVar.material.uniforms.uMouse = { value: new THREE.Vector3(0, 0, -1000) }
      posVar.material.uniforms.uMouseActive = { value: 0 }
      posVar.material.uniforms.uAmp = { value: 1 }
      posVar.material.uniforms.uWavelength = { value: 1 }
      posVar.material.uniforms.uWaveSpeed = { value: 1 }
      const err = gpu.init()
      if (err) console.error('[vfx-13] GPGPU init:', err)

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
        vertexShader: GW_VERT,
        fragmentShader: GW_FRAG,
        uniforms: {
          uPositionTexture: { value: null },
          uHueShift: { value: 0 },
          uPointSize: { value: 1.5 },
          uScale: { value: 1 },
          uBrightness: { value: 1 },
        },
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      })
      const points = new THREE.Points(geo, mat)
      points.frustumCulled = false
      latticeGroup.add(points)
      lattice = { gpu, posVar, points, geo, mat, width }
    }

    function disposeLattice() {
      if (!lattice) return
      latticeGroup.remove(lattice.points)
      lattice.geo.dispose()
      lattice.mat.dispose()
      lattice.gpu.dispose()
      lattice = null
    }

    /* ---------- 子系统 2：能量光场（世界空间能量核） ---------- */
    const energyGroup = new THREE.Group()
    energyGroup.position.set(0, 1.8, 0)
    scene.add(energyGroup)

    const energyUniforms = {
      uTime: { value: 0 },
      uFlow: { value: 0.8 },
      uScale: { value: 3.2 },
      uTurb: { value: 0.9 },
      uIntensity: { value: 1.2 },
      uCharge: { value: 0 },
      uCore: { value: new THREE.Color('#ffb347') },
      uEdge: { value: new THREE.Color('#7c5cff') },
    }
    const coreMat = new THREE.ShaderMaterial({
      vertexShader: ENERGY_VERT,
      fragmentShader: ENERGY_FRAG,
      uniforms: energyUniforms,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
    const shellMat = coreMat.clone()
    shellMat.uniforms = THREE.UniformsUtils.clone(energyUniforms)
    const sphereGeo = new THREE.SphereGeometry(1, 48, 32)
    const core = new THREE.Mesh(sphereGeo, coreMat)
    const shell = new THREE.Mesh(sphereGeo, shellMat)
    core.frustumCulled = false
    shell.frustumCulled = false
    energyGroup.add(core, shell)

    const glowTex = glowTexture()
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex, color: '#ffb347', transparent: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.55,
    })
    const glow = new THREE.Sprite(glowMat)
    energyGroup.add(glow)

    const ringGeo = new THREE.RingGeometry(0.94, 1.0, 96)
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#37e6ff', transparent: true, opacity: 0,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    })
    const ring = new THREE.Mesh(ringGeo, ringMat)
    ring.rotation.x = -Math.PI / 2
    ring.position.y = -1.75
    ring.frustumCulled = false
    energyGroup.add(ring)

    /* ---------- 子系统 3：高速光迹（真实三维线段） ---------- */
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
      let dy = Math.cos(ph) * 0.55
      let dz = Math.sin(ph) * Math.sin(th)
      const dl = Math.hypot(dx, dy, dz) || 1
      dx /= dl; dy /= dl; dz /= dl
      const ax = (rng() * 2 - 1) * 9
      const ay = (rng() * 2 - 1) * 5 + 2
      const az = (rng() * 2 - 1) * 9
      const start = 30 + rng() * 25
      s.base[i * 3] = ax; s.base[i * 3 + 1] = ay; s.base[i * 3 + 2] = az
      s.dir[i * 3] = dx; s.dir[i * 3 + 1] = dy; s.dir[i * 3 + 2] = dz
      s.meta[i * 3] = start
      s.meta[i * 3 + 1] = rng() * start * 2
      s.meta[i * 3 + 2] = 0.6 + rng() * 0.8
      const c = new THREE.Color(STREAK_PALETTE[Math.floor(rng() * STREAK_PALETTE.length)])
      const b = 0.5 + s.meta[i * 3 + 2] * 0.5
      const ca = s.colAttr.array as Float32Array
      ca[i * 6] = c.r * b; ca[i * 6 + 1] = c.g * b; ca[i * 6 + 2] = c.b * b
      ca[i * 6 + 3] = c.r * b * 0.04; ca[i * 6 + 4] = c.g * b * 0.04; ca[i * 6 + 5] = c.b * b * 0.04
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
        vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
      })
      const lines = new THREE.LineSegments(lineGeo, lineMat)
      lines.frustumCulled = false

      const headGeo = new THREE.BufferGeometry()
      const headPosAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
      headPosAttr.setUsage(THREE.DynamicDrawUsage)
      const headColAttr = new THREE.BufferAttribute(new Float32Array(count * 3), 3)
      headGeo.setAttribute('position', headPosAttr)
      headGeo.setAttribute('color', headColAttr)
      const headMat = new THREE.PointsMaterial({
        size: 0.22, vertexColors: true, transparent: true, sizeAttenuation: true,
        blending: THREE.AdditiveBlending, depthWrite: false,
      })
      const heads = new THREE.Points(headGeo, headMat)
      heads.frustumCulled = false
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

    /* ---------- 远景星场 ---------- */
    const starGeo = new THREE.BufferGeometry()
    {
      const srng = mulberry32(42)
      const n = 1600
      const pos = new Float32Array(n * 3)
      const col = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        const th = srng() * Math.PI * 2
        const ph = Math.acos(2 * srng() - 1)
        const r = 160 + srng() * 70
        pos[i * 3] = r * Math.sin(ph) * Math.cos(th)
        pos[i * 3 + 1] = r * Math.cos(ph)
        pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th)
        const b = 0.25 + srng() * 0.55
        col[i * 3] = b * 0.8; col[i * 3 + 1] = b * 0.88; col[i * 3 + 2] = b
      }
      starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      starGeo.setAttribute('color', new THREE.BufferAttribute(col, 3))
    }
    const starMat = new THREE.PointsMaterial({
      size: 0.9, vertexColors: true, transparent: true, sizeAttenuation: true,
      blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.85,
    })
    const stars = new THREE.Points(starGeo, starMat)
    stars.frustumCulled = false
    scene.add(stars)

    /* ---------- 演出时钟与镜头运镜 ---------- */
    let showTime = 0
    let lastDensity = str(params, 'density') || '256'
    let lastSeed = num(params, 'seed')
    let lastCount = num(params, 'streakCount')
    const tween = {
      active: false, t: 0, dur: 1.4,
      fromP: new THREE.Vector3(), toP: new THREE.Vector3(),
      fromT: new THREE.Vector3(), toT: new THREE.Vector3(),
    }
    function flyTo(p: number[], t: number[]) {
      tween.fromP.copy(camera.position)
      tween.fromT.copy(controls.target)
      tween.toP.set(p[0], p[1], p[2])
      tween.toT.set(t[0], t[1], t[2])
      tween.t = 0
      tween.active = true
      controls.enabled = false
    }

    buildLattice(parseInt(lastDensity, 10) || 256)
    buildStreaks(Math.round(lastCount))
    applySize()

    function burstState() {
      if (!bool(params, 'burst')) return { charge: 0.3, ringR: 0, ringA: 0 }
      const convDur = 2.4, relDur = 0.9, calm = 1.1
      const cycle = convDur + relDur + calm
      const lt = showTime % cycle
      let charge = 0, ringR = 0, ringA = 0
      if (lt < convDur) {
        charge = smoothstep(convDur * 0.7, convDur, lt)
      } else if (lt < convDur + relDur) {
        const rt = lt - convDur
        charge = Math.exp(-rt * 4)
        ringR = easeOutCubic(clamp(rt / relDur, 0, 1)) * 1.5
        ringA = Math.exp(-rt * 3.2) * 0.9
      }
      return { charge, ringR, ringA }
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
        /* 结构性参数变更 → 重建对应子系统并释放旧 GPU 资源 */
        const density = str(params, 'density') || '256'
        if (density !== lastDensity) {
          lastDensity = density
          buildLattice(parseInt(density, 10) || 256)
        }
        const seed = num(params, 'seed')
        if (seed !== lastSeed) {
          lastSeed = seed
          rng = mulberry32(seed)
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

        const speed = num(params, 'speed')
        const step = (bool(params, 'fixedDt') ? 1 / 60 : Math.min(dt, 0.05)) * speed
        showTime += step

        /* 可见性：独立开关 + 独奏对照 */
        const solo = str(params, 'solo')
        const showL = bool(params, 'latticeOn') && (solo === 'off' || solo === 'lattice')
        const showE = bool(params, 'energyOn') && (solo === 'off' || solo === 'energy')
        const showS = bool(params, 'streaksOn') && (solo === 'off' || solo === 'streaks')
        latticeGroup.visible = showL
        energyGroup.visible = showE
        if (streaks) { streaks.lines.visible = showS; streaks.heads.visible = showS }
        stars.visible = bool(params, 'stars') && solo === 'off'

        /* 点阵 */
        if (lattice && showL) {
          const u = lattice.posVar.material.uniforms
          u.uTime.value = showTime
          u.uAmp.value = num(params, 'amp')
          u.uWavelength.value = num(params, 'wavelength')
          u.uWaveSpeed.value = num(params, 'waveSpeed')
          lattice.gpu.compute()
          lattice.mat.uniforms.uPositionTexture.value = lattice.gpu.getCurrentRenderTarget(lattice.posVar).texture
          lattice.mat.uniforms.uBrightness.value = num(params, 'latticeBright')
          lattice.mat.uniforms.uPointSize.value = num(params, 'latticeSize')
          lattice.mat.uniforms.uHueShift.value = num(params, 'latticeHue')
          latticeGroup.scale.setScalar(num(params, 'latticeScale'))
          latticeGroup.position.y = num(params, 'latticeY')
        }

        /* 能量光场 */
        const { charge, ringR, ringA } = burstState()
        if (showE) {
          const size = num(params, 'energySize')
          energyUniforms.uTime.value = showTime
          energyUniforms.uFlow.value = num(params, 'energyFlow')
          energyUniforms.uScale.value = num(params, 'energyScale')
          energyUniforms.uTurb.value = num(params, 'energyTurb')
          energyUniforms.uIntensity.value = num(params, 'energyIntensity')
          energyUniforms.uCharge.value = charge
          energyUniforms.uCore.value.set(str(params, 'colorCore'))
          energyUniforms.uEdge.value.set(str(params, 'colorEdge'))
          const su = shellMat.uniforms
          su.uTime.value = showTime
          su.uFlow.value = num(params, 'energyFlow')
          su.uScale.value = num(params, 'energyScale')
          su.uTurb.value = num(params, 'energyTurb')
          su.uIntensity.value = num(params, 'energyIntensity') * 0.3
          su.uCharge.value = charge
          su.uCore.value.set(str(params, 'colorCore'))
          su.uEdge.value.set(str(params, 'colorEdge'))
          core.scale.setScalar(size)
          shell.scale.setScalar(size * 1.45)
          glow.scale.setScalar(size * 3 * (0.75 + charge * 0.8))
          glowMat.color.set(str(params, 'colorCore'))
          glowMat.opacity = 0.35 + charge * 0.4
          ringMat.color.set(str(params, 'colorRing'))
          ringMat.opacity = ringA
          ring.scale.setScalar(Math.max(0.001, ringR * 8))
          ring.visible = ringA > 0.01
        }

        /* 光迹 */
        if (streaks && showS) {
          const s = streaks
          const spd = num(params, 'streakSpeed')
          const len = num(params, 'streakLen')
          const pa = s.posAttr.array as Float32Array
          const hp = s.headPosAttr.array as Float32Array
          for (let i = 0; i < s.count; i++) {
            const start = s.meta[i * 3]
            let prog = s.meta[i * 3 + 1] + spd * s.meta[i * 3 + 2] * step
            if (prog > start * 2) {
              spawnStreak(i)
              s.meta[i * 3 + 1] = 0
              prog = 0
              s.colAttr.needsUpdate = true
              s.headColAttr.needsUpdate = true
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
          s.lineMat.color.setScalar(num(params, 'streakBright'))
          s.headMat.color.setScalar(num(params, 'streakBright'))
        }

        /* 镜头 */
        const fov = num(params, 'fov')
        if (camera.fov !== fov) {
          camera.fov = fov
          camera.updateProjectionMatrix()
        }
        controls.autoRotate = bool(params, 'autoRotate') && !tween.active
        controls.autoRotateSpeed = num(params, 'rotateSpeed')
        if (tween.active) {
          tween.t += dt
          const k = easeOutCubic(clamp(tween.t / tween.dur, 0, 1))
          camera.position.lerpVectors(tween.fromP, tween.toP, k)
          controls.target.lerpVectors(tween.fromT, tween.toT, k)
          camera.lookAt(controls.target)
          if (tween.t >= tween.dur) {
            tween.active = false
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
        showTime = 0
        rng = mulberry32(num(params, 'seed'))
        if (streaks) {
          for (let i = 0; i < streaks.count; i++) spawnStreak(i)
          streaks.colAttr.needsUpdate = true
          streaks.headColAttr.needsUpdate = true
        }
      },
      action(id) {
        const dist = camera.position.distanceTo(controls.target)
        const dir = camera.position.clone().sub(controls.target).normalize()
        if (id === 'dolly-in') {
          const d = Math.max(controls.minDistance + 0.5, dist * 0.55)
          const p = controls.target.clone().add(dir.multiplyScalar(d))
          flyTo([p.x, p.y, p.z], [controls.target.x, controls.target.y, controls.target.z])
        } else if (id === 'dolly-out') {
          const d = Math.min(controls.maxDistance - 5, dist * 1.7)
          const p = controls.target.clone().add(dir.multiplyScalar(d))
          flyTo([p.x, p.y, p.z], [controls.target.x, controls.target.y, controls.target.z])
        } else if (id === 'close') flyTo([6, 4.5, 9], [0, 1.4, 0])
        else if (id === 'far') flyTo([0, 30, 55], [0, 0, 0])
        else if (id === 'top') flyTo([0.01, 46, 0.01], [0, 0, 0])
        else if (id === 'reset-cam') flyTo(DEFAULT_POS, DEFAULT_TARGET)
      },
      dispose() {
        disposeLattice()
        disposeStreaks()
        scene.remove(stars, energyGroup, latticeGroup)
        starGeo.dispose()
        starMat.dispose()
        sphereGeo.dispose()
        coreMat.dispose()
        shellMat.dispose()
        ringGeo.dispose()
        ringMat.dispose()
        glowMat.dispose()
        glowTex.dispose()
        bloomPass.dispose()
        composer.dispose?.()
        controls.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        delete (window as any).__vfx13
      },
    }

    /* 只读诊断：性能对比与资源释放验证用 */
    ;(window as any).__vfx13 = {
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
        lattice: latticeGroup.visible, energy: energyGroup.visible,
        streaks: streaks?.lines.visible ?? false, stars: stars.visible,
      }),
    }

    return api
  },
}