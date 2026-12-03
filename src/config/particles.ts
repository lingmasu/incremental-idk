import { NAMES } from './names'
import type { ParticleDef, ParticleGroupDef, ParticleGroupId, ParticleId } from './types'

const THEMED_PARTICLES = [
  { id: 'up', ...NAMES.particles.up, group: NAMES.particleGroups.quarks, effect: `带入${NAMES.particles.up.name}激发线。` },
  { id: 'down', ...NAMES.particles.down, group: NAMES.particleGroups.quarks, effect: `带入${NAMES.particles.down.name}激发线。` },
  { id: 'charm', ...NAMES.particles.charm, group: NAMES.particleGroups.quarks, effect: `后续用于${NAMES.particleGroups.quarks}共振。` },
  { id: 'strange', ...NAMES.particles.strange, group: NAMES.particleGroups.quarks, effect: '后续用于共振与结合能返还。' },
  { id: 'top', ...NAMES.particles.top, group: NAMES.particleGroups.quarks, effect: `后续用于${NAMES.particleGroups.quarks}共振。` },
  { id: 'bottom', ...NAMES.particles.bottom, group: NAMES.particleGroups.quarks, effect: `后续用于${NAMES.particleGroups.quarks}共振。` },
  { id: 'electron', ...NAMES.particles.electron, group: NAMES.particleGroups.leptons, effect: `带入${NAMES.particles.electron.name}激发线。` },
  { id: 'electronNeutrino', ...NAMES.particles.electronNeutrino, group: NAMES.particleGroups.leptons, effect: '库存供后续离线粒子产量使用。' },
  { id: 'muon', ...NAMES.particles.muon, group: NAMES.particleGroups.leptons, effect: '后续用于延长共振。' },
  { id: 'muonNeutrino', ...NAMES.particles.muonNeutrino, group: NAMES.particleGroups.leptons, effect: `库存供后续离线${NAMES.resources.energy}加成使用。` },
  { id: 'tau', ...NAMES.particles.tau, group: NAMES.particleGroups.leptons, effect: `后续用于${NAMES.particleGroups.leptons}共振。` },
  { id: 'tauNeutrino', ...NAMES.particles.tauNeutrino, group: NAMES.particleGroups.leptons, effect: '库存供后续离线装配使用。' },
  { id: 'photon', ...NAMES.particles.photon, group: NAMES.particleGroups.gaugeBosons, effect: `带入${NAMES.particles.photon.name}激发线。` },
  { id: 'gluon', ...NAMES.particles.gluon, group: NAMES.particleGroups.gaugeBosons, effect: '后续用于核子装配。' },
  { id: 'W', ...NAMES.particles.W, group: NAMES.particleGroups.gaugeBosons, effect: `后续用于${NAMES.forces.weakForce}转换。` },
  { id: 'Z', ...NAMES.particles.Z, group: NAMES.particleGroups.gaugeBosons, effect: '后续用于共振。' },
  { id: 'higgs', ...NAMES.particles.higgs, group: NAMES.particleGroups.scalarBosons, effect: `后续用于${NAMES.higgsShort}耦合。` },
  { id: 'darkMatter', ...NAMES.particles.darkMatter, group: NAMES.particleGroups.darkMatter, effect: `每个使全局${NAMES.resources.energy}产量 +0.002%，最多 +20%。` },
] as const

const GROUP_PRICES: Record<ParticleGroupId, string> = {
  G1: '1e11', G2: '2e11', G3: '4e11', G4: '8e11', G5: '1.6e12',
}
export const PARTICLE_GROUPS: ParticleGroupDef[] = [
  { id: 'G1', name: NAMES.particleMatrix.groups.G1, description: '', particleIds: ['darkMatter'] },
  { id: 'G2', name: NAMES.particleMatrix.groups.G2, description: '', particleIds: ['up', 'down', 'electron', 'electronNeutrino', 'photon'] },
  { id: 'G3', name: NAMES.particleMatrix.groups.G3, description: '', particleIds: ['charm', 'strange', 'muon', 'muonNeutrino'] },
  { id: 'G4', name: NAMES.particleMatrix.groups.G4, description: '', particleIds: ['top', 'bottom', 'tau', 'tauNeutrino'] },
  { id: 'G5', name: NAMES.particleMatrix.groups.G5, description: '', particleIds: ['gluon', 'W', 'Z', 'higgs'] },
]

export const PARTICLES: (ParticleDef & { category: string })[] = THEMED_PARTICLES.map(({ group: category, ...particle }) => {
  const group = PARTICLE_GROUPS.find(item => item.particleIds.includes(particle.id))!.id
  return { ...particle, category, group, unlockCost: GROUP_PRICES[group] }
})

export const STARTER_PARTICLES = ['photon', 'electron', 'up', 'down'] as const satisfies readonly ParticleId[]
