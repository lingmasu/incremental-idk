import { NAMES } from './names'
import type { ResourceDef } from './types'

export const RESOURCES: ResourceDef[] = [
  {
    id: 'energy',
    name: NAMES.resources.energy,
    symbol: NAMES.units.energy,
    description: `普朗克${NAMES.resources.energy}，宇宙演化的基础资源。`,
  },
  {
    id: 'stringModes',
    name: NAMES.resources.stringModes,
    symbol: NAMES.units.stringModes,
    description: `弦的振动模式，用于解锁粒子类型。${NAMES.strongForceShort}解锁前不稳定，会衰减。`,
  },
]
