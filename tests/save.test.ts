import { describe, expect, it } from 'vitest'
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
import { makeTestConfig } from './fixtures'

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
  engine.state.resources['particles'] = D('123.456789')
  engine.state.upgradeLevels['click'] = 2
  engine.state.upgradeLevels['emitter'] = 3
  engine.state.stageId = 1
  engine.state.stats.playTimeSeconds = 987.5
  engine.state.stats.manualExcitations = 42
  return engine.state
}

describe('存档序列化', () => {
  it('大数往返一致（含超高层级数值）', () => {
    const state = makeSampleState()
    const saved = serializeGameState(state, 111)
    expect(saved.version).toBe(SAVE_SCHEMA_VERSION)
    expect(typeof saved.resources['energy']).toBe('string')

    const result = deserializeSave(JSON.parse(JSON.stringify(saved)), config)
    expect(result.ok).toBe(true)
    if (!result.ok) return

    expect(result.savedAt).toBe(111)
    expect(result.state.resources['energy'].eq(state.resources['energy'])).toBe(true)
    expect(result.state.resources['particles'].eq(state.resources['particles'])).toBe(true)
    expect(result.state.stageId).toBe(1)
    expect(result.state.upgradeLevels['click']).toBe(2)
    expect(result.state.upgradeLevels['emitter']).toBe(3)
    expect(result.state.stats.playTimeSeconds).toBe(987.5)
    expect(result.state.stats.manualExcitations).toBe(42)
  })

  it.each(['0', '0.0004', '123.456789', '1e308', '1e400', '1e1e6', '1e1e9'])(
    '数量 %s 精确恢复',
    (amount) => {
      const engine = new GameEngine(config)
      engine.state.resources['particles'] = D(amount)
      const saved = serializeGameState(engine.state, 1)
      const result = deserializeSave(saved, config)
      expect(result.ok).toBe(true)
      if (!result.ok) return
      expect(result.state.resources['particles'].eq(D(amount))).toBe(true)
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
    engine.state.resources['particles'] = value
    const saved = serializeGameState(engine.state, 1)

    expect(saved.resources['particles']).toBe(text)
    const parsed = JSON.parse(JSON.stringify(saved))
    const result = deserializeSave(parsed, config)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.state.resources['particles'].eq(value)).toBe(true)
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
    expect(JSON.parse(harness.storage.getItem(SETTINGS_KEY) as string)).toEqual({ autoSave: false })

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
    origin.engine.state.upgradeLevels['click'] = 1
    const outcome = origin.controller.saveNow()
    expect(outcome.ok).toBe(true)

    const restored = createHarness({ storage: origin.storage })
    const restore = restored.controller.restore()
    expect(restore.status).toBe('restored')
    if (restore.status !== 'restored') return
    expect(restore.savedAt).toBe(outcome.ok ? outcome.savedAt : -1)
    expect(restored.engine.state.resources['energy'].eq('7.5')).toBe(true)
    expect(restored.engine.state.upgradeLevels['click']).toBe(1)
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
    ['等级超上限', (save) => { (save.upgradeLevels as Record<string, unknown>).click = 99 }],
    ['等级非整数', (save) => { (save.upgradeLevels as Record<string, unknown>).click = 1.5 }],
    ['阶段不存在', (save) => { save.stageId = 9 }],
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

  it('注册迁移函数后可升级到目标版本', () => {
    const save = JSON.parse(serializeSaveJson(new GameEngine(config).state, 1))
    SAVE_MIGRATIONS[1] = (raw) => ({ ...raw, version: 2 })
    try {
      const migrated = migrateSaveData(save, 2)
      expect(migrated.ok).toBe(true)
      if (migrated.ok) {
        expect(migrated.version).toBe(2)
        expect(migrated.data.version).toBe(2)
      }
    } finally {
      delete SAVE_MIGRATIONS[1]
    }
  })

  it('缺少迁移函数或迁移未更新版本时拒绝', () => {
    const save = JSON.parse(serializeSaveJson(new GameEngine(config).state, 1))
    expect(migrateSaveData(save, 3)).toMatchObject({ ok: false, code: 'invalid' })

    SAVE_MIGRATIONS[1] = (raw) => raw
    try {
      expect(migrateSaveData(save, 2)).toMatchObject({ ok: false, code: 'invalid' })
    } finally {
      delete SAVE_MIGRATIONS[1]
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

    const restoredProd = new GameEngine(config)
    new SaveController({ config, engine: restoredProd, storage }).restore()
    expect(restoredProd.state.resources['energy'].eq(10)).toBe(true)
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
