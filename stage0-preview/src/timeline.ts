import { clamp, easeInOutCubic } from '../../vfx-lab/src/core/math'

export type EaseFn = (t: number) => number

export interface NumKf { t: number; v: number; ease?: EaseFn }
export interface Vec3Kf { t: number; v: [number, number, number]; ease?: EaseFn }

function segEase(kf: { ease?: EaseFn }, u: number): number {
  return (kf.ease ?? easeInOutCubic)(u)
}

export function sampleNum(kfs: NumKf[], t: number): number {
  if (t <= kfs[0].t) return kfs[0].v
  const last = kfs[kfs.length - 1]
  if (t >= last.t) return last.v
  for (let i = 1; i < kfs.length; i++) {
    if (t <= kfs[i].t) {
      const a = kfs[i - 1]
      const b = kfs[i]
      const u = clamp((t - a.t) / (b.t - a.t), 0, 1)
      return a.v + (b.v - a.v) * segEase(b, u)
    }
  }
  return last.v
}

export function sampleVec3(kfs: Vec3Kf[], t: number): [number, number, number] {
  if (t <= kfs[0].t) return [...kfs[0].v]
  const last = kfs[kfs.length - 1]
  if (t >= last.t) return [...last.v]
  for (let i = 1; i < kfs.length; i++) {
    if (t <= kfs[i].t) {
      const a = kfs[i - 1]
      const b = kfs[i]
      const u = clamp((t - a.t) / (b.t - a.t), 0, 1)
      const e = segEase(b, u)
      return [
        a.v[0] + (b.v[0] - a.v[0]) * e,
        a.v[1] + (b.v[1] - a.v[1]) * e,
        a.v[2] + (b.v[2] - a.v[2]) * e,
      ]
    }
  }
  return [...last.v]
}
