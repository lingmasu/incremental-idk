import { describe, expect, it } from 'vitest'
import { getCurrentParticleGroup } from '../src/game/stages'
import { GameEngine } from '../src/game/engine'
import {
  DEFAULT_SAVE_KEY,
  SAVE_MIGRATIONS,
  SAVE_SCHEMA_VERSION,
  createMemoryStorage,
  deserializeSave,
  migrateSaveData,
  parseSaveJson,
  serializeGameState,
  serializeSaveJson,
  type SaveStorage,
} from '../src/game/save'
import { AUTO_SAVE_INTERVAL_MS, SETTINGS_KEY, SaveController } from '../src/game/saveController'
import { D, Decimal } from '../src/utils/bigNumber'
import { fillParticleBatches, makeTestConfig } from './fixtures'

const config = makeTestConfig()

function createHarness(options: {
  storage?: SaveStorage
  saveKey?: string
  settingsKey?: string
  autoSaveIntervalMs?: number
} = {}) {
  const storage = options.storage ?? createMemoryStorage()
  const engine = new GameEngine(config)
  let current = 1_700_000_000_000
  const controller = new SaveController({
    config,
    engine,
    storage,
    saveKey: options.saveKey,
    settingsKey: options.settingsKey,
    autoSaveIntervalMs: options.autoSaveIntervalMs,
    now: () => current,
  })
  return {
    storage,
    engine,
    controller,
    advance: (ms: number) => {
      current += ms
    },
  }
}

/** 每次写入都抛错的存储，用于模拟配额不足/隐私模式写入失败 */
function createFailingStorage(): SaveStorage & { data: Record<string, string> } {
  const base = createMemoryStorage()
  return {
    get data() {
      return base.data
    },
    getItem: (key) => base.getItem(key),
    setItem: () => {
      throw new Error('QuotaExceededError')
    },
    removeItem: (key) => base.removeItem(key),
  }
}

function makeSampleState() {
  const engine = new GameEngine(config)
  engine.state.resources['energy'] = D('1e1e6')
  engine.state.resources['stringModes'] = D('123.456789')
  engine.setDevPhase('0C')
  engine.state.upgradeLevels.inflation = 2
  engine.state.reheatProgress = D('0.125')
  engine.state.stats.playTimeSeconds = 987.5
  return engine.state
}

describe('重置存档', () => {
  it.each([true, false])('清空当前槽并从 0A 开始，保留设置（自动保存 %s）', autoSave => {
    const saveKey = DEFAULT_SAVE_KEY + '.dev'
    const settingsKey = SETTINGS_KEY + '.dev'
    const run = createHarness({ saveKey, settingsKey })
    run.controller.setAutoSave(autoSave)
    run.controller.setAdvancementMode('manual')
    run.engine.loadState(makeSampleState())
    run.engine.setSpeedMultiplier(25)
    expect(run.controller.saveNow().ok).toBe(true)
    run.storage.setItem(DEFAULT_SAVE_KEY, '正式存档')
    const settings = run.storage.getItem(settingsKey)
    run.advance(AUTO_SAVE_INTERVAL_MS)

    expect(run.controller.resetSave()).toEqual({ ok: true })
    expect(run.engine.state).toEqual(new GameEngine(config).state)
    expect(run.engine.getSpeedMultiplier()).toBe(1)
    expect(run.controller.lastSavedAt).toBeNull()
    expect(run.storage.getItem(saveKey)).toBeNull()
    expect(run.storage.getItem(DEFAULT_SAVE_KEY)).toBe('正式存档')
    expect(run.storage.getItem(settingsKey)).toBe(settings)
    expect(run.controller.tickAutoSave()).toBe(false)
    const reopened = createHarness({ storage: run.storage, saveKey, settingsKey })
    expect(reopened.controller.restore()).toEqual({ status: 'empty' })
    expect(reopened.controller.autoSaveEnabled).toBe(autoSave)
    expect(reopened.controller.advancementMode).toBe('manual')
    run.advance(AUTO_SAVE_INTERVAL_MS)
    expect(run.controller.tickAutoSave()).toBe(autoSave)
  })

  it('允许玩家重置损坏的存档并恢复自动保存', () => {
    const run = createHarness()
    run.storage.setItem(DEFAULT_SAVE_KEY, '损坏的存档')
    expect(run.controller.restore().status).toBe('failed')
    expect(run.controller.resetSave().ok).toBe(true)
    expect(run.controller.saveBlocked).toBe(false)
    run.advance(AUTO_SAVE_INTERVAL_MS)
    expect(run.controller.tickAutoSave()).toBe(true)
  })

  it('删除失败时保留内存进度和原存档', () => {
    const storage = createMemoryStorage()
    const run = createHarness({
      storage: {
        ...storage,
        removeItem() { throw new Error('Cannot remove key') },
      },
    })
    const progress = makeSampleState()
    run.engine.loadState(progress)
    expect(run.controller.saveNow().ok).toBe(true)
    const original = storage.getItem(DEFAULT_SAVE_KEY)
    const lastSavedAt = run.controller.lastSavedAt

    expect(run.controller.resetSave().ok).toBe(false)
    expect(run.engine.state).toBe(progress)
    expect(storage.getItem(DEFAULT_SAVE_KEY)).toBe(original)
    expect(run.controller.lastSavedAt).toBe(lastSavedAt)
  })
})

