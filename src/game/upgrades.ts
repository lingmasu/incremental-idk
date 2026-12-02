import { PHASES, type GameConfig, type UpgradeDef } from '../config'
import { D, pow, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export function getUpgradeLevel(state: GameState, def: UpgradeDef): number {
  if (def.id === 'expansion') return state.phase === '0A' ? 0 : 1
  if (def.id === 'strongForce') return PHASES.indexOf(state.phase) >= 2 ? 1 : 0
  return state.upgradeLevels[def.id]
}

export function hasPrerequisite(state: GameState, def: UpgradeDef): boolean {
  return !def.requires || state.upgradeLevels[def.requires.id] >= def.requires.level
}

export interface PurchaseQuote {
  available: boolean
  energy: Decimal
  strings: Decimal
  missingStrings: Decimal
  totalEnergy: Decimal
  missingEnergy: Decimal
}

export function quotePurchase(
  state: GameState, config: GameConfig, available: boolean, energy: Decimal, strings: Decimal,
): PurchaseQuote {
  const missingStrings = strings.sub(state.resources.stringModes).max(0)
  const totalEnergy = energy.add(missingStrings.mul(config.balance.stringModeCost))
  return { available, energy, strings, missingStrings, totalEnergy, missingEnergy: totalEnergy.sub(state.resources.energy).max(0) }
}

export function quoteUpgrade(state: GameState, config: GameConfig, def: UpgradeDef): PurchaseQuote {
  const level = getUpgradeLevel(state, def)
  const available = state.phase === def.phase && hasPrerequisite(state, def) && level < def.maxLevel
  const energy = D(def.baseCost).mul(pow(def.costGrowth, level))
  return quotePurchase(state, config, available, energy, D((def.stringsPerLevel ?? 0) * (level + 1)))
}

export function chargePurchase(
  state: GameState, quote: PurchaseQuote, authorizedTopUp: string | null,
): boolean {
  if (!quote.available || quote.missingEnergy.gt(0)) return false
  // Decay can increase the quote while the confirmation is open. Only charge an approved maximum.
  if (quote.missingStrings.gt(0) && (authorizedTopUp === null || quote.totalEnergy.gt(D(authorizedTopUp)))) return false
  state.resources.energy = state.resources.energy.sub(quote.totalEnergy)
  state.resources.stringModes = state.resources.stringModes.sub(quote.strings).max(0)
  return true
}
