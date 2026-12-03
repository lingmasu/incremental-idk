import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { DEFAULT_SAVE_KEY, createMemoryStorage } from '../src/game/save'
import { useGameStore } from '../src/stores/game'

function runtime() {
  let now = 0
  vi.spyOn(Date, 'now').mockImplementation(() => 1_700_000_000_000 + now)
  const storage = createMemoryStorage()
  const doc = Object.assign(new EventTarget(), { hidden: false })
  const win = Object.assign(new EventTarget(), { localStorage: storage, location: { search: '?dev=1' } })
  let nextId = 0
  const frames = new Map<number, FrameRequestCallback>()
  vi.stubGlobal('window', win)
  vi.stubGlobal('document', doc)
  vi.stubGlobal('performance', { now: () => now })
  vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => {
    frames.set(++nextId, frame)
    return nextId
  })
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id))
  function mount() {
    setActivePinia(createPinia())
    const store = useGameStore()
    store.start()
    return store
  }
  return {
    mount, storage, frames, win, doc,
    after(ms: number) { now += ms },
    frame(ms: number) {
      now += ms
      for (const [id, frame] of [...frames]) {
        frames.delete(id)
        frame(now)
      }
    },
    visible(visible: boolean) {
      doc.hidden = !visible
      doc.dispatchEvent(new Event('visibilitychange'))
    },
    saved() { return JSON.parse(storage.getItem(DEFAULT_SAVE_KEY + '.dev') ?? '{}') },
  }
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

describe('游戏运行时存档分界', () => {
  it('切标签页与 pagehide/pageshow 只结算各自不重叠的区间，离线收益忽略开发速度', () => {
    const run = runtime()
    const store = run.mount()
    store.devInject('energy', '5')
    expect(store.buy('gravity')).toBe(true)
    store.devSetSpeed(10)
    run.frame(1000)
    run.visible(false)
    expect(run.frames.size).toBe(0)
    run.after(4000)
    run.win.dispatchEvent(new Event('pagehide'))
    expect(Number(run.saved().energy)).toBeCloseTo(15)
    run.after(4000)
    run.visible(true)
    run.win.dispatchEvent(new Event('pageshow'))
    expect(run.frames.size).toBe(1)
    expect(Number(run.saved().energy)).toBeCloseTo(20)
    store.stop()
    const loaded = run.mount()
    expect(Number(JSON.parse(loaded.exportSaveJson()).energy)).toBeCloseTo(20)
    loaded.stop()
  })

  it('恢复后一天的离线时间不会被刷新再次结算，关闭自动保存时后台不创建存档', () => {
    const run = runtime()
    const store = run.mount()
    store.toggleAutoSave(false)
    run.visible(false)
    run.after(20_000)
    run.visible(true)
    expect(run.saved()).toEqual({})
    expect(Number(JSON.parse(store.exportSaveJson()).energy)).toBeCloseTo(20)
    store.toggleAutoSave(true)
    store.saveNow()
    store.stop()
    run.after(86_400_000)
    const first = run.mount()
    expect(Number(JSON.parse(first.exportSaveJson()).energy)).toBeCloseTo(86_420)
    first.stop()
    const second = run.mount()
    expect(Number(JSON.parse(second.exportSaveJson()).energy)).toBeCloseTo(86_420)
    second.stop()
  })

  it('购买膨胀发布一次 0A→0B 事件，刷新后恢复检查点且不重播', () => {
    const run = runtime()
    const store = run.mount()
    store.devInject('energy', '55')
    expect(store.buy('gravity')).toBe(true)
    expect(store.buy('expansion')).toBe(true)
    expect(store.phaseTransition).toMatchObject({ from: '0A', to: '0B' })
    const event = store.phaseTransition
    expect(store.buy('expansion')).toBe(false)
    expect(store.phaseTransition).toBe(event)
    expect(run.saved().phase).toBe('0B')
    store.stop()
    const reloaded = run.mount()
    expect(reloaded.snapshot.stage.id).toBe('0B')
    expect(reloaded.phaseTransition).toBeNull()
    reloaded.stop()
  })
})
