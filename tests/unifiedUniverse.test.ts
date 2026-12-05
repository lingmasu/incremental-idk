import { describe, expect, it } from 'vitest'
import { GAME_CONFIG } from '../src/config'
import { DEFAULT_VISUAL_SETTINGS } from '../src/config/visualSettings'
import { GameEngine } from '../src/game/engine'
import { DEFAULT_SAVE_KEY, createMemoryStorage, serializeSaveJson } from '../src/game/save'
import { SaveController, SETTINGS_KEY } from '../src/game/saveController'
import { buildUniverseVisual } from '../src/game/snapshot'
import { D } from '../src/utils/bigNumber'
import { visualInput } from '../src/components/unified/visualInput'
import { VisualDynamics } from '../src/components/unified/visualDynamics.js'
import { captureLiveTransitionSnapshot, evaluateUnifiedFrame } from '../src/components/unified/cinematics.js'

const readVisual = (engine: GameEngine) => visualInput(buildUniverseVisual(engine), DEFAULT_VISUAL_SETTINGS)

describe('formal universe presentation', () => {
  it('inherits completed warm inflation through the braking shot and keeps the actual strings', () => {
    const engine = new GameEngine(GAME_CONFIG)
    engine.setPhase('0C')
    engine.injectResource('energy', '1e12')
    expect(engine.condenseStringMode()).toBe(true)
    expect(engine.buyUpgrade('inflation')).toBe(true)
    engine.state.reheatProgress = D('0.9999')
    const before = readVisual(engine)
    const dynamics = new VisualDynamics(before)
    const warm = evaluateUnifiedFrame(before, dynamics)
    engine.tick(.1)
    const after = readVisual(engine)
    expect(after.stage).toBe('0D')
    const snap = captureLiveTransitionSnapshot(warm, after)
    const frames = [0, .34, .40, .50, .61].map(fraction => evaluateUnifiedFrame({
      ...before, cinematic: { id: '0C-0D', duration: 9.4, time: 9.4*fraction, startPose: null, snap },
    }, dynamics))
    expect(frames[0].scaleNorm).toBe(warm.scaleNorm)
    expect(frames[0].fluxHeat).toBe(warm.fluxHeat)
    for (const frame of frames) {
      expect(frame.inflationActive).toBe(1)
      expect(frame.scaleNorm).toBeGreaterThanOrEqual(warm.scaleNorm)
      expect(frame.reheatProgress).toBeGreaterThanOrEqual(warm.reheatProgress)
      expect(frame.stringCount).toBe(1)
    }
    expect(frames[3].haltWave).toBeGreaterThan(0)
    expect(engine.state.unlockedParticles.darkMatter).toBe(false)
  })

  it('reveals the exact species bought, even ahead of its siblings, and consumes the matching filament', () => {
    const engine = new GameEngine(GAME_CONFIG)
    engine.setPhase('0D')
    engine.injectResource('energy', '1e12')
    engine.injectResource('stringModes', '2')
    const dynamics = new VisualDynamics(readVisual(engine))
    expect(engine.unlockParticle('darkMatter')).toBe(true)
    expect(engine.unlockParticle('electron')).toBe(true)
    engine.tick(.2)
    const state = readVisual(engine)
    for (let i = 0; i < 12; i++) dynamics.step(.05, state)
    const frame = evaluateUnifiedFrame(state, dynamics)
    expect(state.producedMask).toBe(0b1001)
    expect(frame.particleMask).toBe(0b1001)
    expect(frame.particleBirth[3]).toBeGreaterThan(0)
    expect(frame.particleBirth[1]).toBe(0)
    expect(frame.stringCount).toBe(0)
  })

  it('isolates visual options from v4 saves and their gameplay settings precedence', () => {
    const engine = new GameEngine(GAME_CONFIG)
    engine.state.settings = { autoSave: false, decimals: 4 }
    const data = serializeSaveJson(engine.state, 1000)
    const storage = createMemoryStorage({ [DEFAULT_SAVE_KEY]: data, [SETTINGS_KEY]: '{"autoSave":true,"decimals":2,"updatedAt":10}' })
    const restore = (key = SETTINGS_KEY) => new SaveController({
      engine: new GameEngine(GAME_CONFIG), config: GAME_CONFIG, storage, settingsKey: key, now: () => 2000,
    })
    const controller = restore()
    controller.setVisualSettings({ ...DEFAULT_VISUAL_SETTINGS, quality: 'low', toneMode: 'warm', showFps: false })
    expect(storage.getItem(DEFAULT_SAVE_KEY)).toBe(data)
    const reloaded = restore()
    expect(reloaded.restore().status).toBe('restored')
    expect(reloaded.decimals).toBe(4)
    expect(reloaded.autoSaveEnabled).toBe(false)
    expect(reloaded.visual).toMatchObject({ quality: 'low', toneMode: 'warm', showFps: false })
    expect(restore(SETTINGS_KEY + '.dev').visual).toEqual(DEFAULT_VISUAL_SETTINGS)
    expect(JSON.parse(reloaded.exportJson()).version).toBe(4)
    expect(JSON.parse(reloaded.exportJson()).settings).not.toHaveProperty('visual')
  })
})
