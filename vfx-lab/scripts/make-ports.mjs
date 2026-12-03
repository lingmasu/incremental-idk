/**
 * 从 vendor/danlex-particles 的原版 HTML 生成 ports/danlex 本地移植副本。
 * 只做以下附加改动（逐条记录于 ports/danlex/README.md）：
 *  1. importmap 指向本地 vendor/three（离线运行）
 *  2. 移除指向不存在 index.html 的 Gallery 返回链接
 *  3. 注入 ?w= 粒子规模引导与暂停标志（原版默认 256 不变；引力波页另设 __labNav 5 页导航）
 *  4. const WIDTH 读取引导值（aurora 除外：其 shader 硬编码 256 列）
 *  5. animate 内插入一行暂停检查
 *  6. 模块脚本末尾追加参数桥（只写原版已有滑杆/uniform；引力波另加恒等默认补丁，见 patchGravitationalWaves）
 *  7. shared-ui.js 的 prev/next 导航列表收缩为 window.__labNav || [本地 4 页]
 * 用法：node vfx-lab/scripts/make-ports.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const vendor = join(here, '..', 'vendor', 'danlex-particles')
const out = join(here, '..', 'ports', 'danlex')
mkdirSync(out, { recursive: true })

const GW_BRIDGE_EXTRA = `
      if (p.amp != null) posVar.material.uniforms.uAmp.value = p.amp;
      if (p.wavelength != null) posVar.material.uniforms.uWavelength.value = p.wavelength;
      if (p.waveSpeed != null) posVar.material.uniforms.uWaveSpeed.value = p.waveSpeed;
      if (p.brightness != null) material.uniforms.uBrightness.value = p.brightness;
      if (p.autoRotate != null) orbitControls.autoRotate = !!p.autoRotate;
      if (p.camPolar != null || p.camDist != null) {
        const off = camera.position.clone().sub(orbitControls.target);
        const sph = new THREE.Spherical().setFromVector3(off);
        if (p.camPolar != null) sph.phi = THREE.MathUtils.degToRad(90 - p.camPolar);
        if (p.camDist != null) sph.radius = p.camDist;
        off.setFromSpherical(sph);
        camera.position.copy(orbitControls.target).add(off);
      }
      /* [VFX Lab] 只读诊断：供实验室验证 uniform/镜头写入，不参与渲染 */
      window.__labState = () => ({
        amp: posVar.material.uniforms.uAmp.value,
        wavelength: posVar.material.uniforms.uWavelength.value,
        waveSpeed: posVar.material.uniforms.uWaveSpeed.value,
        brightness: material.uniforms.uBrightness.value,
        autoRotate: orbitControls.autoRotate,
        camDist: camera.position.distanceTo(orbitControls.target),
        camElev: 90 - THREE.MathUtils.radToDeg(new THREE.Spherical().setFromVector3(camera.position.clone().sub(orbitControls.target)).phi),
      });
