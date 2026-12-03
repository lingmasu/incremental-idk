import fragRaw from '../../vendor/echoes-shader-atlas/lib/shaders/aurora/aurora-field.frag.glsl?raw'
import { Program, QUAD_VS, makeQuad, tryGetGL, drawGLFallback } from '../core/gl'
import { clamp } from '../core/math'
import type { Params, VfxModule } from '../core/types'
import { num, str } from '../core/types'

/**
 * Aurora Field —— shader.echoes.art（Pr0pHeT0/echoes-shader-atlas, MIT）移植。
 * 片元 shader 原样引入 vendor 中的归档 GLSL；仅附加：
 *  - precision 声明（原由 Three.js 前缀提供）
 *  - uLabBrightness / uLabHue 后处理（默认恒等，原版模式逐像素一致）
 * 顶点阶段用等价的裁剪空间全屏四边形（原版为相机挂载平面，UV 映射相同）。
 * 合成音频公式与官方 runtime-utils.ts 的 syntheticAudio 完全一致。
 */
const LAB_HEADER = `
precision highp float;
uniform float uLabBrightness;
uniform float uLabHue;
vec3 labHueShift(vec3 c, float a) {
  const vec3 k = vec3(0.57735026919);
  float ca = cos(a * 6.28318530718);
  return c * ca + cross(k, c) * sin(a * 6.28318530718) + k * dot(k, c) * (1.0 - ca);
}
`
const FRAG = LAB_HEADER + fragRaw.replace(
  'gl_FragColor = vec4(color, 1.0);',
  'gl_FragColor = vec4(labHueShift(color, uLabHue) * uLabBrightness, 1.0);',
)

const PRESETS: Record<string, { offset: number; mix: number; gain: number }> = {
  'quiet-drift': { offset: 0, mix: 0, gain: 0.7 },
  'voice-lit': { offset: 0.02, mix: 1, gain: 1 },
  'midnight': { offset: 0.16, mix: 0, gain: 0.18 },
}

/** 官方 syntheticAudio 的逐式移植（无外部音频输入时的合成包络） */
function syntheticAudio(t: number) {
  const bass = 0.24 + Math.sin(t * 1.31) * 0.13 + Math.sin(t * 0.37) * 0.06
  const mid = 0.28 + Math.sin(t * 2.17 + 1.2) * 0.11
  const treble = 0.22 + Math.sin(t * 4.73 + 2.4) * 0.09
  const level = bass * 0.46 + mid * 0.34 + treble * 0.2
  return { level, mid, treble }
}

export const vfx11AuroraField: VfxModule = {
  id: 'vfx-11-aurora-field',
  index: '11',
  title: 'Aurora Field · 移植',
  subtitle: 'shader.echoes.art MIT · 五 octave FBM 极光光场 · 全屏 GLSL',
  tech: 'WebGL1 · 原版 GLSL 直移 · 合成音频驱动',
  hint: '原版模式使用官方三预设，片元 shader 与原版逐像素一致；可调参模式开放速度、亮度、色相、垂直偏移与音频增益。',
  params: [
    {
      key: 'variant', label: '模式', group: '移植', kind: 'select', default: 'original',
      options: [
        { value: 'original', label: '原版（官方预设）' },
        { value: 'tuned', label: '可调参（实验室面板驱动）' },
      ],
    },
    {
      key: 'preset', label: '官方预设', group: '移植', kind: 'select', default: 'quiet-drift',
      options: [
        { value: 'quiet-drift', label: 'Quiet drift · 静默漂移' },
        { value: 'voice-lit', label: 'Voice lit · 声光联动' },
        { value: 'midnight', label: 'Midnight · 午夜暗场' },
      ],
    },
    { key: 'speed', label: '时间速度', group: '调参', kind: 'range', min: 0, max: 3, step: 0.05, default: 1, tunedOnly: true },
    { key: 'brightness', label: '亮度', group: '调参', kind: 'range', min: 0.2, max: 2.5, step: 0.05, default: 1, tunedOnly: true },
    { key: 'hue', label: '色相偏移', group: '调参', kind: 'range', min: 0, max: 1, step: 0.01, default: 0, tunedOnly: true },
    { key: 'offset', label: '垂直偏移', group: '调参', kind: 'range', min: -0.3, max: 0.3, step: 0.01, default: 0, tunedOnly: true },
    { key: 'gain', label: '音频增益', group: '调参', kind: 'range', min: 0, max: 1.5, step: 0.05, default: 0.7, tunedOnly: true },
    { key: 'renderScale', label: '渲染倍率', group: '性能', kind: 'range', min: 0.5, max: 2, step: 0.25, default: 1, tunedOnly: true },
  ],
  create(canvas, p: Params) {
    const gl = tryGetGL(canvas)
    if (!gl) {
      drawGLFallback(canvas, '当前环境不支持 WebGL，无法运行 Aurora Field 移植')
      return { resize() {}, frame() {}, replay() {}, dispose() {} }
    }
    const program = new Program(gl, QUAD_VS, FRAG)
    const quad = makeQuad(gl)
    let w = 640
    let h = 360
    let timeAcc = 0

    function applySize(dpr: number) {
      const tuned = str(p, 'variant') === 'tuned'
      const scale = tuned ? num(p, 'renderScale') : 1
      const eff = clamp(dpr * scale, 0.5, 2)
      canvas.width = Math.max(2, Math.round(w * eff))
      canvas.height = Math.max(2, Math.round(h * eff))
      gl!.viewport(0, 0, canvas.width, canvas.height)
    }

    return {
      resize(nw, nh, dpr) {
        w = nw
        h = nh
        applySize(dpr)
      },
      frame(_t, dt) {
        const tuned = str(p, 'variant') === 'tuned'
        const preset = PRESETS[str(p, 'preset')] ?? PRESETS['quiet-drift']
        const speed = tuned ? num(p, 'speed') : 1
        timeAcc += dt * speed

        const offset = tuned ? num(p, 'offset') : preset.offset
        const gain = tuned ? num(p, 'gain') : preset.gain
        const audio = syntheticAudio(timeAcc)
        const strength = clamp((audio.level * 0.72 + audio.mid * 0.18 + audio.treble * 0.1) * gain, 0, 1)

        program.use()
          .f1('uTime', timeAcc)
          .f2('uResolution', w, h)
          .f1('uVerticalOffset', offset)
          .f1('uAudioStrength', strength)
          .f1('uGameplayMix', preset.mix)
          .f1('uLabBrightness', tuned ? num(p, 'brightness') : 1)
          .f1('uLabHue', tuned ? num(p, 'hue') : 0)
        quad.draw()
      },
      replay() {
        timeAcc = 0
      },
      setParams() {
        applySize(Math.min(window.devicePixelRatio || 1, 2))
      },
      dispose() {
        quad.dispose()
        program.dispose()
      },
    }
  },
}