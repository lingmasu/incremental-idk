import {
  lerp,
  smoothstep,
  smootherstep,
  easeInCubic,
  easeOutCubic,
  easeInOutCubic,
  easeOutExpo,
} from './math3d.js';
import { getVisibleStringModes } from './visualInput';
import { NAMES } from '../../config/names';
import { IMMERSIVE_PRESETS } from './camera.js';

function blendCameraFromOrigin(originPose, targetPose, tSec) {
  if (!originPose) return targetPose;
  const k = smootherstep(0.0, 0.72, tSec);
  if (k >= 0.999) return targetPose;
  return {
    x: lerp(originPose.x, targetPose.x, k),
    y: lerp(originPose.y, targetPose.y, k),
    z: lerp(originPose.z, targetPose.z, k),
    yaw: lerp(originPose.yaw, targetPose.yaw, k),
    pitch: lerp(originPose.pitch, targetPose.pitch, k),
    roll: lerp(originPose.roll || 0, targetPose.roll || 0, k),
    fov: lerp(originPose.fov, targetPose.fov, k),
  };
}

/**
 * Captures the EXACT live ambient visual state at the instant a gameplay transition begins,
 * guaranteeing ZERO rollback, ZERO color snap, ZERO string pop, and ZERO scale reset!
 */
export function captureLiveTransitionSnapshot(frame, destination) {
  return {
    ...frame,
    end0DStringCount: destination.stringModesHeld,
    target0CStrings: destination.stringModesHeld,
    landingCurvature: destination.curvatureLevel / 8,
    landingParticles: destination.particleMask,
  };
}

/**
 * Evaluates live ambient stages AND all 3 seamless transitions with strict start/end continuity.
 */
