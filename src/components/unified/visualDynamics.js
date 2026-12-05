import { clamp, lerp } from './math3d.js';
import { getVisibleStringModes } from './visualInput';

/**
 * Continuous Physical Visual Dynamics Engine (V2)
 * Decouples instant gameplay state updates from silky continuous GPU evolution:
 * - Monotonically integrated phase accumulators (ZERO phase jumps when speed/curvature changes!)
 * - Non-blocking overlapping ripple ring buffers for rapid consecutive upgrades
 * - Per-string (18) and per-particle (18) individual birth/dissolve + condensation pulses
 */
export class VisualDynamics {
  constructor(initialState) {
    this.smoothGravity = initialState.gravityUnlocked ? 1.0 : 0.0;
    this.smoothEnergy0A = clamp(initialState.energy / 50, 0, 1);
    this.smoothCurvature = initialState.curvatureLevel / 8.0;
    this.smoothInflation = initialState.inflationPurchased ? 1.0 : 0.0;
    this.smoothReheat = initialState.reheatProgress;
    this.smoothScaleExp = initialState.scaleExponent;
    this.smoothThermal = initialState.thermalBath;
    this.smoothDM = Number(Boolean(initialState.particleMask & 1));
    this.smoothHiggs = Number(Boolean(initialState.particleMask & (1 << 17)));

    // Smooth visual tone & chroma interpolation (never snaps on setting change!)
    this.smoothCoolMix = initialState.toneMode === 'cool' ? 1.0 : 0.0;
    this.smoothWarmMix = initialState.toneMode === 'warm' ? 1.0 : 0.0;
    this.smoothChroma =
      initialState.chromaLevel === 'vivid' ? 1.0 : initialState.chromaLevel === 'standard' ? 0.5 : 0.0;

    // Monotonic integrated phase accumulators (never multiply uTime by variable speed!)
    this.metricTravelZ = 0.0;
    this.metricFlowPhase = 0.0;
    this.inflationWavePhase = 0.0;
    this.causalTravelZ = 0.0;
    this.landmarkPhase = 0.0;

    // Smooth energy accumulation shimmer in 0A
    this.gravPulse = 0.0;
    this.energy0ASurge = 0.0;
    this.inflationIgnite = 0.0;

    // Two overlapping non-blocking 0B curvature upgrade ripple slots
    this.curvWaves = [
      { active: false, radius: 0, amp: 0, age: 0, duration: 2.2 },
      { active: false, radius: 0, amp: 0, age: 0, duration: 2.2 },
    ];
    this.nextWaveSlot = 0;

    // Per-string (0..17) continuous birth (0..1) and condensation flash pulse (0..1)
    this.stringBirth = new Float32Array(18);
    this.stringPulse = new Float32Array(18);
    const initStrings = getVisibleStringModes(initialState);
    for (let i = 0; i < initStrings; i++) {
      this.stringBirth[i] = 1.0;
    }

    // Per-particle (0..17) continuous birth (0..1), stagger timer, and condensation flash
    this.particleBirth = new Float32Array(18);
    this.particleDelay = new Float32Array(18);
    this.particlePulse = new Float32Array(18);
    for (let i = 0; i < 18; i++) {
      this.particleBirth[i] = Number(Boolean(initialState.particleMask & (1 << i)));
    }

    // Previous logical snapshots for automatic transition pulse detection
    this._prevGravity = initialState.gravityUnlocked;
    this._prevCurvature = initialState.curvatureLevel;
    this._prevInflation = initialState.inflationPurchased;
    this._prevEnergy0A = initialState.energy;
    this._prevVisibleStrings = initStrings;
    this._prevParticleMask = initialState.particleMask;
    this._prevProducedMask = initialState.producedMask;
    this._prevStage = initialState.stage;
  }

  triggerCurvatureUpgradePulse(intensity = 1.0) {
    const slot = this.curvWaves[this.nextWaveSlot];
    this.nextWaveSlot = (this.nextWaveSlot + 1) % this.curvWaves.length;
    slot.active = true;
    slot.age = 0.0;
    slot.duration = 2.15;
    slot.radius = 1.5;
    slot.amp = clamp(0.75 + 0.35 * intensity, 0.6, 1.25);
  }

  triggerGravityPulse() {
    this.gravPulse = 1.0;
  }

  triggerInflationIgnite() {
    this.inflationIgnite = 1.0;
  }

