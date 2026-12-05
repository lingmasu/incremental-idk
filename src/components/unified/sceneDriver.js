import { NAMES } from '../../config/names';
import { ImmersiveCosmicCamera } from './camera.js';
import { captureLiveTransitionSnapshot, evaluateUnifiedFrame } from './cinematics.js';
import { lerp, smootherstep } from './math3d.js';
import { UnifiedCosmosRenderer } from './renderer.js';
import { VisualDynamics } from './visualDynamics.js';
import { visualInput } from './visualInput';

export const films = [
  { id: '0A-0B', from: '0A', to: '0B', duration: 9, title: NAMES.unifiedTransitions['0A-0B'] },
  { id: '0B-0C', from: '0B', to: '0C', duration: 9, title: NAMES.unifiedTransitions['0B-0C'] },
  { id: '0C-0D', from: '0C', to: '0D', duration: 9.4, title: NAMES.unifiedTransitions['0C-0D'] },
];

// Spatial phases and entity birth clocks always come from the ongoing render loop.
const spatial = new Set(['phaseAcc', 'entityPhase', 'particleMask', 'stringCount']);

function blendAppearance(frame, reference, mix) {
  for (const key of Object.keys(frame)) {
    if (!spatial.has(key) && typeof frame[key] === 'number') frame[key] = lerp(frame[key], reference[key], mix);
  }
  frame.weights = frame.weights.map((value, index) => lerp(value, reference.weights[index], mix));
}

export class UniverseDriver {
  constructor(canvas, visual, settings) {
    this.renderer = new UnifiedCosmosRenderer(canvas);
    this.camera = new ImmersiveCosmicCamera();
    this.canvas = canvas;
    this.time = 0;
    this.cinematic = null;
    this.synchronize(visual, settings);
  }

  synchronize(visual, settings, immediate = true) {
    const state = visualInput(visual, settings);
    this.stage = state.stage;
    this.dynamics = new VisualDynamics(state);
    this.camera.applyStagePreset(state.stage, immediate);
    this.camera.update(immediate ? 0 : .016, this.aspect(), false);
    this.cinematic = null;
    this.lastFrame = null;
  }

  aspect() {
    return this.canvas.clientWidth / Math.max(1, this.canvas.clientHeight);
  }

  start(film, source, destination, settings, preview = false) {
    if (this.cinematic) return false;
    if (this.stage !== source.phase || preview) this.synchronize(source, settings, preview);
    const state = visualInput(source, settings);
    const target = visualInput(destination, settings);
    const intro = this.lastFrame ?? evaluateUnifiedFrame(state, this.dynamics);
    this.cinematic = {
      ...film, time: 0, startPose: this.camera.takeOver(),
      snap: captureLiveTransitionSnapshot(intro, target), source: state, originalFrame: intro, preview,
    };
    return true;
  }

  end(visual, settings) {
    const cinema = this.cinematic;
    if (!cinema) return;
    this.cinematic = null;
    const live = visualInput(visual, settings);
    // Manual skip glides into the real destination from the current pose.
    if (cinema.time < cinema.duration || cinema.preview) this.camera.applyStagePreset(live.stage, false);
    this.stage = live.stage;
  }

  render(realDt, visual, settings, dragging, reduced) {
    const dt = Math.min(.05, realDt);
    this.time += dt;
    const state = visualInput(visual, settings);
    const cinema = this.cinematic;
    if (!cinema && this.stage !== state.stage) this.synchronize(visual, settings, false);
    const cineState = cinema ? { ...state, stage: cinema.source.stage, cinematic: cinema } : null;
    this.dynamics.step(dt, cineState ?? state, cineState && evaluateUnifiedFrame(cineState, this.dynamics));
    const frame = evaluateUnifiedFrame(cineState ?? state, this.dynamics);
    if (cinema) {
      const p = cinema.time / cinema.duration;
      // Preserve the exact opening picture, and converge to real gameplay before returning control.
      blendAppearance(frame, cinema.originalFrame, 1 - smootherstep(0, .065, p));
      if (p > .87) {
        const landing = evaluateUnifiedFrame(state, this.dynamics);
        blendAppearance(frame, landing, smootherstep(.87, 1, p));
      }
    }
    const quality = settings.quality;
    this.renderer.resize(this.canvas.clientWidth, this.canvas.clientHeight, quality);
    this.camera.update(dt, this.aspect(), settings.autoCruise && !reduced, dragging, frame.cameraOverride, settings.horizonBank);
    this.renderer.render(this.time, this.camera, frame);
    this.lastFrame = frame;
    if (cinema) cinema.time = Math.min(cinema.duration, cinema.time + realDt);
    return {
      caption: frame.caption,
      progress: cinema ? cinema.time / cinema.duration : null,
      finished: Boolean(cinema && cinema.time >= cinema.duration),
    };
  }

  reset() { this.camera.applyStagePreset(this.stage, false); }
  look(dx, dy, settings, strafe) {
    if (strafe) this.camera.strafeDrag(dx, dy, settings.cameraSensitivity);
    else this.camera.lookDrag(dx, dy, settings.cameraSensitivity, settings.invertY);
  }
  zoom(delta, settings) { this.camera.dollyZoom(delta, settings.cameraSensitivity); }
  dispose() { this.renderer.dispose(); }
}
