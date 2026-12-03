import type { Phase0Config, PhaseInfo } from './types'
import { STAGES } from './stages'

/**
 * 玩法数值来源：正常版 incremental-uni-normal @ a1eb2e569dbbd7e9325d106eb9c1c107ff64e3b6。
 * 第0阶段占位数值（设计文档§六），非最终平衡结果。
 * 调平衡时优先改这里，流程代码不应写死价格。
 */
export const PHASE0_CONFIG: Phase0Config = {
  energyPerPlanck: '10',
  baseTimeFlow: '0.1',
  planckTimeSeconds: '5.391247e-44',
  gravityCost: '5',
  expansionCost: '50',
  curvatureBaseCost: '50',
  curvatureCostGrowth: 6,
  curvatureMaxLevel: 8,
  strongForceCost: '1e9',
  strongForceRequiredCurvature: 8,
  inflationCost: '1e10',
  inflationMaxLevel: 1,
  inflationFlowMultiplier: 1000,
  stringModeCost: '1e11',
  stringModeCostGrowth: 1.15,
  stringModeCap: 18,
  particleUnlockBatch: '1000',
  particleAutoProductionDivisor: '2e12',
  reheatRateDivisor: '1.8e11',
  darkMatterBonusPerUnit: 0.00002,
  darkMatterBonusCapUnits: 10000,
  offlineGravityMultiplier: 1.25,
}

export const PHASES: PhaseInfo[] = STAGES.map(({ id, ...stage }, index) => ({
  ...stage, phase: id, label: id === 'complete' ? '完成' : id, index: index + 1,
}))

/** 宇宙时间锚点（秒），只用于界面显示与校验，不参与产量结算 */
export const UNIVERSE_TIME_SECONDS = {
  planck: '1e-44',
  expansion: '1e-43',
  strongForce: '1e-36',
  reheat: '1e-32',
} as const