  step(dt, state, effectiveFrameOverride = null) {
    const inCine = Boolean(state.cinematic);

    // Detect non-blocking logical upgrades during live play
    if (!inCine) {
      if (state.stage === this._prevStage) {
        if (state.gravityUnlocked !== this._prevGravity) {
          this.triggerGravityPulse();
        }
        if (state.stage === '0B' && state.curvatureLevel > this._prevCurvature) {
          const delta = state.curvatureLevel - this._prevCurvature;
          this.triggerCurvatureUpgradePulse(Math.min(1.4, 0.8 + delta * 0.25));
        }
        if (state.stage === '0C' && state.inflationPurchased && !this._prevInflation) {
          this.triggerInflationIgnite();
        }
        if (state.stage === '0A' && state.energy > this._prevEnergy0A + 0.4) {
          this.energy0ASurge = Math.min(1.0, this.energy0ASurge + 0.35);
        }
      }

      // Stagger newly unlocked particles in 0D so unlocking a group creates an organic cascade!
      const newParticles = state.particleMask & ~this._prevParticleMask;
      const newProduction = state.producedMask & ~this._prevProducedMask;
      if (state.stage === '0D' && (newParticles | newProduction)) {
        let stagger = 0;
        for (let i = 0; i < 18; i++) {
          const bit = 1 << i;
          if (newParticles & bit) {
            this.particleDelay[i] = stagger * 0.14;
            this.particlePulse[i] = 1.0;
            stagger++;
          } else if (newProduction & bit) {
            this.particlePulse[i] = Math.max(this.particlePulse[i], 0.64);
          }
        }
      }

      // Trigger crisp condensation pulse on newly added string modes!
      const targetStrings = getVisibleStringModes(state);
      if (targetStrings > this._prevVisibleStrings) {
        for (let i = this._prevVisibleStrings; i < targetStrings; i++) {
          this.stringPulse[i] = 1.0;
        }
      }

      this._prevGravity = state.gravityUnlocked;
      this._prevCurvature = state.curvatureLevel;
      this._prevInflation = state.inflationPurchased;
      this._prevEnergy0A = state.energy;
      this._prevVisibleStrings = targetStrings;
      this._prevParticleMask = state.particleMask;
      this._prevProducedMask = state.producedMask;
      this._prevStage = state.stage;
    }

    // Exponential smoothing constants (frame-rate independent!)
    const kSlow = 1 - Math.exp(-dt * 2.4);
    const kMed = 1 - Math.exp(-dt * 3.4);
    const kFast = 1 - Math.exp(-dt * 5.2);

    const tgtGrav = state.gravityUnlocked ? 1.0 : 0.0;
    const tgtEnergy = clamp(state.energy / 50, 0, 1);
    const tgtCurv = state.curvatureLevel / 8.0;
    const tgtInf = state.inflationPurchased ? 1.0 : 0.0;
    const tgtReheat = state.reheatProgress;
    const tgtScaleExp = state.scaleExponent;
    const tgtDM = Number(Boolean(state.particleMask & 1));
    const tgtHiggs = Number(Boolean(state.particleMask & (1 << 17)));

    this.smoothGravity = lerp(this.smoothGravity, tgtGrav, kSlow);
    this.smoothEnergy0A = lerp(this.smoothEnergy0A, tgtEnergy, kFast);
    this.smoothCurvature = lerp(this.smoothCurvature, tgtCurv, kMed);
    this.smoothInflation = lerp(this.smoothInflation, tgtInf, kSlow);
    this.smoothReheat = lerp(this.smoothReheat, tgtReheat, kFast);
    this.smoothScaleExp = lerp(this.smoothScaleExp, tgtScaleExp, kMed);
    this.smoothThermal = lerp(this.smoothThermal, state.thermalBath, kMed);
    this.smoothDM = lerp(this.smoothDM, tgtDM, kSlow);
    this.smoothHiggs = lerp(this.smoothHiggs, tgtHiggs, kSlow);

    // Smooth visual tone & chroma interpolation (works continuously in ambient AND during transitions!)
    const kTone = 1 - Math.exp(-dt * 4.2);
    const tgtCool = state.toneMode === 'cool' ? 1.0 : 0.0;
    const tgtWarm = state.toneMode === 'warm' ? 1.0 : 0.0;
    const tgtChroma = state.chromaLevel === 'vivid' ? 1.0 : state.chromaLevel === 'standard' ? 0.5 : 0.0;
    this.smoothCoolMix = lerp(this.smoothCoolMix, tgtCool, kTone);
    this.smoothWarmMix = lerp(this.smoothWarmMix, tgtWarm, kTone);
    this.smoothChroma = lerp(this.smoothChroma, tgtChroma, kTone);

    // Decay transient pulses smoothly
    this.gravPulse *= Math.exp(-dt * 1.45);
    this.energy0ASurge *= Math.exp(-dt * 2.2);
    this.inflationIgnite *= Math.exp(-dt * 1.15);

    // Advance non-blocking 0B curvature upgrade ripples
    for (const w of this.curvWaves) {
      if (!w.active) continue;
      w.age += dt;
      const u = clamp(w.age / w.duration, 0, 1);
      w.radius = 1.5 + 34.0 * (1 - Math.pow(1 - u, 2.4));
      if (u >= 1) {
        w.active = false;
        w.amp = 0;
      }
    }

    // Per-string smooth birth & dissolve (each string grows organically from 0 -> 1)
    const desiredStrings = effectiveFrameOverride
      ? effectiveFrameOverride.stringCount
      : getVisibleStringModes(state);
    for (let i = 0; i < 18; i++) {
      const target = i < desiredStrings ? 1.0 : 0.0;
      const rate = target > this.stringBirth[i] ? 1.45 : 2.1;
      if (this.stringBirth[i] < target) {
        this.stringBirth[i] = Math.min(target, this.stringBirth[i] + dt * rate);
      } else if (this.stringBirth[i] > target) {
        this.stringBirth[i] = Math.max(target, this.stringBirth[i] - dt * rate);
      }
      this.stringPulse[i] *= Math.exp(-dt * 2.4);
    }

    // Per-particle smooth staggered birth & dissolve in 0D
    const desiredParticles = effectiveFrameOverride
      ? effectiveFrameOverride.particleMask : state.particleMask;
    for (let i = 0; i < 18; i++) {
      const target = desiredParticles & (1 << i);
      if (target > 0.5) {
        if (this.particleDelay[i] > 0) {
          this.particleDelay[i] = Math.max(0, this.particleDelay[i] - dt);
        } else {
          this.particleBirth[i] = Math.min(1.0, this.particleBirth[i] + dt * 1.15);
        }
      } else {
        this.particleDelay[i] = 0;
        this.particleBirth[i] = Math.max(0.0, this.particleBirth[i] - dt * 2.4);
      }
      this.particlePulse[i] *= Math.exp(-dt * 2.0);
    }

    // Integrate monotonic spatial phases (eliminates ALL upgrade phase-jumps!)
    const activeCurv = effectiveFrameOverride ? effectiveFrameOverride.curvature : this.smoothCurvature;
    const activeInf = effectiveFrameOverride ? effectiveFrameOverride.inflationActive : this.smoothInflation;
    const activeScaleNorm = effectiveFrameOverride
      ? effectiveFrameOverride.scaleNorm
      : this.smoothScaleExp / 26.0;
    const activeSurge = effectiveFrameOverride ? effectiveFrameOverride.inflationSurge : 0.0;
    const activeLandmarkSpeed = effectiveFrameOverride
      ? effectiveFrameOverride.landmarkSpeed
      : state.stage === '0B'
        ? 0.25 + this.smoothCurvature * 0.65
        : state.stage === '0C'
          ? 0.16 + this.smoothInflation * (0.75 + activeScaleNorm * 1.45)
          : 0.14;

    this.metricTravelZ -= dt * (1.15 + activeCurv * 2.45);
    this.metricFlowPhase += dt * (0.85 + activeCurv * 2.35);
    this.causalTravelZ += dt * (2.1 + activeCurv * 4.2);
    // Outward logarithmic inflation wave phase — always moves smoothly outward when inflating!
    const infRate = activeInf > 0.01
      ? (0.28 + activeScaleNorm * 0.72 + activeSurge * 0.85) * activeInf
      : 0.035;
    this.inflationWavePhase += dt * infRate * (1 - (effectiveFrameOverride?.haltWave ?? 0) * 0.96);
    this.landmarkPhase += dt * (0.8 + activeLandmarkSpeed * 6.0);
  }

  getCurvatureWaveParams() {
    const w0 = this.curvWaves[0];
    const w1 = this.curvWaves[1];
    const a0 = w0.active ? w0.amp * Math.sin(clamp(w0.age / w0.duration, 0, 1) * Math.PI) : 0;
    const a1 = w1.active ? w1.amp * Math.sin(clamp(w1.age / w1.duration, 0, 1) * Math.PI) : 0;
    return [w0.radius, a0, w1.radius, a1];
  }
}
