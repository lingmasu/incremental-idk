import { GLSL_NOISE } from '../../../vfx-lab/src/core/gl'

export const backdropVertex = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy * 2.0, 0.999, 1.0);
}
`

export const backdropFragment = /* glsl */`
uniform float uTime, uAge, uAspect;
varying vec2 vUv;
void main() {
  vec2 p = vUv - 0.5;
  p.x *= uAspect;
  float open = smoothstep(1.2, 5.0, uTime);
  float afterglow = smoothstep(0.18, 1.05, uAge) * (1.0 - 0.72 * smoothstep(1.1, 3.4, uAge));
  float drift = 0.17 * p.x - 0.06 * sin(p.x * 3.0);
  float sky = exp(-dot(p * vec2(1.05, 1.7), p * vec2(1.05, 1.7)) * 1.9);
  float scatter = exp(-abs(p.y + drift + 0.04) * 5.5) * sky;
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec3 color = vec3(0.012, 0.017, 0.035) + vec3(0.011, 0.026, 0.055) * sky * open;
  color += vec3(0.016, 0.045, 0.067) * scatter * open;
  color += vec3(0.044, 0.025, 0.043) * scatter * afterglow;
  gl_FragColor = vec4(color + (grain - 0.5) * 0.012, 1.0);
}
`

const bellProfile = /* glsl */`
float bell(float x) { return exp(-x * x); }
`

export const foldVertex = /* glsl */`
uniform float uTime, uSide, uPhase, uMotion, uWidth, uSpan;
uniform float uAge, uPressure, uDepthResponse, uAngle;
uniform vec3 uOrigin;
varying vec2 vUv;
varying vec3 vWorld;
varying float vDepth;
varying vec2 vWaveAges;
${bellProfile}

