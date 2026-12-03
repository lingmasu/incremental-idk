# danlex/particles 本地移植副本

- 原作者：Alexandru DAN（https://github.com/danlex/particles ，https://particles.alexandrudan.com）
- 许可证：MIT（见本目录 `LICENSE`，与上游一致；仓库说明见 `README.original.md`）
- 上游原样存档：`../../vendor/danlex-particles/`（本目录由其生成，vendor 保持零改动）
- 生成脚本：`../../scripts/make-ports.mjs`（`node vfx-lab/scripts/make-ports.mjs` 可复现）

## 相对原版的附加改动（全部为最小附加，渲染逻辑零改动）

1. **importmap 本地化**：`three` 与 `three/addons/` 由 cdn.jsdelivr.net 改指 `../../vendor/three/`（three r160 官方构建与 addons，MIT，见 `../../vendor/three/LICENSE`）。页面不再依赖任何在线服务。
2. **移除 Gallery 返回链接**（`#back`）：上游 `index.html` 不在移植范围内，避免死链。
3. **注入引导脚本**：读取 `?w=`（64/128/192/256/320/384）设置 `window.__labWidth`，并初始化 `window.__labPaused=false`。缺省 256 与原版一致。引力波页额外设置 `window.__labNav`（5 页导航）。
4. **`const WIDTH` 读取引导值**：starfield-warp / gravitational-lensing / supernova / gravitational-waves。`aurora.html` 保持 `WIDTH = 256` 不变——其位置 shader 按 256 列硬编码布局，改宽度会破坏幕帘结构。
5. **暂停检查一行**：`animate` 内 `requestAnimationFrame(animate);` 之后插入 `if (window.__labPaused) return;`，供实验室暂停按钮使用。
6. **参数桥（模块脚本末尾追加）**：监听实验室 `postMessage`，只写入原版已有的滑杆（speed/bloom/size/hueShift）与 uniform（`uScale`）、`renderer/composer.setPixelRatio`（渲染倍率）。不新增任何渲染路径。加载完成后向父页面发送 `ready`。
7. **shared-ui.js 导航列表收缩**：`allAnims` 由上游约 90 项收缩为 `window.__labNav || [本地 4 页]`——07–10 行为不变，引力波页通过引导脚本扩展为 5 页；其余（晕影、背景渐变、Info/Code/Embed/Video/Audio 面板）原样保留。

## 引力波（gravitational-waves.html）专属附加改动

全部为**恒等默认**补丁：默认参数下与原版逐字/逐像素一致。

1. **点阵密度泛化（2 处）**：
   - seed：`(i % 256) / 256.0` → `(i % WIDTH) / WIDTH`（gx、gz 各一处）；
   - 位置 shader：`float gridSize = 256.0;` → `float gridSize = resolution.x;`。
   - 分析结论：原版把 256 同时用作纹理宽度与网格列数，直接改 `WIDTH` 会使点阵折叠错位。泛化后任意密度下 24×24 空间范围、四极辐射场 `cos(2θ)`、啁啾/铃宕公式全部不变，仅采样密度变化；256 时与原版完全相同。**未做任何降载或公式简化。**
2. **波动 uniform 乘子（3 个，默认 1）**：`uAmp` 乘 amplitude、`uWavelength` 乘 wavelength、`uWaveSpeed` 乘 waveSpeed。原公式结构不变。
3. **亮度 uniform（默认 1）**：顶点色 `vColor = hsl2rgb(...) * uBrightness`。
4. **桥扩展**：额外写入上述 uniform、`orbitControls.autoRotate`，以及经 `THREE.Spherical` 球坐标写入镜头俯仰角（camPolar，默认 50.2° 对应原版相机 (0,12,10)）与距离（camDist，默认 15.6 ≈ 原版 √244）。

## 原版保留内容

- GPGPU 位置/速度场、温度色变、爱因斯坦环增亮、幕帘波动等全部 shader 原文。
- UnrealBloom 参数、加色混合、点精灵高斯核、鼠标吸引/排斥、OrbitControls 阻尼与自转。
- 页面内置控制条、FPS 计数、粒子计数、shared-ui 的晕影与背景。

## 已知限制

- shared-ui 的「Use Microphone」需要 iframe `allow="microphone"`（实验室已授予）；浏览器仍可能要求用户手势授权。
- shared-ui 的 Embed 面板生成的链接指向上游网站（署名用途），不影响本地运行。
- 粒子规模切换通过 iframe 重载实现（GPGPU 纹理尺寸不可热变更）。