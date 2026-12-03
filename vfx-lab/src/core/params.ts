import type { ParamDef, Params, ParamValue, VfxModule } from './types'
import { clamp } from './math'

export function defaultsFor(mod: VfxModule): Params {
  const p: Params = {}
  for (const d of mod.params) p[d.key] = d.default
  return p
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/

/** 将任意来源的参数对象净化到当前模块的安全范围内 */
export function sanitizeParams(mod: VfxModule, raw: unknown): Params {
  const out = defaultsFor(mod)
  if (typeof raw !== 'object' || raw === null) return out
  const src = raw as Record<string, unknown>
  for (const d of mod.params) {
    const v = src[d.key]
    if (v === undefined) continue
    out[d.key] = sanitizeOne(d, v)
  }
  return out
}

function sanitizeOne(d: ParamDef, v: unknown): ParamValue {
  switch (d.kind) {
    case 'range': {
      const n = typeof v === 'number' ? v : Number(v)
      if (!Number.isFinite(n)) return d.default
      const stepped = d.step > 0 ? Math.round(n / d.step) * d.step : n
      return clamp(Number(stepped.toFixed(6)), d.min, d.max)
    }
    case 'color':
      return typeof v === 'string' && HEX_RE.test(v) ? v.toLowerCase() : d.default
    case 'select':
      return d.options.some((o) => o.value === v) ? (v as string) : d.default
    case 'toggle':
      return typeof v === 'boolean' ? v : d.default
  }
}

export function paramsEqual(a: Params, b: Params): boolean {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)])
  for (const k of keys) if (a[k] !== b[k]) return false
  return true
}