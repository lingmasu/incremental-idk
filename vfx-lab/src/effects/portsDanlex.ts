import { makePortModule } from './portFrame'
import { bool, num } from '../core/types'

/**
 * danlex/particles（MIT, Copyright Alexandru DAN）演示的本地移植。
 * 原始源码与许可证：vfx-lab/vendor/danlex-particles/
 * 移植副本与附加改动记录：vfx-lab/ports/danlex/README.md
 */
export const vfx07StarfieldWarp = makePortModule({
  id: 'vfx-07-starfield-warp',
  index: '07',
  title: 'Starfield Warp · 移植',
  subtitle: 'danlex/particles MIT · 超空间星流 · GPGPU 65,536 粒子',
  tech: 'Three.js r160 · GPUComputationRenderer · UnrealBloom',
  hint: '原版：鼠标吸引星流、拖拽旋转、滚轮缩放，页面底部为原版控制条。可调参模式由右侧面板驱动。',
  page: 'ports/danlex/starfield-warp.html',
  bloomDefault: 0.5,
  scaleDefault: 1,
  supportsCount: true,
})

export const vfx08GravitationalLensing = makePortModule({
  id: 'vfx-08-gravitational-lensing',
  index: '08',
  title: 'Gravitational Lensing · 移植',
  subtitle: 'danlex/particles MIT · 引力透镜 · 爱因斯坦环增亮',
  tech: 'Three.js r160 · GPUComputationRenderer · UnrealBloom',
  hint: '原版：透镜缓慢游移，星光经过爱因斯坦环时增亮。鼠标可吸引星点，拖拽旋转视角。',
  page: 'ports/danlex/gravitational-lensing.html',
  bloomDefault: 0.5,
  scaleDefault: 1,
  supportsCount: true,
})

export const vfx09Supernova = makePortModule({
  id: 'vfx-09-supernova',
  index: '09',
  title: 'Supernova · 移植',
  subtitle: 'danlex/particles MIT · 超新星爆发 · 8 秒循环 · 温度色变',
  tech: 'Three.js r160 · GPUComputationRenderer · UnrealBloom',
  hint: '原版：压缩→爆发→冷却的 8 秒循环，粒子颜色随温度由蓝白转红橙。鼠标可扰动抛射物。',
  page: 'ports/danlex/supernova.html',
  bloomDefault: 0.6,
  scaleDefault: 1.8,
  supportsCount: true,
})

export const vfx10AuroraBorealis = makePortModule({
  id: 'vfx-10-aurora-borealis',
  index: '10',
  title: 'Aurora Borealis · 移植',
  subtitle: 'danlex/particles MIT · 粒子极光幕帘 · 四层波动',
  tech: 'Three.js r160 · GPUComputationRenderer · UnrealBloom',
  hint: '原版：四层极光幕帘，底部绿顶部紫，闪烁随高度渐变。粒子规模固定 65,536（shader 按 256 列布局）。',
  page: 'ports/danlex/aurora.html',
  bloomDefault: 0.4,
  scaleDefault: 1,
  supportsCount: false,
})

/**
 * 模块 12：引力波。点阵密度已泛化（seed→WIDTH，gridSize→resolution.x），
 * 256² 时与原版逐字一致；其他密度仅改变采样密度，24×24 空间范围与四极辐射场不变。
 * 波幅/波长/传播速度/亮度为恒等默认 uniform 乘子；镜头经 OrbitControls 球坐标写入。
 */
export const vfx12GravitationalWaves = makePortModule({
  id: 'vfx-12-gravitational-waves',
  index: '12',
  title: 'Gravitational Waves · 移植',
  subtitle: 'danlex/particles MIT · 双星并合时空涟漪 · 四极辐射啁啾',
  tech: 'Three.js r160 · GPUComputationRenderer · UnrealBloom',
  hint: '原版：双星旋近→并合→铃宕的 10 秒循环，时空织物随四极波形拉伸压缩。鼠标可吸引织物，拖拽旋转、滚轮缩放。',
  page: 'ports/danlex/gravitational-waves.html',
  bloomDefault: 0.4,
  scaleDefault: 1,
  supportsCount: true,
  countOptions: [
    { value: '256', label: '65,536（原版 256²）' },
    { value: '384', label: '147,456（384² · 加密）' },
    { value: '320', label: '102,400（320² · 加密）' },
    { value: '192', label: '36,864（192² · 省显存）' },
    { value: '128', label: '16,384（128² · 低配）' },
  ],
  tunedParams: [
    { key: 'amp', label: '波动幅度', group: '波动', kind: 'range', min: 0, max: 3, step: 0.05, default: 1, tunedOnly: true },
    { key: 'wavelength', label: '波长', group: '波动', kind: 'range', min: 0.2, max: 4, step: 0.05, default: 1, tunedOnly: true },
    { key: 'waveSpeed', label: '传播速度', group: '波动', kind: 'range', min: 0.2, max: 4, step: 0.05, default: 1, tunedOnly: true },
    { key: 'speed', label: '演化速度', group: '波动', kind: 'range', min: 0.1, max: 5, step: 0.1, default: 1, tunedOnly: true },
    { key: 'brightness', label: '亮度', group: '表现', kind: 'range', min: 0.2, max: 3, step: 0.05, default: 1, tunedOnly: true },
    { key: 'bloom', label: '辉光强度', group: '表现', kind: 'range', min: 0, max: 3, step: 0.1, default: 0.4, tunedOnly: true },
    { key: 'size', label: '粒子大小', group: '表现', kind: 'range', min: 0.5, max: 4, step: 0.1, default: 1, tunedOnly: true },
    { key: 'hue', label: '色相偏移', group: '表现', kind: 'range', min: 0, max: 1, step: 0.01, default: 0, tunedOnly: true },
    { key: 'scale', label: '空间缩放', group: '表现', kind: 'range', min: 0.4, max: 3, step: 0.05, default: 1, tunedOnly: true },
    { key: 'camPolar', label: '镜头俯仰角', group: '镜头', kind: 'range', min: 5, max: 85, step: 0.1, default: 50.2, unit: '°', tunedOnly: true },
    { key: 'camDist', label: '镜头距离', group: '镜头', kind: 'range', min: 6, max: 40, step: 0.1, default: 15.6, tunedOnly: true },
    { key: 'autoRotate', label: '自动环绕', group: '镜头', kind: 'toggle', default: true, tunedOnly: true },
    { key: 'renderScale', label: '渲染倍率', group: '性能', kind: 'range', min: 0.5, max: 2, step: 0.25, default: 1, tunedOnly: true },
  ],
  mapPayload: (p) => ({
    amp: num(p, 'amp'),
    wavelength: num(p, 'wavelength'),
    waveSpeed: num(p, 'waveSpeed'),
    speed: num(p, 'speed'),
    brightness: num(p, 'brightness'),
    bloom: num(p, 'bloom'),
    size: num(p, 'size'),
    hue: num(p, 'hue'),
    scale: num(p, 'scale'),
    camPolar: num(p, 'camPolar'),
    camDist: num(p, 'camDist'),
    autoRotate: bool(p, 'autoRotate'),
    renderScale: num(p, 'renderScale'),
  }),
})