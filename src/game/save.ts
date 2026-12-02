import type { GameConfig } from '../config'
import { D, isDecimalText } from '../utils/bigNumber'
import { createInitialState } from './initialState'
import type { GameState, GameStats } from './types'

/** 存档结构版本号：结构变化时递增，并在 SAVE_MIGRATIONS 中补充迁移函数。 */
export const SAVE_SCHEMA_VERSION = 2

export const DEFAULT_SAVE_KEY = 'physics-game.save'

/** 浏览器与 Node 均可实现的最小存储接口，存档系统不直接接触浏览器本地存储。 */
export interface SaveStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface MemorySaveStorage extends SaveStorage {
  readonly data: Record<string, string>
}

/** 内存存储：用于测试，或在浏览器禁用本地存储时兜底。 */
export function createMemoryStorage(initial: Record<string, string> = {}): MemorySaveStorage {
  const data: Record<string, string> = { ...initial }
  return {
    data,
    getItem: (key) => (key in data ? data[key] : null),
    setItem: (key, value) => {
      data[key] = value
    },
    removeItem: (key) => {
      delete data[key]
    },
  }
}

export interface SavedGame {
  version: number
  savedAt: number
  stageId: number
  resources: Record<string, string>
  upgradeLevels: Record<string, number>
  stats: GameStats
  universeTimePlanck?: string
  cosmicScale?: string
  expansionTriggered?: boolean
}

export type SaveErrorCode = 'malformed' | 'invalid' | 'version-incompatible' | 'storage'

export type DeserializeResult =
  | { ok: true; savedAt: number; state: GameState }
  | { ok: false; code: SaveErrorCode; message: string }

export type MigrationResult =
  | { ok: true; data: Record<string, unknown>; version: number }
  | { ok: false; code: SaveErrorCode; message: string }

/**
 * 版本迁移函数：输入旧版本原始对象，返回版本号 +1 的对象。
 * 首版没有历史版本，迁移表为空；后续调整存档结构时在此登记。
 */
export type SaveMigration = (raw: Record<string, unknown>) => Record<string, unknown>

export const SAVE_MIGRATIONS: Record<number, SaveMigration> = {
  1: (raw) => {
    const data: Record<string, unknown> = { ...raw, version: 2 }
    if (!('universeTimePlanck' in data)) data.universeTimePlanck = '0'
    if (!('cosmicScale' in data)) data.cosmicScale = '1'
    if (!('expansionTriggered' in data)) data.expansionTriggered = (data.stageId as number) >= 1
    // 旧存档的 particles 资源映射为 stringModes
    const resources = data.resources as Record<string, string> | undefined
    if (resources && 'particles' in resources && !('stringModes' in resources)) {
      resources.stringModes = resources.particles
      delete resources.particles
    }
    return data
  },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function invalid(message: string): DeserializeResult {
  return { ok: false, code: 'invalid', message }
}

export function serializeGameState(state: GameState, savedAt: number): SavedGame {
  const resources: Record<string, string> = {}
  for (const [id, value] of Object.entries(state.resources)) {
    resources[id] = value.toString()
  }
  return {
    version: SAVE_SCHEMA_VERSION,
    savedAt,
    stageId: state.stageId,
    resources,
    upgradeLevels: { ...state.upgradeLevels },
    stats: { ...state.stats },
    universeTimePlanck: state.universeTimePlanck.toString(),
    cosmicScale: state.cosmicScale.toString(),
    expansionTriggered: state.expansionTriggered,
  }
}

export function serializeSaveJson(state: GameState, savedAt: number): string {
  return JSON.stringify(serializeGameState(state, savedAt), null, 2)
}

/** 校验并执行版本迁移；targetVersion 便于测试迁移链，正常调用使用当前版本。 */
export function migrateSaveData(raw: unknown, targetVersion = SAVE_SCHEMA_VERSION): MigrationResult {
  if (!isRecord(raw)) return { ok: false, code: 'invalid', message: '存档格式不是对象' }

  const rawVersion = raw.version
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) {
    return { ok: false, code: 'invalid', message: '存档版本号无效' }
  }
  if (rawVersion > targetVersion) {
    return {
      ok: false,
      code: 'version-incompatible',
      message: `存档版本 ${rawVersion} 高于当前支持的版本 ${targetVersion}`,
    }
  }

  let data = raw
  let version = rawVersion
  while (version < targetVersion) {
    const migration = SAVE_MIGRATIONS[version]
    if (!migration) {
      return { ok: false, code: 'invalid', message: `缺少从版本 ${version} 升级的迁移函数` }
    }
    try {
      data = migration(data)
    } catch {
      return { ok: false, code: 'invalid', message: `版本 ${version} 的迁移执行失败` }
    }
    if (!isRecord(data)) return { ok: false, code: 'invalid', message: '迁移后的存档格式无效' }
    const nextVersion = data.version
    if (
      typeof nextVersion !== 'number' ||
      !Number.isInteger(nextVersion) ||
      nextVersion <= version
    ) {
      return { ok: false, code: 'invalid', message: '迁移函数未正确更新版本号' }
    }
    version = nextVersion
  }
  if (version !== targetVersion) {
    return {
      ok: false,
      code: 'version-incompatible',
      message: `存档版本 ${version} 高于当前支持的版本 ${targetVersion}`,
    }
  }

  return { ok: true, data, version }
}

