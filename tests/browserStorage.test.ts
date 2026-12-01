import { describe, expect, it } from 'vitest'
import { createMemoryStorage, type SaveStorage } from '../src/game/save'
import { createBrowserSaveStorage, probeSaveStorage } from '../src/storage/browserStorage'

describe('浏览器存储可用性', () => {
  it('可写存储探测成功', () => {
    expect(probeSaveStorage(createMemoryStorage())).toBe(true)
  })

  it('写入抛错的存储探测失败', () => {
    const failing: SaveStorage = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
      removeItem: () => {},
    }
    expect(probeSaveStorage(failing)).toBe(false)
  })

  it('无 window 时退回内存存储并标记不可持久化', () => {
    const result = createBrowserSaveStorage()
    expect(result.persistent).toBe(false)
    result.storage.setItem('probe', '1')
    expect(result.storage.getItem('probe')).toBe('1')
  })
})
