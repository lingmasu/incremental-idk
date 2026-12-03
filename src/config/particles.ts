import { NAMES } from './names'

export const PARTICLES = [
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
  { id: 'darkMatter', ...NAMES.particles.darkMatter, group: NAMES.particleGroups.darkMatter, effect: `每批全局${NAMES.resources.energy}产量 +2%，最多 +20%。` },
] as const

export type ParticleId = (typeof PARTICLES)[number]['id']
export const PARTICLE_GROUPS = [
  { id: 'G1', price: '2e11', particles: ['darkMatter'] },
  { id: 'G2', price: '4e11', particles: ['up', 'down', 'electron', 'electronNeutrino', 'photon'] },
  { id: 'G3', price: '6e11', particles: ['charm', 'strange', 'muon', 'muonNeutrino'] },
  { id: 'G4', price: '7e11', particles: ['top', 'bottom', 'tau', 'tauNeutrino'] },
  { id: 'G5', price: '8e11', particles: ['gluon', 'W', 'Z', 'higgs'] },
] as const satisfies readonly { id: string; price: string; particles: readonly ParticleId[] }[]

// 第 1 阶段效果参数。第 0 阶段预览档位，后续生产链消费这些参数。
export const RESONANCE_PARTICLES: ReadonlySet<ParticleId> = new Set([
  'charm', 'strange', 'top', 'bottom', 'electronNeutrino', 'muon', 'muonNeutrino', 'tau', 'tauNeutrino', 'Z',
])

export const STARTER_PARTICLES = ['photon', 'electron', 'up', 'down'] as const
export type StarterParticle = (typeof STARTER_PARTICLES)[number]
