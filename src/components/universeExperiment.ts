import { NAMES } from '../config/names'
import { clamp, smoothstep, type StageTransition } from './universeTimeline'

export type VisualScheme = 'A' | 'B' | 'C'
export type ExperimentStatus = 'loading' | 'ready' | 'fallback'
export type PrototypeShot = 'thermal' | 'finale'

export interface ChapterCopy {
  ordinal: string
  title: string
  closing: string
  epilogue: string
}

export const phase0Chapter = { copy: NAMES.experimentalChapters.phase0, duration: 2700, stillDuration: 1500 }

export function prototypeFor(effect: StageTransition): PrototypeShot | null {
  if (effect.to === 'reheat') return 'thermal'
  if (effect.to === 'entry') return 'finale'
  return null
}

export function experimentEnvelope(shot: PrototypeShot, progress: number, chapter: number, reduced: boolean) {
  const inField = reduced ? 1 : smoothstep(0, 0.17, progress)
  if (shot === 'thermal') {
    return { field: reduced ? 1 : inField * (1 - smoothstep(0.86, 1, progress)), title: 0, quiet: 0 }
  }
  const end = clamp(chapter)
  const exit = reduced ? 0 : smoothstep(0.78, 1, end)
  return {
    field: inField * (1 - exit),
    title: end === 0 ? 0 : reduced ? 1 : smoothstep(0, 0.22, end) * (1 - smoothstep(0.70, 0.98, end)),
    quiet: end > 0 ? 1 : smoothstep(0.63, 0.98, progress),
  }
}
