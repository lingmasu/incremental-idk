import type { GameConfig } from '../config'
import { D, add, dZero, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export interface EffectTotals {
  clickFlat: Record<string, Decimal>
  clickMultiplier: Record<string, Decimal>
  productionFlat: Record<string, Decimal>
  productionMultiplier: Record<string, Decimal>
}

function accumulate(bucket: Record<string, Decimal>, resourceId: string, amount: Decimal): void {
  bucket[resourceId] = (bucket[resourceId] ?? dZero()).add(amount)
}

export function computeEffectTotals(state: GameState, config: GameConfig): EffectTotals {
  const totals: EffectTotals = {
    clickFlat: {},
    clickMultiplier: {},
    productionFlat: {},
    productionMultiplier: {},
  }

  for (const upgrade of config.upgrades) {
    const level = state.upgradeLevels[upgrade.id] ?? 0
    if (level <= 0) continue

    for (const effect of upgrade.effects) {
      const amount = D(effect.value).mul(level)
      switch (effect.type) {
        case 'clickFlat':
          accumulate(totals.clickFlat, effect.resourceId, amount)
          break
        case 'clickMultiplier':
          accumulate(totals.clickMultiplier, effect.resourceId, amount)
          break
        case 'productionFlat':
          accumulate(totals.productionFlat, effect.resourceId, amount)
          break
        case 'productionMultiplier':
          accumulate(totals.productionMultiplier, effect.resourceId, amount)
          break
      }
    }
  }

  return totals
}

/** 单次手动激发各资源的产出：(基础点击 + 加值) × (1 + 倍率总和) */
export function computeClickGains(state: GameState, config: GameConfig): Record<string, Decimal> {
  const totals = computeEffectTotals(state, config)
  const gains: Record<string, Decimal> = {}

  for (const resource of config.resources) {
    const base = D(config.baseClick[resource.id] ?? 0)
    const flat = totals.clickFlat[resource.id]
    const multiplier = D(1).add(totals.clickMultiplier[resource.id] ?? 0)
    gains[resource.id] = (flat ? add(base, flat) : base).mul(multiplier)
  }

  return gains
}

/** 各资源每秒产出：(基础产出 + 加值) × (1 + 倍率总和) */
export function computeProductionRates(state: GameState, config: GameConfig): Record<string, Decimal> {
  const totals = computeEffectTotals(state, config)
  const rates: Record<string, Decimal> = {}

  for (const resource of config.resources) {
    const base = D(config.baseProduction[resource.id] ?? 0)
    const flat = totals.productionFlat[resource.id]
    const multiplier = D(1).add(totals.productionMultiplier[resource.id] ?? 0)
    rates[resource.id] = (flat ? add(base, flat) : base).mul(multiplier)
  }

  return rates
}
