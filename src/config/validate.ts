import { D, isDecimalText } from '../utils/bigNumber'
import type { GameConfig } from './types'

/** 校验数值为非负有限数；字符串必须符合大数十进制白名单，避免非法文本被静默解析为 0。 */
function checkNonNegative(label: string, value: string | number): string | null {
  if (typeof value === 'string' && !isDecimalText(value)) return `${label} 必须是有效数值`
  const parsed = D(value)
  if (parsed.isNan() || !parsed.isFinite()) return `${label} 必须是有效数值`
  if (parsed.lt(0)) return `${label} 不能为负数`
  return null
}

/**
 * 启动期配置校验：拦截非法的资源数量、产量与阶段/升级引用，避免运行期出现
 * 负数资源、无限产量或静默回退。
 */
export function validateConfig(config: GameConfig): string[] {
  const errors: string[] = []

  if (!Number.isInteger(config.schemaVersion) || config.schemaVersion < 1) {
    errors.push('schemaVersion 必须是正整数')
  }
  if (config.stages.length === 0) {
    errors.push('至少需要一个阶段定义')
  }

  const resourceIds = new Set<string>()
  for (const resource of config.resources) {
    if (resource.id.trim() === '') errors.push('资源 id 不能为空')
    if (resourceIds.has(resource.id)) errors.push(`资源 id 重复：${resource.id}`)
    resourceIds.add(resource.id)
  }

  const stageIds = new Set<number>()
  config.stages.forEach((stage, index) => {
    if (stage.id !== index) errors.push(`阶段 id 必须从 0 开始连续递增，当前第 ${index} 项为 ${stage.id}`)
    stageIds.add(stage.id)
    if (!resourceIds.has(stage.goal.resourceId)) {
      errors.push(`阶段 ${stage.id} 的目标资源不存在：${stage.goal.resourceId}`)
    }
    const goalError = checkNonNegative(`阶段 ${stage.id} 的目标数量`, stage.goal.amount)
    if (goalError) errors.push(goalError)
  })

  const upgradeIds = new Set<string>()
  const allUpgradeIds = new Set(config.upgrades.map((upgrade) => upgrade.id))
  for (const upgrade of config.upgrades) {
    if (upgradeIds.has(upgrade.id)) errors.push(`升级 id 重复：${upgrade.id}`)
    upgradeIds.add(upgrade.id)

    if (!resourceIds.has(upgrade.currency)) {
      errors.push(`升级 ${upgrade.id} 的货币资源不存在：${upgrade.currency}`)
    }
    const cost = D(upgrade.baseCost)
    if (!isDecimalText(upgrade.baseCost) || cost.isNan() || !cost.isFinite() || cost.lte(0)) {
      errors.push(`升级 ${upgrade.id} 的基础价格必须为正数`)
    }
    if (!Number.isFinite(upgrade.costGrowth) || upgrade.costGrowth < 1) {
      errors.push(`升级 ${upgrade.id} 的价格倍率必须 >= 1`)
    }
    if (!Number.isInteger(upgrade.maxLevel) || upgrade.maxLevel < 1) {
      errors.push(`升级 ${upgrade.id} 的最大等级必须是正整数`)
    }
    if (!stageIds.has(upgrade.unlockStage)) {
      errors.push(`升级 ${upgrade.id} 的解锁阶段不存在：${upgrade.unlockStage}`)
    }
    if (upgrade.requiresUpgrade && !allUpgradeIds.has(upgrade.requiresUpgrade)) {
      errors.push(`升级 ${upgrade.id} 的前置升级不存在：${upgrade.requiresUpgrade}`)
    }
    for (const effect of upgrade.effects) {
      if (effect.type === 'timeFlowMultiplier') {
        const effectError = checkNonNegative(`升级 ${upgrade.id} 的时间流速效果值`, effect.value)
        if (effectError) errors.push(effectError)
        continue
      }
      if (!resourceIds.has(effect.resourceId)) {
        errors.push(`升级 ${upgrade.id} 的效果引用了不存在的资源：${effect.resourceId}`)
      }
      const effectError = checkNonNegative(`升级 ${upgrade.id} 的效果值`, effect.value)
      if (effectError) errors.push(effectError)
    }
  }

  for (const [id, value] of Object.entries(config.startingResources)) {
    if (!resourceIds.has(id)) errors.push(`起始资源引用了不存在的资源：${id}`)
    const error = checkNonNegative(`起始资源 ${id}`, value)
    if (error) errors.push(error)
  }
  for (const [id, value] of Object.entries(config.baseProduction)) {
    if (!resourceIds.has(id)) errors.push(`基础产出引用了不存在的资源：${id}`)
    const error = checkNonNegative(`基础产出 ${id}`, value)
    if (error) errors.push(error)
  }
  for (const [id, value] of Object.entries(config.baseClick)) {
    if (!resourceIds.has(id)) errors.push(`点击产出引用了不存在的资源：${id}`)
    const error = checkNonNegative(`点击产出 ${id}`, value)
    if (error) errors.push(error)
  }

  return errors
}
