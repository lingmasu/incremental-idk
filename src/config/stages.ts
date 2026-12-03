import { NAMES } from './names'
import type { StageDef } from './types'

export const STAGES: StageDef[] = [
  { id: '0A', name: NAMES.stages['0A'], subtitle: `观察${NAMES.observations.vacuumFluctuation}，积累最初${NAMES.resources.energy}`, goal: `购买${NAMES.forces.gravity}，积累${NAMES.resources.energy}启动${NAMES.upgrades.expansion}` },
  { id: '0B', name: NAMES.stages['0B'], subtitle: `提升${NAMES.upgrades.spacetimeCurvature}，提高时间流速`, goal: `提升${NAMES.upgrades.spacetimeCurvature}至满级，再购买${NAMES.strongForceShort}` },
  { id: '0C', name: NAMES.stages['0C'], subtitle: `购买${NAMES.upgrades.inflation}可加快${NAMES.stages['0D']}`, goal: `${NAMES.stages['0D']}进度达到 100%` },
  { id: '0D', name: NAMES.stages['0D'], subtitle: `在${NAMES.catalog}界面产生第一批粒子`, goal: `18 种${NAMES.catalog}各自产生至少 1,000 个` },
  { id: 'complete', name: NAMES.stages['complete'], subtitle: `${NAMES.catalog}库存已带入下一阶段`, goal: `${NAMES.majorStage}已结算` },
]
