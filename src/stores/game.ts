import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef } from 'vue'
import { GAME_CONFIG, type ParticleId, type Phase, type ResourceId, type UpgradeId } from '../config'
import { GameEngine } from '../game/engine'
import { DEFAULT_SAVE_KEY, type DeserializeResult } from '../game/save'
import { SETTINGS_KEY, SaveController, type ImportOutcome } from '../game/saveController'
import { buildSnapshot, describePurchase, formatOffline } from '../game/snapshot'
import type { AdvancementMode, OfflineResult } from '../game/types'
import { createBrowserSaveStorage } from '../storage/browserStorage'

const PUBLISH_INTERVAL_MS = 100
const DEV_SAVE_KEY = DEFAULT_SAVE_KEY + '.dev'
const DEV_SETTINGS_KEY = SETTINGS_KEY + '.dev'

function detectDevMode(): boolean {
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('dev') === '1'
}

export const useGameStore = defineStore('game', () => {
  const engine = markRaw(new GameEngine(GAME_CONFIG))
  const devMode = detectDevMode()
  const { storage, persistent } = createBrowserSaveStorage()
  const storagePersistent = ref(persistent)
  const saves = new SaveController({
    config: GAME_CONFIG, engine, storage,
    saveKey: devMode ? DEV_SAVE_KEY : DEFAULT_SAVE_KEY,
    settingsKey: devMode ? DEV_SETTINGS_KEY : SETTINGS_KEY,
  })
  const restored = saves.restore()

  const loadError = ref(restored.status === 'failed' ? '存档读取失败 · ' + restored.message : null)
  const autoSaveEnabled = ref(saves.autoSaveEnabled)
  const advancementMode = ref(saves.advancementMode)
  const lastSavedAt = ref(saves.lastSavedAt)
  const saveMessage = ref<string | null>(
    restored.status === 'restored' ? restored.notice : null,
  )
  const offlineSummary = ref<ReturnType<typeof formatOffline> | null>(null)
  const phaseTransition = shallowRef<{ from: Phase; to: Phase; sourceEnergy?: number } | null>(null)
  const revision = ref(0)
  let frameId: number | null = null
  let lastFrameAt = 0
  let lastPublishAt = 0
  let hiddenAt: number | null = null
  let running = false

  function setOfflineSummary(result: OfflineResult | null): void {
    offlineSummary.value = result && result.seconds >= 1 ? formatOffline(result) : null
  }

  if (restored.status === 'restored') setOfflineSummary(restored.offline)

  const snapshot = computed(() => {
    void revision.value
    return buildSnapshot(engine, { dev: devMode })
  })

  function publish(): void {
    revision.value += 1
  }

  function publishPhase(from: Phase, sourceEnergy?: number): void {
    publish()
    const to = engine.state.phase
    if (from !== to) phaseTransition.value = { from, to, sourceEnergy }
  }

  function frame(now: number): void {
    const before = engine.state.phase
    engine.tick((now - lastFrameAt) / 1000)
    lastFrameAt = now
    if (before !== engine.state.phase || now - lastPublishAt >= PUBLISH_INTERVAL_MS) {
      lastPublishAt = now
      publishPhase(before)
    }
    if (saves.tickAutoSave()) {
      lastSavedAt.value = saves.lastSavedAt
      if (saveMessage.value?.startsWith('自动保存失败')) saveMessage.value = null
    }
    const autoSaveError = saves.consumeAutoSaveError()
    if (autoSaveError) saveMessage.value = autoSaveError
    frameId = requestAnimationFrame(frame)
  }

  function onVisibilityChange(): void {
    if (document.hidden) {
      if (frameId !== null) cancelAnimationFrame(frameId)
      frameId = null
      hiddenAt ??= Date.now()
      return
    }
    if (hiddenAt !== null) {
      setOfflineSummary(engine.settleOffline((Date.now() - hiddenAt) / 1000))
      hiddenAt = null
      publish()
    }
    if (frameId === null) {
      lastFrameAt = performance.now()
      lastPublishAt = lastFrameAt
      frameId = requestAnimationFrame(frame)
    }
  }

  function start(): void {
    if (running) return
    running = true
    document.addEventListener('visibilitychange', onVisibilityChange)
    onVisibilityChange()
  }

  function stop(): void {
    running = false
    document.removeEventListener('visibilitychange', onVisibilityChange)
    if (frameId !== null) cancelAnimationFrame(frameId)
    frameId = null
    hiddenAt = null
  }

  function buy(id: UpgradeId, authorizedEnergy?: string): boolean {
    const phase = engine.state.phase
    const sourceEnergy = id === 'expansion' ? snapshot.value.visual.energyIntensity : undefined
    const purchased = engine.buyUpgrade(id, authorizedEnergy)
    publishPhase(phase, sourceEnergy)
    return purchased
  }

  function buyParticle(id: ParticleId, authorizedEnergy?: string): boolean {
    const phase = engine.state.phase
    const purchased = engine.buyParticle(id, authorizedEnergy)
    publishPhase(phase)
    return purchased
  }

  function getUpgradeOffer(id: UpgradeId) {
    const quote = engine.getUpgradeQuote(id)
    return quote ? describePurchase(quote, GAME_CONFIG) : null
  }

  function getParticleOffer(id: ParticleId) {
    return describePurchase(engine.getParticleQuote(id), GAME_CONFIG)
  }

  function condense(count: 1 | 10): void {
    engine.condenseManually(count)
    publish()
  }

  function setAutoCondense(enabled: boolean): void {
    engine.setAutoCondense(enabled)
    publish()
  }

  function setAdvancementMode(mode: AdvancementMode): void {
    const phase = engine.state.phase
    saves.setAdvancementMode(mode)
    advancementMode.value = mode
    publishPhase(phase)
  }

  function breakthrough(): void {
    if (advancementMode.value !== 'manual') return
    const phase = engine.state.phase
    engine.breakthrough()
    publishPhase(phase)
  }

  function toggleAutoSave(enabled: boolean): void {
    saves.setAutoSave(enabled)
    autoSaveEnabled.value = enabled
    saveMessage.value = enabled ? '已开启自动保存（每 10 秒）' : '已关闭自动保存'
  }

  function saveNow(): void {
    const result = saves.saveNow()
    if (!result.ok) {
      saveMessage.value = '保存失败 · ' + result.message
      return
    }
    lastSavedAt.value = result.savedAt
    saveMessage.value = devMode ? '已保存到开发者存档' : '已手动保存'
  }

  function exportSaveJson(): string {
    saveMessage.value = '已导出当前进度'
    return saves.exportJson()
  }

  function exportOriginalSaveText(): string | null {
    const text = saves.readOriginalSaveText()
    saveMessage.value = text === null ? '未能读取原存档内容' : '已导出原存档内容'
    return text
  }

  function confirmOverwrite(): void {
    const result = saves.confirmOverwriteSave()
    if (!result.ok) {
      saveMessage.value = '保存失败 · ' + result.message
      return
    }
    loadError.value = null
    lastSavedAt.value = result.savedAt
    saveMessage.value = '已覆盖原存档并保存当前进度'
  }

  function checkImport(text: string): DeserializeResult {
    const result = saves.validateImport(text)
    if (!result.ok) saveMessage.value = '导入失败 · ' + result.message
    return result
  }

  function importSave(text: string): ImportOutcome {
    const result = saves.importFromText(text)
    if (!result.ok) {
      saveMessage.value = '导入失败 · ' + result.message
      return result
    }
    setOfflineSummary(result.offline)
    publish()
    loadError.value = null
    lastSavedAt.value = saves.lastSavedAt
    const message = result.persisted ? '已导入并写入本地存档' : '已导入，尚未写入本地存档'
    saveMessage.value = result.notice ? message + '。' + result.notice : message
    return result
  }

  function devInject(id: ResourceId, amount: string): void {
    if (!devMode) return
    engine.injectResource(id, amount)
    publish()
  }

  function devSetPhase(phase: Phase): void {
    if (!devMode || !engine.setDevPhase(phase)) return
    publish()
  }

  function devSetSpeed(multiplier: number): void {
    if (!devMode) return
    engine.setSpeedMultiplier(multiplier)
    publish()
  }

  function devFastForward(seconds: number): void {
    if (!devMode) return
    const before = engine.state.phase
    engine.simulate(seconds)
    publishPhase(before)
  }

  function devDumpState(): void {
    if (devMode) console.log('[dev] game state', saves.exportJson())
  }

  return {
    snapshot, phaseTransition, offlineSummary, advancementMode, storagePersistent, loadError, autoSaveEnabled,
    lastSavedAt, saveMessage, start, stop, buy, buyParticle, getUpgradeOffer, getParticleOffer, condense,
    setAutoCondense, setAdvancementMode, breakthrough, toggleAutoSave, saveNow, exportSaveJson, exportOriginalSaveText,
    confirmOverwrite, checkImport, importSave, devInject, devSetPhase, devSetSpeed, devFastForward, devDumpState,
  }
})
