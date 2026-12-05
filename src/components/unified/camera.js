import { clamp, lerp, createMat4, perspectiveMat4, lookAtMat4, multiplyMat4, getCameraBasis } from './math3d.js';

// First-person inside-the-universe vantage presets (eye positioned INSIDE the cosmos!)
export const IMMERSIVE_PRESETS = {
  '0A': { x: 0.0, y: 0.15, z: 1.8, yaw: 0.0, pitch: -0.02, roll: 0.0, fov: 48 },
  '0B': { x: 0.0, y: 2.85, z: 2.0, yaw: 0.0, pitch: -0.14, roll: 0.0, fov: 56 },
  '0C': { x: 0.0, y: 0.45, z: 3.4, yaw: 0.0, pitch: 0.02, roll: 0.0, fov: 54 },
  '0D': { x: 0.0, y: 0.35, z: 2.2, yaw: 0.0, pitch: 0.01, roll: 0.0, fov: 52 },
};

export class ImmersiveCosmicCamera {
  constructor() {
    const p = IMMERSIVE_PRESETS['0A'];
    this.x = p.x;
    this.y = p.y;
    this.z = p.z;
    this.yaw = p.yaw;
    this.pitch = p.pitch;
    this.roll = p.roll;
    this.fov = p.fov;

    this.tx = p.x;
    this.ty = p.y;
    this.tz = p.z;
    this.tYaw = p.yaw;
    this.tPitch = p.pitch;
    this.tRoll = p.roll;
    this.tFov = p.fov;

    this.dolly = 0.0;
    this.tDolly = 0.0;

    // V2: Weightless first-person inertial momentum on drag/wheel release
    this.yawVel = 0.0;
    this.pitchVel = 0.0;
    this.dollyVel = 0.0;
    this.driftTime = 0.0;
    this.cruiseMix = 0.0;

    this.eye = [p.x, p.y, p.z];
    this.target = [0, 0, -10];
    this.up = [0, 1, 0];

    this.projMat = createMat4();
    this.viewMat = createMat4();
    this.viewProjMat = createMat4();
    this.basis = getCameraBasis(this.eye, this.target, this.up);
    this.tanHalfFov = Math.tan((this.fov * Math.PI) / 360);
  }

  snapshotPose() {
    return {
      x: this.eye[0],
      y: this.eye[1],
      z: this.eye[2],
      yaw: this.viewYaw ?? this.yaw,
      pitch: this.viewPitch ?? this.pitch,
      roll: this.roll,
      fov: clamp(this.fov + this.dolly * 1.6, 36, 84),
    };
  }

  takeOver() {
    const pose = this.snapshotPose();
    this.x = this.tx = pose.x;
    this.y = this.ty = pose.y;
    this.z = this.tz = pose.z;
    this.yaw = this.tYaw = pose.yaw;
    this.pitch = this.tPitch = pose.pitch;
    this.fov = this.tFov = pose.fov;
    this.dolly = this.tDolly = 0;
    this.cruiseMix = 0;
    return pose;
  }

  applyStagePreset(stageId, immediate = false) {
    const p = IMMERSIVE_PRESETS[stageId] || IMMERSIVE_PRESETS['0A'];
    this.tx = p.x;
    this.ty = p.y;
    this.tz = p.z;
    this.tYaw = p.yaw;
    this.tPitch = p.pitch;
    this.tRoll = p.roll;
    this.tFov = p.fov;
    this.tDolly = 0.0;
    this.yawVel = 0.0;
    this.pitchVel = 0.0;
    this.dollyVel = 0.0;

    if (immediate) {
      this.x = p.x;
      this.y = p.y;
      this.z = p.z;
      this.yaw = p.yaw;
      this.pitch = p.pitch;
      this.roll = p.roll;
      this.fov = p.fov;
      this.dolly = 0.0;
    }
  }

  // Smooth first-person head-turn with inertial carry & player sensitivity/invertY preference
  lookDrag(dx, dy, sensitivity = 1.0, invertY = false) {
    const sens = clamp(sensitivity, 0.5, 2.0);
    const dYaw = -dx * 0.0033 * sens;
    const dPitch = (invertY ? dy : -dy) * 0.0026 * sens;
    this.tYaw = clamp(this.tYaw + dYaw, -1.62, 1.62);
    this.tPitch = clamp(this.tPitch + dPitch, -0.76, 0.76);
    this.yawVel = clamp(dYaw * 24.0, -2.6, 2.6);
    this.pitchVel = clamp(dPitch * 24.0, -2.0, 2.0);
  }

  strafeDrag(dx, dy, sensitivity = 1.0) {
    const sens = clamp(sensitivity, 0.5, 2.0);
    this.tx = clamp(this.tx - dx * 0.0055 * sens, -3.4, 3.4);
    this.ty = clamp(this.ty + dy * 0.0048 * sens, -1.0, 5.2);
  }

  dollyZoom(deltaY, sensitivity = 1.0) {
    const sens = clamp(sensitivity, 0.5, 2.0);
    const step = clamp(deltaY, -160, 160) * 0.0042 * sens;
    this.tDolly = clamp(this.tDolly + step, -2.6, 3.6);
    this.dollyVel = clamp(step * 12.0, -2.5, 2.5);
  }