`

const DEMOS = [
  { file: 'starfield-warp.html', bloom: 0.5, scale: 1, width: true },
  { file: 'gravitational-lensing.html', bloom: 0.5, scale: 1, width: true },
  { file: 'supernova.html', bloom: 0.6, scale: 1.8, width: true },
  { file: 'aurora.html', bloom: 0.4, scale: 1, width: false },
  {
    file: 'gravitational-waves.html', bloom: 0.4, scale: 1, width: true,
    nav: "window.__labNav = ['aurora','gravitational-lensing','gravitational-waves','starfield-warp','supernova'];",
    patch: patchGravitationalWaves,
    bridgeExtra: GW_BRIDGE_EXTRA,
    defaultsExtra: ', amp: 1, wavelength: 1, waveSpeed: 1, brightness: 1, camPolar: 50.2, camDist: 15.6, autoRotate: true',
  },
]

/**
 * 引力波附加补丁（恒等默认 → 原版模式逐像素一致）：
 *  - 点阵密度泛化：seed 与 shader 的硬编码 256 改为 WIDTH / resolution.x。
 *    256 时与原版完全相同；其他密度下 24×24 空间范围与四极辐射场不变，仅采样密度变化。
 *  - 波幅/波长/传播速度/亮度：新增恒等默认 uniform 乘子，不改动原公式结构。
 */
function patchGravitationalWaves(src) {
  const reps = [
    ['const gx = (i % 256) / 256.0 * 24.0 - 12.0;',
      'const gx = (i % WIDTH) / WIDTH * 24.0 - 12.0; // [VFX Lab] 密度泛化（256 时与原版相同）'],
    ['const gz = Math.floor(i / 256) / 256.0 * 24.0 - 12.0;',
      'const gz = Math.floor(i / WIDTH) / WIDTH * 24.0 - 12.0; // [VFX Lab] 密度泛化'],
    ['float gridSize = 256.0;',
      'float gridSize = resolution.x; // [VFX Lab] 密度泛化（256 时与原版相同）'],
    ['uniform float uTime;\n\n      #define PI',
      'uniform float uTime;\n      uniform float uAmp; // [VFX Lab] 波幅乘子，默认 1\n      uniform float uWavelength; // [VFX Lab] 波长乘子，默认 1\n      uniform float uWaveSpeed; // [VFX Lab] 传播速度乘子，默认 1\n\n      #define PI'],
    ['float waveSpeed = 5.0;', 'float waveSpeed = 5.0 * uWaveSpeed;'],
    ['float amplitude = min(2.0 / (inspiral + 0.3), 3.0); // amplitude increases near merger',
      'float amplitude = min(2.0 / (inspiral + 0.3), 3.0) * uAmp; // amplitude increases near merger'],
    ['float wavelength = 1.0 / orbFreq; // wavelength decreases (chirp)',
      'float wavelength = (1.0 / orbFreq) * uWavelength; // wavelength decreases (chirp)'],
    ['uniform float uScale;\n      attribute vec2 aTexCoord;',
      'uniform float uScale;\n      uniform float uBrightness; // [VFX Lab] 亮度乘子，默认 1\n      attribute vec2 aTexCoord;'],
    ['vColor = hsl2rgb(hue, saturation, lightness);',
      'vColor = hsl2rgb(hue, saturation, lightness) * uBrightness;'],
    ['posVar.material.uniforms.uMouseActive = { value: 0.0 };',
      'posVar.material.uniforms.uMouseActive = { value: 0.0 };\n    posVar.material.uniforms.uAmp = { value: 1.0 };\n    posVar.material.uniforms.uWavelength = { value: 1.0 };\n    posVar.material.uniforms.uWaveSpeed = { value: 1.0 };'],
    ['uScale: { value: 1.0 },', 'uScale: { value: 1.0 },\n        uBrightness: { value: 1.0 },'],
  ]
  for (const [from, to] of reps) {
    if (!src.includes(from)) throw new Error(`gw patch target missing: ${from.slice(0, 60)}`)
    src = src.replace(from, to)
  }
  return src
}

const BOOTSTRAP = (nav) => `  <script>
    /* [VFX Lab 附加] 本地移植引导：?w= 粒子规模（64/128/192/256）与暂停标志。默认值与原版一致。 */
    (function () {
      var w = parseInt(new URLSearchParams(location.search).get('w'), 10);
      window.__labWidth = [64, 128, 192, 256, 320, 384].indexOf(w) >= 0 ? w : 256;
      window.__labPaused = false;
      ${nav || ''}
    })();
  </script>
