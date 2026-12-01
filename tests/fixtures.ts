import { GameEngine } from '../src/game/engine'
import type { GameConfig } from '../src/config/types'

export function makeTestConfig(): GameConfig {
  return {
    schemaVersion: 1,
    meta: {
      title: '测试配置',
      subtitle: '',
      version: 'test',
      temporaryBalance: true,
    },
    resources: [
      { id: 'energy', name: '能量', symbol: 'E', description: '' },
      { id: 'particles', name: '粒子', symbol: 'P', description: '' },
    ],
    upgrades: [
      {
        id: 'click',
        name: '点击强化',
        description: '',
        currency: 'energy',
        baseCost: '10',
        costGrowth: 2,
        maxLevel: 3,
        unlockStage: 0,
        effects: [{ type: 'clickFlat', resourceId: 'energy', value: 1 }],
      },
      {
        id: 'autoEnergy',
        name: '自动能量',
        description: '',
        currency: 'energy',
        baseCost: '15',
        costGrowth: 1.5,
        maxLevel: 10,
        unlockStage: 0,
        effects: [{ type: 'productionFlat', resourceId: 'energy', value: 0.5 }],
      },
      {
        id: 'emitter',
        name: '粒子发生器',
        description: '',
        currency: 'energy',
        baseCost: '100',
        costGrowth: 2,
        maxLevel: 10,
        unlockStage: 0,
        effects: [{ type: 'productionFlat', resourceId: 'particles', value: 1 }],
      },
      {
        id: 'lateBoost',
        name: '后期倍率',
        description: '',
        currency: 'energy',
        baseCost: '50',
        costGrowth: 1,
        maxLevel: 5,
        unlockStage: 1,
        effects: [{ type: 'productionMultiplier', resourceId: 'particles', value: 1 }],
      },
    ],
    stages: [
      {
        id: 0,
        name: '阶段零',
        subtitle: '',
        goal: { resourceId: 'particles', amount: '100', description: '获得 100 粒子' },
      },
      {
        id: 1,
        name: '阶段一',
        subtitle: '',
        goal: { resourceId: 'particles', amount: '10000', description: '获得 10,000 粒子' },
      },
    ],
    startingResources: { energy: '0', particles: '0' },
    baseProduction: { energy: '0', particles: '0' },
    baseClick: { energy: '1', particles: '0' },
  }
}

export function createTestEngine(): GameEngine {
  return new GameEngine(makeTestConfig())
}
