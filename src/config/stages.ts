import type { StageDef } from './types'

// ⚠ 临时联调目标：仅为验证阶段推进机制，不是正式策划目标。
// Phase 0 只开放到「基本粒子」；元素及之后的阶段内容等待设计稿。
export const STAGES: StageDef[] = [
  {
    id: 0,
    name: '弦与真空',
    subtitle: '让真空中的第一根弦振动起来',
    goal: {
      resourceId: 'particles',
      amount: '100',
      description: '让弦的振动凝聚出 100 个粒子',
    },
  },
  {
    id: 1,
    name: '基本粒子',
    subtitle: '不同的振动模式决定粒子的种类',
    goal: {
      resourceId: 'particles',
      amount: '5000',
      description: '积累 5,000 个粒子（粒子分型待策划定义）',
    },
  },
]
