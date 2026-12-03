import type { Phase } from '../config'
import { NAMES } from '../config/names'

export type SceneKind = 'singularity' | 'expansion' | 'inflation' | 'reheat' | 'entry'

export const phaseScene: Record<Phase, SceneKind> = {
  '0A': 'singularity', '0B': 'expansion', '0C': 'inflation', '0D': 'reheat', complete: 'entry',
}

export interface StageTransition {
  from: SceneKind
  to: SceneKind
  durationMs: number
  label: string
  title: string
  narration: string
}

export const stageTransitions: Record<Exclude<Phase, '0A'>, StageTransition> = {
  '0B': {
    from: 'singularity', to: 'expansion', durationMs: 4400, label: '0A → 0B',
    title: NAMES.transitions.expansion, narration: '最初的距离，在涨落中展开。',
  },
  '0C': {
    from: 'expansion', to: 'inflation', durationMs: 4000, label: '0B → 0C',
    title: NAMES.transitions.inflation, narration: `可凝聚${NAMES.resources.stringModes}，空间向更深处伸展。`,
  },
  '0D': {
    from: 'inflation', to: 'reheat', durationMs: 4700, label: '0C → 0D',
    title: NAMES.transitions.reheat, narration: `拉伸趋缓，${NAMES.resources.energy}开始转化。`,
  },
  complete: {
    from: 'reheat', to: 'entry', durationMs: 4300, label: '0D → ' + NAMES.nextStage,
    title: NAMES.transitions.settlement, narration: '热潮退去，十八种信号汇入同一幅图谱。',
  },
}

export function clamp(value: number): number {
  return Math.max(0, Math.min(1, value))
}

export function smoothstep(start: number, end: number, value: number): number {
  const t = clamp((value - start) / (end - start))
  return t * t * (3 - 2 * t)
}

function envelope(p: number, start: number, peak: number, end: number): number {
  return smoothstep(start, peak, p) * (1 - smoothstep(peak, end, p))
}

export interface FrameDirection {
  mix: number
  scale: number
  tilt: number
  offset: number
  cue: number
}

export const stillDirection: FrameDirection = { mix: 0, scale: 1, tilt: 0, offset: 0, cue: 0 }

// Each shot returns to the same observation camera before the HUD comes back.
export function directShot(effect: StageTransition, p: number): FrameDirection {
  switch (effect.to) {
    case 'expansion': {
      const gather = envelope(p, 0, 0.31, 0.57)
      const unfold = envelope(p, 0.31, 0.66, 0.98)
      return { mix: smoothstep(0.29, 0.72, p), scale: 1 + 0.44 * gather - 0.17 * unfold,
        tilt: -0.12 * unfold, offset: -36 * unfold, cue: gather * 0.56 + unfold * 0.76 }
    }
    case 'inflation': {
      const align = envelope(p, 0.02, 0.34, 0.60)
      const glide = envelope(p, 0.27, 0.65, 0.99)
      return { mix: smoothstep(0.27, 0.7, p), scale: 1 + 0.37 * glide,
        tilt: 0.31 * align - 0.15 * glide, offset: 69 * glide, cue: 0.60 * align + 0.76 * glide }
    }
    case 'reheat': {
      const crest = envelope(p, 0.18, 0.50, 0.96)
      return { mix: smoothstep(0.34, 0.71, p), scale: 1 - 0.19 * crest,
        tilt: -0.27 * crest, offset: -74 * crest, cue: crest }
    }
    case 'entry': {
      const register = envelope(p, 0.07, 0.52, 0.99)
      return { mix: smoothstep(0.25, 0.76, p), scale: 1 + 0.16 * register,
        tilt: 0.15 * register, offset: 24 * register, cue: register }
    }
    default: return stillDirection
  }
}
