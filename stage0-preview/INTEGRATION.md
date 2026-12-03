# 0A → 0B 演出 · 集成说明

状态：**2026-12-03 通过技术 Owner 美术验收，定为正式演出候选。停止进一步美术迭代。**
本文件用于下一阶段接入正式游戏前的资料整理，本轮不修改正式工程。

## 1. 候选版本与保留情况

| 版本 | 入口 | 时长 | 说明 |
| --- | --- | --- | --- |
| DS 精修版（正式候选） | `stage0-preview/index.html` + `src/main.ts` | 9.0s（另含 1.6s 收尾保持） | 本轮验收版本，两段递进高潮（穿越突破 → 空间释放） |
| Sol 终修版（对照候选） | `stage0-preview/sol/index.html` | 9.1s | 冷暖对照参考、含画质档位与减少动态模式，不参与 DS 集成 |

- DS 版此前美术迭代均在同一份 `src/main.ts` 内就地覆盖，工程中未单独留档；**当前文件即验收版本**。若需保留更早的 DS 中间稿，需从会话记录恢复，建议在集成动手前由技术侧先做快照。
- 演示录屏：`stage0-preview/recordings/ds-0a-0b-refined.webm`（1303×785，约 9.5s，VP9）。
- 整个 `stage0-preview/` 目录当前未被 Git 跟踪（`git status` 显示 `?? stage0-preview/`）；本轮未做任何 Git 操作。

## 2. 文件清单与职责

| 文件 | 职责 |
| --- | --- |
| `index.html` | 预览入口：`#stage` canvas + `#vignette` 暗角 + `#fade` 淡入淡出层 + `#phase` 相位文字 + `#bar` 预览控制条 + 全部内联 CSS |
| `src/main.ts` | 演出全部实现（单文件）：着色器、场景对象、关键帧表、每帧更新、预览控制、调试钩子 |
| `src/timeline.ts` | 关键帧采样器 `sampleNum` / `sampleVec3`，默认 `easeInOutCubic`，支持逐段指定缓动 |
| `src/types/three-vendor.d.ts` | vendor 版 three 与三个 addon 的通配类型声明（any 边界） |
| `vite.config.ts` | 独立构建配置：root 为本目录、`base: './'`、three 别名、双入口（`index.html` / `sol/index.html`） |
| `tsconfig.json` | 独立严格 TS 配置（`strict`、`noUnusedLocals`、`noEmit`） |
| `sol/*` | Sol 对照版（入口、场景、着色器、镜头曲线），只读参考 |
| `recordings/*` | 演示录屏，不参与构建 |
| `.review/*` | 调参与截图检查的临时产物（含本地回放脚本 `serve-rec.mjs`），非交付内容 |

## 3. 入口与运行

在仓库根目录：

```bash
# 开发预览（默认 5182，preview 5183）
node node_modules/vite/bin/vite.js --config stage0-preview/vite.config.ts

# 类型检查
node node_modules/typescript/bin/tsc -p stage0-preview/tsconfig.json

# 生产构建（输出 stage0-preview/dist，双入口：/ 与 /sol/）
node node_modules/vite/bin/vite.js build --config stage0-preview/vite.config.ts
```

- 若 5182 被旧进程占用（报 ETIMEDOUT / 锁冲突），可临时指定端口：`--port 5184 --strictPort --bypass-lock`。本轮验收即使用 5184。
- `base: './'` 保持相对路径，产物可直接放在任意子路径下；`dist` 已被根 `.gitignore` 忽略。

## 4. 依赖与许可

| 依赖 | 位置 | 许可 | 说明 |
| --- | --- | --- | --- |
| three r160（核心） | `vfx-lab/vendor/three/build/three.module.js` | MIT（`vfx-lab/vendor/three/LICENSE`） | 本地 vendor，无 CDN 依赖 |
| EffectComposer / RenderPass / UnrealBloomPass | `vfx-lab/vendor/three/examples/jsm/postprocessing/` | 随 three MIT | 经别名 `three/addons` 引入 |
| ShowClock | `vfx-lab/src/core/showClock.ts` | 仓库自有 | 帧率无关演出时钟 |
| math 工具 | `vfx-lab/src/core/math.ts` | 仓库自有 | `clamp / smoothstep / TAU / mulberry32 / easeInCubic / easeOutCubic` |
| 其余 | — | — | 无新增 npm 依赖；纹理由 Canvas 运行时生成（256px 径向渐变），无外部图片/字体资源 |

未新增任何第三方特效库；暖色前缘 + 冷青尾迹的用色参考了 Sol 版，但实现独立。

## 5. 运行时结构与调参入口

### 5.1 场景对象（`src/main.ts`）

