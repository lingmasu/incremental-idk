import type { GameConfig } from '../config'
import { BASE_TIME_FLOW } from '../config'
import { D, add, dZero, type Decimal } from '../utils/bigNumber'
import type { GameState } from './types'

export interface EffectTotals {
  clickFlat: Record<string, Decimal>
  clickMultiplier: Record<string, Decimal>
  productionFlat: Record<string, Decimal>
  productionMultiplier: Record<string, Decimal>
  timeFlowAdd: Decimal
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
    timeFlowAdd: dZero(),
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
        case 'timeFlowMultiplier':
          totals.timeFlowAdd = totals.timeFlowAdd.add(amount)
          break
      }
    }
  }

  return totals
}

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

/** 宇宙时间流速（tₚ/现实秒）：基础 × (1 + 时空曲率加成) × 10^时间压缩等级 */
export function computeTimeFlowRate(state: GameState, config: GameConfig): Decimal {
  const totals = computeEffectTotals(state, config)
  const timeCompressionLevel = state.upgradeLevels['timeCompression'] ?? 0
  const compressionMultiplier = D(10).pow(timeCompressionLevel)
  return D(BASE_TIME_FLOW).mul(D(1).add(totals.timeFlowAdd)).mul(compressionMultiplier)
}
