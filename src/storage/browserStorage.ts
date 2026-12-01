import { createMemoryStorage, type SaveStorage } from '../game/save'

export interface BrowserSaveStorageResult {
  storage: SaveStorage
  /** false 表示本地存储不可用，已退回内存存储，进度无法持久化 */
  persistent: boolean
}

const PROBE_KEY = '__physics-game.storage-probe__'

/** 通过一次写入/读取/删除探测存储是否真正可用（隐私模式可能只抛错不返回）。 */
export function probeSaveStorage(storage: SaveStorage): boolean {
  try {
    storage.setItem(PROBE_KEY, '1')
    const ok = storage.getItem(PROBE_KEY) === '1'
    storage.removeItem(PROBE_KEY)
    return ok
  } catch {
    return false
  }
}

/**
 * 浏览器持久化适配器：优先 localStorage；不可用或探测失败时退回内存存储，
 * 保证游戏可玩，并通过 persistent=false 让界面明确提示进度无法持久化。
 */
export function createBrowserSaveStorage(): BrowserSaveStorageResult {
  if (typeof window !== 'undefined') {
    try {
      const storage = window.localStorage
      if (storage) {
        const wrapped: SaveStorage = {
          getItem: (key) => storage.getItem(key),
          setItem: (key, value) => storage.setItem(key, value),
          removeItem: (key) => storage.removeItem(key),
        }
        if (probeSaveStorage(wrapped)) return { storage: wrapped, persistent: true }
      }
    } catch {
      // 访问 localStorage 本身可能抛错（如被策略禁用）
    }
  }
  return { storage: createMemoryStorage(), persistent: false }
}
