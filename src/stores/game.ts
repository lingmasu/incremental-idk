import { defineStore } from 'pinia'
import { computed, markRaw, ref } from 'vue'
import { GAME_CONFIG } from '../config'
import { GameEngine } from '../game/engine'
import { DEFAULT_SAVE_KEY, type DeserializeResult } from '../game/save'
import { SETTINGS_KEY, SaveController, type ImportOutcome } from '../game/saveController'
import { buildSnapshot, type GameSnapshot } from '../game/snapshot'
import { createBrowserSaveStorage } from '../storage/browserStorage'
import { D } from '../utils/bigNumber'

/** 界面刷新频率：逻辑每帧推进，展示值 10Hz 刷新以降低渲染压力 */
const PUBLISH_INTERVAL_MS = 100

/** 开发者模式使用独立存档键与设置键，不影响正式模式 */
const DEV_SAVE_KEY = `${DEFAULT_SAVE_KEY}.dev`
const DEV_SETTINGS_KEY = `${SETTINGS_KEY}.dev`

function detectDevMode(): boolean {
  if (typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).get('dev') === '1'
}

export const useGameStore = defineStore('game', () => {
  const engine = markRaw(new GameEngine(GAME_CONFIG))
  const devMode = detectDevMode()

  const { storage, persistent } = createBrowserSaveStorage()
  const storagePersistent = ref(persistent)

  const saveController = new SaveController({
    config: GAME_CONFIG,
    engine,
    storage,
    saveKey: devMode ? DEV_SAVE_KEY : DEFAULT_SAVE_KEY,
    settingsKey: devMode ? DEV_SETTINGS_KEY : SETTINGS_KEY,
  })

  const restoreOutcome = saveController.restore()

  const loadError = ref<string | null>(
    restoreOutcome.status === 'failed'
      ? `存档读取失败：${restoreOutcome.message}（原存档已保留，自动保存已暂停，请确认如何处理）`
      : null,
  )
  const autoSaveEnabled = ref(saveController.autoSaveEnabled)
  const lastSavedAt = ref<number | null>(saveController.lastSavedAt)
  const saveMessage = ref<string | null>(
    storagePersistent.value ? null : '当前浏览器禁止本地存储：进度无法持久化，关闭或刷新页面后会丢失。',
  )

  const revision = ref(0)

  let frameId: number | null = null
  let lastFrameAt = 0
  let lastPublishAt = 0
  let lastStageId = engine.state.stageId

  const snapshot = computed<GameSnapshot>(() => {
    void revision.value
    return buildSnapshot(engine, { dev: devMode })
  })

  function publish(): void {
    revision.value += 1
  }

  function frame(now: number): void {
    const dt = (now - lastFrameAt) / 1000
    lastFrameAt = now
    engine.tick(dt)

    const stageChanged = engine.state.stageId !== lastStageId
    if (stageChanged) {
      lastStageId = engine.state.stageId
      lastPublishAt = now
      publish()
    } else if (now - lastPublishAt >= PUBLISH_INTERVAL_MS) {
      lastPublishAt = now
      publish()
    }

    if (saveController.tickAutoSave()) {
      lastSavedAt.value = saveController.lastSavedAt
      // 自动保存恢复成功时清除此前的失败提示，避免误导
      if (saveMessage.value?.startsWith('自动保存失败')) saveMessage.value = null
    }
    const autoSaveError = saveController.consumeAutoSaveError()
    if (autoSaveError) saveMessage.value = autoSaveError

    frameId = requestAnimationFrame(frame)
  }

  function start(): void {
    if (frameId !== null) return
    lastFrameAt = performance.now()
    lastPublishAt = lastFrameAt
    frameId = requestAnimationFrame(frame)
  }

  function stop(): void {
    if (frameId !== null) cancelAnimationFrame(frameId)
    frameId = null
  }

  function excite(): void {
    engine.exciteString()
    publish()
  }

  function triggerExpansion(): void {
    engine.triggerExpansion()
    publish()
  }

  function generateStringMode(): void {
    engine.generateStringMode()
    publish()
  }

  function buy(upgradeId: string): void {
    engine.buyUpgrade(upgradeId)
    publish()
  }

  function toggleAutoSave(enabled: boolean): void {
    saveController.setAutoSave(enabled)
    autoSaveEnabled.value = enabled
    saveMessage.value = enabled
      ? '已开启自动保存（每 10 秒）'
      : '已关闭自动保存：仅在手动保存时写入'
  }

  function saveNow(): void {
    const outcome = saveController.saveNow()
    if (outcome.ok) {
      lastSavedAt.value = outcome.savedAt
      saveMessage.value = devMode ? '已保存到开发者存档' : '已手动保存'
      return
    }
    saveMessage.value = `保存失败：${outcome.message}`
  }

  function exportSaveJson(): string {
    saveMessage.value = '已导出当前进度（不会覆盖本地存档）'
    return saveController.exportJson()
  }

  /** 导出恢复失败时未能读取的原始存档文本，便于玩家覆盖前备份 */
  function exportOriginalSaveText(): string | null {
    const text = saveController.readOriginalSaveText()
    saveMessage.value = text === null ? '未能读取原存档内容' : '已导出原存档内容'
    return text
  }

  /** 玩家确认以当前进度覆盖无法恢复的原存档 */
  function confirmOverwrite(): void {
    const outcome = saveController.confirmOverwriteSave()
    if (!outcome.ok) {
      saveMessage.value = `保存失败：${outcome.message}`
      return
    }
    loadError.value = null
    lastSavedAt.value = outcome.savedAt
    saveMessage.value = '已覆盖原存档并保存当前进度'
  }

  function checkImport(text: string): DeserializeResult {
    const result = saveController.validateImport(text)
    if (!result.ok) saveMessage.value = `导入失败：${result.message}`
    return result
  }

  function importSave(text: string): ImportOutcome {
    const outcome = saveController.importFromText(text)
    if (!outcome.ok) {
      saveMessage.value = `导入失败：${outcome.message}`
      return outcome
    }
    publish()
    loadError.value = null
    lastSavedAt.value = saveController.lastSavedAt
    saveMessage.value = outcome.persisted
      ? '已导入并写入本地存档'
      : '已导入；自动保存已关闭，尚未写入本地存档'
    return outcome
  }

  function devInject(resourceId: string, amount: string): void {
    if (!devMode) return
    engine.injectResource(resourceId, D(amount))
    publish()
  }

  function devSetStage(stageId: number): void {
    if (!devMode) return
    engine.setStage(stageId)
    publish()
  }

  function devSetSpeed(multiplier: number): void {
    if (!devMode) return
    engine.setSpeedMultiplier(multiplier)
    publish()
  }

  function devFastForward(seconds: number): void {
    if (!devMode) return
    engine.simulate(seconds)
    publish()
  }

  function devDumpState(): void {
    if (!devMode) return
    // eslint-disable-next-line no-console
    console.log('[dev] game state', {
      stageId: engine.state.stageId,
      resources: Object.fromEntries(
        Object.entries(engine.state.resources).map(([id, value]) => [id, value.toString()]),
      ),
      upgradeLevels: engine.state.upgradeLevels,
      stats: engine.state.stats,
      universeTimePlanck: engine.state.universeTimePlanck.toString(),
      cosmicScale: engine.state.cosmicScale.toString(),
      expansionTriggered: engine.state.expansionTriggered,
      speed: engine.getSpeedMultiplier(),
    })
  }

  return {
    devMode,
    snapshot,
    storagePersistent,
    loadError,
    autoSaveEnabled,
    lastSavedAt,
    saveMessage,
    start,
    stop,
    excite,
    triggerExpansion,
    generateStringMode,
    buy,
    toggleAutoSave,
    saveNow,
    exportSaveJson,
    exportOriginalSaveText,
    confirmOverwrite,
    checkImport,
    importSave,
    devInject,
    devSetStage,
    devSetSpeed,
    devFastForward,
    devDumpState,
  }
})
