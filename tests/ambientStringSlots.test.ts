import { describe, expect, it, vi } from 'vitest'
import { MAX_STRING_SLOTS, reconcileStringSlots, representativeStringCount } from '../src/components/ambient/stringSlots'

function pool() {
  const slots = Array.from({ length: MAX_STRING_SLOTS }, (_, index) => ({
    assigned: false, state: 0 as 0 | 1 | 2, age: 0, lifetime: 30, spawnIn: index,
  }))
  const spawn = vi.fn((slot: typeof slots[number], _index: number, delay: number) => {
    slot.state = 1
    slot.age = -delay
  })
  const retire = vi.fn((slot: typeof slots[number]) => { slot.state = 2 })
  return { slots, spawn, retire, sync: (stock: number) => reconcileStringSlots(slots, representativeStringCount(stock), spawn, retire) }
}

describe('0B 弦模显示槽位', () => {
  it.each([[0, 0], [0.49, 0], [0.999, 1], [9.99, 10], [36, 36], [1e100, 48], [Infinity, 48]])(
    '库存 %s 对应 %s 个代表槽位',
    (stock, count) => expect(representativeStringCount(stock)).toBe(count),
  )

  it('批量凝聚即时分配，消费或衰减时释放全部多余槽位，复用退场槽位', () => {
    const run = pool()
    run.sync(200)
    expect(run.spawn).toHaveBeenCalledTimes(48)
    run.sync(1)
    expect(run.retire).toHaveBeenCalledTimes(47)
    expect(run.slots.filter(slot => slot.assigned)).toHaveLength(1)
    run.sync(200)
    expect(run.slots.filter(slot => slot.assigned)).toHaveLength(48)
    run.sync(0)
    expect(run.slots.some(slot => slot.assigned)).toBe(false)
  })

  it('自然退场保持库存槽位，持续刷新相同库存不会无限新增槽位', () => {
    const run = pool()
    run.sync(10)
    run.slots[0].state = 2
    for (let i = 0; i < 10_000; i++) run.sync(9.9)
    expect(run.slots[0].assigned).toBe(true)
    expect(run.spawn).toHaveBeenCalledTimes(10)
    expect(run.retire).not.toHaveBeenCalled()
  })
})