`

function bridge(bloom, scale, extra = '', defaultsExtra = '') {
  return `
    /* ===== [VFX Lab 附加] 参数桥：仅写入原版已有的滑杆与 uniform，不改动渲染逻辑 ===== */
    const LAB_DEFAULTS = { speed: 1, bloom: ${bloom}, size: 1, hue: 0, scale: ${scale}, renderScale: 1${defaultsExtra} };
    function labApply(p) {
      if (p.speed != null) speedSlider.value = String(p.speed);
      if (p.bloom != null) bloomSlider.value = String(p.bloom);
      if (p.size != null) sizeSlider.value = String(p.size);
      if (p.hue != null) hueSlider.value = String(p.hue);
      if (p.scale != null) material.uniforms.uScale.value = p.scale;
      if (p.renderScale != null) {
        renderer.setPixelRatio(p.renderScale);
        composer.setPixelRatio(p.renderScale);
        renderer.setSize(innerWidth, innerHeight);
        composer.setSize(innerWidth, innerHeight);
      }
${extra}    }
    window.addEventListener('message', (e) => {
      const d = e.data;
      if (!d || d.source !== 'vfx-lab') return;
      if (d.type === 'set') labApply(d.params || {});
      else if (d.type === 'pause') window.__labPaused = !!d.value;
    });
    window.__labBridge = { apply: labApply, defaults: LAB_DEFAULTS };
    parent.postMessage({ source: 'vfx-lab-port', type: 'ready' }, location.origin);
`
}

for (const d of DEMOS) {
  let src = readFileSync(join(vendor, d.file), 'utf8')
  const before = src
  if (d.patch) src = d.patch(src)

  src = src.replace(
    '"three": "https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.module.js"',
    '"three": "../../vendor/three/build/three.module.js"',
  ).replace(
    '"three/addons/": "https://cdn.jsdelivr.net/npm/three@0.160.0/examples/jsm/"',
    '"three/addons/": "../../vendor/three/examples/jsm/"',
  )
  src = src.replace(/ *<div id="back"><a href="index\.html">Gallery<\/a><\/div>\n/, '')
  src = src.replace('  <script type="importmap">', BOOTSTRAP(d.nav) + '  <script type="importmap">')
  if (d.width) {
    src = src.replace('const WIDTH = 256;', 'const WIDTH = window.__labWidth || 256; // [VFX Lab 附加] 原版默认 256')
  }
  src = src.replace(
    'requestAnimationFrame(animate);',
    'requestAnimationFrame(animate);\n      if (window.__labPaused) return; // [VFX Lab 附加] 实验室暂停',
  )
  src = src.replace(
    '  </script>\n<script src="shared-ui.js"></script>',
    bridge(d.bloom, d.scale, d.bridgeExtra ?? '', d.defaultsExtra ?? '') + '  </script>\n<script src="shared-ui.js"></script>',
  )

  if (src === before) throw new Error(`no changes applied to ${d.file}`)
  for (const marker of ['../../vendor/three/build/three.module.js', '__labBridge', '__labPaused']) {
    if (!src.includes(marker)) throw new Error(`missing marker ${marker} in ${d.file}`)
  }
  writeFileSync(join(out, d.file), src)
  console.log(`ported ${d.file}`)
}

// shared-ui.js：仅收缩导航列表，其余原样
let ui = readFileSync(join(vendor, 'shared-ui.js'), 'utf8')
const navStart = ui.indexOf('const allAnims = [')
const navEnd = ui.indexOf('];', navStart)
if (navStart < 0 || navEnd < 0) throw new Error('allAnims array not found')
ui = ui.slice(0, navStart) +
  "const allAnims = window.__labNav || ['aurora','gravitational-lensing','starfield-warp','supernova']; // [VFX Lab 附加] 仅保留本地已移植页面（引力波页通过 __labNav 扩展）" +
  ui.slice(navEnd + 2)
writeFileSync(join(out, 'shared-ui.js'), ui)

for (const f of ['favicon.svg', 'LICENSE']) {
  copyFileSync(join(vendor, f), join(out, f))
}
copyFileSync(join(vendor, 'README.md'), join(out, 'README.original.md'))
console.log('done →', out)