void main() {
  vUv = uv;
  float x = (uv.x * 2.0 - 1.0) * uSpan;
  float r = uv.y;
  float wake = smoothstep(0.98, 3.93, uTime);
  float phase = x / uSpan;
  float spiral = sin(phase * 3.6 + uPhase) * 0.55 + sin(phase * 6.9 - uPhase) * 0.19;
  float line = 0.19 * x + (0.68 + 1.17 * wake) * spiral;
  line += uSide * 0.28 + uMotion * 0.16 * sin(x * 0.31 - uTime * 0.85 + uPhase);
  float spread = mix(0.28, 1.0, wake) * uWidth;
  float curl = r * r * (1.0 + 0.21 * sin(phase * 4.0 + uPhase));
  vec3 local = vec3(
    x + uSide * r * r * 2.6,
    line + uSide * spread * (r * 0.67 + curl * 0.33),
    (sin(phase * 3.5 + uPhase) * 2.5 + 0.1 * x) + uSide * r * 2.4 - curl * (4.2 + 1.7 * wake)
  );
  float slope = sin(uAngle);
  float rise = cos(uAngle);
  float angular = abs(slope);
  vec2 outward = vec2(-slope, rise);
  // Beveled folds cross the horizontal layers at different depths and angles.
  float creaseDepth = length(vec2(phase + 0.25, 0.07)) + 0.64 * length(vec2(phase - 0.29, 0.095));
  local.z += angular * (9.2 * (creaseDepth - 0.63) + x * 0.21 + 3.4 * r);
  local.xy = mat2(rise, slope, -slope, rise) * local.xy;
  vec3 p = uOrigin + local;
  vWorld = p;
  float diagonal = p.x - 0.68 * p.y + 6.2 + sin(p.y * 0.23) * 1.7;
  float travel = clamp(diagonal * 0.018, -0.075, 0.35) + abs(p.z + 19.0) * 0.009;
  vWaveAges.x = uAge - 0.071 - travel;
  vWaveAges.y = uAge - 0.79 - max(0.0, -p.z - 12.0) * 0.022 - diagonal * 0.009;
  float motion = mix(0.24, 1.0, uMotion);
  float crease = bell(phase * 1.30) * uPressure * (0.92 - 0.41 * r);
  p.y = mix(p.y, p.x * 0.14 + 0.13, crease * (0.66 - angular * 0.24) * uDepthResponse * motion);
  p.z += crease * (3.4 + sin(x * 0.25 + uPhase) * 1.34) * motion;

  float trigger = smoothstep(0.0, 0.072, uAge);
  float reach = smoothstep(-0.048, 0.18, vWaveAges.x) * trigger;
  float snap = bell((vWaveAges.x - 0.074 - r * 0.047) * 8.8) * trigger;
  float rebound = bell((vWaveAges.x - 0.37) * 5.7) * smoothstep(0.15, 0.26, uAge);
  float depthWave = bell((vWaveAges.y - 0.17 - 0.09 * r) * 3.95);
  float breakLine = smoothstep(-0.10, 0.022, vWaveAges.x - r * 0.10) * (1.0 - smoothstep(0.022, 0.18, vWaveAges.x - r * 0.10)) * trigger;
  float span = reach * (5.25 + r * 4.45) + snap * (3.7 - r * 1.35) - rebound * 2.25 + depthWave * (1.78 + angular * 3.3);
  float flex = 0.50 + 0.50 * bell(phase * 1.15);
  float sheared = uSide * (0.66 + 0.34 * sin(phase * 4.65 + uPhase));
  p.xy += outward * (uSide * span * flex * uDepthResponse * motion);
  p.x += (reach * phase * 5.35 + snap * sheared * (2.45 + r * 1.95)) * uDepthResponse * motion;
  p.z += (snap * (4.9 + 3.5 * sin(phase * 4.8 + r * 4.1 + uPhase)) - rebound * (1.0 + 1.3 * r)) * uDepthResponse * motion;
  p.z += (reach * ((vWorld.z + 17.0) * 0.24 - r * 3.15) - depthWave * (2.45 + 2.75 * angular)) * motion;
  p.z += breakLine * (2.75 + angular * 2.6) * (0.45 + r * 0.55) * motion;
  vec4 viewP = viewMatrix * vec4(p, 1.0);
  vDepth = -viewP.z;
  gl_Position = projectionMatrix * viewP;
}
`

export const foldFragment = /* glsl */`
uniform float uTime, uPhase, uGain, uResponse, uDetail, uMotion;
uniform float uAge, uPressure, uDepthResponse, uAngle;
uniform vec3 uTint;
varying vec2 vUv;
varying vec3 vWorld;
varying float vDepth;
varying vec2 vWaveAges;
${GLSL_NOISE}
${bellProfile}

