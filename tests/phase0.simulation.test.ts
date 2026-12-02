import { expect, it } from 'vitest'
import { GAME_CONFIG, PARTICLES } from '../src/config'
import { GameEngine } from '../src/game/engine'
import { getTotalParticles } from '../src/game/stages'

it('以 ×1、100ms 帧长从新档游玩完整第 0 阶段，无资源注入', () => {
  const engine = new GameEngine(GAME_CONFIG)
  const timestamps = { '0A': 0, '0B': 0, '0C': 0, '0D': 0, complete: 0 }
  const order = ['photon', ...PARTICLES.filter(({ id }) => id !== 'photon').map(({ id }) => id)] as const
  let ticks = 0
  let nextParticle = 0
  while (engine.state.phase !== 'complete' && ticks < 4800) {
    const before = engine.state.phase
    engine.tick(0.1)
    switch (engine.state.phase) {
      case '0A':
        engine.buyUpgrade('gravity')
        engine.buyUpgrade('expansion')
        break
      case '0B': {
        const quote = engine.getUpgradeQuote('spacetimeCurvature')!
        // Condense whole units just before buying, so a frame of decay can't make the purchase unaffordable.
        const units = quote.missingStrings.ceil().toNumber()
        const condensationCost = engine.config.balance.stringModeCost
        if (quote.available && engine.state.resources.energy.gte(quote.energy.add(quote.missingStrings.ceil().mul(condensationCost)))) {
          for (let unit = 0; unit < units; unit += 1) expect(engine.condenseManually(1)).toBe(true)
          expect(engine.buyUpgrade('spacetimeCurvature')).toBe(true)
        }
        engine.buyUpgrade('strongForce')
        break
      }
      case '0C':
        if (engine.state.resources.stringModes.lt(PARTICLES.length)) engine.condenseManually(10)
        engine.buyUpgrade('inflation')
        break
      case '0D':
        if (engine.buyParticle(order[nextParticle])) nextParticle += 1
        break
    }
    ticks += 1
    if (before !== engine.state.phase) timestamps[engine.state.phase] = ticks / 10
  }
  const durations = {
    '0A': timestamps['0B'],
    '0B': timestamps['0C'] - timestamps['0B'],
    '0C': timestamps['0D'] - timestamps['0C'],
    '0D': timestamps.complete - timestamps['0D'],
    total: timestamps.complete,
  }
  console.log('Phase 0 simulation (seconds, 1×):', JSON.stringify(durations, (_, value) =>
    typeof value === 'number' ? Math.round(value * 10) / 10 : value))
  expect(engine.getSpeedMultiplier()).toBe(1)
  expect(engine.state.phase).toBe('complete')
  expect(engine.state.firstParticle).toBe('photon')
  expect(getTotalParticles(engine.state).eq(18_000)).toBe(true)
  expect(engine.state.upgradeLevels.inflation).toBe(3)
  expect(durations.total).toBeGreaterThanOrEqual(360)
  expect(durations.total).toBeLessThanOrEqual(480)
})
