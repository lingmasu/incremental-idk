export type ParamValue = number | string | boolean
export type Params = Record<string, ParamValue>

interface ParamBase {
  key: string
  label: string
  group?: string
  /** 仅在 variant === 'tuned'（可调参模式）时显示；原版模式隐藏 */
  tunedOnly?: boolean
}

export type ParamDef =
  | (ParamBase & { kind: 'range'; min: number; max: number; step: number; default: number; unit?: string })
  | (ParamBase & { kind: 'color'; default: string })
  | (ParamBase & { kind: 'select'; options: { value: string; label: string }[]; default: string })
  | (ParamBase & { kind: 'toggle'; default: boolean })

export interface VfxAction {
  id: string
  label: string
}

/**
 * 渲染实例。frame 由实验室唯一 rAF 循环驱动。
 * 坐标约定：resize 收到 CSS 像素宽高与 dpr；pointer 收到 CSS 像素坐标（左上原点）。
 * WebGL 模块内部自行换算设备像素；Canvas2D 模块用 setTransform(dpr,...)。
 */
export interface VfxInstance {
  resize(w: number, h: number, dpr: number): void
  frame(t: number, dt: number): void
  replay(): void
  dispose(): void
  pointer?(x: number, y: number, type: 'down' | 'move' | 'up'): void
  wheel?(deltaY: number): void
  action?(id: string): void
  /** 参数面板变动时推送（iframe 移植模块用于 postMessage 桥接） */
  setParams?(p: Params): void
  /** 实验室暂停/继续时通知（iframe 内部有自己的 rAF） */
  setPaused?(p: boolean): void
}

export interface VfxModule {
  id: string
  index: string
  title: string
  subtitle: string
  tech: string
  hint: string
  params: ParamDef[]
  actions?: VfxAction[]
  create(canvas: HTMLCanvasElement, params: Params): VfxInstance
}

export function num(p: Params, key: string): number {
  return typeof p[key] === 'number' ? (p[key] as number) : 0
}
export function str(p: Params, key: string): string {
  return typeof p[key] === 'string' ? (p[key] as string) : ''
}
export function bool(p: Params, key: string): boolean {
  return p[key] === true
}