void main() {
  float y = vUv.y;
  float reveal = smoothstep(0.28 + uPhase * 0.17, 3.55 + uPhase * 0.30, uTime);
  float launch = smoothstep(1.8, 3.12, uTime) * (1.0 - smoothstep(3.64, 4.55, uTime));
  float charge = smoothstep(0.12, 0.52, uAge) * (1.0 - 0.60 * smoothstep(1.55, 3.9, uAge));
  float arrival = vWaveAges.x - 0.09 * y;
  float crest = bell((arrival - 0.092) * 9.2);
  float wake = bell((arrival - 0.29) * 7.2);
  float ignition = smoothstep(0.012, 0.085, uAge) * (1.0 - smoothstep(0.57, 1.03, uAge));
  float echo = bell((vWaveAges.y - 0.19 - y * 0.11) * 5.6);
  float echoRim = bell((vWaveAges.y - 0.33 - y * 0.14) * 12.0);
  float fine = fbm(vec2(vWorld.x * 0.33 + uPhase * 7.1, y * 10.0 + uTime * 0.25 * uMotion), 3);
  float filament = fbm(vec2(vWorld.x * 0.29 + uPhase * 5.8, y * 41.0 + fine * 2.2), 2);
  float broken = smoothstep(0.21, 0.75, fine + y * 0.1);
  float strands = smoothstep(0.34, 0.72, filament) * uDetail;
  float refraction = exp(-9.0 * abs(fract(y * 10.0 + fine * 0.32) - 0.5)) * broken;
  float lip = exp(-y * (25.0 + 13.0 * fine));
  float scatter = exp(-y * 6.7);
  float endFade = smoothstep(0.0, 0.24, vUv.x) * (1.0 - smoothstep(0.73, 1.0, vUv.x));
  float depth = smoothstep(0.8, 4.4, vDepth) * (1.0 - 0.59 * smoothstep(16.0, 84.0, vDepth));
  float light = (0.21 + 0.55 * reveal + 0.41 * launch + 0.30 * charge) * (0.55 + 0.45 * broken);
  light *= 1.0 - 0.45 * uPressure;
  vec3 cool = uTint * (0.135 + (scatter * 0.57 + lip * 0.46 + strands * 0.23 + refraction * 0.09) * light);
  float focused = bell((vWorld.x - vWorld.y * 0.28 + 1.0) * 0.16) * uPressure;
  cool += vec3(0.19, 0.40, 0.66) * (0.68 * lip + 0.12 * scatter) * focused;
  cool += uTint * wake * (0.26 + refraction * 0.44 + lip * 0.38) * smoothstep(0.16, 0.34, uAge);
  vec3 blueWave = mix(uTint, vec3(0.23, 0.68, 0.98), 0.55);
  cool += blueWave * (echo * (0.26 + scatter * 0.48 + lip * 0.28) + echoRim * (0.27 + strands * 0.55));
  vec3 honey = vec3(1.00, 0.54, 0.24);
  vec3 heat = mix(vec3(0.55, 0.17, 0.46), honey, scatter);
  float stroke = bell((arrival - 0.11 - fine * 0.035) * 25.0);
  // The same advancing kink catches light on each sheet, including the near oblique faces.
  float strainEdge = bell((arrival - 0.026 - fine * 0.044) * 25.0);
  float strainHalo = bell((arrival - 0.07 - fine * 0.055) * 10.8);
  float lipMask = (0.25 + 0.63 * scatter + 0.19 * strands) * (0.70 + 0.30 * broken);
  float strainLight = ignition * (strainEdge * 0.60 + strainHalo * 0.26) * lipMask;
  vec3 strainColor = mix(vec3(0.37, 0.68, 0.90), vec3(1.0, 0.64, 0.38), uResponse * 0.54);
  cool += strainColor * strainLight;
  vec3 warm = heat * (scatter * 0.62 + lip * 0.34 + strands * 0.41 + stroke * 0.54);
  warm *= uResponse * ignition * (crest * 1.05 + wake * 0.18) * (0.62 + 0.38 * broken);
  vec3 lightThread = vec3(1.0, 0.83, 0.60) * (lip * 0.40 + stroke * 0.27) * crest * ignition * uResponse;
  float mantle = (0.33 + 0.53 * (1.0 - smoothstep(0.0, 1.0, y))) + lip * 0.24;
  float alpha = uGain * endFade * depth * mantle * (1.0 - smoothstep(0.48, 0.99, y));
  alpha *= smoothstep(0.0, max(0.004, fwidth(y) * 1.6), y);
  alpha *= max(reveal * 0.8, ignition * crest * 0.92) * (0.8 + 0.2 * broken);
  float crossFold = smoothstep(0.05, 0.34, abs(uAngle));
  float exposed = max(0.37 + 0.51 * smoothstep(0.16, 0.78, uAge), ignition * crest);
  alpha *= mix(1.0, exposed, crossFold);
  float transmission = smoothstep(0.75, 1.32, uDepthResponse) * ignition * stroke;
  alpha *= 1.0 - 0.23 * transmission;
  gl_FragColor = vec4(min(cool + warm + lightThread, vec3(0.97, 0.91, 0.94)), min(alpha, 0.95));
}
`

export const signalVertex = /* glsl */`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

