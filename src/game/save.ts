import { NAMES } from '../config/names'
import { PARTICLES, PHASES, isStarterParticle, type GameConfig, type Phase } from '../config'
import { D, isDecimalText, type Decimal } from '../utils/bigNumber'
import { createInitialState } from './initialState'
import { countCompletedParticles } from './stages'
import type { GameState } from './types'

export const SAVE_SCHEMA_VERSION = 3
export const DEFAULT_SAVE_KEY = 'physics-game.save'

export interface SaveStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface MemorySaveStorage extends SaveStorage {
  readonly data: Record<string, string>
}

export function createMemoryStorage(initial: Record<string, string> = {}): MemorySaveStorage {
  const data: Record<string, string> = { ...initial }
  return {
    data,
    getItem: key => Object.hasOwn(data, key) ? data[key] : null,
    setItem: (key, value) => { data[key] = value },
    removeItem: key => { delete data[key] },
  }
}

export interface SavedGame {
  version: number
  savedAt: number
  phase: Phase
  resources: Record<string, string>
  upgradeLevels: GameState['upgradeLevels']
  particles: Record<string, string>
  unlockedParticles: GameState['unlockedParticles']
  firstParticle: GameState['firstParticle']
  autoCondense: boolean
  reheatProgress: string
  stats: GameState['stats']
}

export type SaveErrorCode = 'malformed' | 'invalid' | 'version-incompatible' | 'storage'
type SaveFailure = { ok: false; code: SaveErrorCode; message: string }

export type DeserializeResult =
  | { ok: true; savedAt: number; state: GameState; notice: string | null; migrated: boolean }
  | SaveFailure

export type MigrationResult =
  | { ok: true; data: Record<string, unknown>; version: number }
  | SaveFailure

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonnegativeDecimal(value: unknown): Decimal | null {
  if (typeof value !== 'string' || !isDecimalText(value)) return null
  const amount = D(value)
  return amount.isFinite() && amount.gte(0) ? amount : null
}

function invalid(message: string): SaveFailure {
  return { ok: false, code: 'invalid', message }
}

class IncompatibleLegacySave extends Error {}

export type SaveMigration = (raw: Record<string, unknown>) => Record<string, unknown>

export const SAVE_MIGRATIONS: Record<number, SaveMigration> = {
  1: raw => {
    const resources = raw.resources
    if (!isRecord(resources)) throw new Error('资源格式错误')
    const mapped = { ...resources }
    if (Object.hasOwn(resources, 'particles')) {
      const oldParticles = nonnegativeDecimal(resources.particles)
      if (!oldParticles || oldParticles.gt(0)) {
        throw new IncompatibleLegacySave(`v1 旧粒子存量无法可靠映射为新版${NAMES.resources.stringModes}或${NAMES.catalog}。请保留原存档。`)
      }
      delete mapped.particles
    }
    return { ...raw, version: 2, resources: mapped, expansionTriggered: raw.expansionTriggered ?? (raw.stageId === 1) }
  },
  2: raw => {
    const levels = raw.upgradeLevels ?? {}
    const resources = raw.resources
    if (!isRecord(levels) || !isRecord(resources)) throw new Error('旧版存档格式错误')
    const gravity = levels.gravity ?? 0
    const incompatible = (raw.stageId !== 0 && raw.stageId !== 1) ||
      (raw.expansionTriggered !== undefined && raw.expansionTriggered !== (raw.stageId === 1)) ||
      (gravity !== 0 && gravity !== 1) || (raw.stageId === 1 && gravity !== 1) ||
      Object.entries(levels).some(([id, level]) => id !== 'gravity' && level !== 0)
    if (incompatible) {
      throw new IncompatibleLegacySave(`旧版阶段或升级进度无法可靠换算为新版${NAMES.curvatureShort}与${NAMES.strongForceShort}。请保留原存档。`)
    }
    const phase = raw.stageId === 0 ? '0A' : '0B'
    return {
      ...serializeGameState(createInitialState(), 0),
      savedAt: raw.savedAt,
      phase,
      resources: { energy: '0', stringModes: '0', ...resources },
      upgradeLevels: { gravity, spacetimeCurvature: 0, inflation: 0 },
      stats: raw.stats ?? { playTimeSeconds: 0 },
    }
  },
}