describe('存档序列化', () => {
  it('大数往返一致，保留真实进度而省略派生状态', () => {
    const state = makeSampleState()
    const saved = serializeGameState(state, 111)
    expect(saved.version).toBe(SAVE_SCHEMA_VERSION)
    expect(typeof saved.resources['energy']).toBe('string')

    const result = deserializeSave(JSON.parse(JSON.stringify(saved)), config)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.savedAt).toBe(111)
    expect(result.state.resources['energy'].eq(state.resources['energy'])).toBe(true)
    expect(result.state.resources['stringModes'].eq(state.resources['stringModes'])).toBe(true)
    expect(result.state.phase).toBe('0C')
    expect(result.state.reheatProgress.eq('0.125')).toBe(true)
    expect(result.state.upgradeLevels).toEqual({ gravity: 1, spacetimeCurvature: 8, inflation: 2 })
    expect(result.state.stats.playTimeSeconds).toBe(987.5)
    expect(saved).not.toHaveProperty('universeTimePlanck')
    expect(saved).not.toHaveProperty('cosmicScale')
    expect(saved).not.toHaveProperty('expansionTriggered')
  })

  it.each(['0', '0.0004', '123.456789', '1e308', '1e400', '1e1e6', '1e1e9'])(
    '数量 %s 精确恢复',
    (amount) => {
      const engine = new GameEngine(config)
      engine.state.resources['stringModes'] = D(amount)
      const saved = serializeGameState(engine.state, 1)
      const result = deserializeSave(saved, config)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.state.resources['stringModes'].eq(D(amount))).toBe(true)
    },
  )

  it.each<[number, number, string]>([
    [2, 400, 'ee400'],
    [3, 400, 'eee400'],
    [4, 400, 'eeee400'],
    [5, 400, 'eeeee400'],
    [6, 400, '(e^6)400'],
    [2, -400, 'ee-400'],
    [6, -400, '(e^6)-400'],
  ])('层级值 layer=%i mag=%i 往返精确恢复（%s）', (layer, mag, text) => {
    const engine = new GameEngine(config)
    const value = Decimal.fromComponents(1, layer, mag)
    engine.state.resources['stringModes'] = value
    const saved = serializeGameState(engine.state, 1)

    expect(saved.resources['stringModes']).toBe(text)
    const parsed = JSON.parse(JSON.stringify(saved))
    const result = deserializeSave(parsed, config)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.state.resources['stringModes'].eq(value)).toBe(true)
  })

  it('空值与非法 JSON 返回 malformed', () => {
    expect(parseSaveJson('', config).ok).toBe(false)
    expect(parseSaveJson('{broken', config)).toMatchObject({ ok: false, code: 'malformed' })
  })
})

