import type { VfxModule } from '../core/types'
import { vfx01 } from './vfx01Ignition'
import { vfx02 } from './vfx02Signals'
import { vfx03 } from './vfx03Distortion'
import { vfx04 } from './vfx04Warp'
import { vfx05 } from './vfx05Energy'
import { vfx06 } from './vfx06Camera'
import {
  vfx07StarfieldWarp,
  vfx08GravitationalLensing,
  vfx09Supernova,
  vfx10AuroraBorealis,
  vfx12GravitationalWaves,
} from './portsDanlex'
import { vfx11AuroraField } from './vfx11AuroraField'
import { vfx13Composition } from './vfx13Composition'
import { vfx14Spacetime } from './vfx14Spacetime'
import { vfx15Volumetric } from './vfx15Volumetric'

export const MODULES: VfxModule[] = [
  vfx01, vfx02, vfx03, vfx04, vfx05, vfx06,
  vfx07StarfieldWarp, vfx08GravitationalLensing, vfx09Supernova, vfx10AuroraBorealis,
  vfx11AuroraField,
  vfx12GravitationalWaves,
  vfx13Composition,
  vfx14Spacetime,
  vfx15Volumetric,
]

export function moduleById(id: string): VfxModule | undefined {
  return MODULES.find((m) => m.id === id)
}