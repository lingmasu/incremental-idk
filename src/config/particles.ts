export const PARTICLES = [
  { id: 'up', name: '上夸克', symbol: 'u', group: '夸克', effect: '带入上夸克激发线。' },
  { id: 'down', name: '下夸克', symbol: 'd', group: '夸克', effect: '带入下夸克激发线。' },
  { id: 'charm', name: '粲夸克', symbol: 'c', group: '夸克', effect: '后续用于夸克共振。' },
  { id: 'strange', name: '奇异夸克', symbol: 's', group: '夸克', effect: '后续用于共振与结合能返还。' },
  { id: 'top', name: '顶夸克', symbol: 't', group: '夸克', effect: '后续用于夸克共振。' },
  { id: 'bottom', name: '底夸克', symbol: 'b', group: '夸克', effect: '后续用于夸克共振。' },
  { id: 'electron', name: '电子', symbol: 'e⁻', group: '轻子', effect: '带入电子激发线。' },
  { id: 'electronNeutrino', name: '电子中微子', symbol: 'νₑ', group: '轻子', effect: '库存供后续离线粒子产量使用。' },
  { id: 'muon', name: '缪子', symbol: 'μ', group: '轻子', effect: '后续用于延长共振。' },
  { id: 'muonNeutrino', name: 'μ中微子', symbol: 'νμ', group: '轻子', effect: '库存供后续离线能量加成使用。' },
  { id: 'tau', name: 'τ子', symbol: 'τ', group: '轻子', effect: '后续用于轻子共振。' },
  { id: 'tauNeutrino', name: 'τ中微子', symbol: 'ντ', group: '轻子', effect: '库存供后续离线装配使用。' },
  { id: 'photon', name: '光子', symbol: 'γ', group: '规范玻色子', effect: '带入光子激发线。' },
  { id: 'gluon', name: '胶子', symbol: 'g', group: '规范玻色子', effect: '后续用于核子装配。' },
  { id: 'W', name: 'W玻色子', symbol: 'W', group: '规范玻色子', effect: '后续用于弱力转换。' },
  { id: 'Z', name: 'Z玻色子', symbol: 'Z', group: '规范玻色子', effect: '后续用于共振。' },
  { id: 'higgs', name: '希格斯粒子', symbol: 'H', group: '标量玻色子', effect: '后续用于希格斯耦合。' },
  { id: 'darkMatter', name: '暗物质', symbol: 'χ', group: '暗物质', effect: '每批全局能量产量 +2%，最多 +20%。' },
] as const

export type ParticleId = (typeof PARTICLES)[number]['id']
export const STARTER_PARTICLES = ['photon', 'electron', 'up', 'down'] as const
export type StarterParticle = (typeof STARTER_PARTICLES)[number]

export function isStarterParticle(value: unknown): value is StarterParticle {
  return STARTER_PARTICLES.some(id => id === value)
}
