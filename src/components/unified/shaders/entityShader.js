// Pass 2 (V2): True 3D View-Aligned Volumetric Entities Shader
// Upgrades in V2:
// - Per-string (18) organic nodal unfurling birth/dissolve + radial inflation breathing (zero sideways pan!)
// - Per-particle (18) staggered trajectory draw-in condensation + depth-stratified clarity
// - Monotonic integrated travel phases for 0B causal arcs & spatial depth landmarks (zero upgrade jumps!)

export const ENTITY_VS = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aTangWidth; // tangent direction * world halfWidth
layout(location = 2) in vec2 aUv;        // x = along curve (0..1), y = across ribbon (-1..1)
layout(location = 3) in vec3 aColor;
layout(location = 4) in vec4 aMeta;      // x = seed/phase, y = index/layer, z = subKind, w = baseAlpha

uniform mat4 uViewProj;
uniform vec3 uCamPos;
uniform float uTime;
uniform int uMode;

// Mode-specific parameters:
// Mode 0 (Tri-Color Flux Tubes): x=eruptProgress(0..1), y=inflationStretch(0..1), z=heat(0..1), w=opacity
// Mode 1 (Dynamic String Modes): x=activeCount(0..18), y=inflationFlow(0..1), z=warmth(0..1), w=opacity
// Mode 2 (0B Causal Arcs):       x=curvature(0..1), y=unfoldIn(0..1), z=strongHint(0..1), w=opacity
// Mode 3 (0D 18 Particles):      x=unlockedCount(0..18), y=thermal(0..1), z=precip(0..1), w=opacity
// Mode 4 (Depth Landmarks):      x=flySpeed(0..3), y=warmth(0..1), z=triColor(0..1), w=opacity
uniform vec4 uParams;

// V2 monotonic integrated phases: x=causalTravelZ, y=landmarkPhase, z=inflationWavePhase, w=curvWaveFlash
uniform vec4 uEntityPhase;

// V2 individual birth (0..1) and condensation pulse (0..1) for 18 string modes OR 18 particles
uniform float uBirth[18];
uniform float uPulse[18];
// Visual tone settings: x=coolMix(0..1), y=warmMix(0..1), z=chromaScalar(0=soft, 0.5=standard, 1=vivid)
uniform vec3 uTone;

vec3 shapeEntityColor(vec3 c) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 inCool = mix(c, vec3(luma * 0.78, luma * 1.02, luma * 1.28), 0.48);
  vec3 inWarm = mix(c, vec3(luma * 1.24, luma * 0.96, luma * 0.64), 0.48);
  vec3 outC = mix(c, inCool, uTone.x);
  outC = mix(outC, inWarm, uTone.y);
  float outL = dot(outC, vec3(0.2126, 0.7152, 0.0722));
  return max(mix(vec3(outL), outC, 1.0 + uTone.z * 0.34), vec3(0.0));
}

out vec2 vUv;
out vec3 vColor;
out vec4 vMeta;
out float vAlpha;
out float vStyle;     // 0 = plasma core tube, 1 = translucent sheath/veil, 2 = traveling trace, 3 = dynamic string
out float vBirth;     // 0..1 reveal progress along curve
out float vCondPulse; // 0..1 condensation flash boost