describe('自动保存', () => {
  it('满 10 秒才写入一次', () => {
    const harness = createHarness()
    harness.advance(AUTO_SAVE_INTERVAL_MS - 1)
    expect(harness.controller.tickAutoSave()).toBe(false)
    expect(harness.storage.getItem(DEFAULT_SAVE_KEY)).toBeNull()

    harness.advance(1)
    expect(harness.controller.tickAutoSave()).toBe(true)
    const raw = harness.storage.getItem(DEFAULT_SAVE_KEY)
    expect(raw).not.toBeNull()
    expect(JSON.parse(raw as string).savedAt).toBe(1_700_000_000_000 + AUTO_SAVE_INTERVAL_MS)

    harness.advance(AUTO_SAVE_INTERVAL_MS - 1)
    expect(harness.controller.tickAutoSave()).toBe(false)
  })

  it('关闭后不再自动写入，且开关在重新实例化后保留', () => {
    const harness = createHarness()
    harness.engine.state.resources['energy'] = D(50)
    harness.controller.saveNow()
    const savedBefore = harness.storage.getItem(DEFAULT_SAVE_KEY)

    harness.controller.setAutoSave(false)
    expect(JSON.parse(harness.storage.getItem(SETTINGS_KEY) as string)).toEqual({ autoSave: false, advancementMode: 'auto' })

    harness.advance(AUTO_SAVE_INTERVAL_MS * 6)
    expect(harness.controller.tickAutoSave()).toBe(false)
    expect(harness.storage.getItem(DEFAULT_SAVE_KEY)).toBe(savedBefore)

    const restored = new SaveController({
      config,
      engine: new GameEngine(config),
      storage: harness.storage,
    })
    expect(restored.autoSaveEnabled).toBe(false)
  })

  it('写入失败时自动保存给出可消费的错误提示', () => {
    const harness = createHarness({ storage: createFailingStorage() })
    harness.advance(AUTO_SAVE_INTERVAL_MS)

    expect(harness.controller.tickAutoSave()).toBe(false)
    expect(harness.controller.consumeAutoSaveError()).toContain('自动保存失败')
    // 提示只消费一次，避免界面每帧重复显示
    expect(harness.controller.consumeAutoSaveError()).toBeNull()

    expect(harness.controller.saveNow()).toMatchObject({ ok: false })
  })
})

describe('手动保存与恢复', () => {
  it('保存后在新实例中恢复进度与时间戳', () => {
    const origin = createHarness()
    origin.engine.state.resources['energy'] = D('7.5')
    origin.engine.state.upgradeLevels['gravity'] = 1
    const outcome = origin.controller.saveNow()
    expect(outcome.ok).toBe(true)

    const restored = createHarness({ storage: origin.storage })
    const restore = restored.controller.restore()
    expect(restore.status).toBe('restored')
    if (restore.status !== 'restored') return
    expect(restore.savedAt).toBe(outcome.ok ? outcome.savedAt : -1)
    expect(restored.engine.state.resources['energy'].eq('7.5')).toBe(true)
    expect(restored.engine.state.upgradeLevels['gravity']).toBe(1)
    expect(restored.controller.lastSavedAt).toBe(restore.savedAt)
  })

  it('无存档时返回 empty 且不改动初始状态', () => {
    const harness = createHarness()
    expect(harness.controller.restore()).toEqual({ status: 'empty' })
    expect(harness.engine.state.resources['energy'].eq(0)).toBe(true)
  })
})

describe('导入与导出', () => {
  it('导出只读，不覆盖本地存档', () => {
    const harness = createHarness()
    harness.engine.state.resources['energy'] = D('321')
    harness.controller.saveNow()
    const before = harness.storage.getItem(DEFAULT_SAVE_KEY)

    const exported = harness.controller.exportJson()
    expect(JSON.parse(exported).resources.energy).toBe('321')
    expect(harness.storage.getItem(DEFAULT_SAVE_KEY)).toBe(before)
  })

  it('自动保存开启时导入立即持久化', () => {
    const source = createHarness()
    source.engine.state.resources['energy'] = D('321')
    const exported = source.controller.exportJson()

    const target = createHarness()
    expect(target.controller.autoSaveEnabled).toBe(true)
    const outcome = target.controller.importFromText(exported)
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.persisted).toBe(true)
    expect(target.engine.state.resources['energy'].eq('321')).toBe(true)
    expect(target.storage.getItem(DEFAULT_SAVE_KEY)).not.toBeNull()
  })

  it('自动保存关闭时导入不写入，需手动保存', () => {
    const source = createHarness()
    source.engine.state.resources['energy'] = D('321')
    const exported = source.controller.exportJson()

    const target = createHarness()
    target.controller.setAutoSave(false)
    const outcome = target.controller.importFromText(exported)
    expect(outcome.ok).toBe(true)
    if (!outcome.ok) return
    expect(outcome.persisted).toBe(false)
    expect(target.engine.state.resources['energy'].eq('321')).toBe(true)
    expect(target.storage.getItem(DEFAULT_SAVE_KEY)).toBeNull()
    expect(target.controller.lastSavedAt).toBeNull()

    expect(target.controller.saveNow().ok).toBe(true)
    expect(target.storage.getItem(DEFAULT_SAVE_KEY)).not.toBeNull()
  })

  it('导入失败不破坏当前状态与本地存档', () => {
    const harness = createHarness()
    harness.engine.state.resources['energy'] = D('55')
    harness.controller.saveNow()
    const before = harness.storage.getItem(DEFAULT_SAVE_KEY)

    const outcome = harness.controller.importFromText('{"version":1,"savedAt":1,"stageId":0,"resources":{"energy":"-1"}}')
    expect(outcome).toMatchObject({ ok: false, code: 'invalid' })
    expect(harness.engine.state.resources['energy'].eq(55)).toBe(true)
    expect(harness.storage.getItem(DEFAULT_SAVE_KEY)).toBe(before)
  })
})

