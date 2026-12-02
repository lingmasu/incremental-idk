import type { UpgradeDef } from './types'

// 第0阶段占位数值（设计文档§六），非最终平衡结果。
export const UPGRADES: UpgradeDef[] = [
  {
    id: 'gravity',
    name: '引力解锁',
    description: '解锁引力，开放时空曲率升级。',
    currency: 'energy',
    baseCost: '10',
    costGrowth: 1,
    maxLevel: 1,
    unlockStage: 0,
    effects: [],
  },
  {
    id: 'spacetimeCurvature',
    name: '时空曲率',
    description: '提高宇宙时间流速（每级 ×1.5，待确认）。',
    currency: 'energy',
    baseCost: '20',
    costGrowth: 3,
    maxLevel: 10,
    unlockStage: 0,
    requiresUpgrade: 'gravity',
    effects: [{ type: 'timeFlowMultiplier', value: 0.5 }],
  },
  {
    id: 'timeCompression',
    name: '时间压缩',
    description: '每级将宇宙时间流速乘以 10。',
    currency: 'energy',
    baseCost: '50',
    costGrowth: 8,
    maxLevel: 8,
    unlockStage: 1,
    // ×10/级由 computeTimeFlowRate 的 10^等级 显式结算，不走线性效果叠加，避免重复计算
    effects: [],
  },
  {
    id: 'stringModeGen',
    name: '弦模生成',
    description: '消耗能量产生弦模（每次 25 Eₚ）。强力解锁前弦模会衰减。',
    currency: 'energy',
    baseCost: '25',
    costGrowth: 1,
    maxLevel: 999,
    unlockStage: 1,
    effects: [{ type: 'productionFlat', resourceId: 'stringModes', value: 1 }],
  },
]
