/**
 * 数值配置的类型契约。
 * 所有价格、产量、阈值均以字符串形式保存的十进制数值表达，避免配置层直接依赖大数实现。
 */

export interface ResourceDef {
  id: string
  name: string
  symbol: string
  description: string
}

/**
 * 升级效果按「等级线性叠加」结算：
 * - clickFlat：每级为对应资源的单次点击产出 +value；
 * - clickMultiplier：每级为对应资源点击产出 +value（value 为小数比例，0.25 表示 +25%）；
 * - productionFlat：每级为对应资源每秒产出 +value；
 * - productionMultiplier：每级为对应资源每秒产出 +value（小数比例，先累加再乘算）；
 * - timeFlowMultiplier：每级为宇宙时间流速 +value（小数比例，先累加再乘算，9 表示 ×10）。
 */
export type UpgradeEffect =
  | { type: 'clickFlat'; resourceId: string; value: number }
  | { type: 'clickMultiplier'; resourceId: string; value: number }
  | { type: 'productionFlat'; resourceId: string; value: number }
  | { type: 'productionMultiplier'; resourceId: string; value: number }
  | { type: 'timeFlowMultiplier'; value: number }

export interface UpgradeDef {
  id: string
  name: string
  description: string
  currency: string
  baseCost: string
  /** 每级价格倍率，要求 >= 1 */
  costGrowth: number
  maxLevel: number
  /** 达到该阶段 id 后才可购买 */
  unlockStage: number
  /** 前置升级 id：其等级 >= 1 后才可购买（如时空曲率需先解锁引力） */
  requiresUpgrade?: string
  effects: UpgradeEffect[]
}

export interface StageGoalDef {
  resourceId: string
  amount: string
  description: string
}

export interface StageDef {
  id: number
  name: string
  subtitle: string
  goal: StageGoalDef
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
  resources: ResourceDef[]
  upgrades: UpgradeDef[]
  /** 阶段 id 必须从 0 开始连续递增 */
  stages: StageDef[]
  startingResources: Record<string, string>
  /** 每秒基础产出（不含升级） */
  baseProduction: Record<string, string>
  /** 单次手动激发的基础产出（不含升级） */
  baseClick: Record<string, string>
}
