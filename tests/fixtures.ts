import { GameEngine } from '../src/game/engine'
import type { GameConfig } from '../src/config/types'

export function makeTestConfig(): GameConfig {
  return {
    schemaVersion: 2,
    meta: {
      title: '测试配置',
      subtitle: '',
      version: 'test',
      temporaryBalance: true,
    },
    resources: [
      { id: 'energy', name: '能量', symbol: 'Eₚ', description: '' },
      { id: 'stringModes', name: '弦模', symbol: 'S', description: '' },
    ],
    upgrades: [
      {
        id: 'gravity',
        name: '引力解锁',
        description: '',
        currency: 'energy',
        baseCost: '10',
        costGrowth: 1,
        maxLevel: 1,
        unlockStage: 0,
        effects: [],
      },
      {
        id: 'spacetimeCurvature',
        name: '时空曲率',
        description: '',
        currency: 'energy',
        baseCost: '20',
        costGrowth: 3,
        maxLevel: 10,
        unlockStage: 0,
        requiresUpgrade: 'gravity',
        effects: [{ type: 'timeFlowMultiplier', value: 0.5 }],
      },
      {
        id: 'timeCompression',
        name: '时间压缩',
        description: '',
        currency: 'energy',
        baseCost: '50',
        costGrowth: 8,
        maxLevel: 8,
        unlockStage: 1,
        effects: [],
      },
      {
        id: 'stringModeGen',
        name: '弦模生成',
        description: '',
        currency: 'energy',
        baseCost: '25',
        costGrowth: 1,
        maxLevel: 999,
        unlockStage: 1,
        effects: [{ type: 'productionFlat', resourceId: 'stringModes', value: 1 }],
      },
    ],
    stages: [
      {
        id: 0,
        name: '奇点／普朗克时期',
        subtitle: '',
        goal: { resourceId: 'energy', amount: '100', description: '积累 100 Eₚ' },
      },
      {
        id: 1,
        name: '膨胀启动',
        subtitle: '',
        goal: { resourceId: 'energy', amount: '0', description: '宇宙时间达到 10⁻³⁶ 秒' },
      },
      {
        id: 2,
        name: '暴胀（待开发）',
        subtitle: '',
        goal: { resourceId: 'energy', amount: '0', description: '等待后续开发' },
      },
    ],
    startingResources: { energy: '0', stringModes: '0' },
    baseProduction: { energy: '1', stringModes: '0' },
    baseClick: { energy: '0', stringModes: '0' },
  }
}

export function createTestEngine(): GameEngine {
  return new GameEngine(makeTestConfig())
}