mat2 rot2(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

void main() {
  vec3 pos = aPos;
  vec3 tang = aTangWidth;
  vec3 col = aColor;
  float alpha = uParams.w * aMeta.w;
  float style = 0.0;
  float birth = 1.0;
  float condPulse = 0.0;

  // =========================================================================
  // MODE 0: Tri-Color Chromodynamic Flux Tubes (Vermilion / Cobalt / Jade)
  // =========================================================================
  if (uMode == 0) {
    float erupt = uParams.x;
    float stretch = uParams.y;
    float heat = uParams.z;
    float isSheath = aMeta.z;
    float seed = aMeta.x;

    style = isSheath > 0.5 ? 1.0 : 0.0;

    float wave = sin(aUv.x * 12.566 - uTime * (1.15 + stretch * 1.1) + seed * 6.28);
    float sway = cos(aUv.x * 6.283 + uTime * 0.52 + seed * 10.0);
    pos.x += sway * (0.42 + 0.30 * stretch);
    pos.y += wave * (0.34 + 0.22 * stretch);

    float rise = smoothstep(0.0, 1.0, erupt);
    pos.y = mix(pos.y - 10.5, pos.y, rise);

    // Symmetrically widen outward as Spatial Inflation expands space to 10^26
    pos.x *= 1.0 + stretch * 1.38;
    pos.y *= mix(1.0, 0.36, stretch);
    pos.z *= 1.0 + stretch * 0.45;

    col = mix(col, vec3(0.98, 0.64, 0.32), heat * 0.45);
    alpha *= smoothstep(0.02, 0.25, erupt);
  }

  // =========================================================================
  // MODE 1: 18 Naturally Bending, Independently Moving Dynamic String Modes
  // V2: Per-string organic nodal birth/dissolve + symmetric radial inflation breathe!
  // =========================================================================
  else if (uMode == 1) {
    float infFlow = uParams.y;
    float warmth = uParams.z;
    int idx = clamp(int(aMeta.y + 0.5), 0, 17);
    float fIdx = float(idx);
    float seed = aMeta.x;

    style = 3.0;
    birth = uBirth[idx];
    condPulse = uPulse[idx];
    alpha *= smoothstep(0.0, 0.22, birth);

    // Independent organic 3D drifting & gentle harmonic bending (NEVER sideways camera-panning!)
    float driftT = uTime * (0.26 + mod(fIdx, 5.0) * 0.06) + seed * 6.28;
    vec3 drift = vec3(
      sin(driftT * 0.82 + fIdx) * 1.15,
      cos(driftT * 0.70 + fIdx * 1.7) * 0.78,
      sin(driftT * 0.52 - fIdx * 0.9) * 1.25
    );

    float nHarm = 2.0 + mod(fIdx, 5.0);
    float env = sin(aUv.x * 3.14159);
    float bend1 = sin(aUv.x * 6.28318 * nHarm - uTime * (2.3 + mod(fIdx, 4.0) * 0.52) + seed * 12.0);
    float bend2 = cos(aUv.x * 6.28318 * (nHarm + 1.0) + uTime * 1.55 - seed * 8.0);

    vec3 localBend = vec3(
      bend1 * 0.25 + bend2 * 0.11,
      bend2 * 0.27 - bend1 * 0.10,
      sin(aUv.x * 9.42 + uTime * 1.8 + fIdx) * 0.18
    ) * (0.45 + 0.55 * env) * (0.35 + 0.65 * birth);

    pos += drift + localBend;

    // During active inflation, strings subtly breathe radially outward from the center horizon!
    float radCycle = fract(uEntityPhase.z * 0.14 + seed);
    float radExpand = 1.0 + infFlow * (0.14 + 0.22 * sin(radCycle * 6.28318));
    pos.xy *= radExpand;

    col = mix(col, vec3(0.98, 0.76, 0.44), warmth * 0.48);
    col = mix(col, vec3(1.0, 0.96, 0.88), condPulse * 0.42);
  }

  // =========================================================================
  // MODE 2: 0B Overhead Causal Horizon Arcs (Monotonic Travel + Upgrade Glow)
  // =========================================================================
  else if (uMode == 2) {
    float curv = uParams.x;
    float unfoldIn = uParams.y;
    float strongHint = uParams.z;
    float seed = aMeta.x;
    style = 2.0;

    float zCycle = mod(pos.z + uEntityPhase.x + seed * 36.0, 36.0) - 28.0;
    pos.z = zCycle;
    pos.y += sin(aUv.x * 3.14159 + uTime * 0.6 + seed * 8.0) * (0.25 + curv * 0.55);
    pos *= mix(0.28, 1.0, unfoldIn);

    float upgGlow = uEntityPhase.w;
    col = mix(col, vec3(0.82, 0.56, 0.28), curv * 0.60);
    col = mix(col, vec3(0.74, 0.32, 0.30), strongHint * 0.50);
    col = mix(col, vec3(0.92, 0.86, 0.74), upgGlow * 0.32);
    alpha *= unfoldIn * (1.0 + upgGlow * 0.35) * smoothstep(-28.0, -22.0, zCycle) * smoothstep(8.0, 2.0, zCycle);
  }

  // =========================================================================
  // MODE 3: 0D Differentiated 18 Fundamental Particle Trajectories (G1-G5)
  // V2: Per-species organic trajectory condensation & depth-stratified clarity!
  // =========================================================================
  else if (uMode == 3) {
    float thermal = uParams.y;
    float precip = uParams.z;
    int pIdx = clamp(int(aMeta.y + 0.5), 0, 17);
    float fIdx = float(pIdx);
    float kind = aMeta.z; // 0=DM, 1=quark, 2=lepton, 3=neutrino, 4=photon, 5=gluon, 6=weakBoson, 7=higgs
    float seed = aMeta.x;

    birth = uBirth[pIdx] * precip;
    condPulse = uPulse[pIdx];
    alpha *= smoothstep(0.0, 0.18, birth);

    if (kind < 0.5) {
      // G1: Dark Matter (chi) lensing halo arcs — smooth organic expansion from seed
      style = 1.0;
      float rot = uTime * 0.08 + seed * 6.28;
      pos.xz = rot2(rot) * pos.xz;
      tang.xz = rot2(rot) * tang.xz;
      pos *= mix(0.75, 1.0, birth);
    } else if (kind > 6.5) {
      // G5: Higgs scalar field overarching golden standing-wave veil
      style = 1.0;
      pos.y += sin(aUv.x * 18.849 + uTime * 1.15 + seed * 6.28) * 0.22;
      float rot = uTime * 0.05 * (seed > 0.5 ? 1.0 : -1.0);
      pos.xz = rot2(rot) * pos.xz;
      tang.xz = rot2(rot) * tang.xz;
      alpha *= (0.50 + 0.50 * thermal) * smoothstep(0.0, 0.85, birth);
    } else {
      style = 2.0;
      float driftRot = uTime * (0.032 + 0.020 * mod(fIdx, 3.0)) * (mod(fIdx, 2.0) < 0.5 ? 1.0 : -1.0);
      pos.xz = rot2(driftRot) * pos.xz;
      tang.xz = rot2(driftRot) * tang.xz;

      if (abs(kind - 4.0) < 0.5) {
        pos.y += sin(aUv.x * 37.699 - uTime * 5.4 + seed * 12.0) * 0.09;
      } else if (abs(kind - 1.0) < 0.5 || abs(kind - 5.0) < 0.5) {
        pos *= 1.0 + sin(uTime * 1.9 + seed * 14.0) * 0.032;
      }
      // Subtle outward condensation pop on birth without jarring scale jump
      pos *= mix(0.92, 1.0, birth);
    }

    col = mix(col, vec3(1.0, 0.94, 0.84), condPulse * 0.38);
  }

  // =========================================================================
  // MODE 4: Spatial Depth Landmarks / Quantum Phase Sparks (Monotonic Phase)
  // =========================================================================
  else if (uMode == 4) {
    float warmth = uParams.y;
    float triMix = uParams.z;
    float seed = aMeta.x;
    style = 2.0;

    float zCycle = mod(pos.z + uEntityPhase.y + seed * 34.0, 34.0) - 27.0;
    pos.z = zCycle;
    tang *= 1.0 + uParams.x * 0.65;

    vec3 warmCol = vec3(0.84, 0.64, 0.38);
    vec3 coolCol = vec3(0.46, 0.68, 0.78);
    col = mix(coolCol, warmCol, warmth);
    if (triMix > 0.01) {
      vec3 tri = mod(aMeta.y, 3.0) < 0.5
        ? vec3(0.76, 0.36, 0.34)
        : mod(aMeta.y, 3.0) < 1.5
          ? vec3(0.38, 0.54, 0.78)
          : vec3(0.32, 0.62, 0.52);
      col = mix(col, tri, triMix * 0.65);
    }

    alpha *= smoothstep(-27.0, -21.0, zCycle) * smoothstep(7.0, 1.5, zCycle);
  }

  // Camera-facing view-aligned billboard extrusion -> silky smooth continuous curves from EVERY angle!
  float rawHalfW = max(length(tang), 0.001);
  vec3 tangDir = tang / rawHalfW;
  vec3 toCam = uCamPos - pos;
  float camDist = max(length(toCam), 0.001);
  vec3 viewDir = toCam / camDist;

  vec3 perp = cross(tangDir, viewDir);
  float perpLen = length(perp);
  if (perpLen < 0.001) {
    perp = normalize(cross(tangDir, vec3(0.01, 1.0, 0.0)));
  } else {
    perp /= perpLen;
  }

  float minHalfW = camDist * 0.0024;
  float finalHalfW = max(rawHalfW, minHalfW);
  float thinFade = clamp(rawHalfW / finalHalfW, 0.38, 1.0);
  alpha *= thinFade;

  // Depth stratification in 0D: keep midground crisp while far particles soften gracefully
  float depthMask = (uMode == 3)
    ? smoothstep(24.0, 6.0, camDist) * smoothstep(1.1, 2.8, camDist) * 0.88 + 0.12 * smoothstep(34.0, 12.0, camDist)
    : smoothstep(38.0, 4.5, camDist) * smoothstep(0.6, 1.9, camDist);

  vec3 worldPos = pos + perp * (finalHalfW * aUv.y);
  gl_Position = uViewProj * vec4(worldPos, 1.0);

  vUv = aUv;
  vColor = shapeEntityColor(col);
  vMeta = aMeta;
  vAlpha = alpha * depthMask;
  vStyle = style;
  vBirth = birth;
  vCondPulse = condPulse;
}
`;

export const ENTITY_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
in vec3 vColor;
in vec4 vMeta;
in float vAlpha;
in float vStyle;
in float vBirth;
in float vCondPulse;

uniform float uTime;
uniform int uMode;

out vec4 fragColor;

void main() {
  if (vAlpha <= 0.002 || vBirth <= 0.002) discard;

  float across = abs(vUv.y);
  float alpha = vAlpha;
  vec3 col = vColor;

  if (vStyle > 2.5) {
    // Style 3: Naturally bending dynamic string mode with organic center-outward nodal unfurling!
    float distFromCenter = abs(vUv.x - 0.5) * 2.0;
    float reveal = 1.0 - smoothstep(max(0.0, vBirth - 0.14), vBirth + 0.04, distFromCenter);
    float birthFront = exp(-pow((distFromCenter - vBirth) * 14.0, 2.0)) * (1.0 - smoothstep(0.85, 1.0, vBirth));

    float core = 1.0 - smoothstep(0.05, 0.96, across);
    float hot = exp(-across * across * 6.5);
    float ends = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x);
    float standing = 0.65 + 0.35 * sin(vUv.x * 18.849 - uTime * 2.8 + vMeta.x * 12.0);
    col = mix(col * 0.92, vec3(1.0, 0.96, 0.88), hot * 0.46 + birthFront * 0.5 + vCondPulse * 0.25) * standing;
    alpha *= core * ends * reveal * (1.0 + birthFront * 0.75 + vCondPulse * 0.35);
  } else if (vStyle > 1.5) {
    // Style 2: Traveling trace / particle wake with smooth trajectory draw-in condensation!
    float reveal = 1.0;
    float birthTip = 0.0;
    if (uMode == 3 && vBirth < 0.995) {
      reveal = 1.0 - smoothstep(max(0.0, vBirth - 0.10), vBirth + 0.02, vUv.x);
      birthTip = exp(-pow((vUv.x - vBirth) * 18.0, 2.0)) * (1.0 - smoothstep(0.88, 1.0, vBirth));
    }

    float speed = (uMode == 3) ? (0.24 + fract(vMeta.x * 3.17) * 0.28) : 0.42;
    float head = fract(uTime * speed + vMeta.x);
    float distBehind = fract(head - vUv.x);
    float wake = smoothstep(0.72, 0.0, distBehind);
    float tip = exp(-pow(distBehind * 20.0, 2.0));
    float core = 1.0 - smoothstep(0.12, 0.96, across);
    float ends = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x);

    col = mix(col, vec3(1.0, 0.96, 0.90), tip * 0.48 + birthTip * 0.6 + vCondPulse * 0.25);
    alpha *= (core * (0.20 + 0.80 * wake) + (tip + birthTip * 1.1) * core * 0.65) * ends * reveal;
  } else if (vStyle > 0.5) {
    // Style 1: Translucent outer energy sheath / dark-matter halo / Higgs scalar veil
    float outerAA = 1.0 - smoothstep(0.84, 1.0, across);
    float rim = smoothstep(0.42, 0.88, across) * outerAA;
    float body = (1.0 - smoothstep(0.0, 0.90, across)) * 0.22;
    float pulse = 0.72 + 0.28 * sin(vUv.x * 24.0 - uTime * 1.9 + vMeta.x * 6.28);
    col *= (0.72 + 0.55 * rim + vCondPulse * 0.35) * pulse;
    alpha *= (body + rim * 0.75) * outerAA * smoothstep(0.0, 0.9, vBirth);
  } else {
    // Style 0: Monumental plasma core of Tri-Color Chromodynamic Flux Tubes
    float core = 1.0 - smoothstep(0.06, 0.96, across);
    float hot = exp(-across * across * 5.2);
    float plasmaA = pow(0.5 + 0.5 * sin(vUv.x * 56.0 - uTime * 3.2 + vMeta.x * 6.28), 6.0);
    float plasmaB = 0.5 + 0.5 * sin(vUv.x * 16.0 + uTime * 1.1 + vMeta.x * 10.0);
    col = col * (0.65 + 0.85 * plasmaA + 0.22 * plasmaB) + vec3(1.0, 0.93, 0.82) * hot * plasmaA * 0.45;
    alpha *= core;
  }

  if (alpha <= 0.002) discard;

  vec3 outCol = min(col * alpha, vec3(1.35));
  fragColor = vec4(outCol, alpha);
}
`;
