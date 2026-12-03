import { CatmullRomCurve3, PerspectiveCamera, Vector3 } from 'three'
import { lerp, smoothstep } from '../../../vfx-lab/src/core/math'
import { sampleNum, type NumKf } from '../timeline'

export const DURATION = 9.1
export const EXPANSION_CUE = 5.18

const position = new CatmullRomCurve3([
  new Vector3(1.8, 0.5, 23),
  new Vector3(1.2, 0.2, 17.5),
  new Vector3(-0.65, -0.75, 5.7),
  new Vector3(0.55, -1.5, -5.9),
  new Vector3(2.3, -0.65, -8.8),
])

const aim = new CatmullRomCurve3([
  new Vector3(-2.2, 0.0, -16),
  new Vector3(-1.4, 0.28, -16),
  new Vector3(-0.6, 0.15, -18),
  new Vector3(0.5, 0.15, -23),
  new Vector3(0.75, 0.0, -25),
])

const lensTravel: NumKf[] = [
  { t: 0, v: 0 }, { t: 1.6, v: 0.22, ease: (t) => t * t * (2 - t) },
  { t: 3.57, v: 0.86, ease: (t) => t }, { t: 4.86, v: 1, ease: (t) => 1 - (1 - t) ** 3 },
]
const framing: NumKf[] = [
  { t: 0, v: 40 }, { t: 1.9, v: 42 }, { t: 3.51, v: 56 }, { t: 4.85, v: 41 },
]
const roll: NumKf[] = [
  { t: 0, v: -0.02 }, { t: 1.8, v: -0.032 }, { t: 3.5, v: 0.086 }, { t: 4.86, v: 0.045 },
]

const target = new Vector3()
const calmStart = new Vector3(1.0, 0.25, 19)
const calmEnd = new Vector3(0.8, 0.7, 14.5)

export function frameCamera(camera: InstanceType<typeof PerspectiveCamera>, time: number, age: number, reduced: boolean) {
  const travel = sampleNum(lensTravel, time)
  let bank = 0
  let fov = 46
  if (reduced) {
    camera.position.lerpVectors(calmStart, calmEnd, smoothstep(0, DURATION, time))
    target.set(lerp(-1.8, 0.5, travel), 0.15, -21)
  } else {
    position.getPoint(travel, camera.position)
    aim.getPoint(travel, target)
    const recoil = smoothstep(0.026, 0.18, age) * (1 - smoothstep(0.18, 0.67, age))
    const traverse = smoothstep(0.27, 1.58, age)
    const drift = smoothstep(1.2, 3.7, age)
    // The front strikes down and left. One smaller counter-movement catches the lens.
    const kick = smoothstep(0.045, 0.123, age) * (1 - smoothstep(0.123, 0.32, age))
    const rebound = smoothstep(0.16, 0.33, age) * (1 - smoothstep(0.33, 0.62, age))
    camera.position.x += -1.75 * recoil - 0.95 * kick - 3.1 * traverse + 2.0 * drift
    camera.position.y += -0.28 * recoil - 0.77 * kick + 0.25 * rebound + 1.45 * traverse + 0.60 * drift
    camera.position.z += 5.1 * recoil - 13.4 * traverse - 2.0 * drift
    target.x += -1.5 * kick + 1.15 * rebound + 1.6 * traverse - 1.35 * drift
    target.y += -1.28 * kick + 0.54 * rebound + 0.45 * traverse
    target.z -= 7.0 * smoothstep(0.03, 0.46, age) + 15.4 * traverse + 6.0 * drift
    bank = sampleNum(roll, time) * (1 - drift) - 0.128 * kick + 0.037 * rebound + 0.023 * traverse * (1 - drift)
    fov = sampleNum(framing, time) + 24 * smoothstep(0.015, 0.29, age) - 9 * smoothstep(0.53, 2.05, age)
  }
  camera.up.set(Math.sin(bank), Math.cos(bank), 0)
  camera.lookAt(target)
  // Keep the center and the revealing folds visible in tall windows.
  const vertical = 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.max(1, 1.10 / camera.aspect))
  camera.fov = vertical * 180 / Math.PI
  camera.updateProjectionMatrix()
}
