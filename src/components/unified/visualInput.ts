import { PARTICLE_GROUPS } from '../../config/particles'
import type { ParticleId } from '../../config'
import type { VisualSettings } from '../../config/visualSettings'
import type { UniverseVisual } from '../../game/snapshot'

// Mesh metadata indexes the official G1 → G5 ordering from the unified preview.
export const particleOrder = PARTICLE_GROUPS.flatMap(group => group.particleIds)
const particleIndex = new Map(particleOrder.map((id, index) => [id, index]))

export function particleMask(ids: readonly ParticleId[]): number {
  return ids.reduce((mask, id) => mask | (1 << particleIndex.get(id)!), 0)
}

export function visualInput(visual: UniverseVisual, settings: VisualSettings) {
  return {
    ...visual,
    stage: visual.phase === 'complete' ? '0D' as const : visual.phase,
    cinematic: null,
    particleMask: particleMask(visual.unlockedParticles),
    producedMask: particleMask(visual.producedParticles),
    thermalBath: .82,
    toneMode: settings.toneMode,
    chromaLevel: settings.chromaLevel,
  }
}

export function getVisibleStringModes(state: ReturnType<typeof visualInput>): number {
  return state.stage === '0C' || state.stage === '0D' ? state.stringModesHeld : 0
}
