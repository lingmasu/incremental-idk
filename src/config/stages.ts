import type { StageDef } from './types'

export const STAGES: StageDef[] = [
  {
    id: 0,
    name: '奇点／普朗克时期',
    subtitle: '观察真空涨落，积累最初能量',
    goal: {
      resourceId: 'energy',
      amount: '100',
      description: '积累 100 Eₚ 能量，触发宇宙膨胀',
    },
  },
  {
    id: 1,
    name: '膨胀启动',
    subtitle: '加速宇宙时间，产生弦模',
    goal: {
      resourceId: 'energy',
      amount: '0',
      description: '宇宙时间达到 10⁻³⁶ 秒',
    },
  },
  {
    id: 2,
    name: '暴胀（待开发）',
    subtitle: '0C 暴胀阶段尚未实现',
    goal: {
      resourceId: 'energy',
      amount: '0',
      description: '等待后续开发',
    },
  },
]