describe('损坏与非法存档', () => {
  it('损坏存档不破坏当前状态且保留原始内容', () => {
    const storage = createMemoryStorage({ [DEFAULT_SAVE_KEY]: '{not json' })
    const harness = createHarness({ storage })
    const outcome = harness.controller.restore()
    expect(outcome).toMatchObject({ status: 'failed', code: 'malformed' })
    expect(harness.engine.state.resources['energy'].eq(0)).toBe(true)
    expect(storage.getItem(DEFAULT_SAVE_KEY)).toBe('{not json')
  })

  it('恢复失败后阻止自动保存覆盖，确认覆盖后才写入', () => {
    const storage = createMemoryStorage({ [DEFAULT_SAVE_KEY]: '{not json' })
    const harness = createHarness({ storage })

    expect(harness.controller.restore()).toMatchObject({ status: 'failed', code: 'malformed' })
    expect(harness.controller.saveBlocked).toBe(true)

    harness.advance(AUTO_SAVE_INTERVAL_MS * 3)
    expect(harness.controller.tickAutoSave()).toBe(false)
    expect(harness.controller.saveNow()).toMatchObject({ ok: false })
    expect(storage.getItem(DEFAULT_SAVE_KEY)).toBe('{not json')

    // 更长时间后仍不得覆盖原始存档
    harness.advance(AUTO_SAVE_INTERVAL_MS * 30)
    expect(harness.controller.tickAutoSave()).toBe(false)
    expect(storage.getItem(DEFAULT_SAVE_KEY)).toBe('{not json')

    const confirmed = harness.controller.confirmOverwriteSave()
    expect(confirmed.ok).toBe(true)
    expect(harness.controller.saveBlocked).toBe(false)
    const written = JSON.parse(storage.getItem(DEFAULT_SAVE_KEY) as string)
    expect(written.version).toBe(SAVE_SCHEMA_VERSION)
  })

  it('版本不兼容的存档恢复失败后同样阻止覆盖', () => {
    const save = JSON.parse(serializeSaveJson(new GameEngine(config).state, 1))
    save.version = SAVE_SCHEMA_VERSION + 1
    const raw = JSON.stringify(save)
    const storage = createMemoryStorage({ [DEFAULT_SAVE_KEY]: raw })
    const harness = createHarness({ storage })

    expect(harness.controller.restore()).toMatchObject({
      status: 'failed',
      code: 'version-incompatible',
    })
    harness.advance(AUTO_SAVE_INTERVAL_MS * 5)
    expect(harness.controller.tickAutoSave()).toBe(false)
    expect(storage.getItem(DEFAULT_SAVE_KEY)).toBe(raw)
  })

  it('导入有效存档可解除保存暂停并写入本地', () => {
    const storage = createMemoryStorage({ [DEFAULT_SAVE_KEY]: '{broken' })
    const harness = createHarness({ storage })
    harness.controller.restore()
    expect(harness.controller.saveBlocked).toBe(true)

    const source = createHarness()
    source.engine.state.resources['energy'] = D('42')
    const text = source.controller.exportJson()

    expect(harness.controller.importFromText(text)).toMatchObject({ ok: true, persisted: true })
    expect(harness.controller.saveBlocked).toBe(false)
    expect(JSON.parse(storage.getItem(DEFAULT_SAVE_KEY) as string).resources.energy).toBe('42')
  })

  it.each<[string, (save: Record<string, unknown>) => void]>([
    ['资源为负', (save) => { (save.resources as Record<string, unknown>).energy = '-1' }],
    ['资源非数值', (save) => { (save.resources as Record<string, unknown>).energy = 'abc' }],
    ['资源数值带非法后缀', (save) => { (save.resources as Record<string, unknown>).energy = '12px' }],
    ['资源层级格式非法', (save) => { (save.resources as Record<string, unknown>).energy = 'ee--400' }],
    ['资源非字符串', (save) => { (save.resources as Record<string, unknown>).energy = 5 }],
    ['未知资源', (save) => { (save.resources as Record<string, unknown>).plasma = '1' }],
    ['未知升级', (save) => { (save.upgradeLevels as Record<string, unknown>).hack = 1 }],
    ['等级非整数', (save) => { (save.upgradeLevels as Record<string, unknown>).spacetimeCurvature = 1.5 }],
    ['阶段不存在', (save) => { save.phase = 'missing' }],
    ['粒子为负', (save) => { (save.particles as Record<string, unknown>).photon = '-1' }],
    ['伪造完成态', (save) => { save.phase = 'complete' }],
    ['时间戳为负', (save) => { save.savedAt = -5 }],
    ['统计为负', (save) => { (save.stats as Record<string, unknown>).playTimeSeconds = -1 }],
    ['版本缺失', (save) => { delete save.version }],
    ['资源缺失', (save) => { delete save.resources }],
  ])('非法数据被拒绝：%s', (_label, mutate) => {
    const save = JSON.parse(serializeSaveJson(new GameEngine(config).state, 1))
    mutate(save)
    const result = deserializeSave(save, config)
    expect(result).toMatchObject({ ok: false, code: 'invalid' })
  })
})

