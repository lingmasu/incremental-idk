import { defineStore } from 'pinia'
import { computed, markRaw, ref, shallowRef } from 'vue'
import { GAME_CONFIG, type Decimals, type ParticleId, type Phase, type ResourceId, type UpgradeId } from '../config'
import type { VisualSettings } from '../config/visualSettings'
import { GameEngine } from '../game/engine'
import { DEFAULT_SAVE_KEY, type DeserializeResult } from '../game/save'
import { SETTINGS_KEY, SaveController, type ImportOutcome } from '../game/saveController'
import { buildSnapshot, buildUniverseVisual, formatOffline, type UniverseVisual, type UniverseTransition } from '../game/snapshot'
import { settleOffline, shouldShowOfflineSummary, type OfflineSummary } from '../game/offline'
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
  const decimals = ref(saves.decimals)
  const lastSavedAt = ref(saves.lastSavedAt)
  const saveMessage = ref<string | null>(
    restored.status === 'restored' && restored.migrated ? '旧存档已迁移到 v4。' : null,
  )
  const offlineSummary = ref<ReturnType<typeof formatOffline> | null>(null)
  const phaseTransition = shallowRef<UniverseTransition | null>(null)
  const universeRevision = ref(0)
  const visualSettings = shallowRef(saves.visual)
  const revision = ref(0)
  let frameId: number | null = null
  let lastFrameAt: number | null = null
  let lastPublishAt = 0
  let hiddenAt: number | null = null
  let running = false

  function setOfflineSummary(result: OfflineSummary): void {
    if (result.reason === 'clock-rollback') {
      saveMessage.value = '检测到系统时间回拨，已跳过离线收益。'
    }
    offlineSummary.value = result.applied && shouldShowOfflineSummary(result) ? formatOffline(result, decimals.value) : null
  }

  if (restored.status === 'restored') setOfflineSummary(restored.offline)

  const snapshot = computed(() => {
    void revision.value
    return buildSnapshot(engine, { dev: devMode })
  })

  function publish(): void {
    revision.value += 1
  }

  function publishPhase(from: Phase, source?: UniverseVisual, cinematic = true): void {
    const to = engine.state.phase
    if (from !== to && cinematic) {
      checkpoint()
      phaseTransition.value = { from, to, source }
    }
    publish()
  }

  function frame(now: number): void {
    const before = engine.state.phase
    const source = before === '0C' ? snapshot.value.universeVisual : undefined
    tickVisible(now)
    if (before !== engine.state.phase || now - lastPublishAt >= PUBLISH_INTERVAL_MS) {
      lastPublishAt = now
      publishPhase(before, source)
    }
    if (saves.tickAutoSave()) {
      lastSavedAt.value = saves.lastSavedAt
      if (saveMessage.value?.startsWith('自动保存失败')) saveMessage.value = null
    }
    const autoSaveError = saves.consumeAutoSaveError()
    if (autoSaveError) saveMessage.value = autoSaveError
    frameId = requestAnimationFrame(frame)
  }

  function tickVisible(now: number): void {
    if (lastFrameAt !== null && now <= lastFrameAt) return
    if (lastFrameAt !== null) engine.tick((now - lastFrameAt) / 1000)
    lastFrameAt = now
  }

  function checkpoint(): void {
    if (!saves.autoSaveEnabled || saves.saveBlocked) return
    const result = saves.saveNow()
    if (result.ok) lastSavedAt.value = result.savedAt
    else saveMessage.value = '自动保存失败：' + result.message
  }

  function settleHidden(now: number): void {
    if (hiddenAt === null) return
    const before = engine.state.phase
    const offline = settleOffline(engine.state, engine.config, hiddenAt, now)
    hiddenAt = now
    if (offline.applied) {
      setOfflineSummary(offline)
      publishPhase(before, undefined, false)
    }
  }

  function onPageHide(): void {
    if (frameId !== null) cancelAnimationFrame(frameId)
    frameId = null
    const now = performance.now()
    if (hiddenAt !== null) settleHidden(now)
    else {
      const before = engine.state.phase
      tickVisible(now)
      publishPhase(before, undefined, false)
      hiddenAt = now
    }
    lastFrameAt = null
    checkpoint()
  }

  function onVisibilityChange(): void {
    if (document.hidden) {
      if (hiddenAt === null) onPageHide()
      return
    }
    if (hiddenAt !== null) {
      settleHidden(performance.now())
      hiddenAt = null
      checkpoint()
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
    window.addEventListener('pagehide', onPageHide)
    window.addEventListener('pageshow', onVisibilityChange)
    onVisibilityChange()
  }

  function stop(): void {
    running = false
    document.removeEventListener('visibilitychange', onVisibilityChange)
    window.removeEventListener('pagehide', onPageHide)
    window.removeEventListener('pageshow', onVisibilityChange)
    if (frameId !== null) cancelAnimationFrame(frameId)
    frameId = null
    hiddenAt = null
    lastFrameAt = null
  }

  function buy(id: UpgradeId): boolean {
    const phase = engine.state.phase
    const source = id === 'expansion' || id === 'strongForce' ? buildUniverseVisual(engine) : undefined
    const purchased = id === 'expansion' ? engine.startExpansion() : engine.buyUpgrade(id === 'spacetimeCurvature' ? 'curvature' : id)
    publishPhase(phase, source)
    return purchased
  }

  function unlockParticle(id: ParticleId): boolean {
    const phase = engine.state.phase
    const purchased = engine.unlockParticle(id)
    publishPhase(phase)
    return purchased
  }

  function condense(): boolean {
    const condensed = engine.condenseStringMode()
    publish()
    return condensed
  }

  function setDecimals(value: Decimals): void {
    saves.setDecimals(value)
    decimals.value = saves.decimals
    publish()
  }

  function setVisualSettings(value: VisualSettings): void {
    saves.setVisualSettings(value)
    visualSettings.value = saves.visual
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

  function resetSave(): boolean {
    const result = saves.hardReset()
    if (!result.ok) {
      saveMessage.value = '重置失败 · ' + result.message
      return false
    }
    loadError.value = null
    lastSavedAt.value = result.savedAt
    autoSaveEnabled.value = saves.autoSaveEnabled
    decimals.value = saves.decimals
    offlineSummary.value = null
    phaseTransition.value = null
    universeRevision.value++
    visualSettings.value = saves.visual
    saveMessage.value = '存档已重置，游戏已从头开始。'
    publish()
    return true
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
    offlineSummary.value = null
    phaseTransition.value = null
    universeRevision.value++
    autoSaveEnabled.value = saves.autoSaveEnabled
    decimals.value = saves.decimals
    publish()
    loadError.value = null
    lastSavedAt.value = saves.lastSavedAt
    const message = result.persisted ? '已导入并写入本地存档' : '已导入，尚未写入本地存档'
    saveMessage.value = message
    return result
  }

  function devInject(id: ResourceId, amount: string): void {
    if (!devMode) return
    engine.injectResource(id, amount)
    publish()
  }

  function devSetPhase(phase: Phase): void {
    if (!devMode || !engine.setPhase(phase)) return
    phaseTransition.value = null
    universeRevision.value++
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
    const source = buildUniverseVisual(engine)
    engine.simulate(seconds)
    publishPhase(before, source)
  }

  function devDumpState(): void {
    if (devMode) console.log('[dev] game state', saves.exportJson())
  }

  return {
    snapshot, phaseTransition, universeRevision, visualSettings, offlineSummary, decimals, storagePersistent, loadError, autoSaveEnabled,
    lastSavedAt, saveMessage, start, stop, buy, unlockParticle, condense,
    setDecimals, setVisualSettings, toggleAutoSave, saveNow, exportSaveJson, exportOriginalSaveText,
    confirmOverwrite, resetSave, checkImport, importSave, devInject, devSetPhase, devSetSpeed, devFastForward, devDumpState,
  }
})
