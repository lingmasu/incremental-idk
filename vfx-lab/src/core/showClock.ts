import { clamp } from './math'

/**
 * 分离式演出时钟（与 VFX-14 同实现，抽出供 VFX-15 复用）：
 *  - 实时播放：time 按真实 dt×speed 累计，帧率无关；
 *  - 固定步长模拟：1/60 累加器返回本帧应补算的步数，供 CPU 光迹积分；
 *  - 时间码精确采样：由宿主调用 seek(T) 从 0 重算，得到确定帧。
 */
export class ShowClock {
  time = 0
  speed = 1
  private accum = 0
  private readonly fixed = 1 / 60
  private readonly maxCatchUp = 6

  /** 实时推进：time 按真实 dt×speed 累计（帧率无关）；返回本帧应补算的固定步数 */
  advance(realDt: number): number {
    const scaled = clamp(realDt, 0, 0.1) * this.speed
    this.time += scaled
    this.accum += scaled
    let steps = 0
    while (this.accum >= this.fixed && steps < this.maxCatchUp) {
      this.accum -= this.fixed
      steps++
    }
    if (steps >= this.maxCatchUp) this.accum = 0
    return steps
  }

  get fixedStep() {
    return this.fixed
  }

  reset() {
    this.time = 0
    this.accum = 0
  }
}
