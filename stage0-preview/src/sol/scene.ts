import * as THREE from 'three'
import { mulberry32, smoothstep } from '../../../vfx-lab/src/core/math'
import { EXPANSION_CUE, frameCamera } from './direction'
import {
  backdropVertex, backdropFragment, foldVertex, foldFragment, signalVertex, signalFragment,
  traceVertex, traceFragment, causticVertex, causticFragment,
} from './shaders'

type Quality = 'high' | 'low'

// Back to front, including the oblique folds that mark out the traversal in depth.
const folds = [
  { origin: [-8.5, -4.3, -61], side: -1, phase: 3.6, width: 10, span: 28, angle: -0.76, tint: [0.26, 0.44, 0.81], gain: 0.87, response: 0.50 },
  { origin: [1.1, 5.4, -52], side: 1, phase: 1.1, width: 17, span: 44, tint: [0.17, 0.51, 0.67], gain: 0.86, response: 0.6 },
  { origin: [3.3, -5.8, -45], side: -1, phase: 2.8, width: 19, span: 45, tint: [0.39, 0.33, 0.69], gain: 0.84, response: 0.64 },
  { origin: [9.2, 1.1, -40], side: -1, phase: 2.7, width: 7.9, span: 25, angle: 0.87, tint: [0.26, 0.65, 0.84], gain: 0.94, response: 0.66 },
  { origin: [-4.2, -0.31, -33], side: 1, phase: 2.3, width: 10, span: 30, tint: [0.38, 0.52, 0.90], gain: 0.83, response: 0.62 },
  { origin: [-9.3, 1.6, -30], side: 1, phase: 0.82, width: 8.4, span: 21, angle: -0.91, tint: [0.34, 0.56, 0.82], gain: 0.94, response: 0.86 },
  { origin: [5.4, -2.0, -26], side: -1, phase: 3.2, width: 14, span: 32, tint: [0.34, 0.52, 0.80], gain: 0.88, response: 0.7 },
  { origin: [0.5, 0.50, -19], side: 1, phase: 0.45, width: 10, span: 23, tint: [0.35, 0.71, 0.88], gain: 1.03, response: 0.99 },
  { origin: [-2.2, -1.65, -17], side: -1, phase: 1.65, width: 10, span: 25, tint: [0.31, 0.57, 0.84], gain: 1.00, response: 1.05 },
  { origin: [8.9, -2.2, -11], side: -1, phase: 0.45, width: 6.8, span: 19, angle: 0.96, tint: [0.26, 0.49, 0.72], gain: 0.82, response: 0.80 },
  { origin: [1.8, 4.0, -5.8], side: 1, phase: 3.2, width: 9, span: 18, tint: [0.28, 0.50, 0.73], gain: 0.78, response: 0.36 },
  { origin: [-3.1, -5.05, 4.1], side: -1, phase: 4.2, width: 12, span: 22, tint: [0.14, 0.28, 0.49], gain: 0.65, response: 0.3 },
]