export function serializeGameState(state: GameState, savedAt: number): SavedGame {
  return {
    version: SAVE_SCHEMA_VERSION,
    savedAt,
    phase: state.phase,
    resources: { energy: state.resources.energy.toString(), stringModes: state.resources.stringModes.toString() },
    upgradeLevels: { ...state.upgradeLevels },
    particles: Object.fromEntries(PARTICLES.map(({ id }) => [id, state.particles[id].toString()])),
    unlockedParticles: { ...state.unlockedParticles },
    firstParticle: state.firstParticle,
    autoCondense: state.autoCondense,
    reheatProgress: state.reheatProgress.toString(),
    stats: { ...state.stats },
  }
}

export function serializeSaveJson(state: GameState, savedAt: number): string {
  return JSON.stringify(serializeGameState(state, savedAt), null, 2)
}

export function migrateSaveData(raw: unknown, targetVersion = SAVE_SCHEMA_VERSION): MigrationResult {
  if (!isRecord(raw)) return invalid('存档格式不是对象')
  const rawVersion = raw.version
  if (typeof rawVersion !== 'number' || !Number.isInteger(rawVersion) || rawVersion < 1) return invalid('存档版本号无效')
  if (rawVersion > targetVersion) return { ok: false, code: 'version-incompatible', message: '存档版本高于当前支持的版本' }

  let data = raw
  let version = rawVersion
  while (version < targetVersion) {
    const migration = SAVE_MIGRATIONS[version]
    if (!migration) return invalid('缺少从版本 ' + version + ' 升级的迁移函数')
    try {
      data = migration(data)
    } catch (error) {
      if (error instanceof IncompatibleLegacySave) return { ok: false, code: 'version-incompatible', message: error.message }
      return invalid('版本 ' + version + ' 的迁移执行失败')
    }
    if (!isRecord(data) || data.version !== version + 1) return invalid('迁移函数未正确更新版本号')
    version += 1
  }
  return { ok: true, data, version }
}