| 对象 | 内容 | 备注 |
| --- | --- | --- |
| `grid` | `LineSegments`，`18³` 基座 = 16,524 条线段 | 顶点着色器做波场位移 + 波纹推挤 |
| `shellMain` / `shellEcho` | 膨胀球面边缘光（主波前 / 回声波前，缩放 = 波纹半径的 1× / 0.66×） | 透明度很低，仅提供波前亮边 |
| `glow` | 奇点辉光 Sprite | 0–4.6s 存在 |
| `lines` / `heads` | 首次穿越光迹，480 条 + 点精灵 | 3.5–6.2s 出现 |
| `burstLines` / `burstHeads` | 主高潮爆发，2,200 条（700 自由光迹 + 1,500 波前壳层光丝）+ 点精灵 | 5.42s 起，8.8s 归零 |
| `composer` | RenderPass + UnrealBloomPass | ACESFilmic，曝光 0.95 基础值 |

### 5.2 着色器 uniform（`LATTICE_VERT`）

| uniform | 含义 | 由关键帧驱动 |
| --- | --- | --- |
| `uTime` | 演出时间（原时间，不截断） | 是 |
| `uExtent` | 网格世界尺度 | `EXTENT` |
| `uAmp` / `uWavelength` / `uWaveSpeed` | 波场振幅 / 波长 / 角速度 | `AMP` / `WAVELEN` / `WAVESPEED` |
| `uDispScale` | 位移缩放 | `DISP` |
| `uBrightness` / `uHueShift` | 网格亮度 / 色相偏移 | `BRIGHT` / `HUE` |
| `uGain` | 全局可见度（淡入） | `GAIN` |
| `uFogStart` / `uFogEnd` | 距雾（以视深计） | 固定 8 / `FOG_END` |
| `uRingR` / `uRingW` | 扩散波纹半径 / 带宽 | `RING_R` / `RING_W` |
| `uRingGain` / `uRingWarm` | 波纹亮度 / 暖冷混合 | `RING_GAIN` / `RING_WARM` |
| `uRingDisp` | 波纹对顶点的径向推挤量 | `RING_DISP` |
| `uPhase0` | 波场相位种子 | 常量（`SEED = 7`） |

### 5.3 关键帧表（均在 `src/main.ts` 顶部，时间单位：秒）

| 表 | 时间跨度 | 作用 |
| --- | --- | --- |
| `POS` / `TGT` | 0–9 | 镜头位置 / 注视点（含 5.66s 后坐与 6.6s 快速拉远） |
| `FOV` | 0–9 | 两次弹开（4.2s 72°、5.8s 84°） |
| `ROLL` | 0–9 | 滚转（4.0s 与 5.95s 两次鞭甩） |
| `EXTENT` | 0–9 | 空间尺度 8 → 148 |
| `AMP` / `WAVELEN` / `WAVESPEED` / `DISP` | 0–9 | 波场形态，5.9s 前后第二次拉高 |
| `BRIGHT` / `HUE` | 0–9 | 网格亮度与色相，高潮段压低让位光场 |
| `GAIN` | 0–4.2 | 开场淡入 |
| `BLOOM` | 0–9 | 泛光强度（峰值 0.62 @ 5.95s） |
| `GLOW` | 0–4.6 | 奇点辉光 |
| `STREAK` / `STREAK_SPD` | 3.5–6.2 | 首次穿越光迹 |
| `RING_R` / `RING_W` / `RING_GAIN` / `RING_WARM` / `RING_DISP` | 5.42–9 | 主高潮波纹与推挤 |
| `BURST` | 5.45–8.8 | 主高潮光场爆发透明度 |
| `FOG_END` | 0–9 | 距雾收紧/放开，制造高潮明暗对比 |

### 5.4 固定常量

- 演出总长 `DURATION = 9`，循环收尾 `HOLD = 1.6`，随机种子 `SEED = 7`（全部粒子确定性可回放）。
- 震屏：3.62–4.55s 轻震（幅度 0.08）、5.52–6.18s 主震（幅度 0.55），均为平滑衰减包络，无持续震屏。
- 曝光脉冲：0.95 + 0.08（5.5–6.4s 包络）；Bloom 构造参数 `strength 0.6 / radius 0.55 / threshold 0.12`，强度逐帧按 `BLOOM` 覆盖。
- 渲染：`pixelRatio ≤ 2`；`ACESFilmicToneMapping`；背景 `#01020a`，相机远平面 400。

## 6. 播放语义与接口现状

- 时间由 `ShowClock` 推进（`advance(dt)`，dt 截断 0.1s），帧率无关；暂停、拖动、重播均可确定性回放（爆发位置每帧按时间重算）。
- 预览控制条：重播 / 播放暂停 / 循环 / 拖动 / 时间码 / 实时帧率。
- 调试钩子 `window.__stage0`：`time / duration / seek / play / pause / replay / uniforms / camera / info`。
- **当前不是可复用组件**：模块加载即自动建场景、绑 UI、启动 rAF。接入时建议在下一阶段封装为 `mount(canvas, opts) / start() / stop() / dispose()`，并增加 `onComplete` 回调；本轮按要求未做该重构。
- 注意：`loop = false` 时播到 9.0s 后画面定格在末帧并停止（`t` 停在 `DURATION + HOLD`），此时 `#fade` 不会淡出；游戏内转场需自行叠加淡出/切场。

