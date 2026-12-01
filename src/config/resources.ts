import type { ResourceDef } from './types'

// 资源定义不含数值，可随设计稿演进而稳定保留。
export const RESOURCES: ResourceDef[] = [
  {
    id: 'energy',
    name: '能量',
    symbol: 'E',
    description: '激发弦与购买升级的通用资源。',
  },
  {
    id: 'particles',
    name: '粒子',
    symbol: 'P',
    description: '弦的振动在真空中凝聚出的基本粒子。',
  },
]
