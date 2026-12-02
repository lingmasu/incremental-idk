// 中文显示名称由设计 Owner 维护。键名用于引用，显示文字可独立修改。
// 新内容先在相应类别登记名称，再在配置、界面和文案中引用。

// 资源与单位。
const resources = {
  energy: '能量',
  stringModes: '弦模',
}
const units = { energy: 'Eₚ', stringModes: 'S', planckTime: 'tₚ' }

// 基本相互作用。已有简写在原名下保留，改名后使用同一个新名称。
const forces = { gravity: '引力', strongForce: '强核力', weakForce: '弱力' }

// 升级。和相互作用或阶段共用名称时直接引用。
const upgrades = {
  gravity: forces.gravity,
  expansion: '宇宙膨胀',
  spacetimeCurvature: '时空曲率',
  strongForce: forces.strongForce,
  inflation: '空间暴胀',
}

// 阶段与相关观测对象。阶段 ID 和显示名称相互独立。
const nextStage = '第 1 阶段'
const stages = {
  '0A': '奇点／普朗克时期',
  '0B': '膨胀启动',
  '0C': upgrades.inflation,
  '0D': '再加热',
  complete: nextStage + '入口',
}
const observations = { vacuumFluctuation: '真空涨落', particleTrace: '粒子迹线' }

// 粒子名、符号和目录分组。粒子的内部 ID 沿用现有键名。
const particles = {
  up: { name: '上夸克', symbol: 'u' },
  down: { name: '下夸克', symbol: 'd' },
  charm: { name: '粲夸克', symbol: 'c' },
  strange: { name: '奇异夸克', symbol: 's' },
  top: { name: '顶夸克', symbol: 't' },
  bottom: { name: '底夸克', symbol: 'b' },
  electron: { name: '电子', symbol: 'e⁻' },
  electronNeutrino: { name: '电子中微子', symbol: 'νₑ' },
  muon: { name: '缪子', symbol: 'μ' },
  muonNeutrino: { name: 'μ中微子', symbol: 'νμ' },
  tau: { name: 'τ子', symbol: 'τ' },
  tauNeutrino: { name: 'τ中微子', symbol: 'ντ' },
  photon: { name: '光子', symbol: 'γ' },
  gluon: { name: '胶子', symbol: 'g' },
  W: { name: 'W玻色子', symbol: 'W' },
  Z: { name: 'Z玻色子', symbol: 'Z' },
  higgs: { name: '希格斯粒子', symbol: 'H' },
  darkMatter: { name: '暗物质', symbol: 'χ' },
}
const particleGroups = {
  quarks: '夸克',
  leptons: '轻子',
  gaugeBosons: '规范玻色子',
  scalarBosons: '标量玻色子',
  darkMatter: particles.darkMatter.name,
}

// 游戏标题、界面入口和阶段演出可显示的名称。
const game = 'Incremental UNI'
const majorStage = '第 0 阶段'
const catalog = '基本粒子'
const settlement = majorStage + '结算'

export const NAMES = {
  game, majorStage, nextStage, settlement, catalog, resources, units, forces, upgrades, stages, observations, particles, particleGroups,
  strongForceShort: forces.strongForce === '强核力' ? '强力' : forces.strongForce,
  curvatureShort: upgrades.spacetimeCurvature === '时空曲率' ? '曲率' : upgrades.spacetimeCurvature,
  higgsShort: particles.higgs.name === '希格斯粒子' ? '希格斯' : particles.higgs.name,
  expansionStarted: upgrades.expansion === '宇宙膨胀' ? '宇宙开始膨胀' : upgrades.expansion + '开始',
  subtitle: (stages['0A'] === '奇点／普朗克时期' ? '从奇点到' : '从' + stages['0A'] + '到') + stages['0D'],
  description: game + '（暂定名）· Phase 0 最小可玩循环原型',
  transitions: {
    expansion: '领域展开',
    inflation: stages['0C'],
    reheat: stages['0D'] + '开始',
    settlement,
  },
}