describe('存档版本兼容', () => {
  it('高于当前版本的存档被拒绝', () => {
    const save = JSON.parse(serializeSaveJson(new GameEngine(config).state, 1))
    save.version = SAVE_SCHEMA_VERSION + 1
    const result = deserializeSave(save, config)
    expect(result).toMatchObject({ ok: false, code: 'version-incompatible' })
  })

  it.each([
    { version: 1, stageId: 0, resources: { energy: '42', particles: '0' } },
    { version: 2, stageId: 1, resources: { energy: '42', stringModes: '3.5' }, upgradeLevels: { gravity: 1 } },
  ])('保守迁移兼容的 v$version，不按旧时间戳补发新规则收益', old => {
    const saved = JSON.stringify({ ...old, savedAt: 1 })
    const storage = createMemoryStorage({ [DEFAULT_SAVE_KEY]: saved })
    const harness = createHarness({ storage })
    expect(harness.controller.restore()).toMatchObject({ status: 'restored', offline: null, notice: expect.stringContaining('迁移') })
    expect(harness.engine.state.phase).toBe(old.stageId === 0 ? '0A' : '0B')
    expect(harness.engine.state.resources.energy.eq(42)).toBe(true)
    expect(harness.engine.state.resources.stringModes.eq(old.stageId === 0 ? 0 : 3.5)).toBe(true)
  })

  it.each([
    { version: 1, stageId: 0, resources: { particles: '77' } },
    { version: 2, stageId: 1, resources: { energy: '500' } },
    { version: 2, stageId: 1, resources: {}, upgradeLevels: { gravity: 1, timeCompression: 3 } },
    { version: 2, stageId: 1, resources: {}, upgradeLevels: { gravity: 1, spacetimeCurvature: 1 } },
    { version: 2, stageId: 1, resources: {}, upgradeLevels: { gravity: 1, stringModeGen: 1 } },
    { version: 2, stageId: 2, resources: {}, upgradeLevels: { gravity: 1 } },
  ])('语义不兼容的旧进度暂停写入并保持原文', old => {
    const raw = JSON.stringify({ ...old, savedAt: 1 })
    const harness = createHarness({ storage: createMemoryStorage({ [DEFAULT_SAVE_KEY]: raw }) })
    expect(harness.controller.restore()).toMatchObject({ status: 'failed', code: 'version-incompatible' })
    expect(harness.controller.readOriginalSaveText()).toBe(raw)
    harness.advance(20_000)
    expect(harness.controller.tickAutoSave()).toBe(false)
    expect(harness.storage.getItem(DEFAULT_SAVE_KEY)).toBe(raw)
  })

  it('校正等级和已解锁库存，兼容乱序 v3 存档且保留后续组库存', () => {
    const engine = new GameEngine(config)
    engine.setDevPhase('0D')
    const save = { ...serializeGameState(engine.state, 1), firstParticle: 'photon' }
    save.upgradeLevels.spacetimeCurvature = 2
    save.upgradeLevels.inflation = 99
    save.reheatProgress = '2'
    save.autoCondense = true
    save.unlockedParticles.electron = true
    save.particles.electron = '3'
    save.unlockedParticles.higgs = true
    save.particles.higgs = '3456.25'
    const result = deserializeSave(save, config)
    expect(result).toMatchObject({ ok: true, notice: '存档数据已校正。' })
    if (!result.ok) return
    expect(result.state.upgradeLevels).toEqual({ gravity: 1, spacetimeCurvature: 8, inflation: 3 })
    expect(result.state.reheatProgress.eq(1)).toBe(true)
    expect(result.state.particles.electron.eq(1000)).toBe(true)
    expect(result.state.particles.higgs.eq('3456.25')).toBe(true)
    expect(result.state.unlockedParticles.higgs).toBe(true)
    expect(getCurrentParticleGroup(result.state)?.id).toBe('G1')
    expect(result.state).not.toHaveProperty('firstParticle')
    expect(result.state.autoCondense).toBe(false)
  })

  it('缺少后续迁移函数时拒绝', () => {
    const save = JSON.parse(serializeSaveJson(new GameEngine(config).state, 1))
    save.version = 1
    save.version = SAVE_SCHEMA_VERSION
    expect(migrateSaveData(save, SAVE_SCHEMA_VERSION + 1)).toMatchObject({ ok: false, code: 'invalid' })
  })

  it('迁移函数未更新版本时拒绝', () => {
    const save = JSON.parse(serializeSaveJson(new GameEngine(config).state, 1))
    save.version = 1
    const original = SAVE_MIGRATIONS[1]
    SAVE_MIGRATIONS[1] = (raw) => raw
    try {
      expect(migrateSaveData(save, 2)).toMatchObject({ ok: false, code: 'invalid' })
    } finally {
      SAVE_MIGRATIONS[1] = original
    }
  })
})

