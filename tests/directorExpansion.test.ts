import { expect, it } from 'vitest'
import { directExpansion, directorDuration } from '../src/components/directorExpansion'

it('逐次点亮六个固定观测位置，第二批的间隔逐次缩短', () => {
  expect(directExpansion(1.19).responses).toHaveLength(0)
  expect(directExpansion(1.8).responses).toHaveLength(1)
  const starts = directExpansion(3.5).responses.map(signal => signal.at)
  expect(starts).toEqual([1.2, 1.82, 2.29, 2.68, 3, 3.25])
  const gaps = starts.slice(1).map((at, index) => at - starts[index]!)
  expect(gaps).toEqual([...gaps].sort((a, b) => b - a))
})

it('轻震限于首次点亮，后续镜头拉远并在标题前减速', () => {
  expect(directExpansion(1.1).shake).toBe(0)
  expect(directExpansion(1.23).shake).not.toBe(0)
  expect(directExpansion(1.39).shake).toBe(0)
  expect(directExpansion(3.3).push).toBeGreaterThan(1)
  expect(directExpansion(4.4).push).toBeLessThan(1)
  expect(directExpansion(4.4).metric).toBeGreaterThan(3 * directExpansion(3.3).metric)
  expect(directExpansion(5).speed).toBe(0)
  expect(directExpansion(5).caption).toBe(0)
  expect(directExpansion(6).caption).toBe(1)
  expect(directExpansion(directorDuration / 1000)).toMatchObject({ cover: 0, caption: 0, push: 1 })
})