export function createScene(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' })
  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(44, 1, 0.16, 115)
  const time = { value: 0 }
  const age = { value: -EXPANSION_CUE }
  const pressure = { value: 0 }
  const motion = { value: 1 }
  const detail = { value: 1 }
  const aspect = { value: 1 }
  const quad = new THREE.PlaneGeometry(1, 1)
  const surface = new THREE.PlaneGeometry(1, 1, 72, 20)
  const backdrop = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    vertexShader: backdropVertex,
    fragmentShader: backdropFragment,
    uniforms: { uTime: time, uAge: age, uAspect: aspect },
    depthTest: false,
    depthWrite: false,
  }))
  backdrop.frustumCulled = false
  scene.add(backdrop)

  const sheets = folds.map((fold, index) => {
    const mesh = new THREE.Mesh(surface, new THREE.ShaderMaterial({
      vertexShader: foldVertex,
      fragmentShader: foldFragment,
      extensions: { derivatives: true },
      uniforms: {
        uTime: time, uAge: age, uPressure: pressure, uMotion: motion, uDetail: detail,
        uOrigin: { value: new THREE.Vector3(...fold.origin) },
        uSide: { value: fold.side }, uPhase: { value: fold.phase },
        uAngle: { value: fold.angle ?? 0 },
        uWidth: { value: fold.width }, uSpan: { value: fold.span },
        uTint: { value: new THREE.Vector3(...fold.tint) },
        uGain: { value: fold.gain }, uResponse: { value: fold.response },
        uDepthResponse: { value: 0.62 + 0.73 * smoothstep(-48, -6, fold.origin[2]) },
      },
      transparent: true, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false,
    }))
    mesh.renderOrder = (index + 1) * 2
    mesh.frustumCulled = false
    scene.add(mesh)
    return mesh
  })

  const signal = new THREE.Mesh(quad, new THREE.ShaderMaterial({
    vertexShader: signalVertex,
    fragmentShader: signalFragment,
    uniforms: { uTime: time, uPressure: pressure, uAge: age, uMotion: motion },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }))
  signal.renderOrder = 26
  scene.add(signal)

  // The main wavefront crosses the open gap. Its more distant echo outlasts the crest.
  const caustics = [0, 1].map((echo) => {
    const mesh = new THREE.Mesh(surface, new THREE.ShaderMaterial({
      vertexShader: causticVertex,
      fragmentShader: causticFragment,
      uniforms: { uTime: time, uAge: age, uEcho: { value: echo }, uMotion: motion, uDetail: detail },
      transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      forceSinglePass: true, depthWrite: false,
    }))
    mesh.renderOrder = echo ? 5 : 15
    mesh.frustumCulled = false
    scene.add(mesh)
    return mesh
  })

  const traceCount = 980
  const positions = new Float32Array(traceCount * 6)
  const signals = new Float32Array(traceCount * 6)
  const random = mulberry32(70721)
  for (let index = 0; index < traceCount; index++) {
    const x = (random() - 0.5) * 71
    const z = 19 - random() * 80
    const y = x * 0.16 + (random() - 0.5) * 27
    const lane = random()
    const length = 0.23 + random() * 1.4
    for (let endpoint = 0; endpoint < 2; endpoint++) {
      const offset = (index * 2 + endpoint) * 3
      positions.set([x - endpoint * 0.045 * length, y, z], offset)
      signals.set([endpoint, lane, length], offset)
    }
  }
  const traceGeometry = new THREE.BufferGeometry()
  traceGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
  traceGeometry.setAttribute('aSignal', new THREE.BufferAttribute(signals, 3))
  const traces = new THREE.LineSegments(traceGeometry, new THREE.ShaderMaterial({
    vertexShader: traceVertex,
    fragmentShader: traceFragment,
    uniforms: { uTime: time, uAge: age, uMotion: motion },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
  }))
  traces.frustumCulled = false
  traces.renderOrder = 28
  scene.add(traces)

  function resize(quality: Quality) {
    const width = Math.max(1, canvas.clientWidth)
    const height = Math.max(1, canvas.clientHeight)
    const limit = quality === 'high' ? 2_073_600 : 810_000
    const scale = quality === 'high' ? Math.min(devicePixelRatio, 1.35) : 0.72
    aspect.value = camera.aspect = width / height
    detail.value = quality === 'high' ? 1 : 0.58
    traceGeometry.setDrawRange(0, (quality === 'high' ? traceCount : 440) * 2)
    renderer.setPixelRatio(Math.min(scale, Math.sqrt(limit / (width * height))))
    renderer.setSize(width, height, false)
  }

  function draw(seconds: number, reduced: boolean) {
    time.value = seconds
    age.value = seconds - EXPANSION_CUE
    pressure.value = smoothstep(3.76, 4.94, seconds) * (1 - smoothstep(0.012, 0.26, age.value))
    motion.value = reduced ? 0.24 : 1
    frameCamera(camera, seconds, age.value, reduced)
    signal.quaternion.copy(camera.quaternion)
    if (seconds < 3.76) {
      const spread = 1 + 0.25 * smoothstep(0.55, 2.46, seconds)
      signal.visible = true
      signal.position.set(-2.4, 0.05, -15.2)
      signal.scale.set(9 * spread, 6 * spread, 1)
    } else {
      signal.visible = pressure.value > 0.36
      signal.position.set(-0.05, -0.16, -16.9)
      signal.scale.set(7.8 + 5.1 * pressure.value, 2.6 - 0.9 * pressure.value, 1)
    }
    caustics[0].visible = age.value > 0.05 && age.value < 1.12
    caustics[1].visible = age.value > 0.67
    traces.visible = !reduced && ((seconds > 1.84 && seconds < 4.16) || (age.value > 0.025 && age.value < 1.58))
    renderer.render(scene, camera)
  }

  function info() {
    const gl = renderer.getContext()
    const debug = gl.getExtension('WEBGL_debug_renderer_info')
    return {
      gpu: gl.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER) as string,
      webgl: gl.getParameter(gl.VERSION) as string,
      width: canvas.width,
      height: canvas.height,
      ...renderer.info.render,
    }
  }

  function dispose() {
    quad.dispose()
    surface.dispose()
    traceGeometry.dispose()
    backdrop.material.dispose()
    signal.material.dispose()
    traces.material.dispose()
    for (const sheet of sheets) sheet.material.dispose()
    for (const caustic of caustics) caustic.material.dispose()
    renderer.dispose()
  }

  return { resize, draw, info, dispose }
}