/** 校验并迁移原始存档对象；任何校验失败都不会改动传入数据。 */
export function deserializeSave(raw: unknown, config: GameConfig): DeserializeResult {
  const migration = migrateSaveData(raw)
  if (!migration.ok) return migration
  const data = migration.data

  const savedAt = data.savedAt
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt) || savedAt < 0) {
    return invalid('保存时间戳无效')
  }

  const stageId = data.stageId
  if (
    typeof stageId !== 'number' ||
    !Number.isInteger(stageId) ||
    !config.stages.some((stage) => stage.id === stageId)
  ) {
    return invalid('阶段 ID 无效')
  }

  const rawResources = data.resources
  if (!isRecord(rawResources)) return invalid('资源数据缺失或格式错误')
  const state = createInitialState(config)

  for (const [resourceId, rawAmount] of Object.entries(rawResources)) {
    if (!(resourceId in state.resources)) return invalid(`未知资源：${resourceId}`)
    if (typeof rawAmount !== 'string' || !isDecimalText(rawAmount)) {
      return invalid(`资源 ${resourceId} 的数量格式无效`)
    }
    const amount = D(rawAmount)
    if (amount.isNan() || !amount.isFinite() || amount.lt(0)) {
      return invalid(`资源 ${resourceId} 的数量非法`)
    }
    state.resources[resourceId] = amount
  }
  state.stageId = stageId

  const rawLevels = data.upgradeLevels
  if (rawLevels !== undefined) {
    if (!isRecord(rawLevels)) return invalid('升级等级数据格式错误')
    const upgradeById = new Map(config.upgrades.map((upgrade) => [upgrade.id, upgrade]))
    for (const [upgradeId, rawLevel] of Object.entries(rawLevels)) {
      const upgrade = upgradeById.get(upgradeId)
      if (!upgrade) return invalid(`未知升级：${upgradeId}`)
      if (
        typeof rawLevel !== 'number' ||
        !Number.isInteger(rawLevel) ||
        rawLevel < 0 ||
        rawLevel > upgrade.maxLevel
      ) {
        return invalid(`升级 ${upgradeId} 的等级非法`)
      }
      state.upgradeLevels[upgradeId] = rawLevel
    }
  }

  const rawStats = data.stats
  if (rawStats !== undefined) {
    if (!isRecord(rawStats)) return invalid('统计数据格式错误')
    const { playTimeSeconds, manualExcitations } = rawStats
    if (playTimeSeconds !== undefined) {
      if (
        typeof playTimeSeconds !== 'number' ||
        !Number.isFinite(playTimeSeconds) ||
        playTimeSeconds < 0
      ) {
        return invalid('游玩时间非法')
      }
      state.stats.playTimeSeconds = playTimeSeconds
    }
    if (manualExcitations !== undefined) {
      if (
        typeof manualExcitations !== 'number' ||
        !Number.isInteger(manualExcitations) ||
        manualExcitations < 0
      ) {
        return invalid('手动激发次数非法')
      }
      state.stats.manualExcitations = manualExcitations
    }
  }

  // 第0阶段新增字段（v2），缺失时使用默认值
  if (typeof data.universeTimePlanck === 'string' && isDecimalText(data.universeTimePlanck)) {
    const val = D(data.universeTimePlanck)
    if (val.isFinite() && val.gte(0)) state.universeTimePlanck = val
  }
  if (typeof data.cosmicScale === 'string' && isDecimalText(data.cosmicScale)) {
    const val = D(data.cosmicScale)
    if (val.isFinite() && val.gte(0)) state.cosmicScale = val
  }
  if (typeof data.expansionTriggered === 'boolean') {
    state.expansionTriggered = data.expansionTriggered
  } else {
    state.expansionTriggered = stageId >= 1
  }

  return { ok: true, savedAt, state }
}

/** 解析 JSON 文本并校验；文本损坏返回 malformed，内容非法返回 invalid。 */
export function parseSaveJson(text: string, config: GameConfig): DeserializeResult {
  if (typeof text !== 'string' || text.trim() === '') {
    return { ok: false, code: 'malformed', message: '存档内容为空' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, code: 'malformed', message: '存档不是有效的 JSON' }
  }
  return deserializeSave(parsed, config)
}