export const signalFragment = /* glsl */`
uniform float uTime, uPressure, uAge, uMotion;
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  if (uTime > 3.76) {
    float gap = smoothstep(0.0, 0.15, uAge) * 0.39 * uMotion;
    float seam = p.y + p.x * 0.30;
    seam = abs(seam) - gap * exp(-p.x * p.x * 2.9);
    vec2 lens = vec2(p.x, seam);
    float squeeze = exp(-abs(seam) * mix(11.0, 46.0, uPressure) - abs(p.x) * 6.0);
    float halo = exp(-length(lens * vec2(4.1, 8.3)));
    float capture = exp(-length(lens * vec2(18.0, 55.0)));
    float holding = smoothstep(0.36, 0.94, uPressure) * (1.0 - smoothstep(0.09, 0.22, uAge));
    vec3 color = vec3(0.13, 0.37, 0.73) * (halo * 0.44 + squeeze * 0.46);
    color += vec3(0.77, 0.89, 0.98) * capture * (0.29 + 0.24 * uMotion);
    gl_FragColor = vec4(color, holding * (1.0 - smoothstep(0.70, 1.0, length(p))));
    return;
  }
  float life = (0.65 + 0.35 * smoothstep(0.0, 1.2, uTime)) * (1.0 - smoothstep(2.69, 3.76, uTime));
  float distance = length(p * vec2(1.0, 0.88));
  float glow = exp(-distance * 7.2);
  float core = exp(-distance * 89.0);
  float flare = exp(-abs(p.y + p.x * 0.13) * 95.0 - abs(p.x) * 5.8);
  float haze = exp(-length(p * vec2(0.87, 1.45)) * 4.4);
  vec3 c = vec3(0.38, 0.60, 1.0) * (glow * 0.53 + flare * 0.21 + haze * 0.15);
  float anticipation = smoothstep(0.56, 1.85, uTime) * (1.0 - smoothstep(2.48, 3.65, uTime));
  float wings = length(p * vec2(0.63, 2.0));
  c += vec3(0.34, 0.18, 0.55) * exp(-wings * 6.0) * anticipation * 0.48;
  c += vec3(0.85, 0.95, 1.0) * core * 1.06;
  gl_FragColor = vec4(c, life * (1.0 - smoothstep(0.72, 1.0, distance)));
}
`

export const causticVertex = /* glsl */`
uniform float uTime, uAge, uEcho, uMotion;
varying vec2 vUv;
varying float vDepth;
void main() {
  vUv = uv;
  float echo = uEcho;
  float y = (uv.y - 0.5) * (19.0 + echo * 14.0);
  float s = uv.x * 2.0 - 1.0;
  float advance = mix(smoothstep(0.015, 0.82, uAge), smoothstep(0.82, 2.55, uAge), echo);
  float drive = mix(-11.0 + 5.0 * echo, 15.4 - echo * 7.5, advance);
  float curl = sin(y * 0.28 - 0.57 + echo) * (2.4 + echo * 2.2);
  float drift = sin(y * 0.61 - uTime * 0.92) * 0.34 * uMotion;
  float width = 7.1 + echo * 5.6 + 2.2 * smoothstep(0.11, 0.42, uAge);
  vec3 p = vec3(
    drive + 0.73 * y + curl + drift + s * width,
    y - 0.35 * s * width,
    -23.5 - echo * (19.0 + advance * 13.0) - y * 0.58 + 2.9 * cos(y * 0.24 + echo) - s * s * (6.5 + echo * 4.3)
  );
  vec4 viewP = viewMatrix * vec4(p, 1.0);
  vDepth = -viewP.z;
  gl_Position = projectionMatrix * viewP;
}
`

