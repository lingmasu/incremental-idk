import * as THREE from 'three'

/* ---------- 点阵顶点着色器：空间即织物，波场 + 扩散波纹沿径向推挤 ---------- */
export const LATTICE_VERT = `
uniform float uTime, uAmp, uWavelength, uWaveSpeed, uPointSize, uBrightness, uHueShift;
uniform float uFogStart, uFogEnd, uDispScale, uPhase0, uExtent, uGain;
uniform float uRingR, uRingW, uRingGain, uRingWarm, uRingDisp;
varying vec3 vColor;
varying float vFade;

#define PI 3.14159265359

void main() {
  vec3 base = position * uExtent;
  float r = max(length(base), 0.0001);
  float az = atan(base.z, base.x);

  float t = uTime;
  float k = 2.0 * PI / max(uWavelength, 0.35);
  float omega = 5.0 * uWaveSpeed;
  float env = 1.0 / (r * 0.07 + 1.0);
  float field = sin(k * r - omega * t + uPhase0) * env;

  float quad = 0.55 + 0.45 * cos(2.0 * az);
  float strain = field * quad * 1.7;
  vec3 dir = base / r;

  /* 扩散波纹：波前经过时把织物向外顶起，前缘暖金、尾迹冷青 */
  float ring = exp(-pow((r - uRingR) / max(uRingW, 0.5), 2.0));
  float ringTail = exp(-pow((r - (uRingR - uRingW * 1.7)) / (uRingW * 1.5), 2.0));
  float ringPush = ring * uRingDisp;

  vec3 p = base + dir * (strain * (uAmp * uDispScale) + ringPush);

  float s = clamp(abs(strain) * 0.85, 0.0, 1.0);
  vec3 cFlat  = vec3(0.035, 0.070, 0.150);
  vec3 cCrest = vec3(0.26, 0.70, 0.95);
  vec3 cPeak  = vec3(1.00, 0.84, 0.62);
  vec3 col = mix(cFlat, cCrest, smoothstep(0.02, 0.55, s));
  col = mix(col, cPeak, smoothstep(0.74, 1.0, s));
  col = mix(col, col.gbr, uHueShift);

  vec3 ringCool = vec3(0.24, 0.62, 1.00);
  vec3 ringWarm = vec3(1.00, 0.56, 0.22);
  vec3 ringCol = mix(ringCool, ringWarm, clamp(uRingWarm, 0.0, 1.0));
  vColor = col * uBrightness;
  vColor += ringCol * ring * uRingGain * 3.0;
  vColor += ringCool * ringTail * uRingGain * 0.6;

  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
  float depth = -mvPosition.z;

  float fog = 1.0 - smoothstep(uFogStart, uFogEnd, depth);
  float nearFade = smoothstep(0.25, 1.8, depth);
  float rr = r / max(uExtent * 0.5, 0.001);
  float shell = 1.0 - smoothstep(1.05, 1.6, rr);
  vFade = clamp(fog * nearFade * uGain * shell, 0.0, 1.0);

  float ps = uPointSize * (55.0 / max(depth, 0.1));
  gl_PointSize = min(max(ps, 0.3), 14.0);
  gl_Position = projectionMatrix * mvPosition;
}
`

export const GRID_FRAG = `
varying vec3 vColor;
varying float vFade;
void main() {
  if (vFade < 0.003) discard;
  float a = vFade;
  vec3 col = vColor + vec3(0.012, 0.030, 0.080) * vFade;
  gl_FragColor = vec4(col, a);
}
`

/* ---------- 基座：三维立方网格（线段），构成“空间织物”而非星点 ---------- */
export function genGrid(n: number): Float32Array {
  const segs = 3 * (n - 1) * n * n
  const arr = new Float32Array(segs * 2 * 3)
  let o = 0
  const inv = 1 / (n - 1)
  const put = (a: number, b: number, c: number) => {
    arr[o++] = a * inv - 0.5
    arr[o++] = b * inv - 0.5
    arr[o++] = c * inv - 0.5
  }
  for (let axis = 0; axis < 3; axis++) {
    for (let a = 0; a < n - 1; a++) {
      for (let b = 0; b < n; b++) {
        for (let c = 0; c < n; c++) {
          if (axis === 0) { put(a, b, c); put(a + 1, b, c) }
          else if (axis === 1) { put(b, a, c); put(b, a + 1, c) }
          else { put(b, c, a); put(b, c, a + 1) }
        }
      }
    }
  }
  return arr
}

export function makeGlowTexture() {
  const size = 256
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('Cannot create the expansion glow texture')
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  g.addColorStop(0, 'rgba(224,244,255,0.85)')
  g.addColorStop(0.14, 'rgba(170,220,255,0.5)')
  g.addColorStop(0.42, 'rgba(64,140,230,0.16)')
  g.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