  update(dt, aspect, autoCruise, isDragging = false, cineOverride = null, horizonBank = true) {
    this.driftTime += dt;

    if (cineOverride) {
      const k = 1 - Math.exp(-dt * 6.5);
      this.x = lerp(this.x, cineOverride.x, k);
      this.y = lerp(this.y, cineOverride.y, k);
      this.z = lerp(this.z, cineOverride.z, k);
      this.yaw = lerp(this.yaw, cineOverride.yaw, k);
      this.pitch = lerp(this.pitch, cineOverride.pitch, k);
      this.roll = lerp(this.roll, cineOverride.roll || 0, k);
      this.fov = lerp(this.fov, cineOverride.fov, k);
      this.dolly = lerp(this.dolly, 0, k);

      // Keep user targets locked to exact live pose so handoff is 100% seamless!
      this.tx = this.x;
      this.ty = this.y;
      this.tz = this.z;
      this.tYaw = this.yaw;
      this.tPitch = this.pitch;
      this.tRoll = 0;
      this.tFov = this.fov;
      this.tDolly = 0;
      this.yawVel = 0;
      this.pitchVel = 0;
      this.dollyVel = 0;
    } else {
      // Gentle inertial decay after releasing drag/wheel
      if (!isDragging) {
        this.tYaw = clamp(this.tYaw + this.yawVel * dt * 0.32, -1.62, 1.62);
        this.tPitch = clamp(this.tPitch + this.pitchVel * dt * 0.32, -0.76, 0.76);
        const velDecay = Math.exp(-dt * 6.8);
        this.yawVel *= velDecay;
        this.pitchVel *= velDecay;
      } else {
        this.yawVel *= 0.6;
        this.pitchVel *= 0.6;
      }

      this.tDolly = clamp(this.tDolly + this.dollyVel * dt * 0.25, -2.6, 3.6);
      this.dollyVel *= Math.exp(-dt * 7.5);

      // Optional Sol-inspired natural horizon banking when turning your gaze inside the cosmos
      this.tRoll = horizonBank ? clamp(-this.tYaw * 0.065, -0.075, 0.075) : 0.0;

      const damp = 1 - Math.exp(-dt * 7.2);
      this.x = lerp(this.x, this.tx, damp);
      this.y = lerp(this.y, this.ty, damp);
      this.z = lerp(this.z, this.tz, damp);
      this.yaw = lerp(this.yaw, this.tYaw, damp);
      this.pitch = lerp(this.pitch, this.tPitch, damp);
      this.roll = lerp(this.roll, this.tRoll, damp);
      this.fov = lerp(this.fov, this.tFov, damp);
      this.dolly = lerp(this.dolly, this.tDolly, damp);
    }

    // Very gentle, non-intrusive floating breath when autoCruise is active (never fights user drag!)
    this.cruiseMix = lerp(this.cruiseMix, !cineOverride && autoCruise && !isDragging ? 1 : 0, 1 - Math.exp(-dt * 4));
    const cruiseAmt = this.cruiseMix;
    const swYaw = this.yaw + cruiseAmt * Math.sin(this.driftTime * 0.17) * 0.09;
    const swPitch = this.pitch + cruiseAmt * Math.cos(this.driftTime * 0.14) * 0.032;
    const swX = this.x + cruiseAmt * Math.sin(this.driftTime * 0.13) * 0.32;
    const swY = this.y + cruiseAmt * Math.cos(this.driftTime * 0.16) * 0.13;
    this.viewYaw = swYaw;
    this.viewPitch = swPitch;

    const cp = Math.cos(swPitch);
    const sp = Math.sin(swPitch);
    const cy = Math.cos(swYaw);
    const sy = Math.sin(swYaw);

    const fx = Math.sin(swYaw) * cp;
    const fy = sp;
    const fz = -Math.cos(swYaw) * cp;

    this.eye[0] = swX - fx * this.dolly;
    this.eye[1] = swY - fy * this.dolly;
    this.eye[2] = this.z - fz * this.dolly;

    this.target[0] = this.eye[0] + fx * 12.0;
    this.target[1] = this.eye[1] + fy * 12.0;
    this.target[2] = this.eye[2] + fz * 12.0;

    const cr = Math.cos(this.roll);
    const sr = Math.sin(this.roll);
    this.up[0] = -sr * cy;
    this.up[1] = cr;
    this.up[2] = -sr * sy;

    const effFov = clamp(this.fov + this.dolly * 1.6, 36, 86);
    const fovRad = (effFov * Math.PI) / 180;
    this.tanHalfFov = Math.tan(fovRad * 0.5);

    perspectiveMat4(this.projMat, fovRad, Math.max(aspect, 0.2), 0.15, 160.0);
    lookAtMat4(this.viewMat, this.eye, this.target, this.up);
    multiplyMat4(this.viewProjMat, this.projMat, this.viewMat);
    this.basis = getCameraBasis(this.eye, this.target, this.up);
  }
}