export const causticFragment = /* glsl */`
uniform float uTime, uAge, uEcho, uMotion, uDetail;
varying vec2 vUv;
varying float vDepth;
${GLSL_NOISE}

void main() {
  float y = (vUv.y - 0.5) * 2.0;
  float s = vUv.x * 2.0 - 1.0;
  float echo = uEcho;
  float signal = smoothstep(0.05, 0.24, uAge) * (1.0 - smoothstep(0.58, 1.12, uAge));
  float reverberation = smoothstep(0.67, 1.36, uAge) * (1.0 - 0.80 * smoothstep(2.05, 3.78, uAge));
  float envelope = mix(signal, reverberation, echo) * mix(0.63, 1.0, uMotion);
  float turbulence = fbm(vec2(y * 6.7 + 9.5, s * 2.7 + uTime * 0.31 * uMotion), 3);
  float grain = fbm(vec2(y * 25.1, s * 8.4 + turbulence * 2.2), 2);
  float tornEdge = s + (turbulence - 0.42) * 0.29 + sin(y * 11.0 - 1.0) * 0.037;
  float branch = (0.20 + sin(y * 4.2) * 0.11) * smoothstep(-0.39, 0.70, y);
  float primary = exp(-abs(tornEdge) * (20.0 + echo * 6.0));
  float split = exp(-abs(tornEdge + branch + 0.068) * 25.0);
  float fins = exp(-abs(tornEdge + split * 0.034) * 6.0) * smoothstep(0.22, 0.80, turbulence + grain * 0.32);
  float ridges = exp(-abs(tornEdge + 0.16) * 7.0) * smoothstep(0.33, 0.85, grain);
  float haze = exp(-abs(tornEdge + 0.13) * 3.0);
  float height = 1.0 - smoothstep(0.26, 0.98, abs(y + 0.12));
  float cut = 1.0 - smoothstep(0.68, 1.0, abs(s));
  float fog = smoothstep(2.8, 9.0, vDepth) * (1.0 - 0.44 * smoothstep(22.0, 68.0, vDepth));
  vec3 core = mix(vec3(1.0, 0.81, 0.52), vec3(0.46, 0.79, 1.0), echo);
  vec3 glow = mix(vec3(0.96, 0.37, 0.11), vec3(0.25, 0.56, 0.97), echo);
  vec3 shadow = mix(vec3(0.43, 0.15, 0.37), vec3(0.30, 0.22, 0.65), echo);
  vec3 color = core * (primary * (0.50 + turbulence * 0.58) + 0.30 * split) * mix(0.86, 1.0, echo);
  color += glow * (fins * 0.68 + ridges * 0.61 * uDetail);
  color += shadow * haze * (0.15 + turbulence * 0.39);
  gl_FragColor = vec4(color, min(0.98, envelope * height * cut * fog * mix(1.11, 0.78, echo)));
}
`

export const traceVertex = /* glsl */`
attribute vec3 aSignal;
uniform float uTime, uAge, uMotion;
varying vec3 vColor;
varying float vAlpha;
void main() {
  float head = aSignal.x;
  float lane = aSignal.y;
  float entry = smoothstep(1.84, 3.00, uTime) * (1.0 - smoothstep(3.50, 4.16, uTime));
  float impulse = smoothstep(0.025, 0.14, uAge) * (1.0 - smoothstep(0.19, 0.46, uAge));
  float traversal = smoothstep(0.46, 0.78, uAge) * (1.0 - smoothstep(1.23, 1.58, uAge));
  vec3 p = position;
  p.x += uMotion * sin(uTime * 0.49 + lane * 6.28) * 0.57;
  p.y += uMotion * sin(p.z * 0.19 + uTime * 0.61) * 0.37;
  float tail = (1.0 - head) * aSignal.z * uMotion;
  p.z -= tail * (0.16 + entry * 2.4 + impulse * 0.84 + traversal * 4.9);
  p.xy += tail * impulse * vec2(0.88, 0.52);
  vec4 viewP = modelViewMatrix * vec4(p, 1.0);
  float depth = -viewP.z;
  float proximity = smoothstep(1.2, 4.6, depth) * (1.0 - smoothstep(22.0, 60.0, depth));
  float sparse = smoothstep(0.39, 0.77, lane);
  vColor = mix(vec3(0.49, 0.74, 1.0), vec3(1.0, 0.68, 0.41), impulse * lane);
  vAlpha = proximity * mix(0.025, 1.0, head) * (0.11 + lane * 0.45) * (0.88 * entry + sparse * (0.73 * impulse + 0.61 * traversal)) * uMotion;
  gl_Position = projectionMatrix * viewP;
}
`

export const traceFragment = /* glsl */`
varying vec3 vColor;
varying float vAlpha;
void main() { gl_FragColor = vec4(vColor, vAlpha); }
`
