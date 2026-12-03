# VFX Lab 开源特效移植记录与许可证台账

本轮目标：优先移植成熟 MIT 开源特效，保留原版实际视觉，原版与可调参双模式对比，完全本地运行。
正式游戏（`src/`、根 `vite.config.ts`、`package.json`、部署配置）零改动；无 Git 提交/推送/部署。

## 1. 来源与许可证

| 来源 | 许可证 | 版权 | 获取内容 | 用途 |
| --- | --- | --- | --- | --- |
| [danlex/particles](https://github.com/danlex/particles)（particles.alexandrudan.com） | MIT | Alexandru DAN | 5 个演示 HTML（含 gravitational-waves.html）、shared-ui.js、favicon、LICENSE、README → `vendor/danlex-particles/`（原样存档） | 模块 07–10、12 |
| [three.js r160](https://github.com/mrdoob/three.js)（npm 官方 tarball） | MIT | three.js authors | `build/three.module.js` + 5 个 addons 及其传递依赖（共 11 个 JS）+ LICENSE → `vendor/three/` | 07–10、12 的本地运行时依赖 |
| [Pr0pHeT0/echoes-shader-atlas](https://github.com/Pr0pHeT0/echoes-shader-atlas)（shader.echoes.art） | MIT（LICENSE + THIRD_PARTY_NOTICES.md，站点 footer 一致） | Echoes Shader Atlas contributors | 仓库源码 → `vendor/echoes-shader-atlas/`；实际引入 `lib/shaders/aurora/aurora-field.frag.glsl`、`lib/shaders/shared/fullscreen.vert.glsl`（参考）、`runtime-utils.ts` 的合成音频公式 | 模块 11 |
| [itsmeterada/sparks](https://github.com/itsmeterada/sparks) | **无许可证** | — | 仅观察，未复制任何源码 | 不移植（按任务要求） |

许可证副本随构建分发：`dist/vendor/danlex-particles/LICENSE`、`dist/vendor/echoes-shader-atlas/LICENSE` 与 `THIRD_PARTY_NOTICES.md`、`dist/vendor/three/LICENSE`、`dist/ports/danlex/LICENSE`。

## 2. 移植模块对照

| 模块 | 原版 | 移植方式 | 原版保真点 |
| --- | --- | --- | --- |
| 07 Starfield Warp | danlex `starfield-warp.html` | iframe 加载本地移植副本，渲染逻辑零改动 | GPGPU 65,536 粒子、速度→亮度色变、鼠标吸引、OrbitControls、UnrealBloom 0.5 |
| 08 Gravitational Lensing | danlex `gravitational-lensing.html` | 同上 | 爱因斯坦环增亮、透镜游移、星点右→左漂移 |
| 09 Supernova | danlex `supernova.html` | 同上 | 8 秒压缩→爆发→冷却循环、温度分段色（蓝白→黄→红橙）、冲击波涟漪 |
| 10 Aurora Borealis | danlex `aurora.html` | 同上 | 四层幕帘、底绿顶紫、shimmer 闪烁 |
| 11 Aurora Field | echoes `aurora-field` | 归档 GLSL 片元 shader 原文直移进实验室 WebGL1 管线 | 五 octave FBM、三指数光带、晕影、官方三预设、合成音频包络公式逐式一致 |
| 12 Gravitational Waves | danlex `gravitational-waves.html` | iframe 加载本地移植副本（沿用 07–10 机制），恒等默认补丁 | 256² 时空织物点阵、双星旋近 10 秒循环、四极辐射 `cos(2θ)`、啁啾/铃宕、应变→色相映射、鼠标吸引、OrbitControls 自转、UnrealBloom 0.4 |

> 模块 13（3D Composition · 统一空间）为自研统一 Three.js 场景，**复用模块 12 的 danlex MIT 点阵 GLSL 数学**（四极辐射 / 啁啾 / 铃宕 / 密度泛化）与自研 VFX-05 的 `energyField` 公式，非 iframe 移植；许可证沿用本台账 danlex MIT 条目，无新增第三方来源。架构 / 性能 / 限制见 [COMPOSITION.md](./COMPOSITION.md)。

> 模块 14（Spacetime Fabric · 时空织物）同样为**自研统一 Three.js 场景**，**复用模块 12 的 danlex MIT 点阵 GLSL 数学**（四极辐射 / 啁啾 / 铃宕 / 密度泛化，仅把固定 24×24 世界范围泛化为 `uExtent` 可变范围），能量池与光迹为自研。许可证沿用 danlex MIT 与 three.js r160 MIT 条目，**无新增第三方来源**。该模块同时修复了模块 13 的演出时钟缺陷（播放速度随渲染帧率变化 → 分离式时钟）。架构 / 时钟 / 确定性 / 性能见 [SPACETIME.md](./SPACETIME.md)。

> 模块 15（Volumetric Spacetime · 三维体积时空）为**自研统一 Three.js 场景**，采用「归一化基座坐标 + 顶点着色器波场」架构（无 GPGPU pass）：A 平面 / B 三维体积 / C 包围式经纬球壳三结构共享同一波场函数与 uniform。**复用模块 14 的分离式演出时钟设计**（`src/core/showClock.ts` 共享）与模块 12 的四极辐射 `cos(2θ)` 思想，并为自研顶点实现。许可证沿用 danlex MIT 与 three.js r160 MIT 条目，**无新增第三方来源**。架构 / 三结构 / 时钟 / 确定性 / 性能见 [VOLUMETRIC.md](./VOLUMETRIC.md)。

### 11 的技术说明
- 上游运行时为 Three.js TSL（WebGPU/WebGL2 node material）。为遵守「不引入在线服务、轻量本地」原则，移植采用上游归档的**生产 GLSL**（`aurora-field.frag.glsl`，即原 inline shader 的分离存档），视觉与原版一致。
- 顶点阶段：原版为相机挂载全屏平面（`fullscreen.vert.glsl` 使用 Three 内建矩阵）；移植用等价裁剪空间四边形，UV 映射相同（`vUv = aPos*0.5+0.5`）。
- 附加改动仅两处：`precision highp float;`（原由 Three 前缀提供）；`uLabBrightness/uLabHue` 后处理（默认恒等 → 原版模式逐像素一致）。
- 合成音频：`syntheticAudio` 的 bass/mid/treble/level 公式与 `lib/effects/runtime-utils.ts` 完全一致；`voice-lit` 预设的顶部渐隐（gameplayTopFade） likewise 保留。

### 12 的技术说明（点阵密度安全性分析）
- 原版把 256 同时硬编码为 GPGPU 纹理宽度与 shader 网格列数（seed 的 `i % 256`、位置 shader 的 `gridSize = 256.0`）。**直接改 `WIDTH` 会折叠破坏点阵**。
- 移植仅泛化这两处为 `WIDTH` / `resolution.x`：256 时与原版逐字相同；其他密度下 24×24 空间范围、四极辐射场、啁啾/铃宕公式全部不变，仅采样密度变化。未强行降载、未简化任何公式。
- 波幅/波长/传播速度为 shader 内局部常量 → 新增恒等默认 uniform 乘子（`uAmp/uWavelength/uWaveSpeed`，默认 1）；亮度为顶点色乘子（`uBrightness`，默认 1）。与模块 11 同手法，原版模式逐像素一致。
- 镜头俯仰角/距离经 `THREE.Spherical` 球坐标写入 OrbitControls（保留方位角与阻尼自转）；默认 50.2° / 15.6 对应原版相机 (0,12,10)。
- 密度档位：128² / 192² / 256²（原版）/ 320² / 384²，切换重载 iframe。

## 3. 附加改动清单（danlex 副本）

详见 `ports/danlex/README.md`。摘要：importmap 本地化；移除 Gallery 死链；`?w=` 粒子规模引导；`WIDTH` 读取引导值（aurora 除外）；animate 内一行暂停检查；末尾参数桥（只写原版滑杆/uniform/pixelRatio）；shared-ui 导航列表收缩为 `window.__labNav || [本地 4 页]`。引力波另有恒等默认补丁（密度泛化 + 四个 uniform 乘子 + 镜头球坐标桥）。
复现：`node vfx-lab/scripts/make-ports.mjs`（vendor 原样 → ports 副本）。

## 4. 双模式与参数

- **原版模式**：iframe/ shader 以原版默认运行；danlex 页面保留内置控制条与 shared-ui 面板；实验室面板仅显示「模式/粒子规模」（11 显示「模式/官方预设」）。
- **可调参模式**：实验室面板实时驱动——速度、辉光、粒子大小、色相、空间缩放、渲染倍率（07–10）；时间速度、亮度、色相、垂直偏移、音频增益、渲染倍率（11）；波动幅度、波长、传播速度、演化速度、亮度、辉光、粒子大小、色相、空间缩放、镜头俯仰角/距离/自动环绕、渲染倍率（12）。推送只写原版已有接口或恒等默认乘子，不新增渲染路径。
- 预设 JSON 导入/导出/本地预设库对移植模块同样生效（含模式与粒子规模）。

## 5. 4GB 显存性能设置

- 粒子规模（07–09）：65,536（原版）/ 36,864 / 16,384 三档，切换即重载 GPGPU 纹理。
- 粒子规模（12）：16,384 / 36,864 / 65,536（原版）/ 102,400 / 147,456 五档（密度泛化后加密不破坏点阵结构）。
- 渲染倍率 0.5–2（默认 1）：作用于 `renderer/composer.setPixelRatio`（07–10、12）或绘制缓冲（11）；原版 UnrealBloom 本身半分辨率。
- 10 的粒子数固定 65,536（shader 按 256 列布局），降载请用渲染倍率。
- 实测（本机）：07–10 均 165 FPS（775×406 舞台），11 同为 165 FPS；低档位未做压力测试（按任务要求不做大量重复压测）。

## 6. 验证记录

- `tsc -p vfx-lab/tsconfig.json --noEmit` 通过；`vite build --config vfx-lab/vite.config.ts` 通过（JS 66.25 kB / gzip 23.45 kB）。
- 生产预览（5181）离线 serving：`/ports/*`、`/vendor/three/*`、许可证均 200，页面零 CDN 引用。
- 浏览器实测（07–11 轮）：07 原版桥接 ready、可调参推送（speed 3.5/bloom 1.8/hue 0.5 到达原版滑杆）、暂停冻结 FPS 计数、继续恢复、`?w=128` 重载后 16,384 粒子且调参值重放；08/09/10/11 截图视觉与原版一致；11 色相 0.45+亮度 1.8 生效；桌面 1440×900 三栏布局正常；移植模块预设保存→切换→加载→删除全链路通过；控制台 error/warn 为 0。
- 浏览器实测（12 轮，本机）：
  - 原版模式：65,536 粒子、165 FPS、内置控制条与 5 页 prev/next 导航保留；uniform 全部恒等（amp/wavelength/waveSpeed/brightness=1），相机精确回到原版 (0,12,10)（仰角 50.194°、距离 15.6205）。
  - 可调参推送经只读诊断接口逐项读回：amp 2.2 / wavelength 2.5 / waveSpeed 0.5 / brightness 2 / camElev 20° / camDist 25 / autoRotate false / speed 滑杆 2，全部到达 shader 与 OrbitControls。
  - 暂停标志冻结、继续恢复、重播后调参值完整重放。
  - 密度 128²（16,384）/ 384²（147,456）/ 256² 切换均重载成功、调参值重放；截图确认两档极端密度下 24×24 点阵与四极干涉环结构完整，384² 仍 165 FPS。
  - 预设保存→恢复默认→加载（amp 1.8/brightness 1.6/camPolar 65° 读回一致）→两步删除，localStorage 清理为空。
  - 鼠标 mousemove/mouseleave 冒烟无错误；桌面 1440×900 三栏（224/838/330px）与移动 576px 纵排布局截图正常；全程控制台 error/warn 为 0。
  - 07 抽查未受影响（4 页导航回退、桥接正常）。
- 本轮修复实验室 shell 既有缺陷：「恢复默认值」后未重绘预设列表（`main.ts` 重置处理器补 `renderPresetList()`）。

- 浏览器实测（14 轮，本机）：默认视角点阵向黑暗无限延展（边缘消隐 + 纵深雾 + 渐变天幕 + 星场），非有限地毯；贴面能量池（默认关、非球体）+ 动作触发冷色光迹（`trail` 1→0 自动淡出）；镜头动作 贴近/进入/俯视/光梭 截图正常。**分离式时钟**：`probeClock` 30/60/120/165 FPS 演出时间均 2.0s、固定步数均 120，真实硬件比值 1.000；时间码确定性指纹 T=5/9/5 复现一致。密度 320/384/256 切换 geometries 恒 5、textures 恒 15 无泄漏；12→13→14 往返正常，error = 0；预设保存→改参→加载→两步删除通过。详见 [SPACETIME.md](./SPACETIME.md)。

- 浏览器实测（15 轮，本机）：三结构截图验收（A 平面涟漪 / B 体积内视点云 / C 同心经纬球壳织物）；`probeClock` 30/60/120/165 FPS 均 120 步 / 2.000s；时间码 T=5 + 种子 7 时 A/B/C `uTime` 均读回 5；暂停冻结 / 继续 / 重播归零；能量波前与常驻光迹默认关、开启无报错；预设保存（extent 30/hue 0.4）→ 恢复默认（46/0）→ 加载还原 → 两步删除、localStorage 清空；3 结构 × 3 档切换 27 次 `info()` 恒为 geometries 4 / textures 12 / programs 12 无泄漏；重载后模块 14 正常渲染、模块 15 默认 B 体积 74,088 点，全程 error/warn = 0；tsc 通过、build 627.34 kB / gzip 164.59 kB。详见 [VOLUMETRIC.md](./VOLUMETRIC.md)。

## 7. 已知限制

- shared-ui 麦克风功能需用户手势授权；Embed 面板链接指向上游网站（署名用途）。
- 粒子规模切换为重载式（GPGPU 纹理尺寸不可热变更）。
- echoes 的 TSL/WebGPU 运行时未移植（仅归档 GLSL）；其余 echoes 特效（voice-wave、materialization 等）本轮未移植。
- sparks 无许可证，未移植。