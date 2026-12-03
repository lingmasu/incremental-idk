import type { GameConfig, Phase } from '../config'
import { UNIVERSE_TIME_SECONDS, isDecimals, isParticleId, isPhase } from '../config'
import { NAMES } from '../config/names'
import { D, isDecimalText, type Decimal } from '../utils/bigNumber'
import { createInitialState } from './initialState'
import { allParticlesProduced, getUnlockedParticleCount, isGroupCompleted } from './phase0'
import type { GameState, GameStats } from './types'

/** 存档结构版本号：结构变化时递增，并在 SAVE_MIGRATIONS 中补充迁移函数。 */
export const SAVE_SCHEMA_VERSION = 4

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
  phase: Phase
  energy: string
  universeTime: string
  stringModes: number
  gravityUnlocked: boolean
  compressionLevel: number
  inflationLevel: number
  reheatProgress: string
  particles: Record<string, string>
  unlockedParticles: Record<string, boolean>
  stats: GameStats
  settings: {
    autoSave: boolean
    decimals: number
  }
}

export type SaveErrorCode = 'malformed' | 'invalid' | 'version-incompatible' | 'storage'

export type DeserializeResult =
  | { ok: true; savedAt: number; state: GameState; migrated: boolean; hasSettings: boolean }
  | { ok: false; code: SaveErrorCode; message: string }

export type MigrationResult =
  | { ok: true; data: Record<string, unknown>; version: number }
  | { ok: false; code: SaveErrorCode; message: string }

/**
 * 版本迁移函数：输入旧版本原始对象，返回版本号 +1 的对象。
 * v1 → v2：补齐第0阶段宇宙字段，并把旧的 particles 资源映射为 stringModes。
 * v2 → v3：从通用升级/资源结构迁移到显式子阶段、18 种粒子与理论配置。
 * v3 → v4：宇宙时间由阶段锚点改为随流速累积的显式字段。
 */
export type SaveMigration = (raw: Record<string, unknown>) => Record<string, unknown>