export function deserializeSave(raw: unknown, config: GameConfig): DeserializeResult {
  const migration = migrateSaveData(raw)
  if (!migration.ok) return migration
  const data = migration.data
  const savedAt = data.savedAt
  if (typeof savedAt !== 'number' || !Number.isFinite(savedAt) || savedAt < 0) return invalid('保存时间戳无效')
  const phase = PHASES.find(value => value === data.phase)
  if (!phase) return invalid('阶段无效')
  const state = createInitialState()
  state.phase = phase
  if (!isRecord(data.resources) || Object.keys(data.resources).some(id => !Object.hasOwn(state.resources, id))) {
    return invalid('资源数据格式错误或含未知资源')
  }
  for (const id of ['energy', 'stringModes'] as const) {
    const amount = nonnegativeDecimal(data.resources[id])
    if (!amount) return invalid('资源数量非法 · ' + id)
    state.resources[id] = amount
  }

  let corrected = false
  if (!isRecord(data.upgradeLevels) || Object.keys(data.upgradeLevels).some(id => !Object.hasOwn(state.upgradeLevels, id))) {
    return invalid('升级等级数据格式错误或含未知升级')
  }
  for (const id of ['gravity', 'spacetimeCurvature', 'inflation'] as const) {
    const rawLevel = data.upgradeLevels[id]
    if (typeof rawLevel !== 'number' || !Number.isInteger(rawLevel)) return invalid('升级等级非法 · ' + id)
    const maximum = config.upgrades.find(upgrade => upgrade.id === id)!.maxLevel
    const normalized = Math.min(maximum, Math.max(0, rawLevel))
    corrected ||= normalized !== rawLevel
    state.upgradeLevels[id] = normalized
  }
  if (!isRecord(data.particles) || !isRecord(data.unlockedParticles) ||
      Object.keys(data.particles).some(id => !Object.hasOwn(state.particles, id)) ||
      Object.keys(data.unlockedParticles).some(id => !Object.hasOwn(state.unlockedParticles, id))) {
    return invalid('粒子数据格式错误或含未知类型')
  }
  let hasParticles = false
  for (const { id } of PARTICLES) {
    const amount = nonnegativeDecimal(data.particles[id] ?? '0')
    const unlocked = data.unlockedParticles[id] ?? false
    if (!amount || typeof unlocked !== 'boolean') return invalid('粒子库存或解锁记录非法 · ' + id)
    const normalized = unlocked ? amount.max(config.balance.particleBatch) : amount
    corrected ||= !normalized.eq(amount) || !Object.hasOwn(data.particles, id) || !Object.hasOwn(data.unlockedParticles, id)
    state.particles[id] = normalized
    state.unlockedParticles[id] = unlocked
    hasParticles ||= normalized.gt(0)
  }
  if (data.firstParticle !== null) {
    if (isStarterParticle(data.firstParticle) && state.unlockedParticles[data.firstParticle]) state.firstParticle = data.firstParticle
    else corrected = true
  }

  if (typeof data.autoCondense !== 'boolean') return invalid('自动凝聚设置非法')
  if (typeof data.reheatProgress !== 'string' || !isDecimalText(data.reheatProgress)) return invalid(NAMES.stages['0D'] + '进度非法')
  const rawProgress = D(data.reheatProgress)
  if (!rawProgress.isFinite()) return invalid(NAMES.stages['0D'] + '进度非法')
  state.reheatProgress = rawProgress.max(0).min(1)
  const originalLevels = state.upgradeLevels
  let phaseIndex = PHASES.indexOf(phase)
  if (originalLevels.spacetimeCurvature > 0) phaseIndex = Math.max(phaseIndex, 1)
  if (originalLevels.inflation > 0) phaseIndex = Math.max(phaseIndex, 2)
  if (hasParticles && phaseIndex < 3) return invalid(`${NAMES.stages['0D']}前的存档含${NAMES.catalog}库存，无法确认进度`)
  state.phase = PHASES[phaseIndex]
  corrected ||= phase !== state.phase
  if (phaseIndex >= 1 && originalLevels.gravity !== 1) {
    originalLevels.gravity = 1
    corrected = true
  }
  if (phaseIndex >= 2) {
    const fullCurvature = config.upgrades.find(upgrade => upgrade.id === 'spacetimeCurvature')!.maxLevel
    corrected ||= originalLevels.spacetimeCurvature !== fullCurvature
    originalLevels.spacetimeCurvature = fullCurvature
  }
  if (phaseIndex >= 3) state.reheatProgress = D(1)
  else if (phaseIndex < 2) state.reheatProgress = D(0)
  corrected ||= !state.reheatProgress.eq(rawProgress)
  state.autoCondense = state.phase === '0C' && data.autoCondense
  corrected ||= state.autoCondense !== data.autoCondense
  if (state.phase === 'complete' && countCompletedParticles(state, config) !== PARTICLES.length) {
    return invalid(`已结算的存档缺少完整的${NAMES.catalog}记录`)
  }

  if (!isRecord(data.stats)) return invalid('统计数据格式错误')
  const playTime = data.stats.playTimeSeconds ?? 0
  if (typeof playTime !== 'number' || !Number.isFinite(playTime) || playTime < 0) return invalid('游玩时间非法')
  state.stats.playTimeSeconds = playTime
  const migrated = isRecord(raw) && raw.version !== SAVE_SCHEMA_VERSION
  const notice = corrected ? '存档数据已校正。' : migrated ? '已迁移兼容的旧版存档。旧版存档期间未计入新版离线收益。' : null
  return { ok: true, savedAt, state, notice, migrated }
}

export function parseSaveJson(text: string, config: GameConfig): DeserializeResult {
  if (typeof text !== 'string' || text.trim() === '') return { ok: false, code: 'malformed', message: '存档内容为空' }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, code: 'malformed', message: '存档不是有效的 JSON' }
  }
  return deserializeSave(parsed, config)
}
