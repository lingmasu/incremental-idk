import type { Params } from './types'

export interface PresetFile {
  lab: 'incremental-uni-vfx'
  version: 1
  effect: string
  params: Params
}

export interface SavedPreset {
  name: string
  effect: string
  params: Params
  savedAt: number
}

const STORE_KEY = 'vfx-lab.presets.v1'

export function buildPreset(effect: string, params: Params): PresetFile {
  return { lab: 'incremental-uni-vfx', version: 1, effect, params: { ...params } }
}

export function parsePreset(text: string): PresetFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw new Error('JSON 解析失败：请检查文本是否完整')
  }
  if (typeof data !== 'object' || data === null) throw new Error('预设格式无效：不是对象')
  const d = data as Record<string, unknown>
  if (d.lab !== 'incremental-uni-vfx') throw new Error('预设格式无效：缺少 lab 标识')
  if (typeof d.effect !== 'string') throw new Error('预设格式无效：缺少 effect 字段')
  if (typeof d.params !== 'object' || d.params === null) throw new Error('预设格式无效：缺少 params 字段')
  return { lab: 'incremental-uni-vfx', version: 1, effect: d.effect, params: d.params as Params }
}

export function downloadPreset(preset: PresetFile) {
  const blob = new Blob([JSON.stringify(preset, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `${preset.effect}-preset.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}

export function loadSaved(): SavedPreset[] {
  try {
    const raw = localStorage.getItem(STORE_KEY)
    if (!raw) return []
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? (arr as SavedPreset[]) : []
  } catch {
    return []
  }
}

export function persistSaved(list: SavedPreset[]) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(list))
  } catch {
    // 存储不可用时静默降级，仅影响预设库持久化
  }
}