export const SAVE_MIGRATIONS: Record<number, SaveMigration> = {
  1: (raw) => {
    const data: Record<string, unknown> = { ...raw, version: 2 }
    if (!('universeTimePlanck' in data)) data.universeTimePlanck = '0'
    if (!('cosmicScale' in data)) data.cosmicScale = '1'
    if (!('expansionTriggered' in data)) data.expansionTriggered = (data.stageId as number) >= 1
    if (!isRecord(data.resources)) throw new Error('旧资源格式错误')
    const resources = { ...data.resources }
    if (Object.hasOwn(resources, 'particles')) {
      const amount = readDecimal(resources.particles, NAMES.catalog)
      if (!amount.ok || Object.hasOwn(resources, 'stringModes')) throw new Error('旧资源格式冲突')
      resources.stringModes = resources.particles
      delete resources.particles
    }
    return { ...data, resources }
  },
  2: (raw) => {
    if (!isRecord(raw.resources) || (raw.upgradeLevels !== undefined && !isRecord(raw.upgradeLevels)) ||
        (raw.stageId !== 0 && raw.stageId !== 1 && raw.stageId !== 2)) throw new Error('旧阶段或资源格式错误')
    const oldResources = raw.resources
    const oldLevels = raw.upgradeLevels ?? {}
    const oldStage = raw.stageId
    const oldStats = isRecord(raw.stats) ? raw.stats : {}

    let phase: Phase = '0A'
    if (oldStage >= 2) phase = '0C'
    else if (oldStage === 1) phase = '0B'

    const gravity = oldLevels.gravity ?? Number(oldStage > 0)
    const curvature = oldLevels.spacetimeCurvature ?? 0
    if ((gravity !== 1 && gravity !== 0) || (oldStage > 0 && gravity !== 1) ||
        typeof curvature !== 'number' || !Number.isInteger(curvature) || curvature < 0 ||
        Object.entries(oldLevels).some(([id, level]) => id !== 'gravity' && id !== 'spacetimeCurvature' && level !== 0)) {
      throw new Error('旧升级无法安全转换')
    }
    const gravityUnlocked = gravity === 1
    let compressionLevel = Math.min(8, curvature)
    if (phase === '0C') compressionLevel = 8

    const energy = oldResources.energy ?? '0'
    const stringModes = migrateStringStock(oldResources.stringModes ?? '0')

    const playTimeSeconds =
      typeof oldStats.playTimeSeconds === 'number' && oldStats.playTimeSeconds >= 0
        ? oldStats.playTimeSeconds
        : 0

    const data: Record<string, unknown> = {
      version: 3,
      savedAt: raw.savedAt,
      phase,
      energy,
      stringModes,
      gravityUnlocked,
      compressionLevel,
      inflationLevel: 0,
      reheatProgress: '0',
      particles: {},
      unlockedParticles: {},
      stats: {
        playTimeSeconds,
        firstCompletedGroup: null,
        phase0CompletedAtSeconds: null,
      },
      settings: raw.settings,
    }
    return data
  },
  3: (raw) => {
    const phase = raw.phase
    if (Object.hasOwn(raw, 'resources') || Object.hasOwn(raw, 'upgradeLevels')) {
      return migrateJujutsuV3(raw)
    }
    let universeTime: string = UNIVERSE_TIME_SECONDS.planck
    if (phase === '0B') universeTime = UNIVERSE_TIME_SECONDS.expansion
    else if (phase === '0C') universeTime = UNIVERSE_TIME_SECONDS.strongForce
    else if (phase === '0D' || phase === 'complete') universeTime = UNIVERSE_TIME_SECONDS.reheat
    const { stringModes, inflationLevel } = raw
    return {
      ...raw, version: 4, universeTime,
      stringModes: typeof stringModes === 'number' ? Math.floor(stringModes) : stringModes,
      inflationLevel: inflationLevel === 2 || inflationLevel === 3 ? 1 : inflationLevel,
    }
  },
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function migrateStringStock(value: unknown): number {
  const stock = readDecimal(value, NAMES.resources.stringModes)
  if (!stock.ok) throw new Error(stock.message)
  return stock.value.floor().min(Number.MAX_SAFE_INTEGER).toNumber()
}

function migrateJujutsuV3(raw: Record<string, unknown>): Record<string, unknown> {
  const { resources, upgradeLevels: levels, phase: savedPhase } = raw
  if (!isRecord(resources) || !isRecord(levels) || !isPhase(savedPhase) ||
      ['energy', 'compressionLevel', 'gravityUnlocked', 'universeTime', 'stringModes', 'inflationLevel'].some(key => Object.hasOwn(raw, key))) {
    throw new Error('咒术版旧存档结构不完整或混用了两种结构')
  }
  if (Object.keys(resources).some(key => key !== 'energy' && key !== 'stringModes') ||
      Object.keys(levels).some(key => key !== 'gravity' && key !== 'spacetimeCurvature' && key !== 'inflation')) {
    throw new Error('咒术版旧存档含未知资源或升级')
  }
  const energy = readDecimal(resources.energy, NAMES.resources.energy)
  const reheat = readDecimal(raw.reheatProgress, NAMES.stages['0D'])
  if (!energy.ok || !reheat.ok || (levels.gravity !== 0 && levels.gravity !== 1) ||
      typeof levels.spacetimeCurvature !== 'number' || !Number.isInteger(levels.spacetimeCurvature) ||
      levels.spacetimeCurvature < 0 || levels.spacetimeCurvature > 8 ||
      typeof levels.inflation !== 'number' || !Number.isInteger(levels.inflation) ||
      levels.inflation < 0 || levels.inflation > 3) throw new Error('旧等级或资源非法')

  let phase = savedPhase
  if (phase === '0A' && levels.spacetimeCurvature > 0) phase = '0B'
  if ((phase === '0A' || phase === '0B') && levels.inflation > 0) phase = '0C'

  // Preserve the value last shown by the old Jujutsu stage clock.
  let exponent = -32
  if (phase === '0A') exponent = energy.value.div(50).min(1).sub(44).toNumber()
  if (phase === '0B') exponent = -43 + 7 * levels.spacetimeCurvature / 8
  if (phase === '0C') exponent = reheat.value.min(1).mul(4).sub(36).toNumber()

  const stats = raw.stats ?? { playTimeSeconds: 0 }
  if (!isRecord(stats)) throw new Error('旧统计数据非法')
  return {
    version: 4, savedAt: raw.savedAt, phase, energy: resources.energy,
    universeTime: (Number.isInteger(exponent) ? D('1e' + exponent) : D(10).pow(exponent)).toString(),
    stringModes: migrateStringStock(resources.stringModes), gravityUnlocked: levels.gravity === 1 || phase !== '0A',
    compressionLevel: levels.spacetimeCurvature, inflationLevel: Number(levels.inflation > 0),
    reheatProgress: raw.reheatProgress, particles: raw.particles, unlockedParticles: raw.unlockedParticles,
    stats: { firstCompletedGroup: null, phase0CompletedAtSeconds: null, ...stats }, settings: raw.settings,
  }
}

function invalid(message: string): DeserializeResult {
  return { ok: false, code: 'invalid', message }
}

function readDecimal(
  value: unknown,
  label: string,
): { ok: true; value: Decimal } | { ok: false; message: string } {
  if (typeof value !== 'string' || !isDecimalText(value)) {
    return { ok: false, message: `${label}格式无效` }
  }
  const parsed = D(value)
  if (parsed.isNan() || !parsed.isFinite() || parsed.lt(0)) {
    return { ok: false, message: `${label}非法` }
  }
  return { ok: true, value: parsed }
}

export function serializeGameState(state: GameState, savedAt: number): SavedGame {
  const particles: Record<string, string> = {}
  for (const [id, value] of Object.entries(state.particles)) {
    particles[id] = value.toString()
  }

  return {
    version: SAVE_SCHEMA_VERSION,
    savedAt,
    phase: state.phase,
    energy: state.energy.toString(),
    universeTime: state.universeTime.toString(),
    stringModes: state.stringModes,
    gravityUnlocked: state.gravityUnlocked,
    compressionLevel: state.compressionLevel,
    inflationLevel: state.inflationLevel,
    reheatProgress: state.reheatProgress.toString(),
    particles,
    unlockedParticles: { ...state.unlockedParticles },
    stats: { ...state.stats },
    settings: { ...state.settings },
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

function readStats(raw: unknown, fallback: GameStats): GameStats | string {
  if (raw === undefined) return fallback
  if (!isRecord(raw)) return '统计数据格式错误'
  const playTime = raw.playTimeSeconds
  if (
    typeof playTime !== 'number' ||
    !Number.isFinite(playTime) ||
    playTime < 0
  ) {
    return '游玩时间非法'
  }
  const firstGroup = raw.firstCompletedGroup
  if (firstGroup !== null && typeof firstGroup !== 'string') {
    return '首个完成组格式非法'
  }
  const completedAt = raw.phase0CompletedAtSeconds
  if (
    completedAt !== null &&
    (typeof completedAt !== 'number' || !Number.isFinite(completedAt) || completedAt < 0)
  ) {
    return '完成时间非法'
  }
  return {
    playTimeSeconds: playTime,
    firstCompletedGroup: firstGroup,
    phase0CompletedAtSeconds: completedAt,
  }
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

  if (!isPhase(data.phase)) return invalid('阶段标识无效')
  const phase = data.phase

  const energy = readDecimal(data.energy, '能量')
  if (!energy.ok) return invalid(energy.message)

  const universeTime = readDecimal(
    data.universeTime,
    '宇宙时间',
  )
  if (!universeTime.ok) return invalid(universeTime.message)

  if (
    typeof data.stringModes !== 'number' ||
    !Number.isInteger(data.stringModes) ||
    data.stringModes < 0
  ) {
    return invalid('弦模数量非法')
  }

  if (typeof data.gravityUnlocked !== 'boolean') return invalid('引力解锁状态非法')

  if (
    typeof data.compressionLevel !== 'number' ||
    !Number.isInteger(data.compressionLevel) ||
    data.compressionLevel < 0 ||
    data.compressionLevel > config.phase0.curvatureMaxLevel
  ) {
    return invalid('时空曲率等级非法')
  }

  if (
    typeof data.inflationLevel !== 'number' ||
    !Number.isInteger(data.inflationLevel) ||
    data.inflationLevel < 0 ||
    data.inflationLevel > config.phase0.inflationMaxLevel
  ) {
    return invalid('空间暴胀等级非法')
  }

  const reheat = readDecimal(data.reheatProgress, '再加热进度')
  if (!reheat.ok || reheat.value.gt(1)) return invalid('再加热进度非法')

  const rawParticles = data.particles
  if (!isRecord(rawParticles)) return invalid('粒子库存数据缺失或格式错误')
  const rawUnlocked = data.unlockedParticles
  if (!isRecord(rawUnlocked)) return invalid('粒子解锁数据缺失或格式错误')

  const state = createInitialState(config)
  state.phase = phase
  state.energy = energy.value
  state.universeTime = universeTime.value
  state.stringModes = data.stringModes
  state.gravityUnlocked = data.gravityUnlocked
  state.compressionLevel = data.compressionLevel
  state.inflationLevel = data.inflationLevel
  state.reheatProgress = reheat.value

  for (const key of Object.keys(rawParticles)) {
    if (!isParticleId(config, key)) return invalid(`未知粒子：${key}`)
  }
  for (const [key, value] of Object.entries(rawUnlocked)) {
    if (!isParticleId(config, key)) return invalid(`未知粒子解锁项：${key}`)
    if (typeof value !== 'boolean') return invalid(`粒子 ${key} 的解锁状态非法`)
  }

  for (const particle of config.particles) {
    const rawAmount = rawParticles[particle.id]
    let amount = D(0)
    if (rawAmount !== undefined) {
      if (typeof rawAmount !== 'string' || !isDecimalText(rawAmount)) {
        return invalid(`粒子 ${particle.id} 的数量格式无效`)
      }
      amount = D(rawAmount)
      if (amount.isNan() || !amount.isFinite() || amount.lt(0)) {
        return invalid(`粒子 ${particle.id} 的数量非法`)
      }
    }
    const unlocked = rawUnlocked[particle.id] === true
    state.particles[particle.id] = amount
    state.unlockedParticles[particle.id] = unlocked
  }

  const stats = readStats(data.stats, createInitialState(config).stats)
  if (typeof stats === 'string') return invalid(stats)
  state.stats = stats

  const rawSettings = data.settings
  if (rawSettings !== undefined) {
    if (!isRecord(rawSettings)) return invalid('设置数据格式错误')
    if (rawSettings.autoSave !== undefined && typeof rawSettings.autoSave !== 'boolean') {
      // 设置项损坏时回落到默认值，不因此判定整份存档损坏
      state.settings.autoSave = true
    } else {
      state.settings.autoSave =
        typeof rawSettings.autoSave === 'boolean' ? rawSettings.autoSave : true
    }
    // 小数位数非法时按设计回落到默认 2 位，而不是让整份存档失效
    state.settings.decimals = isDecimals(rawSettings.decimals) ? rawSettings.decimals : 2
  }

  // —— 载入修正：等级、进度与阶段一致性 ——
  if (
    (state.phase === '0C' || state.phase === '0D' || state.phase === 'complete') &&
    state.compressionLevel < config.phase0.curvatureMaxLevel
  ) {
    state.compressionLevel = config.phase0.curvatureMaxLevel
  }

  if (state.phase === '0C' && state.reheatProgress.gte(1)) {
    state.phase = '0D'
    state.energy = D(0)
  }
  if (state.phase === '0D' || state.phase === 'complete') {
    state.reheatProgress = D(1)
  }

  const migrated = isRecord(raw) && raw.version !== SAVE_SCHEMA_VERSION
  const firstGroup = config.particleGroups[0]
  if (migrated && state.stats.firstCompletedGroup === null && firstGroup && isGroupCompleted(state, firstGroup)) {
    state.stats.firstCompletedGroup = firstGroup.id
  }

  // 弦模累计上限：当前持有 + 已解锁粒子数 ≤ 18
  const unlockedCount = getUnlockedParticleCount(state, config)
  const maxHeld = Math.max(0, config.phase0.stringModeCap - unlockedCount)
  if (state.stringModes > maxHeld) state.stringModes = maxHeld

  if (state.phase === 'complete') {
    if (!allParticlesProduced(state, config)) {
      // 声明完成但库存不足：降级到 0D，避免界面显示虚假完成
      state.phase = '0D'
    } else {
      state.energy = D(0)
      if (state.stats.phase0CompletedAtSeconds === null) {
        state.stats.phase0CompletedAtSeconds = state.stats.playTimeSeconds
      }
    }
  }

  if (state.phase === '0D' && allParticlesProduced(state, config)) {
    state.phase = 'complete'
    state.energy = D(0)
    if (state.stats.phase0CompletedAtSeconds === null) {
      state.stats.phase0CompletedAtSeconds = state.stats.playTimeSeconds
    }
    if (!state.stats.firstCompletedGroup) {
      state.stats.firstCompletedGroup = config.particleGroups[0]?.id ?? null
    }
  }

  return { ok: true, savedAt, state, migrated, hasSettings: data.settings !== undefined }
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