export function evaluateUnifiedFrame(state, vis) {
  const { stage, cinematic } = state;
  const scaleNorm = Math.max(0, Math.min(1, vis.smoothScaleExp / 26.0));
  const visibleStrings = getVisibleStringModes(state);
  const curvWaves = vis.getCurvatureWaveParams();
  const curvWaveFlash = Math.min(1.0, curvWaves[1] + curvWaves[3]);

  const frame = {
    weights: [
      stage === '0A' ? 1 : 0,
      stage === '0B' ? 1 : 0,
      stage === '0C' ? 1 : 0,
      stage === '0D' ? 1 : 0,
    ],
    // Smooth continuous ambient parameters
    gravity: vis.smoothGravity,
    energy0A: vis.smoothEnergy0A,
    curvature: vis.smoothCurvature,
    inflationActive: vis.smoothInflation,
    reheatProgress: vis.smoothReheat,
    scaleNorm,
    thermalBath: vis.smoothThermal,

    // Unified smooth color tone & chroma vector: (coolMix, warmMix, chromaScalar)
    tone: [vis.smoothCoolMix, vis.smoothWarmMix, vis.smoothChroma],

    // Real physical morph parameters
    membraneFlatten: 0.0,
    terrainShockRadius: 0.0,
    terrainShockAmp: 0.0,
    terrainRise: 1.0,
    strongErupt: 0.0,
    inflationSurge: 0.0,
    haltWave: 0.0,
    phaseHeatWave: 0.0,

    // Monotonic integrated phases & non-blocking ripples
    phaseAcc: [
      vis.metricTravelZ,
      vis.metricFlowPhase,
      vis.inflationWavePhase,
      vis.gravPulse,
    ],
    curvWaves,
    energy0ASurge: vis.energy0ASurge,
    inflationIgnite: vis.inflationIgnite,
    smoothDM: vis.smoothDM,
    smoothHiggs: vis.smoothHiggs,

    entityPhase: [
      vis.causalTravelZ,
      vis.landmarkPhase,
      vis.inflationWavePhase,
      curvWaveFlash,
    ],
    stringBirth: vis.stringBirth,
    stringPulse: vis.stringPulse,
    particleBirth: vis.particleBirth,
    particlePulse: vis.particlePulse,

    // 3D Volumetric Entities (Layer B)
    fluxOpacity: stage === '0C' ? lerp(0.96, 0.50, vis.smoothInflation * scaleNorm) : 0.0,
    fluxErupt: 1.0,
    fluxStretch: stage === '0C' ? vis.smoothInflation * scaleNorm : 0.0,
    fluxHeat: stage === '0C' ? vis.smoothInflation * vis.smoothReheat : 0.0,

    stringOpacity: stage === '0C' ? 0.98 : stage === '0D' ? 0.34 : 0.0,
    stringCount: visibleStrings,
    stringInfFlow: stage === '0C' ? vis.smoothInflation * (0.40 + 0.60 * scaleNorm) : 0.0,
    stringWarmth: stage === '0D' ? 0.72 : stage === '0C' ? vis.smoothInflation * vis.smoothReheat : 0.15,

    causalOpacity: stage === '0B' ? 0.72 : 0.0,
    causalUnfoldIn: 1.0,
    causalStrongHint: stage === '0B' ? smoothstep(0.65, 1.0, vis.smoothCurvature) : 0.0,

    particleOpacity: stage === '0D' ? 1.0 : 0.0,
    particleMask: state.particleMask,
    particlePrecip: 1.0,

    landmarkOpacity:
      stage === '0B'
        ? 0.34
        : stage === '0C'
          ? lerp(0.28, 0.65, vis.smoothInflation)
          : stage === '0D'
            ? 0.20
            : 0.18,
    landmarkSpeed:
      stage === '0B'
        ? 0.25 + vis.smoothCurvature * 0.65
        : stage === '0C'
          ? lerp(0.18, 0.90 + scaleNorm * 1.55, vis.smoothInflation)
          : 0.14,
    landmarkWarmth:
      stage === '0D'
        ? 0.85
        : stage === '0C'
          ? vis.smoothReheat
          : stage === '0B'
            ? vis.smoothCurvature * 0.65
            : 0.45,
    landmarkTriColor: stage === '0C' ? 0.65 * (1.0 - vis.smoothInflation) : 0.0,

    exposure: 1.12,
    bloomStrength: 0.17 + curvWaveFlash * 0.05 + vis.inflationIgnite * 0.06,
    chromaSplit: 0.0,

    cameraOverride: null,
    caption: null,
  };

  if (!cinematic) return frame;

  const t = cinematic.time;
  const dur = cinematic.duration;
  const p = Math.max(0, Math.min(1, t / dur));
  const snap = cinematic.snap;

  // Gently fade out any residual ambient ripples over the first 0.6s rather than snapping off
  const residualFade = 1.0 - smoothstep(0.0, 0.08, p);
  frame.curvWaves = [
    curvWaves[0],
    curvWaves[1] * residualFade,
    curvWaves[2],
    curvWaves[3] * residualFade,
  ];
  frame.inflationIgnite = vis.inflationIgnite * residualFade;

  // =========================================================================
  // TRANSITION 1: 0A -> 0B — "METRIC UNFOLDING" (维度舒展 · 度规初生)
  // Folded vacuum yields to the actual current curvature of 0B.
  // =========================================================================
  if (cinematic.id === '0A-0B') {
    const pA = IMMERSIVE_PRESETS['0A'];
    const pB = IMMERSIVE_PRESETS['0B'];

    const compress = smootherstep(0.0, 0.30, p);
    const unfold = smootherstep(0.24, 0.72, p);
    const rise = easeOutCubic(smoothstep(0.26, 0.78, p));
    const shockProg = smoothstep(0.28, 0.82, p);

    frame.weights = [1.0 - smoothstep(0.32, 0.70, p), smoothstep(0.24, 0.64, p), 0, 0];
    // Strictly monotonic forward from live snapshot (NEVER drops gravity/energy backward!)
    frame.gravity = lerp(snap.gravity, 1.0, compress);
    frame.energy0A = lerp(snap.energy0A, 1.0, compress);
    frame.membraneFlatten = unfold;
    frame.terrainRise = rise;
    frame.terrainShockRadius = lerp(2.0, 38.0, easeOutExpo(shockProg));
    frame.terrainShockAmp = Math.sin(shockProg * Math.PI) * 1.15;
    frame.curvature = lerp(0.06, snap.landingCurvature, smoothstep(0.42, 0.96, p));

    frame.causalOpacity = smoothstep(0.38, 0.82, p) * 0.72;
    frame.causalUnfoldIn = rise;
    frame.causalStrongHint = 0.0;

    const surgeArc = Math.sin(smoothstep(0.20, 0.86, p) * Math.PI);
    frame.landmarkOpacity = lerp(snap.landmarkOpacity, 0.34, smoothstep(0.20, 0.95, p)) + surgeArc * 0.44;
    frame.landmarkSpeed = lerp(snap.landmarkSpeed, 0.25 + snap.landingCurvature * 0.65, smoothstep(0.20, 0.95, p)) + surgeArc * 1.15;
    frame.landmarkWarmth = lerp(snap.landmarkWarmth, snap.landingCurvature * 0.65, smoothstep(0.24, 0.95, p));
    frame.landmarkTriColor = 0.0;

    frame.exposure = p < 0.30 ? lerp(1.12, 0.95, compress) : lerp(0.95, 1.12, smoothstep(0.30, 0.72, p));
    frame.bloomStrength = 0.17 + Math.sin(smoothstep(0.24, 0.68, p) * Math.PI) * 0.11;
    frame.chromaSplit = Math.sin(smoothstep(0.26, 0.56, p) * Math.PI) * 0.16;

    const pushIn = easeInCubic(smoothstep(0.0, 0.30, p));
    const soarOut = easeOutExpo(smoothstep(0.28, 0.76, p));
    const settle = easeInOutCubic(smoothstep(0.72, 1.0, p));

    let cx = lerp(pA.x, 0.22, pushIn);
    let cy = lerp(pA.y, -0.18, pushIn);
    let cz = lerp(pA.z, 0.45, pushIn);
    let pitch = lerp(pA.pitch, -0.05, pushIn);
    let fov = lerp(48, 41, pushIn);

    if (p >= 0.28) {
      cx = lerp(0.22, 0.45, soarOut);
      cy = lerp(-0.18, 4.1, soarOut);
      cz = lerp(0.45, 2.8, soarOut);
      pitch = lerp(-0.05, -0.22, soarOut);
      fov = lerp(41, 64, soarOut);

      cx = lerp(cx, pB.x, settle);
      cy = lerp(cy, pB.y, settle);
      cz = lerp(cz, pB.z, settle);
      pitch = lerp(pitch, pB.pitch, settle);
      fov = lerp(fov, pB.fov, settle);
    }

    const railPose = {
      x: cx,
      y: cy,
      z: cz,
      yaw: Math.sin(p * Math.PI) * 0.14 * (1 - settle),
      pitch,
      roll: Math.sin(smoothstep(0.28, 0.75, p) * Math.PI) * 0.045 * (1 - settle),
      fov,
    };
    frame.cameraOverride = blendCameraFromOrigin(cinematic.startPose, railPose, t);

    const capA = smoothstep(0.05, 0.16, p) * (1 - smoothstep(0.78, 0.90, p));
    frame.caption = {
      kicker: 'EPOCH 0A → 0B · 10⁻⁴³ s',
      title: NAMES.unifiedTransitions['0A-0B'],
      sub: p < 0.34 ? '引力收束前几何折膜，张力逼近临界' : p < 0.72 ? '空间沿三维波前轰然展开，度规山谷成形' : '时间首次流淌，进入膨胀启动纪元',
      alpha: capA,
    };
    return frame;
  }

  // =========================================================================
  // TRANSITION 2: 0B -> 0C — "SYMMETRY BREAKING & TRI-COLOR LOCK" (对称破缺 · 三色锁合)
  // Inherits live 0B curvature at p=0; lands exactly on 0C pre-inflation (a=1) at p=1!
  // =========================================================================
  if (cinematic.id === '0B-0C') {
    const pB = IMMERSIVE_PRESETS['0B'];
    const pC = IMMERSIVE_PRESETS['0C'];

    const held = p > 0.34 && p < 0.36;
    const pp = held ? 0.34 : p;

    const tension = smootherstep(0.0, 0.34, pp);
    const erupt = easeOutExpo(smoothstep(0.32, 0.74, pp));
    const lockSettle = easeInOutCubic(smoothstep(0.68, 1.0, p));

    frame.weights = [0, 1.0 - smoothstep(0.42, 0.78, p), smoothstep(0.34, 0.72, p), 0];
    frame.curvature = lerp(snap.curvature, 1.0, smoothstep(0.0, 0.28, pp));
    frame.strongErupt = Math.sin(smoothstep(0.08, 0.72, pp) * Math.PI);

    frame.inflationActive = 0.0;
    frame.reheatProgress = 0.0;
    frame.scaleNorm = 0.0;

    frame.fluxOpacity = smoothstep(0.28, 0.62, pp) * 0.96;
    frame.fluxErupt = erupt;
    frame.fluxStretch = 0.0;
    frame.fluxHeat = 0.0;

    const targetStrings = snap.target0CStrings;
    frame.stringOpacity = smoothstep(0.48, 0.84, p) * 0.98;
    frame.stringCount = Math.round(lerp(0, targetStrings, smoothstep(0.48, 0.90, p)));
    frame.stringInfFlow = 0.0;
    frame.stringWarmth = 0.0;

    frame.causalOpacity = snap.causalOpacity * (1.0 - smoothstep(0.28, 0.62, p));
    frame.causalStrongHint = lerp(snap.causalStrongHint, 1.0, smoothstep(0.0, 0.25, pp));

    const surgeArc = Math.sin(smoothstep(0.28, 0.78, p) * Math.PI);
    frame.landmarkOpacity = lerp(snap.landmarkOpacity, 0.28, smoothstep(0.25, 0.95, p)) + surgeArc * 0.42;
    frame.landmarkSpeed = lerp(snap.landmarkSpeed, 0.18, smoothstep(0.25, 0.95, p)) + surgeArc * 1.05;
    frame.landmarkWarmth = lerp(snap.landmarkWarmth, 0.0, smoothstep(0.25, 0.90, p));
    frame.landmarkTriColor = lerp(snap.landmarkTriColor, 0.65, smoothstep(0.24, 0.75, p));

    frame.exposure = p < 0.35 ? lerp(1.12, 0.98, tension) : lerp(0.98, 1.12, smoothstep(0.36, 0.72, p));
    frame.bloomStrength = 0.17 + Math.sin(smoothstep(0.26, 0.68, p) * Math.PI) * 0.12;
    frame.chromaSplit = Math.sin(smoothstep(0.16, 0.56, pp) * Math.PI) * 0.32;

    const climb = easeInOutCubic(smoothstep(0.0, 0.36, pp));
    const dive = easeOutCubic(smoothstep(0.35, 0.82, pp));

    let cx = lerp(pB.x, 1.3, climb);
    let cy = lerp(pB.y, 4.6, climb);
    let cz = lerp(pB.z, 3.4, climb);
    let pitch = lerp(pB.pitch, -0.26, climb);
    let fov = lerp(56, 48, climb);

    if (p >= 0.35) {
      cx = lerp(1.3, pC.x, dive);
      cy = lerp(4.6, pC.y, dive);
      cz = lerp(3.4, pC.z, dive);
      pitch = lerp(-0.26, pC.pitch, dive);
      fov = lerp(48, 60, smoothstep(0.35, 0.62, p));
      fov = lerp(fov, pC.fov, lockSettle);
    }

    const railPose = {
      x: cx,
      y: cy,
      z: cz,
      yaw: lerp(0, -0.22, climb) * (1 - dive),
      pitch,
      roll: lerp(0, -0.07, climb) * (1 - lockSettle),
      fov,
    };
    frame.cameraOverride = blendCameraFromOrigin(cinematic.startPose, railPose, t);

    const capA = smoothstep(0.05, 0.16, p) * (1 - smoothstep(0.78, 0.90, p));
    frame.caption = {
      kicker: 'EPOCH 0B → 0C · 10⁻³⁶ s',
      title: NAMES.unifiedTransitions['0B-0C'],
      sub: p < 0.36 ? '八级曲率逼近相变临界，色荷棱镜正在裂解' : p < 0.72 ? '三色' + NAMES.forces.strongForce + '流管破脊成穹，锁合假真空秩序' : '假真空趋于稳定，静候' + NAMES.upgrades.inflation,
      alpha: capA,
    };
    return frame;
  }

  // =========================================================================
  // TRANSITION 3: 0C -> 0D — "VACUUM HALT & THERMAL REBIRTH" (暴胀骤停 · 热浴初生)
  // ZERO ROLLBACK: inherits exact live reheatProgress, scaleNorm (e.g. 10^26!),
  // warm amber color, flux tube stretch/opacity, and exact player string count!
  // =========================================================================
  if (cinematic.id === '0C-0D') {
    const pC = IMMERSIVE_PRESETS['0C'];
    const pD = IMMERSIVE_PRESETS['0D'];

    const brakeHeld = p > 0.34 && p < 0.362;
    const pb = brakeHeld ? 0.34 : p;

    const runaway = smootherstep(0.0, 0.34, pb);
    const halt = smoothstep(0.34, 0.74, p);
    const precip = easeOutCubic(smoothstep(0.50, 0.94, p));

    // Inherit live 0C state monotonically -> NEVER drops from 100% warm gold back to 52% cold blue!
    const startInf = snap.inflationActive;
    const startReheat = snap.reheatProgress;
    const startScale = snap.scaleNorm;
    const alreadyMaxed = startReheat >= 0.92 && startScale >= 0.92;

    frame.weights = [0, 0, 1.0 - smoothstep(0.38, 0.70, p), smoothstep(0.36, 0.68, p)];
    // The halt wave brakes time; keep the visible 0C geometry and palette warm until it leaves the shot.
    frame.inflationActive = lerp(startInf, 1.0, smoothstep(0.0, 0.16, pb));
    frame.reheatProgress = lerp(startReheat, 1.0, runaway);
    frame.scaleNorm = lerp(startScale, 1.0, runaway);
    frame.inflationSurge = Math.sin(runaway * Math.PI) * (alreadyMaxed ? 1.15 : 1.35);
    frame.haltWave = halt;
    frame.smoothDM = smoothstep(0.46, 0.78, p);
    frame.smoothHiggs = 0.0;
    frame.thermalBath = lerp(Math.min(0.60, snap.thermalBath), snap.thermalBath, smoothstep(0.36, 0.92, p));

    // Flux tubes inherit exact live opacity, stretch, and warm heat — then gently widen and dissolve!
    frame.fluxOpacity = snap.fluxOpacity * (1.0 - smoothstep(0.26, 0.58, p));
    frame.fluxErupt = 1.0;
    frame.fluxStretch = lerp(snap.fluxStretch, Math.max(snap.fluxStretch + 0.16, 1.14), runaway);
    frame.fluxHeat = lerp(snap.fluxHeat, 1.0, runaway);

    // Dynamic strings inherit EXACT live count, opacity, flow, and warmth — zero sudden pop or vanishing!
    frame.stringOpacity = lerp(snap.stringOpacity, 0.34, smoothstep(0.36, 0.84, p));
    frame.stringCount =
      p < 0.72
        ? snap.stringCount
        : Math.round(lerp(snap.stringCount, snap.end0DStringCount, smoothstep(0.72, 0.96, p)));
    frame.stringInfFlow = lerp(snap.stringInfFlow, 0.0, smoothstep(0.33, 0.56, p));
    frame.stringWarmth = lerp(snap.stringWarmth, 0.72, smoothstep(0.36, 0.90, p));

    // Precipitate G1 Dark Matter + G2 First Generation (6 particles) smoothly into live 0D!
    frame.particleOpacity = smoothstep(0.46, 0.78, p);
    const precursorCount = Math.min(6, Math.floor(lerp(0, 6.8, smoothstep(0.48, 0.82, p))));
    frame.particleMask = (p < 0.86 ? (1 << precursorCount) - 1 : 0) | snap.landingParticles;
    frame.particlePrecip = precip;

    // Landmarks inherit exact live 0C speed/warmth and brake smoothly to exact 0D ambient!
    const peakSpeed = Math.max(snap.landmarkSpeed + 0.8, 2.5);
    frame.landmarkOpacity = lerp(snap.landmarkOpacity, 0.20, smoothstep(0.34, 0.85, p));
    frame.landmarkSpeed =
      p < 0.35
        ? lerp(snap.landmarkSpeed, peakSpeed, runaway)
        : lerp(peakSpeed, 0.14, easeOutExpo(smoothstep(0.35, 0.72, p)));
    frame.landmarkWarmth = lerp(snap.landmarkWarmth, 0.85, smoothstep(0.18, 0.72, p));
    frame.landmarkTriColor = snap.landmarkTriColor * (1.0 - smoothstep(0.0, 0.22, p));

    frame.exposure = 1.12 + Math.sin(smoothstep(0.30, 0.58, p) * Math.PI) * 0.07;
    frame.bloomStrength = 0.17 + Math.sin(smoothstep(0.30, 0.64, p) * Math.PI) * 0.13;
    frame.chromaSplit = Math.sin(smoothstep(0.30, 0.54, p) * Math.PI) * 0.22;

    // Dolly-Zoom FOV push from live camera pose -> crisp kinetic braking into serene 0D observation!
    const startFov = cinematic.startPose ? cinematic.startPose.fov : pC.fov;
    const peakFov = alreadyMaxed ? 72 : 76;
    const rushCam = easeInCubic(smoothstep(0.0, 0.34, pb));
    const calmGlide = easeOutCubic(smoothstep(0.35, 0.96, p));

    let fov = lerp(startFov, peakFov, rushCam);
    let cz = lerp(pC.z, 1.35, rushCam);
    if (p >= 0.35) {
      fov = lerp(peakFov, pD.fov, calmGlide);
      cz = lerp(1.35, pD.z, calmGlide);
    }

    const railPose = {
      x: lerp(pC.x, pD.x, calmGlide),
      y: lerp(pC.y, pD.y, calmGlide),
      z: cz,
      yaw: Math.sin(p * Math.PI) * 0.14 * (1 - calmGlide),
      pitch: lerp(pC.pitch, pD.pitch, calmGlide),
      roll: p < 0.35 ? rushCam * 0.055 : lerp(0.055, 0, calmGlide),
      fov,
    };
    frame.cameraOverride = blendCameraFromOrigin(cinematic.startPose, railPose, t);

    const capA = smoothstep(0.05, 0.16, p) * (1 - smoothstep(0.78, 0.90, p));
    frame.caption = {
      kicker: 'EPOCH 0C → 0D · ~10⁻³² s',
      title: NAMES.unifiedTransitions['0C-0D'],
      sub:
        p < 0.35
          ? alreadyMaxed
            ? '尺度抵达 10²⁶ 临界极值，暖金视界绷紧待歇'
            : '空间尺度冲刺至 10²⁶ 倍，视界奔涌拉平'
          : p < 0.64
            ? '暴胀刹停，假真空势能激荡出炽热相变波'
            : '暗物质透镜张开，第一代基本粒子相继析出',
      alpha: capA,
    };
    return frame;
  }

  return frame;
}
