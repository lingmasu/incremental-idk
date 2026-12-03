import type { ParamDef, Params, VfxInstance, VfxModule } from '../core/types'
import { num, str } from '../core/types'

/**
 * danlex/particles（MIT）本地移植模块工厂。
 * 原版页面运行在 iframe 中，渲染逻辑零改动；
 * 实验室通过 postMessage 桥写入原版已有的滑杆与 uniform。
 */
export interface PortSpec {
  id: string
  index: string
  title: string
  subtitle: string
  tech: string
  hint: string
  page: string
  bloomDefault: number
  scaleDefault: number
  /** aurora 的位置 shader 硬编码 256 列，不支持粒子规模切换 */
  supportsCount: boolean
  /** 覆盖默认粒子规模选项（如引力波支持加密到 320²/384²） */
  countOptions?: { value: string; label: string }[]
  /** 覆盖默认六个调参项（追加参数需页面桥同步支持） */
  tunedParams?: ParamDef[]
  /** 覆盖可调参模式的桥载荷映射 */
  mapPayload?: (p: Params) => Record<string, number | boolean>
}

export function makePortModule(spec: PortSpec): VfxModule {
  const params: ParamDef[] = [
    {
      key: 'variant', label: '模式', group: '移植', kind: 'select', default: 'original',
      options: [
        { value: 'original', label: '原版（页面内置控制条）' },
        { value: 'tuned', label: '可调参（实验室面板驱动）' },
      ],
    },
  ]
  if (spec.supportsCount) {
    params.push({
      key: 'count', label: '粒子规模', group: '性能', kind: 'select', default: '256',
      options: spec.countOptions ?? [
        { value: '256', label: '65,536（原版 256²）' },
        { value: '192', label: '36,864（192² · 省显存）' },
        { value: '128', label: '16,384（128² · 低配）' },
      ],
    })
  }
  params.push(...(spec.tunedParams ?? [
    { key: 'speed', label: '速度', group: '调参', kind: 'range', min: 0.1, max: 5, step: 0.1, default: 1, tunedOnly: true },
    { key: 'bloom', label: '辉光强度', group: '调参', kind: 'range', min: 0, max: 3, step: 0.1, default: spec.bloomDefault, tunedOnly: true },
    { key: 'size', label: '粒子大小', group: '调参', kind: 'range', min: 0.5, max: 4, step: 0.1, default: 1, tunedOnly: true },
    { key: 'hue', label: '色相偏移', group: '调参', kind: 'range', min: 0, max: 1, step: 0.01, default: 0, tunedOnly: true },
    { key: 'scale', label: '空间缩放', group: '调参', kind: 'range', min: 0.4, max: 3, step: 0.05, default: spec.scaleDefault, tunedOnly: true },
    { key: 'renderScale', label: '渲染倍率', group: '性能', kind: 'range', min: 0.5, max: 2, step: 0.25, default: 1, tunedOnly: true },
  ] satisfies ParamDef[]))

  return {
    id: spec.id,
    index: spec.index,
    title: spec.title,
    subtitle: spec.subtitle,
    tech: spec.tech,
    hint: spec.hint,
    params,
    create(canvas, p): VfxInstance {
      canvas.style.display = 'none'
      const host = canvas.parentElement!
      const frame = document.createElement('iframe')
      frame.className = 'stage-frame'
      frame.title = spec.title
      frame.allow = 'microphone; autoplay; fullscreen'
      host.append(frame)

      let ready = false
      let disposed = false
      let pausedState = false
      let lastCount = str(p, 'count') || '256'

      const src = () => `${spec.page}?w=${spec.supportsCount ? (str(p, 'count') || '256') : '256'}`

      function push() {
        if (!ready || disposed || !frame.contentWindow) return
        const tuned = str(p, 'variant') === 'tuned'
        const payload = tuned
          ? (spec.mapPayload ? spec.mapPayload(p) : {
              speed: num(p, 'speed'),
              bloom: num(p, 'bloom'),
              size: num(p, 'size'),
              hue: num(p, 'hue'),
              scale: num(p, 'scale'),
              renderScale: num(p, 'renderScale'),
            })
          : {}
        frame.contentWindow.postMessage({ source: 'vfx-lab', type: 'set', params: payload }, location.origin)
        frame.contentWindow.postMessage({ source: 'vfx-lab', type: 'pause', value: pausedState }, location.origin)
      }

      function load() {
        ready = false
        frame.src = src()
      }

      const onMessage = (e: MessageEvent) => {
        if (disposed || e.source !== frame.contentWindow) return
        const d = e.data as { source?: string; type?: string } | null
        if (d?.source === 'vfx-lab-port' && d.type === 'ready') {
          ready = true
          push()
        }
      }
      window.addEventListener('message', onMessage)

      return {
        resize() { /* iframe 随舞台 CSS 尺寸自适应，页面内部自行处理 resize */ },
        frame() { /* 渲染由 iframe 内原版 rAF 驱动 */ },
        replay() { load() },
        setParams() {
          const count = str(p, 'count') || '256'
          if (spec.supportsCount && count !== lastCount) {
            lastCount = count
            load()
            return
          }
          push()
        },
        setPaused(v) {
          pausedState = v
          if (ready && frame.contentWindow) {
            frame.contentWindow.postMessage({ source: 'vfx-lab', type: 'pause', value: v }, location.origin)
          }
        },
        dispose() {
          disposed = true
          window.removeEventListener('message', onMessage)
          frame.remove()
          canvas.style.display = ''
        },
      }
    },
  }
}