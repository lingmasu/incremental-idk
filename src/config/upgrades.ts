import { NAMES } from './names'
import { formatPowerOfTen } from '../utils/bigNumber'
import type { UpgradeDef } from './types'

const curvatureLevels = 8
export const INFLATION_SCALE_EXPONENTS = [0, 9, 18, 26] as const
const inflationScaleLabels = INFLATION_SCALE_EXPONENTS.slice(1).map(formatPowerOfTen).join('、')

export const UPGRADES: UpgradeDef[] = [
  { id: 'gravity', name: NAMES.upgrades.gravity, description: `开放${NAMES.upgrades.spacetimeCurvature}升级线。`, baseCost: '5', costGrowth: 1, maxLevel: 1, phase: '0A' },
  { id: 'expansion', name: NAMES.upgrades.expansion, description: `进入${NAMES.stages['0B']}，开放${NAMES.upgrades.spacetimeCurvature}购买。`, baseCost: '50', costGrowth: 1, maxLevel: 1, phase: '0A', requires: { id: 'gravity', level: 1 } },
  { id: 'spacetimeCurvature', name: NAMES.upgrades.spacetimeCurvature, description: `每级使时间流速与${NAMES.resources.energy}产量 ×10，并消耗对应等级数量的${NAMES.resources.stringModes}。`, baseCost: '50', costGrowth: 6, maxLevel: curvatureLevels, phase: '0B', requires: { id: 'gravity', level: 1 }, stringsPerLevel: 1 },
  { id: 'strongForce', name: NAMES.upgrades.strongForce, description: `稳定${NAMES.resources.stringModes}，开放自动凝聚并进入${NAMES.stages['0C']}。`, baseCost: '1e9', costGrowth: 1, maxLevel: 1, phase: '0B', requires: { id: 'spacetimeCurvature', level: curvatureLevels } },
  { id: 'inflation', name: NAMES.upgrades.inflation, description: `尺度 a：${inflationScaleLabels}。流速与${NAMES.resources.energy}产量每级 ×10。`, baseCost: '5e9', costGrowth: 8, maxLevel: 3, phase: '0C' },
]
