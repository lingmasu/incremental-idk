# VFX LAB · 万象有灵 视觉特效实验室

独立实时特效实验室：与正式游戏完全隔离，供技术 Owner 逐个验收、调参、保存满意特效后再组合为正式演出。
**不进入正式发布版本；不修改正式游戏界面/核心/数值/存档/部署配置。**

## 启动

```bash
# 仓库根目录（开发预览，端口 5180）
node node_modules/vite/bin/vite.js --config vfx-lab/vite.config.ts
# 生产构建 + 预览（端口 5181）
node node_modules/vite/bin/vite.js build --config vfx-lab/vite.config.ts
node node_modules/vite/bin/vite.js preview --config vfx-lab/vite.config.ts
# 类型检查
node node_modules/typescript/bin/tsc -p vfx-lab/tsconfig.json --noEmit
```

访问：**http://localhost:5180/**

## 特效模块（15）

| # | 模块 | 技术 | 来源 |
| --- | --- | --- | --- |
| 01 | 局部光点激活 | WebGL 事件精灵 / Canvas2D 双实现 | 自研 |
| 02 | 连续信号激活 | Canvas2D 链式/网格时序脉冲 | 自研 |
| 03 | 空间扰动 | WebGL 全屏片元（涟漪/湍流/透镜） | 自研 |
| 04 | 高速空间穿梭 | Canvas2D 投影星流 / WebGL 隧道双实现 | 自研 |
| 05 | 能量光场 | WebGL 域扭曲 FBM（汇聚爆发/流场） | 自研 |
| 06 | 镜头控制 | Canvas2D 视差场景 + 统一镜头 rig | 自研 |
| 07 | Starfield Warp · 移植 | Three.js r160 GPGPU + UnrealBloom | danlex/particles（MIT） |
| 08 | Gravitational Lensing · 移植 | 同上 | danlex/particles（MIT） |
| 09 | Supernova · 移植 | 同上 | danlex/particles（MIT） |
| 10 | Aurora Borealis · 移植 | 同上 | danlex/particles（MIT） |
| 11 | Aurora Field · 移植 | WebGL1 原版 GLSL 直移 + 合成音频 | shader.echoes.art（MIT） |
| 12 | Gravitational Waves · 移植 | Three.js r160 GPGPU + UnrealBloom（密度泛化） | danlex/particles（MIT） |
| 13 | 3D Composition · 统一空间 | Three.js r160 统一场景：GPGPU 点阵 + 球壳能量核 + 3D 光迹，共享相机/时钟 | 自研（复用 12 的 MIT 点阵数学 + 05 能量场公式） |
| 14 | Spacetime Fabric · 时空织物 | Three.js r160：扩展点阵 + 边缘消隐/纵深雾 + 贴面能量池 + 动作光迹 + 分离式演出时钟 | 自研（复用 12 的 MIT 点阵数学） |
| 15 | Volumetric Spacetime · 三维体积时空 | Three.js r160：顶点着色器三维波场点阵，A 平面/B 体积/C 包围三结构切换 + 分离式演出时钟 | 自研（复用 14 的时钟设计与 12 的四极波场思想） |

移植细节、许可证台账、附加改动与性能档位：见 [PORTING.md](./PORTING.md) 与 [ports/danlex/README.md](./ports/danlex/README.md)。
模块 13 统一三维空间实验（架构 / 性能对比 / 已知限制）：见 [COMPOSITION.md](./COMPOSITION.md)。
模块 14 时空织物（空间美术设计 / 分离式时钟 / 确定性采样 / 性能）：见 [SPACETIME.md](./SPACETIME.md)。
模块 15 三维体积时空（三结构 / 顶点波场 / 分离式时钟 / 确定性对比 / 性能）：见 [VOLUMETRIC.md](./VOLUMETRIC.md)。

## 操作

- 左栏卡片或键盘 `1-9`/`0` 切换模块；`R` 重播；`P`/空格 暂停。
- 右栏参数实时生效；「恢复默认值」一键还原；参数按安全范围净化（无高频频闪、震屏幅度/频率上限）。
- 预设：导出 JSON / 复制 JSON / 导入文件 / 粘贴导入；本地预设库保存/加载/两步删除（localStorage）。
- 移植模块双模式：**原版**（原版默认 + 页面内置控制条）与**可调参**（实验室面板驱动）；07–09 另提供粒子规模三档与渲染倍率，12 提供五档密度（含加密 320²/384²）与波幅/波长/传播速度/亮度/镜头角度等调参，适配 4GB 显存。
- 移植模块舞台内保留原版交互：鼠标吸引、拖拽旋转、滚轮缩放、原版控制条与 Info/Code/Audio 面板。
- 模块 13（统一三维空间）：单场景共享相机/演出时钟，拖拽环绕 + 滚轮推拉 + 镜头动作平滑运镜；子系统独立开关与独奏对照；固定种子 + 固定步长便于复现；密度三档 + 渲染倍率 + Bloom 控成本。详见 [COMPOSITION.md](./COMPOSITION.md)。
- 模块 14（时空织物）：点阵向黑暗无限延展（边缘消隐 + 纵深雾）、贴面能量池（默认关）、动作触发光迹；**分离式演出时钟**（实时播放 ≠ 渲染帧率、固定步长模拟、时间码确定性采样），拖拽环绕 + 滚轮推拉 + 推进/拉远/贴近/进入/俯视/光梭运镜。详见 [SPACETIME.md](./SPACETIME.md)。
- 模块 15（三维体积时空）：「空间结构」切换 A 平面（对照）/ B 三维体积点阵 / C 包围式经纬球壳织物；镜头可进入点阵内部自由观察，推进/拉远/环绕/穿越/进入中心/复位运镜；能量波前与光迹默认关闭，先把空间主体做到满意；同一时间码 + 固定种子可跨三结构对比。详见 [VOLUMETRIC.md](./VOLUMETRIC.md)。

## 目录

```
vfx-lab/
  src/            实验室 shell 与自研特效（core/ effects/）
  ports/danlex/   本地移植副本（附加改动见其 README）
  vendor/         上游原样存档：danlex-particles / three r160 / echoes-shader-atlas
  scripts/        make-ports.mjs（vendor → ports 复现脚本）
  PORTING.md      移植记录与许可证台账
  COMPOSITION.md  模块 13 统一三维空间实验记录
  SPACETIME.md    模块 14 时空织物实验记录
  VOLUMETRIC.md   模块 15 三维体积时空实验记录
```

## 隔离保证

- 独立 `vite.config.ts` / `tsconfig.json` / `index.html`；正式工程构建（`vue-tsc -b && vite build`）不包含本目录。
- 渲染层只读游戏状态的原则不适用于本实验室（实验室不连接游戏状态）。
- 本轮未做任何 Git 提交/推送/部署。