## 7. 接入正式游戏的注意事项

1. **隔离方式**：以全屏覆盖层（`position: fixed`）或独立路由接入，保留 `#stage / #vignette / #fade / #phase` 四层；移除 `#bar` 控制条与 `#brand` 角标，移除 `window.__stage0`（或加 `?debug` 开关）。样式全部内联，迁入 Vue 组件时注意 `* { box-sizing }` 与 `html, body` 规则不要污染全局。
2. **Three 实例统一**：正式游戏若已使用 three，务必让别名指向**同一份** `three`，避免双实例（材质/纹理/渲染器不兼容）。当前依赖 r160；若游戏版本不同，需回归 `EffectComposer / UnrealBloomPass` 与自定义着色器（使用 `gl_FragColor`、`modelMatrix` 等 r160 写法）。
3. **构建隔离**：继续使用独立 `vite.config.ts`，不要并入主构建；`three` 别名、`base: './'`、双入口配置均在本目录内生效。集成时如迁入 `src/`，需同步调整对 `vfx-lab/src/core/*` 的相对引用或增加路径别名。
4. **触发与生命周期**：在 0A→0B 阶段切换时启动；设置 `loop = false`；9.0s 结束后触发 `onComplete` 并在游戏中衔接 0B。接入游戏主循环时，用真实 dt 驱动 `ShowClock.advance(dt)` 并渲染；页面隐藏时 rAF 自动暂停，无需额外处理，但需保证恢复时 `dt` 被截断（现实现已截断 0.1s）。
5. **名称配置**：`#phase` 文案当前硬编码「0A · 奇点／普朗克时期」「宇宙开始膨胀」「0B · 膨胀启动」。按 AGENTS.md 统一命名要求，集成时必须改为引用 `src/config/names.ts`（`stages['0A']`、`stages['0B']`、`expansionStarted` 等），不在演出代码里保留显示名。
6. **只读原则**：演出不读写游戏状态、数值与存档，只消费“阶段切换”这一个事件；接入时也不要让它反向影响游戏逻辑。
7. **性能**：实测 1303×785、165 FPS；draw calls ≈ 17、线段 16,524、爆发 2,200 条。全屏 Bloom + 16.5k 线段在低端设备/移动端需评估：可降 `pixelRatio`、减少网格到 `n=14`、关闭 Bloom 或降低 `BURST_N`。若接入后观察到首帧卡顿（着色器编译），可在进入演出前预热渲染一帧。
8. **清理**：当前未实现 `dispose`。集成封装时需释放：网格/光壳/光迹/爆发几何与材质、CanvasTexture、`EffectComposer`、`WebGLRenderer`，移除 `resize` 监听与 rAF，并处理 WebGL context lost/restored（当前未处理）。
9. **减少动态**：DS 版未实现系统“减少动态”适配（Sol 版有）。若正式游戏需要无障碍支持，建议接入时补一档弱动态参数（关闭震屏、滚转与高速光迹，降低波纹推挤）。
10. **音频**：演出无音频，音效由游戏的阶段突破音效负责，接入时注意与 5.6s 主震对齐。
11. **临时产物不要交付**：`recordings/`、`.review/`、`dist/` 不属于集成内容；`.review` 可在获得授权后清理。

## 8. 已知限制

- WebM 录屏由 Chrome MediaRecorder 生成，不带时长元数据（`video.duration` 为 null），部分播放器进度条显示未知，不影响播放。
- 首次穿越光迹（`STREAK`）位置按 dt 累加，拖动时间轴到 3.5–6.2s 区间时可能出现一帧位置不连续；主高潮爆发为纯时间函数，不受影响。
- 5182 端口可能被历史进程锁定，需临时换端口启动。

## 9. 本轮验证记录（真实运行）

- `tsc -p stage0-preview/tsconfig.json`：EXIT 0。
- `vite build`：通过（226ms），产物 `deepseek-*.js 31.6KB`、`timeline-*.js 477.3KB（gzip 119.8KB）`、`sol-*.js 24.9KB`。
- 内置浏览器完整播放 9s：平均 165 FPS，控制台无 error/warning；逐段截图复核无黑屏、无全屏白屏失控，爆发后网格结构可辨。
- 录屏已回放抽查（4.3s 穿越、6.05s 爆发），内容正常。

## 10. 下一步（等待授权，本轮不执行）

1. 技术侧确认 three 版本统一策略与接入容器（覆盖层 / 路由）。
2. 封装 `mount/start/stop/dispose/onComplete` 接口，替换预览 HUD 与调试钩子。
3. 接入名称配置与阶段切换事件，补齐淡出转场与音频对齐。
4. 移动端/低端机性能策略与减少动态适配。
5. 集成后进行完整回归（类型检查、构建、真实设备播放）并提交验收。
