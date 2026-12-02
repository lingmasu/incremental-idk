import type { UpgradeDef } from '../config'
import { D, gte, mul, pow, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export function getUpgradeLevel(state: GameState, def: UpgradeDef): number {
  return state.upgradeLevels[def.id] ?? 0
}

export function isUpgradeUnlocked(state: GameState, def: UpgradeDef): boolean {
  if (state.stageId < def.unlockStage) return false
  if (def.requiresUpgrade && (state.upgradeLevels[def.requiresUpgrade] ?? 0) < 1) return false
  return true
}

export function isUpgradeMaxed(state: GameState, def: UpgradeDef): boolean {
  return getUpgradeLevel(state, def) >= def.maxLevel
}

/** 价格曲线：baseCost × costGrowth ^ 当前等级 */
export function getUpgradeCost(state: GameState, def: UpgradeDef): Decimal {
  return mul(D(def.baseCost), pow(D(def.costGrowth), getUpgradeLevel(state, def)))
}

export function canPurchaseUpgrade(state: GameState, def: UpgradeDef): boolean {
  if (!isUpgradeUnlocked(state, def) || isUpgradeMaxed(state, def)) return false
  const balance = state.resources[def.currency]
  if (!balance) return false
  return gte(balance, getUpgradeCost(state, def))
}

/** 资源不足或未解锁时不产生任何扣减，返回 false。 */
export function purchaseUpgrade(state: GameState, def: UpgradeDef): boolean {
  if (!canPurchaseUpgrade(state, def)) return false

  const cost = getUpgradeCost(state, def)
  state.resources[def.currency] = state.resources[def.currency].sub(cost)
  state.upgradeLevels[def.id] = getUpgradeLevel(state, def) + 1
  return true
}
