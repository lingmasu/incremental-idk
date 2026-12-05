import type { Decimals, GameConfig } from '../config'
import { isDecimals } from '../config'
import { DEFAULT_VISUAL_SETTINGS, normalizeVisualSettings, type VisualSettings } from '../config/visualSettings'
import type { GameEngine } from './engine'
import { createInitialState } from './initialState'
import { settleOffline, type OfflineSummary } from './offline'
import {
  DEFAULT_SAVE_KEY,
  parseSaveJson,
  serializeSaveJson,
  type DeserializeResult,
  type SaveErrorCode,
  type SaveStorage,
} from './save'

export const AUTO_SAVE_INTERVAL_MS = 10_000

export const SETTINGS_KEY = `${DEFAULT_SAVE_KEY}.settings`

/**
 * 存档协调器：串联引擎、存储与自动保存策略。
 * 不依赖 Vue / DOM；本地存储等实现由调用方通过 SaveStorage 注入。
 */
export interface SaveControllerOptions {
  config: GameConfig
  engine: GameEngine
  storage: SaveStorage
  /** 正式存档键；开发者模式应传入独立的键，避免污染正式进度 */
  saveKey?: string
  settingsKey?: string
  autoSaveIntervalMs?: number
  now?: () => number
}

export type RestoreOutcome =
  | { status: 'empty' }
  | { status: 'restored'; savedAt: number; offline: OfflineSummary; migrated: boolean }
  | { status: 'failed'; code: SaveErrorCode; message: string }

export type SaveOutcome =
  | { ok: true; savedAt: number }
  | { ok: false; message: string }

export type ImportOutcome =
  | { ok: true; savedAt: number; persisted: boolean }
  | { ok: false; code: SaveErrorCode; message: string }

