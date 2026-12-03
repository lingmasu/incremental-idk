import { clamp, EASES, mulberry32, type EaseName } from './math'

export interface CameraState {
  x: number
  y: number
  zoom: number
  rot: number
}

interface Tween {
  keys: (keyof CameraState)[]
  from: CameraState
  to: CameraState
  t: number
  dur: number
  ease: (t: number) => number
}

export interface ShakeOptions {
  amp: number
  freq: number
  dur: number
}

/**
 * 可复用镜头 rig：补间 + 衰减震动。
 * 安全约束由调用方参数范围保证（幅度 ≤ 14px、频率 ≤ 14Hz、震动必然衰减），
 * 后续正式演出的统一镜头控制可直接复用本模块。
 */
export class CameraRig {
  base: CameraState = { x: 0, y: 0, zoom: 1, rot: 0 }
  private tweens: Tween[] = []
  private shakeT = Infinity
  private shakeOpts: ShakeOptions = { amp: 0, freq: 8, dur: 0.3 }
  private phases: number[] = []
  private rng = mulberry32(20261202)

  shake(opts: ShakeOptions) {
    this.shakeOpts = {
      amp: clamp(opts.amp, 0, 14),
      freq: clamp(opts.freq, 1, 14),
      dur: clamp(opts.dur, 0.05, 1),
    }
    this.shakeT = 0
    this.phases = Array.from({ length: 6 }, () => this.rng() * Math.PI * 2)
  }

  to(target: Partial<CameraState>, dur: number, ease: EaseName = 'smooth') {
    const keys = Object.keys(target) as (keyof CameraState)[]
    this.tweens = this.tweens.filter((tw) => !tw.keys.some((k) => keys.includes(k)))
    const from = { ...this.base }
    const to = { ...this.base, ...target }
    to.zoom = clamp(to.zoom, 0.35, 3.2)
    this.tweens.push({ keys, from, to, t: 0, dur: Math.max(0.05, dur), ease: EASES[ease] ?? EASES.smooth })
  }

  reset(dur: number, ease: EaseName = 'smooth') {
    this.to({ x: 0, y: 0, zoom: 1, rot: 0 }, dur, ease)
  }

  panBy(dx: number, dy: number) {
    this.tweens = this.tweens.filter((tw) => !tw.keys.includes('x') && !tw.keys.includes('y'))
    this.base.x = clamp(this.base.x + dx, -600, 600)
    this.base.y = clamp(this.base.y + dy, -600, 600)
  }

  zoomBy(factor: number) {
    this.tweens = this.tweens.filter((tw) => !tw.keys.includes('zoom'))
    this.base.zoom = clamp(this.base.zoom * factor, 0.35, 3.2)
  }

  update(dt: number): CameraState {
    for (const tw of this.tweens) {
      tw.t = Math.min(tw.dur, tw.t + dt)
      const k = tw.ease(tw.t / tw.dur)
      for (const key of tw.keys) {
        this.base[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * k
      }
    }
    this.tweens = this.tweens.filter((tw) => tw.t < tw.dur)

    let sx = 0
    let sy = 0
    let sr = 0
    if (this.shakeT < this.shakeOpts.dur) {
      this.shakeT += dt
      const { amp, freq, dur } = this.shakeOpts
      const decay = Math.pow(clamp(1 - this.shakeT / dur, 0, 1), 2)
      const w = freq * Math.PI * 2 * this.shakeT
      const p = this.phases
      sx = amp * decay * (Math.sin(w * 1.0 + p[0]) * 0.6 + Math.sin(w * 2.13 + p[1]) * 0.4)
      sy = amp * decay * (Math.sin(w * 1.31 + p[2]) * 0.6 + Math.sin(w * 1.87 + p[3]) * 0.4)
      sr = amp * decay * 0.0012 * Math.sin(w * 1.7 + p[4])
    }
    return { x: this.base.x + sx, y: this.base.y + sy, zoom: this.base.zoom, rot: this.base.rot + sr }
  }

  dispose() {
    this.tweens = []
  }
}