describe('离线结算与大阶段推进偏好', () => {
  it('不限制离线时长，按现实秒衰减，也不会替玩家购买或切换子阶段', () => {
    const origin = createHarness()
    origin.engine.setDevPhase('0B')
    origin.engine.state.resources.stringModes = D(10)
    origin.controller.saveNow()
    const restored = createHarness({ storage: origin.storage })
    restored.advance(10_000)
    const first = restored.controller.restore()
    expect(first.status).toBe('restored')
    expect(restored.engine.state.resources.stringModes.toNumber()).toBeCloseTo(10 * 0.99 ** 10, 9)
    restored.advance(365 * 24 * 3600 * 1000)
    restored.controller.restore()
    expect(restored.engine.state.resources.energy.eq(365 * 24 * 3600 + 10)).toBe(true)
    expect(restored.engine.state.phase).toBe('0B')
    expect(restored.engine.state.upgradeLevels.spacetimeCurvature).toBe(0)
    expect(restored.engine.settleOffline(-100)).toBeNull()
    expect(restored.engine.settleOffline(Infinity)).toBeNull()
  })

  it('0C 离线冻结进度与自动凝聚，稳定弦模完整保留', () => {
    const origin = createHarness()
    origin.engine.setDevPhase('0C')
    origin.engine.setAutoCondense(true)
    origin.engine.state.reheatProgress = D('0.9995')
    origin.engine.state.resources.stringModes = D(20)
    origin.controller.saveNow()
    const target = createHarness({ storage: origin.storage })
    target.advance(3_600_000)
    expect(target.controller.restore()).toMatchObject({ status: 'restored', offline: { seconds: 3600 } })
    expect(target.engine.state.phase).toBe('0C')
    expect(target.engine.state.resources.energy.eq('3.6e11')).toBe(true)
    expect(target.engine.state.resources.stringModes.eq(20)).toBe(true)
    expect(target.engine.state.reheatProgress.eq('0.9995')).toBe(true)
    expect(target.engine.state.autoCondense).toBe(true)
  })

  it.each(['auto', 'manual'] as const)('载入已达标 0D 自动结算并保留 %s 偏好，完成档重载保留产出', mode => {
    const origin = createHarness()
    origin.controller.setAdvancementMode(mode)
    origin.engine.setDevPhase('0D')
    fillParticleBatches(origin.engine)
    origin.engine.state.resources.energy = D('2e11')
    origin.engine.state.resources.stringModes = D(4)
    origin.controller.saveNow()
    const restored = createHarness({ storage: origin.storage })
    restored.advance(10_000)
    const outcome = restored.controller.restore()
    expect(outcome).toMatchObject({ status: 'restored', offline: { seconds: 10 } })
    expect(restored.controller.advancementMode).toBe(mode)
    expect(restored.engine.state.phase).toBe('complete')
    expect(restored.engine.state.resources.energy.eq(0)).toBe(true)
    restored.engine.simulate(2)
    restored.controller.saveNow()
    restored.advance(1000)
    restored.controller.restore()
    expect(restored.engine.state.resources.energy.eq('3.06e11')).toBe(true)
    expect(restored.engine.state.particles.darkMatter.eq(1500)).toBe(true)
  })

  it('重复载入同一旧 0D 记录会从同一保存时间重新结算，后组已解锁也产出', () => {
    const origin = createHarness()
    origin.engine.setDevPhase('0D')
    origin.engine.state.unlockedParticles.photon = true
    origin.engine.state.particles.photon = D(1500)
    origin.controller.saveNow()
    const restored = createHarness({ storage: origin.storage })
    restored.advance(20_000)
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const outcome = restored.controller.restore()
      expect(outcome.status).toBe('restored')
      if (outcome.status !== 'restored') throw Error('expected restore')
      expect(outcome.offline?.particlesGained.eq(1000)).toBe(true)
      expect(restored.engine.state.particles.photon.eq(2500)).toBe(true)
      expect(restored.engine.state.phase).toBe('0D')
      expect(getCurrentParticleGroup(restored.engine.state)?.id).toBe('G1')
    }
  })
})