interface SettingsFile {
  autoSave: boolean
  decimals: Decimals
  updatedAt?: number
  visual?: VisualSettings
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export class SaveController {
  private readonly config: GameConfig
  private readonly engine: GameEngine
  private readonly storage: SaveStorage
  private readonly saveKey: string
  private readonly settingsKey: string
  private readonly autoSaveIntervalMs: number
  private readonly now: () => number

  /** 自动保存开关（同时保存在设置键与游戏存档中） */
  autoSaveEnabled: boolean

  /** 全局小数位数 2/3/4 */
  decimals: Decimals
  visual: VisualSettings
  private settingsUpdatedAt: number | undefined

  /** 最近一次成功写入本地存档的时间戳；null 表示当前进度尚未写入 */
  lastSavedAt: number | null = null

  /** 存档恢复失败后的详情；非空时表示已暂停所有写入 */
  private restoreFailure: { code: SaveErrorCode; message: string } | null = null
  private autoSaveErrorMessage: string | null = null
  private lastPersistAt: number

  /** 是否因存档恢复失败而暂停所有写入（自动保存与手动保存） */
  get saveBlocked(): boolean {
    return this.restoreFailure !== null
  }

  constructor(options: SaveControllerOptions) {
    this.config = options.config
    this.engine = options.engine
    this.storage = options.storage
    this.saveKey = options.saveKey ?? DEFAULT_SAVE_KEY
    this.settingsKey = options.settingsKey ?? SETTINGS_KEY
    this.autoSaveIntervalMs = options.autoSaveIntervalMs ?? AUTO_SAVE_INTERVAL_MS
    this.now = options.now ?? Date.now
    const settings = this.readSettings()
    this.autoSaveEnabled = settings.autoSave
    this.decimals = settings.decimals
    this.visual = normalizeVisualSettings(settings.visual)
    this.settingsUpdatedAt = settings.updatedAt
    this.engine.state.settings = { autoSave: settings.autoSave, decimals: settings.decimals }
    this.lastPersistAt = this.now()
  }

  /**
   * 从本地存档恢复进度。
   * 失败时保持引擎当前状态、不清除原存档，并进入「保存暂停」状态，
   * 直到玩家显式确认覆盖（confirmOverwriteSave）或用有效存档覆盖导入。
   */
  restore(): RestoreOutcome {
    let raw: string | null
    try {
      raw = this.storage.getItem(this.saveKey)
    } catch {
      this.blockSaving('storage', '无法读取本地存档')
      return { status: 'failed', code: 'storage', message: '无法读取本地存档' }
    }
    if (raw === null) {
      this.clearRestoreFailure()
      return { status: 'empty' }
    }

    const result = parseSaveJson(raw, this.config)
    if (!result.ok) {
      this.blockSaving(result.code, result.message)
      return { status: 'failed', code: result.code, message: result.message }
    }

    const localSettings = this.readSettings()
    if (!result.hasSettings || (localSettings.updatedAt ?? -1) >= result.savedAt) {
      result.state.settings = { autoSave: localSettings.autoSave, decimals: localSettings.decimals }
    }
    this.engine.loadState(result.state)
    this.applyStateSettings()
    this.lastSavedAt = result.savedAt
    this.lastPersistAt = this.now()
    this.clearRestoreFailure()
    const offline = settleOffline(this.engine.state, this.config, result.savedAt, this.now())
    if (this.autoSaveEnabled && (offline.applied || result.migrated)) this.saveNow()
    return { status: 'restored', savedAt: this.lastSavedAt, offline, migrated: result.migrated }
  }

  /** 立即写入本地存档（手动保存或导入后按开关触发）；保存被暂停时拒绝写入。 */
  saveNow(): SaveOutcome {
    if (this.saveBlocked) {
      return { ok: false, message: '存档恢复失败，请先确认如何处理原存档' }
    }
    const savedAt = this.now()
    try {
      this.storage.setItem(this.saveKey, serializeSaveJson(this.engine.state, savedAt))
    } catch {
      return { ok: false, message: '写入本地存档失败' }
    }
    this.lastSavedAt = savedAt
    this.lastPersistAt = savedAt
    this.persistSettings()
    return { ok: true, savedAt }
  }

  /**
   * 玩家显式确认「以当前进度覆盖无法恢复的原存档」。
   * 解除保存暂停并立即写入一次，避免确认后仍处于未保存状态。
   */
  confirmOverwriteSave(): SaveOutcome {
    const previousFailure = this.restoreFailure
    this.clearRestoreFailure()
    const result = this.saveNow()
    if (!result.ok) this.restoreFailure = previousFailure
    return result
  }

  /** 读取未恢复成功的原始存档文本（用于覆盖前备份）；不存在或读取失败返回 null。 */
  readOriginalSaveText(): string | null {
    try {
      return this.storage.getItem(this.saveKey)
    } catch {
      return null
    }
  }

  /**
   * 由游戏循环周期调用：开关开启、未暂停且距上次写入满间隔时才保存。
   * 返回是否实际写入；写入失败可通过 consumeAutoSaveError 读取并在界面提示。
   */
  tickAutoSave(): boolean {
    if (this.saveBlocked) return false
    if (!this.autoSaveEnabled) return false
    if (this.now() - this.lastPersistAt < this.autoSaveIntervalMs) return false
    const outcome = this.saveNow()
    if (!outcome.ok) {
      // 写入失败时顺延一个间隔再重试，避免每帧重复写
      this.lastPersistAt = this.now()
      this.autoSaveErrorMessage = `自动保存失败：${outcome.message}`
      return false
    }
    this.autoSaveErrorMessage = null
    return true
  }

  /** 读取并清除一次自动保存失败提示，避免界面每帧重复显示。 */
  consumeAutoSaveError(): string | null {
    const message = this.autoSaveErrorMessage
    this.autoSaveErrorMessage = null
    return message
  }

  setAutoSave(enabled: boolean): void {
    this.autoSaveEnabled = enabled
    this.engine.state.settings.autoSave = enabled
    this.persistSettings()
  }

  setDecimals(decimals: Decimals): void {
    if (!isDecimals(decimals)) return
    this.decimals = decimals
    this.engine.state.settings.decimals = decimals
    this.persistSettings()
  }

  setVisualSettings(visual: VisualSettings): void {
    this.visual = normalizeVisualSettings(visual)
    // Changing the picture must not affect which copy of gameplay settings wins on restore.
    this.persistSettings(false)
  }

  /** 硬重置：清空进度回到 0A，恢复默认设置并立即重写存档。 */
  hardReset(): SaveOutcome {
    const state = createInitialState(this.config)
    const savedAt = this.now()
    try {
      this.storage.setItem(this.saveKey, serializeSaveJson(state, savedAt))
    } catch {
      return { ok: false, message: '写入本地存档失败，原进度已保留' }
    }
    this.clearRestoreFailure()
    this.engine.loadState(state)
    this.engine.setSpeedMultiplier(1)
    this.applyStateSettings()
    this.visual = { ...DEFAULT_VISUAL_SETTINGS }
    this.lastSavedAt = savedAt
    this.lastPersistAt = savedAt
    this.autoSaveErrorMessage = null
    this.persistSettings()
    return { ok: true, savedAt }
  }

  /** 导出当前进度为 JSON 文本；只读，不修改本地存档。 */
  exportJson(): string {
    return serializeSaveJson(this.engine.state, this.now())
  }

  /** 只校验导入文本，不应用、不写入。 */
  validateImport(text: string): DeserializeResult {
    return parseSaveJson(text, this.config)
  }

  /**
   * 应用导入的存档（先校验后替换）。
   * 自动保存开启时立即持久化；关闭时不写入，需玩家手动保存。
   */
  importFromText(text: string): ImportOutcome {
    const result = parseSaveJson(text, this.config)
    if (!result.ok) return { ok: false, code: result.code, message: result.message }

    this.engine.loadState(result.state)
    this.applyStateSettings()
    this.lastPersistAt = this.now()
    this.clearRestoreFailure()

    let persisted = false
    if (this.autoSaveEnabled) {
      persisted = this.saveNow().ok
    }
    if (!persisted) this.persistSettings()
    // 未写入本地时，当前内存状态与本地存档不一致，界面应显示为未保存
    if (!persisted) this.lastSavedAt = null
    return { ok: true, savedAt: result.savedAt, persisted }
  }

  private applyStateSettings(): void {
    this.autoSaveEnabled = this.engine.state.settings.autoSave
    this.decimals = this.engine.state.settings.decimals
  }

  private persistSettings(updateTimestamp = true): void {
    if (updateTimestamp) this.settingsUpdatedAt = this.now()
    const settings: SettingsFile = {
      autoSave: this.autoSaveEnabled,
      decimals: this.decimals,
      updatedAt: this.settingsUpdatedAt,
      visual: this.visual,
    }
    try {
      this.storage.setItem(this.settingsKey, JSON.stringify(settings))
    } catch {
      // 设置写入失败不影响游戏进行
    }
  }

  private blockSaving(code: SaveErrorCode, message: string): void {
    this.restoreFailure = { code, message }
  }

  private clearRestoreFailure(): void {
    this.restoreFailure = null
  }

  private readSettings(): SettingsFile {
    try {
      const raw = this.storage.getItem(this.settingsKey)
      if (raw === null) return { autoSave: true, decimals: 2 }
      const parsed: unknown = JSON.parse(raw)
      if (!isRecord(parsed)) return { autoSave: true, decimals: 2 }
      return {
        autoSave: typeof parsed.autoSave === 'boolean' ? parsed.autoSave : true,
        decimals: isDecimals(parsed.decimals) ? parsed.decimals : 2,
        updatedAt: typeof parsed.updatedAt === 'number' && Number.isFinite(parsed.updatedAt) ? parsed.updatedAt : undefined,
        visual: normalizeVisualSettings(parsed.visual),
      }
    } catch {
      return { autoSave: true, decimals: 2 }
    }
  }
}
