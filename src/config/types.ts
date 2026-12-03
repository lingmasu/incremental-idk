/**
 * 数值与内容配置的类型契约。
 * 所有价格、产量、阈值均以字符串形式保存的十进制数值表达，避免配置层直接依赖大数实现。
 */

export type Phase = '0A' | '0B' | '0C' | '0D' | 'complete'

export type ParticleGroupId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5'

export type ParticleId =
  | 'darkMatter'
  | 'up'
  | 'down'
  | 'electron'
  | 'electronNeutrino'
  | 'photon'
  | 'charm'
  | 'strange'
  | 'muon'
  | 'muonNeutrino'
  | 'top'
  | 'bottom'
  | 'tau'
  | 'tauNeutrino'
  | 'gluon'
  | 'W'
  | 'Z'
  | 'higgs'

export type UpgradeId = 'gravity' | 'expansion' | 'spacetimeCurvature' | 'strongForce' | 'inflation'
export type ResourceId = 'energy' | 'stringModes'
export interface ResourceDef { id: ResourceId; name: string; symbol: string; description: string }
export interface StageDef { id: Phase; name: string; subtitle: string; goal: string }

export type Decimals = 2 | 3 | 4

export interface ParticleDef {
  id: ParticleId
  name: string
  symbol: string
  group: ParticleGroupId
  /** 首次解锁消耗的能量，单位 Eₚ；每种另消耗 1 个弦模 */
  unlockCost: string
  /** 只写效果，不写理论解释 */
  effect: string
}

export interface ParticleGroupDef {
  id: ParticleGroupId
  name: string
  description: string
  particleIds: ParticleId[]
}

export interface PhaseInfo {
  phase: Phase
  /** 展示用短标签，如 0A */
  label: string
  /** 1 起算的阶段序号，用于界面显示 */
  index: number
  name: string
  subtitle: string
  goal: string
}

export interface Phase0Config {
  /** 每普朗克时间的基础能量，0A～0C 产量 = energyPerPlanck × v */
  energyPerPlanck: string
  /** 初始时间流速 v，单位 tₚ/现实秒 */
  baseTimeFlow: string
  /** 1 tₚ 对应的现实秒数，用于把时间流速换算成宇宙时间 */
  planckTimeSeconds: string
  gravityCost: string
  expansionCost: string
  curvatureBaseCost: string
  curvatureCostGrowth: number
  curvatureMaxLevel: number
  strongForceCost: string
  strongForceRequiredCurvature: number
  inflationCost: string
  inflationMaxLevel: number
  /** 空间暴胀对时间流速的乘数 */
  inflationFlowMultiplier: number
  /** 弦模基础价格；实际价格按已获取数量增长 */
  stringModeCost: string
  /** 每多获取 1 个弦模，价格乘以该倍率 */
  stringModeCostGrowth: number
  /** 弦模累计上限（17 种标准模型粒子 + 暗物质） */
  stringModeCap: number
  /** 完成判定与自动产生使用的批次大小（1 批 = 1,000 个，解锁时不直接赠送） */
  particleUnlockBatch: string
  /** 粒子自动产生速率 = 能量产量 ÷ divisor × 批次大小 */
  particleAutoProductionDivisor: string
  /** 0C 再加热进度速率 = v ÷ divisor */
  reheatRateDivisor: string
  /** 暗物质每个提供的能量产量加成（小数比例） */
  darkMatterBonusPerUnit: number
  /** 暗物质加成的数量上限 */
  darkMatterBonusCapUnits: number
  /** 引力理论使离线产量按该倍率结算 */
  offlineGravityMultiplier: number
}

export interface GameConfig {
  schemaVersion: number
  meta: {
    title: string
    subtitle: string
    version: string
    /** true 表示当前数值为临时联调数据，不是正式策划 */
    temporaryBalance: boolean
  }
  phase0: Phase0Config
  particles: ParticleDef[]
  particleGroups: ParticleGroupDef[]
  phases: PhaseInfo[]
  startingEnergy: string
}

export interface GameSettings {
  autoSave: boolean
  decimals: Decimals
}