describe('开发者存档隔离', () => {
  it('开发者存档写入独立键，不影响正式存档', () => {
    const storage = createMemoryStorage()
    const prodEngine = new GameEngine(config)
    prodEngine.state.resources['energy'] = D(10)
    const prod = new SaveController({ config, engine: prodEngine, storage })
    expect(prod.saveNow().ok).toBe(true)
    const prodSnapshot = storage.getItem(DEFAULT_SAVE_KEY)

    const devHarness = createHarness({ storage, saveKey: `${DEFAULT_SAVE_KEY}.dev` })
    devHarness.engine.state.resources['energy'] = D('1e6')
    expect(devHarness.controller.saveNow().ok).toBe(true)

    expect(storage.getItem(DEFAULT_SAVE_KEY)).toBe(prodSnapshot)
    expect(storage.getItem(`${DEFAULT_SAVE_KEY}.dev`)).not.toBeNull()

    const restoredProd = createHarness({ storage })
    restoredProd.controller.restore()
    expect(restoredProd.engine.state.resources['energy'].eq(10)).toBe(true)
  })

  it('开发者模式与正式模式的自动保存设置互不影响', () => {
    const storage = createMemoryStorage()
    const prod = new SaveController({
      config,
      engine: new GameEngine(config),
      storage,
      saveKey: DEFAULT_SAVE_KEY,
      settingsKey: SETTINGS_KEY,
    })
    const dev = new SaveController({
      config,
      engine: new GameEngine(config),
      storage,
      saveKey: `${DEFAULT_SAVE_KEY}.dev`,
      settingsKey: `${SETTINGS_KEY}.dev`,
    })

    prod.setAutoSave(false)
    expect(dev.autoSaveEnabled).toBe(true)

    const prodReloaded = new SaveController({
      config,
      engine: new GameEngine(config),
      storage,
      saveKey: DEFAULT_SAVE_KEY,
      settingsKey: SETTINGS_KEY,
    })
    const devReloaded = new SaveController({
      config,
      engine: new GameEngine(config),
      storage,
      saveKey: `${DEFAULT_SAVE_KEY}.dev`,
      settingsKey: `${SETTINGS_KEY}.dev`,
    })
    expect(prodReloaded.autoSaveEnabled).toBe(false)
    expect(devReloaded.autoSaveEnabled).toBe(true)
  })
})
