import type { UpgradeDef } from './types'

const curvatureLevels = 8

export const UPGRADES: UpgradeDef[] = [
  { id: 'gravity', name: '引力', description: '开放时空曲率升级线。', baseCost: '5', costGrowth: 1, maxLevel: 1, phase: '0A' },
  { id: 'expansion', name: '宇宙膨胀', description: '进入膨胀启动，开放时空曲率购买。', baseCost: '50', costGrowth: 1, maxLevel: 1, phase: '0A', requires: { id: 'gravity', level: 1 } },
  { id: 'spacetimeCurvature', name: '时空曲率', description: '每级使时间流速与能量产量 ×10，并消耗对应等级数量的弦模。', baseCost: '50', costGrowth: 6, maxLevel: curvatureLevels, phase: '0B', requires: { id: 'gravity', level: 1 }, stringsPerLevel: 1 },
  { id: 'strongForce', name: '强力', description: '稳定弦模，开放自动凝聚并进入空间暴胀。', baseCost: '1e9', costGrowth: 1, maxLevel: 1, phase: '0B', requires: { id: 'spacetimeCurvature', level: curvatureLevels } },
  { id: 'inflation', name: '空间暴胀', description: '每级使宇宙尺度、时间流速与能量产量 ×10。', baseCost: '5e9', costGrowth: 8, maxLevel: 3, phase: '0C' },
]
