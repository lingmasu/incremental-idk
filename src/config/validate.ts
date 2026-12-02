import { D, isDecimalText } from '../utils/bigNumber'
import { NAMES } from './names'
import { PHASES, type GameConfig, type UpgradeId } from './types'

const upgradeIds: UpgradeId[] = ['gravity', 'expansion', 'spacetimeCurvature', 'strongForce', 'inflation']

function positiveDecimal(value: string): boolean {
  if (!isDecimalText(value)) return false
  const amount = D(value)
  return amount.isFinite() && amount.gt(0)
}

export function validateConfig(config: GameConfig): string[] {
  const errors: string[] = []
  if (config.resources.length !== 2 || !['energy', 'stringModes'].every(id => config.resources.some(item => item.id === id))) {
    errors.push(`资源必须分别定义${NAMES.resources.energy}与${NAMES.resources.stringModes}`)
  }
  if (config.stages.length !== PHASES.length || PHASES.some((phase, index) => config.stages[index]?.id !== phase)) {
    errors.push('阶段顺序无效')
  }

  const upgrades = new Map(config.upgrades.map(upgrade => [upgrade.id, upgrade]))
  if (upgrades.size !== config.upgrades.length || upgrades.size !== upgradeIds.length || upgradeIds.some(id => !upgrades.has(id))) {
    errors.push('升级 ID 重复或缺失')
  }
  for (const upgrade of config.upgrades) {
    if (!positiveDecimal(upgrade.baseCost)) errors.push(upgrade.id + ' 的基础价格必须为正数')
    if (!Number.isFinite(upgrade.costGrowth) || upgrade.costGrowth < 1) errors.push(upgrade.id + ' 的价格倍率必须 ≥1')
    if (!Number.isSafeInteger(upgrade.maxLevel) || upgrade.maxLevel < 1) errors.push(upgrade.id + ' 的等级上限无效')
    if (!PHASES.includes(upgrade.phase)) errors.push(upgrade.id + ' 的阶段无效')
    if (upgrade.requires) {
      const parent = upgrades.get(upgrade.requires.id)
      if (!parent || parent.id === upgrade.id || !Number.isSafeInteger(upgrade.requires.level) ||
          upgrade.requires.level < 1 || upgrade.requires.level > parent.maxLevel ||
          PHASES.indexOf(parent.phase) > PHASES.indexOf(upgrade.phase)) {
        errors.push(upgrade.id + ' 的前置升级无效')
      }
      const visited = new Set([upgrade.id])
      let previous = parent
      while (previous?.requires) {
        if (visited.has(previous.id)) {
          errors.push(upgrade.id + ' 的前置升级形成循环')
          break
        }
        visited.add(previous.id)
        previous = upgrades.get(previous.requires.id)
      }
    }
    if (upgrade.stringsPerLevel !== undefined && (!Number.isSafeInteger(upgrade.stringsPerLevel) || upgrade.stringsPerLevel < 0)) {
      errors.push(`${upgrade.id} 的${NAMES.resources.stringModes}消耗无效`)
    }
  }
  for (const [key, value] of Object.entries(config.balance)) {
    const valid = typeof value === 'string' ? positiveDecimal(value) : Number.isSafeInteger(value) && value > 0
    if (!valid) errors.push(key + ' 必须为有限正数')
  }
  if (D(config.balance.stringRetentionPerSecond).gt(1)) errors.push(`每秒${NAMES.resources.stringModes}保留比例不能超过 1`)
  return errors
}
