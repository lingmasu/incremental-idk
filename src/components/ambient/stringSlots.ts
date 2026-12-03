export const MAX_STRING_SLOTS = 48

interface StringSlot {
  assigned: boolean
  state: 0 | 1 | 2
  age: number
  lifetime: number
  spawnIn: number
}

// Fractional inventory retains a whole representative until it falls below half a unit.
export function representativeStringCount(stock: number): number {
  return stock > 0 ? Math.round(Math.min(MAX_STRING_SLOTS, stock)) : 0
}

export function reconcileStringSlots<T extends StringSlot>(
  slots: readonly T[],
  target: number,
  spawn: (slot: T, index: number, delay: number) => void,
  retire: (slot: T) => void,
): void {
  let assigned = slots.reduce((count, slot) => count + Number(slot.assigned), 0)
  if (assigned > target) {
    const oldest = slots.filter(slot => slot.assigned)
      .sort((a, b) => b.age / b.lifetime - a.age / a.lifetime)
    for (const slot of oldest) {
      if (assigned === target) break
      slot.assigned = false
      retire(slot)
      assigned--
    }
  } else if (assigned < target) {
    const free = slots.map((slot, index) => ({ slot, index })).filter(({ slot }) => !slot.assigned)
      .sort((a, b) => Number(a.slot.state === 2) - Number(b.slot.state === 2) || a.slot.spawnIn - b.slot.spawnIn)
    for (const [delay, { slot, index }] of free.entries()) {
      if (assigned === target) break
      slot.assigned = true
      spawn(slot, index, delay)
      assigned++
    }
  }
}
