// Pass 1 (V2): Unified Inside-the-Universe Raymarched & Volumetric Cosmos Shader
// Upgrades in V2:
// - Monotonic integrated phase accumulators (uPhaseAcc) eliminate ALL upgrade phase jumps/stutters!
// - Dual overlapping non-blocking 0B curvature upgrade shockwaves (uCurvWaves)
// - Completely re-engineered 0C Outward Spatial Inflation (radial/vertical logarithmic shell expansion
//   + curved-to-flat horizon transformation + sapphire-to-warm-amber light bands, ZERO rotation illusion!)
// - Smooth continuous 0A gravity awakening & 0D Dark-Matter/Higgs field bloom

export const FULLSCREEN_VS = `#version 300 es
precision highp float;
precision highp int;

out vec2 vUv;

void main() {
  vec2 pos = vec2(
    (gl_VertexID == 1) ? 3.0 : -1.0,
    (gl_VertexID == 2) ? 3.0 : -1.0
  );
  vUv = pos * 0.5 + 0.5;
  gl_Position = vec4(pos, 0.0, 1.0);
}
`;

export const COSMOS_WORLD_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uCamPos;
uniform vec3 uCamForward;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTanHalfFov;
uniform int uTerrainSteps;

// Continuous stage weights: x=0A, y=0B, z=0C, w=0D
uniform vec4 uWeights;

// Smooth continuous simulation uniforms:
// uSimA: x=smoothGravity(0..1), y=smoothEnergy0A(0..1), z=smoothCurvature(0..1), w=smoothInflation(0..1)
uniform vec4 uSimA;
// uSimB: x=smoothReheat(0..1), y=smoothScaleNorm(0..1), z=unlockedGroups(0..5), w=smoothThermal(0..1)
uniform vec4 uSimB;

// Real physical evolution uniforms for transitions (zero 2D mask wipes!)
// uMorphA: x=membraneFlatten(0A->0B), y=terrainShockRadius, z=terrainShockAmp, w=terrainRise(0..1)
uniform vec4 uMorphA;
// uMorphB: x=strongErupt(0B->0C), y=inflationSurge(0C->0D), z=haltWave(0..1), w=phaseHeatWave(0..1)
uniform vec4 uMorphB;

// V2 Continuous integrated phases & non-blocking upgrade feedback:
// uPhaseAcc: x=metricTravelZ, y=metricFlowPhase, z=inflationWavePhase, w=gravPulse
uniform vec4 uPhaseAcc;
// uCurvWaves: x=wave0Radius, y=wave0Amp, z=wave1Radius, w=wave1Amp
uniform vec4 uCurvWaves;
// uExtra: x=energy0ASurge, y=inflationIgnite, z=smoothDM(0..1), w=smoothHiggs(0..1)
uniform vec4 uExtra;
// Visual tone settings: x=coolMix(0..1), y=warmMix(0..1), z=chromaScalar(0=soft, 0.5=standard, 1=vivid)
uniform vec3 uTone;

const float PI = 3.14159265359;

// Artistic per-element color tone & chroma shaping (exact identity when uTone == vec3(0.0)!)
// Preserves warm-vs-cool internal separation inside each stage rather than applying a crude screen tint.
vec3 shapeCoolPigment(vec3 c) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // In cool mode: deepen toward refined soft-blue / mist-teal / cool-silver
  vec3 inCool = mix(c, vec3(luma * 0.74, luma * 1.04, luma * 1.32), 0.42);
  // In warm mode: shift cool teals into smoked slate-bronze / muted twilight-gold (still distinct from bright gold!)
  vec3 inWarm = mix(c, vec3(luma * 1.16, luma * 0.94, luma * 0.72), 0.58);
  vec3 outC = mix(c, inCool, uTone.x);
  outC = mix(outC, inWarm, uTone.y);
  float satGain = 1.0 + uTone.z * 0.34;
  float outL = dot(outC, vec3(0.2126, 0.7152, 0.0722));
  return max(mix(vec3(outL), outC, satGain), vec3(0.0));
}

vec3 shapeWarmPigment(vec3 c) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // In cool mode: shift warm amber into frosted champagne-silver / pale ice-blue (keeps warm/cool contrast readable!)
  vec3 inCool = mix(c, vec3(luma * 0.84, luma * 1.02, luma * 1.24), 0.62);
  // In warm mode: enrich into luminous black-gold / burnished warm amber / champagne-gold
  vec3 inWarm = mix(c, vec3(luma * 1.34, luma * 0.96, luma * 0.54), 0.44);
  vec3 outC = mix(c, inCool, uTone.x);
  outC = mix(outC, inWarm, uTone.y);
  float satGain = 1.0 + uTone.z * 0.34;
  float outL = dot(outC, vec3(0.2126, 0.7152, 0.0722));
  return max(mix(vec3(outL), outC, satGain), vec3(0.0));
}

vec3 shapeAbyss(vec3 c) {
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 inCool = mix(c, vec3(luma * 0.62, luma * 0.94, luma * 1.48), 0.55);
  vec3 inWarm = mix(c, vec3(luma * 1.28, luma * 0.92, luma * 0.66), 0.52);
  vec3 outC = mix(c, inCool, uTone.x);
  outC = mix(outC, inWarm, uTone.y);
  return max(outC, vec3(0.0));
}

vec2 rot2(vec2 p, float a) {
  float c = cos(a), s = sin(a);
  return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

float gaussian(float x) {
  return exp(-x * x);
}

float ridge(float d, float w) {
  return exp(-abs(d) / max(0.0002, w));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float noise2(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

const mat2 M2 = mat2(0.80, 0.60, -0.60, 0.80);

float fbm2(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = M2 * p * 2.02 + vec2(17.1, 9.7);
    a *= 0.5;
  }
  return v;
}

float currents(vec2 p, float t) {
  return sin(p.x * 2.55 + sin(p.y * 2.25 - t) * 1.05)
    + 0.52 * sin(dot(p, vec2(-3.5, 4.9)) + t + 0.55 * sin(p.x * 4.3))
    + 0.24 * sin(dot(p, vec2(9.4, 7.6)) - t * 1.25);
}

float filaments(vec2 q, float t) {
  float ph = currents(q, t) + 0.18 * sin(dot(q, vec2(17.0, 7.5)));
  float env = 0.42 + 0.58 * gaussian(currents(q * 0.46, t) * 0.72 - 0.45);
  return env * (0.44 * ridge(sin(ph * 6.2), 0.095) + 0.34 * ridge(ph - 0.2, 0.22));
}

// Smooth gravitational lens mapping (tapered core, no singularity blowup)
vec2 gravLens(vec2 p, vec2 center, float radius, float strength) {
  vec2 d = p - center;
  float r2 = dot(d, d);
  float r4 = r2 / max(radius * radius, 0.0001);
  return p - d * strength * exp(-r4 * 0.44) / (0.24 + r4);
}

// ============================================================================
// 0A: Pre-Geometric Folded Dark-Iridescent Membranes + Continuous Gravity Lens
// ============================================================================
vec3 eval0AMembranes(vec3 rd) {
  float grav = uSimA.x;         // Smooth 0..1
  float energy = uSimA.y;       // Smooth 0..1
  float flatten = uMorphA.x;    // 0 in ambient 0A; 0->1 during 0A->0B
  float gPulse = uPhaseAcc.w;   // Transient gravitational convergence wave
  float eSurge = uExtra.x;      // Subtle energy accumulation feedback
  float tension = grav * (0.34 + 0.66 * energy) + flatten * 0.55;

  vec2 raw = vec2(atan(rd.x, -rd.z) * 0.78, asin(clamp(rd.y, -1.0, 1.0)) * 0.92);
  vec2 focus = vec2(0.08 + 0.015 * sin(uTime * 0.23), -0.02 + 0.012 * cos(uTime * 0.19));

  // Smooth optical gravitational lensing warping all membranes behind the focal cusp
  float lensStr = 0.48 * tension + 0.16 * gPulse * grav;
  vec2 p = gravLens(raw, focus, 0.36, lensStr);
  p = gravLens(p, vec2(-0.44, 0.17), 0.22, 0.30 * grav);

  // Deep obsidian-indigo void with quiet warm-amber undercurrent light band
  vec3 col = shapeAbyss(mix(vec3(0.005, 0.007, 0.015), vec3(0.013, 0.016, 0.032), rd.y * 0.5 + 0.5));
  float amberBand = gaussian((raw.y + 0.04 + 0.08 * sin(raw.x * 2.2 - uTime * 0.14)) * 4.8);
  col += shapeWarmPigment(vec3(0.24, 0.14, 0.06)) * amberBand * (0.20 + 0.38 * tension + 0.14 * eSurge);
  col += shapeCoolPigment(vec3(0.12, 0.20, 0.34)) * filaments(rot2(p, -0.36) * 2.1, uTime * 0.11) * (0.18 + 0.08 * energy);

  // 6 depth-sorted opaque-feeling dark obsidian folded membranes with rich organic micro-motion
  for (int i = 5; i >= 0; --i) {
    float k = float(i);
    float depth = 1.08 + 0.58 * k;
    float angle = (-0.64 + 0.52 * k + 0.095 * sin(uTime * 0.17 + k) + 0.03 * cos(uTime * 0.31 - k * 1.4)) * (1.0 - flatten * 0.88);
    vec2 driftOff = vec2(0.32 * cos(k * 2.7 + uTime * 0.14), 0.27 * sin(k * 2.3 - uTime * 0.13));
    vec2 q = rot2(p * depth + driftOff * (1.0 - tension * 0.48 - flatten * 0.65), angle);

    // During 0A->0B, membranes physically slide downward and flatten into the horizon plane
    q.y += 0.06 * k + flatten * (0.55 + 0.18 * k);

    float flow = uTime * (0.115 + 0.022 * k) + k * 1.58;
    float curl = 1.24 * q.x + 0.30 * q.y + flow;
    float fold = q.y + (0.40 * sin(curl) + 0.12 * sin(q.x * 4.2 + q.y * 0.7 - flow * 0.4)) * (1.0 - flatten * 0.72);
    // Fine continuous micro-ripples so the membrane stays organically alive on long viewing
    fold += (0.042 * sin(q.x * 9.8 + sin(q.y * 4.2) * 1.5 + flow)
      + 0.018 * cos(q.x * 16.5 - q.y * 5.2 + uTime * 0.42 + k)) * (1.0 - flatten * 0.6);

    float edge = fold - 0.20 * cos(k * 3.1) - 0.12 * sin(0.92 * q.x + k);
    float halfW = (0.35 - 0.024 * k) * (1.0 - flatten * 0.42);
    float cut = abs(edge) - halfW + 0.085 * sin(q.x * 2.3 + k);

    float opacity = 1.0 - smoothstep(-0.024, 0.018, cut);
    float face = clamp(0.46 + 0.24 * cos(curl) + 0.22 * sin(q.x * 4.2 + q.y * 0.7), 0.0, 1.0);
    float glint = ridge(cut, 0.015 + depth * 0.002) * (0.24 + 0.76 * face);
    float lip = ridge(cut + 0.085, 0.085) * face;
    float etch = ridge(sin(edge * 26.0 + 2.0 * sin(q.x * 3.1 + flow)), 0.15) * face;

    // Bespoke 0A thin-film: smoky slate-indigo & ash-celadon warming into antique burnished gold
    float film = 0.5 + 0.5 * sin(4.4 * face + k * 1.35 + fold * 4.8);
    vec3 irid = shapeCoolPigment(mix(vec3(0.24, 0.25, 0.38), vec3(0.23, 0.39, 0.44), film));
    vec3 warmGold = shapeWarmPigment(vec3(0.84, 0.58, 0.28));
    vec3 crest = mix(irid, warmGold, clamp(tension * (0.50 + 0.40 * face) + eSurge * 0.14, 0.0, 1.0));

    vec3 mat = vec3(0.005, 0.007, 0.014) + irid * (0.10 * face * face + 0.11 * lip + (0.020 + 0.014 * energy) * etch);
    mat += crest * ((0.56 + 0.14 * energy + 0.16 * eSurge) * glint + 0.12 * filaments(q * 1.9, uTime * 0.14) * lip);

    // Crisp micro-sparks along membrane edges
    float spark = pow(max(0.0, sin(q.x * 12.5 + k * 6.8 + sin(q.x * 4.4)) * sin(q.x * 28.0 + q.y * 6.0 + uTime * 0.55)), 10.0);
    mat += crest * (0.36 + 0.50 * energy + 0.22 * eSurge) * spark * ridge(cut, 0.022);

    // Tight shadow/halo around each fold for razor-crisp depth separation
    float halo = ridge(cut, 0.048) * (1.0 - opacity);
    col = mix(col * (1.0 - 0.18 * halo) + crest * 0.08 * halo, mat, opacity * 0.97);
  }

  // Smooth golden gravitational Einstein arc & convergence ripple when gravity activates
  float arc = length((raw - focus) * vec2(0.96, 1.15));
  vec3 arcCol = shapeWarmPigment(vec3(0.86, 0.54, 0.22));
  col += arcCol * (0.26 * ridge(arc - 0.23, 0.010) + 0.09 * ridge(arc - 0.33, 0.020))
    * grav * (0.40 + 0.60 * energy) * (1.0 - flatten * 0.8);

  if (gPulse > 0.005) {
    float pRing = mix(0.62, 0.18, 1.0 - gPulse);
    col += shapeWarmPigment(vec3(0.94, 0.66, 0.32)) * ridge(arc - pRing, 0.028) * gPulse * 0.34;
  }

  return col;
}

// ============================================================================
// 0B: Infinite First-Person Raymarched Curved Metric World
//     Monotonically integrated travel + Dual Non-Blocking Upgrade Metric Ripples
// ============================================================================
float metricElevation(vec2 xz, float curv, float t, vec2 camXZ) {
  float u = dot(xz, vec2(0.32, 0.14));
  float v = dot(xz, vec2(-0.18, 0.28));
  float swell = sin(u + 0.68 * sin(v * 0.72)) * (0.42 + 1.08 * curv);
  float saddle = sin(v + sin(u * 0.52)) * cos(u * 0.66 - v * 0.29) * (0.38 + 0.92 * curv);
  float crown = sin(xz.x * 0.68 + sin(xz.y * 0.38 + t) * 0.82) * sin(xz.y * 0.29 - 0.45) * (0.18 + 0.52 * curv);
  float rift = xz.x * 0.14 - 1.15 * sin(xz.y * 0.088 + 0.4);
  float deep = -1.05 * curv * gaussian(rift * 0.95) + 0.56 * curv * sin(xz.y * 0.12 + rift * 0.5);

  float h = (swell + saddle + crown + deep) * uMorphA.w;

  // Radial metric distance from observer ground projection
  float dCam = length(xz - camXZ);

  // Transition 0A->0B physical 3D radial curvature shockwave
  if (uMorphA.z > 0.001) {
    float wave = exp(-pow((dCam - uMorphA.y) / 3.8, 2.0));
    h += wave * uMorphA.z * 2.4;
  }

  // V2: Two overlapping non-blocking 0B curvature upgrade ripples (silky continuous swells!)
  if (uCurvWaves.y > 0.002) {
    float w0 = exp(-pow((dCam - uCurvWaves.x) / 3.2, 2.0));
    h += w0 * uCurvWaves.y * 1.05;
  }
  if (uCurvWaves.w > 0.002) {
    float w1 = exp(-pow((dCam - uCurvWaves.z) / 3.2, 2.0));
    h += w1 * uCurvWaves.w * 1.05;
  }

  // High-frequency tension tremor right before 0B->0C strong-force eruption
  if (uMorphB.x > 0.001) {
    h += uMorphB.x * 0.45 * sin(xz.x * 1.4 + uTime * 3.8) * cos(xz.y * 1.2 - uTime * 3.2);
  }

  return h;
}

vec3 eval0BMetricWorld(vec3 rd) {
  float curv = uSimA.z;        // Smooth 0..1 (Lv.0..8)
  float erupt = uMorphB.x;     // 0B->0C strong force ridge eruption
  float travelZ = uPhaseAcc.x; // Monotonically integrated forward flight!
  float flowPh = uPhaseAcc.y;  // Monotonically integrated contour flow!
  float t = uTime;

  vec3 coolTeal = shapeCoolPigment(vec3(0.22, 0.43, 0.49));
  vec3 warmAmber = shapeWarmPigment(vec3(0.76, 0.50, 0.24));
  vec3 mistCol = mix(shapeCoolPigment(vec3(0.11, 0.24, 0.30)), shapeWarmPigment(vec3(0.24, 0.19, 0.22)), curv * 0.78);

  float az = atan(rd.x, -rd.z);
  float horizonLine = 0.045 * sin(az * 2.5 + 0.4) + 0.018 * sin(az * 6.0);
  float elev = rd.y - horizonLine;

  vec3 sky = shapeAbyss(mix(vec3(0.004, 0.007, 0.015), vec3(0.008, 0.015, 0.028), smoothstep(-0.2, 0.55, rd.y)));
  sky += mistCol * (0.16 * gaussian(elev * 7.2) + 0.045 * gaussian((elev - 0.18) * 3.4));
  float amberHorizon = gaussian((elev - 0.015) * 12.5) * (0.55 + 0.45 * cos(az * 1.5 - 0.4));
  float upgSkyBoost = (uCurvWaves.y + uCurvWaves.w) * 0.07;
  sky += warmAmber * amberHorizon * (0.14 + 0.28 * curv + upgSkyBoost);

  float skyStrata = fbm2(vec2(az * 2.4 + t * 0.015, rd.y * 6.5));
  sky += mix(coolTeal, warmAmber, curv * 0.55) * smoothstep(0.56, 0.92, skyStrata) * gaussian((elev - 0.14) * 5.0) * 0.14;

  // True 3D First-Person Raymarch with monotonic integrated flight position
  vec3 ro = vec3(uCamPos.x * 0.85, max(uCamPos.y, 2.35 + curv * 0.55), uCamPos.z * 0.85 + travelZ);
  float phase = t * 0.06;
  float groundAtCam = metricElevation(ro.xz, curv, phase, ro.xz);
  ro.y = max(ro.y, groundAtCam + 1.45 + 0.30 * curv);

  vec3 col = sky;
  if (rd.y < 0.24) {
    float lastDist = 0.0;
    float lastH = ro.y - groundAtCam;
    float hitDist = -1.0;

    int steps = uTerrainSteps;
    for (int i = 1; i <= 36; i++) {
      if (i > steps) break;
      float f = float(i) / float(steps);
      float dist = 0.45 + 5.2 * f + 68.0 * f * f * f;
      vec3 pos = ro + rd * dist;
      float h = pos.y - metricElevation(pos.xz, curv, phase, ro.xz);
      if (h < 0.0) {
        float lo = lastDist;
        float hi = dist;
        float loH = lastH;
        float hiH = h;
        for (int r = 0; r < 4; r++) {
          float mid = 0.5 * (lo + hi);
          vec3 mp = ro + rd * mid;
          float mh = mp.y - metricElevation(mp.xz, curv, phase, ro.xz);
          if (mh > 0.0) {
            lo = mid;
            loH = mh;
          } else {
            hi = mid;
            hiH = mh;
          }
        }
        hitDist = mix(lo, hi, loH / max(0.0001, loH - hiH));
        break;
      }
      lastDist = dist;
      lastH = h;
    }

    if (hitDist > 0.0) {
      vec3 hitP = ro + rd * hitDist;
      float h = metricElevation(hitP.xz, curv, phase, ro.xz);
      float eps = 0.12 + hitDist * 0.004;
      vec3 N = normalize(vec3(
        h - metricElevation(hitP.xz + vec2(eps, 0.0), curv, phase, ro.xz),
        eps,
        h - metricElevation(hitP.xz + vec2(0.0, eps), curv, phase, ro.xz)
      ));

      vec3 V = -rd;
      float ndv = clamp(dot(N, V), 0.0, 1.0);
      float fres = pow(1.0 - ndv, 3.0);
      vec3 L = normalize(vec3(-0.42, 0.30, -0.85));
      float diff = max(0.0, dot(N, L));
      float spec = pow(max(0.0, dot(reflect(-V, N), L)), 34.0);

      // Luminous curved topographic contour strata (using monotonic flowPh!)
      float strata = h * 4.4 + hitP.z * 0.10 + 0.55 * sin(hitP.x * 0.65 + hitP.z * 0.16);
      float seamW = 0.072 + min(0.28, hitDist * 0.005);
      float seam = ridge(sin(strata), seamW);
      float subSeam = ridge(sin(strata * 2.0 + 0.8), 0.12 + hitDist * 0.003);
      float flowPulse = smoothstep(0.40, 0.98, sin(hitP.z * 0.52 - hitP.x * 0.25 + flowPh + h * 1.9)) * seam;

      vec3 stoneCol = mix(coolTeal, warmAmber, curv * 0.76);
      vec3 surf = vec3(0.005, 0.008, 0.016)
        + stoneCol * (0.16 * diff * diff + 0.10 * fres)
        + stoneCol * (0.30 * seam + 0.045 * subSeam + 0.44 * flowPulse) * (0.38 + 0.62 * diff)
        + warmAmber * spec * (0.24 + 0.68 * curv);

      float dCam = length(hitP.xz - ro.xz);

      // Transition 0A->0B physical radial shockwave rim (burnished gold-teal)
      if (uMorphA.z > 0.001) {
        float waveRim = exp(-pow((dCam - uMorphA.y) / 2.0, 2.0));
        surf += mix(coolTeal, warmAmber, 0.68) * waveRim * uMorphA.z * 0.90;
      }

      // V2/V3: Non-blocking 0B Curvature Upgrade Luminous Metric Ripples (crisp mist-teal -> antique-gold)
      if (uCurvWaves.y > 0.002) {
        float r0 = exp(-pow((dCam - uCurvWaves.x) / 1.8, 2.0));
        surf += mix(vec3(0.46, 0.74, 0.78), vec3(0.86, 0.60, 0.28), curv * 0.68) * r0 * uCurvWaves.y * (0.52 + 0.62 * seam);
      }
      if (uCurvWaves.w > 0.002) {
        float r1 = exp(-pow((dCam - uCurvWaves.z) / 1.8, 2.0));
        surf += mix(vec3(0.46, 0.74, 0.78), vec3(0.86, 0.60, 0.28), curv * 0.68) * r1 * uCurvWaves.w * (0.52 + 0.62 * seam);
      }

      // High-curvature Lv.6-8 + 0B->0C restrained mineral tri-color Strong Force eruption along ridges
      float ridgeMask = smoothstep(0.56, 0.98, curv + erupt * 0.35) * smoothstep(0.25, 1.35, h + 0.35);
      if (ridgeMask > 0.001) {
        vec3 tri = mix(shapeWarmPigment(vec3(0.68, 0.24, 0.24)), shapeCoolPigment(vec3(0.28, 0.44, 0.72)), 0.5 + 0.5 * sin(hitP.z * 0.55 + t));
        tri += 0.48 * shapeCoolPigment(vec3(0.22, 0.56, 0.46)) * ridge(sin(strata + 1.5), 0.11);
        surf += tri * ridgeMask * (0.18 + 0.78 * flowPulse + 0.52 * seam) * (0.55 + 1.10 * erupt);
      }

      float fog = exp(-hitDist * 0.036);
      col = mix(sky + mistCol * 0.04, surf, fog);
    }
  }

  return col;
}

// ============================================================================
// 0C (V2): Strong-Force Confinement Sanctuary -> UNMISTAKABLE OUTWARD SPATIAL INFLATION
// Synthesizes Sol's radial/logarithmic outward scale-shell expansion & curved-to-flat
// horizon stretching with our unified deep Prussian-obsidian & warm amber palette!
// ZERO sideways camera-rotation illusion — even with a 100% still camera, space visibly
// peels outward from the center and flattens symmetrically toward 10^26!
// ============================================================================
vec3 eval0CSpace(vec3 rd) {
  float infActive = uSimA.w;       // Smooth 0..1 (seamless pre-inflation -> inflating transition!)
  float reheat = uSimB.x;          // Smooth 0..1
  float scaleNorm = uSimB.y;       // Smooth 0..1 (log10(a) / 26)
  float exponent = scaleNorm * 26.0;
  float wavePhase = uPhaseAcc.z;   // Monotonic outward inflation wave accumulator!
  float ignite = uExtra.y;         // Ignition pulse when purchasing Spatial Inflation
  float t = uTime;

  float az = atan(rd.x, -rd.z);
  float elev = asin(clamp(rd.y, -1.0, 1.0));
  vec2 p = vec2(az * 0.78, elev * 1.08);
  vec2 center = vec2(0.0, -0.02);
  vec2 q0 = p - center;

  // Curved closed space -> exponentially flattened horizontal horizon as a -> 10^26!
  float flatten = smoothstep(0.0, 22.0, exponent) * infActive;
  float warming = smoothstep(0.28, 0.98, reheat) * infActive;

  // Deep Prussian-obsidian abyss -> deep espresso-obsidian under high reheat (zero dusty haze!)
  vec3 abyssCold = shapeAbyss(vec3(0.003, 0.006, 0.018));
  vec3 abyssWarm = shapeAbyss(vec3(0.012, 0.007, 0.009));
  vec3 col = mix(abyssCold, abyssWarm, warming * 0.82);

  // Subtle architectural chromodynamic sanctuary depth (fades gracefully as inflation expands space!)
  float confWeight = 1.0 - flatten * 0.84;
  float triadA = smoothstep(0.38, 1.0, sin(az * 3.0 + elev * 3.2 - t * 0.25));
  float triadB = smoothstep(0.38, 1.0, sin(az * 3.0 + 2.094 - elev * 2.8 + t * 0.22));
  float triadC = smoothstep(0.38, 1.0, sin(az * 3.0 + 4.188 + elev * 3.4 - t * 0.24));
  vec3 triadCol =
    shapeWarmPigment(vec3(0.36, 0.14, 0.14)) * triadA +
    shapeCoolPigment(vec3(0.16, 0.28, 0.46)) * triadB +
    shapeCoolPigment(vec3(0.12, 0.34, 0.28)) * triadC;
  col += triadCol * gaussian(elev * 2.5) * 0.11 * confWeight;

  // Palette shifts continuously from soft cinema steel-blue to burnished warm amber-gold light bands!
  vec3 coolIon = shapeCoolPigment(vec3(0.32, 0.48, 0.72));
  vec3 warmAmber = shapeWarmPigment(vec3(0.84, 0.54, 0.26));
  vec3 ion = mix(coolIon, warmAmber, warming * 0.88);

  // Horizon axis that physically flattens from curved parabolic arc into razor-flat cosmic plane!
  float horizon = q0.y - (1.0 - flatten) * 0.26 * q0.x * q0.x + (0.026 - 0.018 * flatten) * sin(q0.x * 3.8);
  col += ion * (0.075 * gaussian(horizon * 10.5) + 0.022 * gaussian(horizon * 3.2)) * (0.30 + 0.70 * infActive);

  // Outward radial/vertical distance metric (SYMMETRIC outward expansion, ZERO horizontal panning!)
  float radialDist = length(q0 * vec2(1.0, 1.82));
  float flatDist = abs(horizon) * 3.15 + 0.055 * abs(q0.x) + 0.035 * sin(q0.x * 4.0);
  float baseShape = mix(radialDist, flatDist, flatten * 0.94);

  // Crisp outward-stretching background quantum-fluctuation contour ripples (no muddy haze!)
  float logWarp = log2(max(baseShape + 0.08, 0.08)) * 2.4 - wavePhase * 1.15 - exponent * 0.08;
  vec2 rippleCoord = vec2(q0.x * mix(2.2, 1.15, flatten), logWarp);
  float bgRipples = filaments(rippleCoord, t * 0.18);
  col += mix(coolIon * 0.70, warmAmber * 0.80, warming * 0.78) * bgRipples * (0.048 + 0.105 * infActive) * (0.42 + 0.58 * gaussian(elev * 1.7));

  // 9 Logarithmic Scale-Band Horizon Shells continuously peeling OUTWARD with sharp rim contrast!
  for (int i = 8; i >= 0; --i) {
    float k = float(i);
    float cyc = fract(wavePhase * 0.34 + exponent * 0.042 + k / 9.0);
    float radius = 0.055 * exp(cyc * 3.25);
    float presence = smoothstep(0.0, 0.15, cyc) * (1.0 - smoothstep(0.76, 1.0, cyc));

    float shellFlat = clamp(flatten * 0.86 + smoothstep(0.35, 0.95, cyc) * 0.25 * infActive, 0.0, 0.96);
    vec2 qs = rot2(q0 - vec2(0.018 * sin(k * 2.3), 0.016 * cos(k * 1.7)),
      mix(0.24 - k * 0.04, 0.03 * sin(k), shellFlat));
    float sBent = length(qs * vec2(1.0 + 0.10 * sin(k), 1.84));
    float sPlate = abs(qs.y) * 3.35 + 0.05 * abs(qs.x) + 0.038 * sin(qs.x * 3.6 + k);
    float sShape = mix(sBent, sPlate, shellFlat) + 0.045 * sin(qs.x * 6.4 + k * 1.7) * (1.0 - 0.85 * shellFlat);
    float d = sShape - radius;

    float lip = ridge(d, 0.0095 + radius * 0.011);
    float penumbra = ridge(d - 0.024, 0.048 + radius * 0.052);
    float harmonics = ridge(d - 0.058, 0.015) * 0.42;
    float sideMod = 0.62 + 0.38 * cos(qs.x * 4.5 + k * 1.4);

    vec3 rimCol = mix(ion, mix(vec3(0.58, 0.72, 0.88), vec3(0.94, 0.78, 0.52), warming), sideMod * 0.45);
    // Crisp dark shadow trough behind each expanding shell prevents muddy fog and creates real depth!
    col *= 1.0 - presence * 0.44 * gaussian((d + 0.038) * 19.0) * infActive;
    col += presence * rimCol * (0.36 * lip * sideMod + 0.045 * penumbra + 0.13 * harmonics) * (0.14 + 0.86 * infActive);
  }

  // Crisp luminous equatorial horizon light-band (warm antique-gold as reheat rises!)
  col += ion * (0.28 * ridge(horizon, 0.0085) + 0.055 * ridge(horizon + 0.028, 0.024)) * (0.22 + 0.78 * flatten);

  // Ignition wavefront when player first purchases Spatial Inflation
  if (ignite > 0.005) {
    float igRad = mix(0.05, 1.75, 1.0 - ignite);
    col += mix(coolIon, vec3(0.90, 0.72, 0.44), 0.52) * ridge(radialDist - igRad, 0.036) * ignite * 0.62;
  }

  return col;
}

// ============================================================================
// 0D: Velvety Obsidian-Amber Reheating Basin + Smooth Dark Matter & Higgs Bloom
// ============================================================================
vec3 eval0DThermal(vec3 rd) {
  float heat = uSimB.w;        // Smooth thermal bath
  float dmActive = uExtra.z;   // Smooth 0..1 when G1 unlocks
  float higgs = uExtra.w;      // Smooth 0..1 when G5 unlocks
  float t = uTime;

  vec2 raw = vec2(atan(rd.x, -rd.z) * 0.82, asin(clamp(rd.y, -1.0, 1.0)) * 0.96);

  vec2 dmCenter = vec2(-0.24 + 0.05 * sin(t * 0.14), 0.10 + 0.035 * cos(t * 0.12));
  vec2 p = gravLens(raw, dmCenter, 0.24, 0.56 * dmActive);
  p = gravLens(p, vec2(0.46, -0.18), 0.18, 0.32 * dmActive);

  vec2 basin = rot2(p, -0.32);
  float slip = basin.y + 0.26 * sin(basin.x * 2.5 + t * 0.11) + 0.05 * sin(basin.x * 7.6);
  float folds = currents(vec2(basin.x, slip * 1.7) * 1.48, t * 0.09);
  float vapour = gaussian((folds + 0.40) * 1.24);
  float caustic = ridge(sin(folds * 5.2 + 0.55 * sin(slip * 18.0 + basin.x * 2.8)), 0.095);
  float drift = gaussian((slip - 0.15 * sin(basin.x * 4.0 + t * 0.13) + 0.12) * 4.0);
  float bubbles = filaments(vec2(basin.x * 1.25, slip * 1.9) + vec2(0.45, -0.25), t * 0.08);

  vec3 col = shapeAbyss(vec3(0.005, 0.005, 0.010));
  vec3 copper = shapeWarmPigment(vec3(0.72, 0.34, 0.13));
  vec3 warmGold = shapeWarmPigment(vec3(0.86, 0.60, 0.30));

  col += copper * (0.06 + 0.17 * heat) * vapour * (0.22 + 0.78 * drift);
  col += warmGold * (0.025 + 0.075 * heat) * caustic * vapour;
  col += shapeWarmPigment(vec3(0.46, 0.26, 0.13)) * bubbles * (0.025 + 0.056 * drift);
  col += shapeCoolPigment(vec3(0.11, 0.17, 0.32)) * gaussian((slip - 0.24) * 4.0) * 0.11;

  // Dark Matter (G1) smooth gravitational absorption well & restrained slate-blue Einstein ring
  vec2 dmDelta = raw - dmCenter;
  float dmR = length(dmDelta * vec2(0.98, 1.15));
  col *= 1.0 - 0.80 * dmActive * gaussian(dmR / 0.105);
  col += shapeCoolPigment(vec3(0.28, 0.40, 0.68)) * dmActive
    * (0.11 * ridge(dmR - 0.145, 0.026) + 0.22 * ridge(dmR - 0.172, 0.008))
    * (0.45 + 0.55 * gaussian((dmDelta.y + dmDelta.x * 0.6) * 14.0));

  // Higgs Scalar Field (G5) serene golden-ivory standing-wave field sheen
  if (higgs > 0.001) {
    float wall = basin.y + 0.19 * sin(2.6 * basin.x + t * 0.12) + 0.12 * sin(4.8 * basin.x - 0.6);
    float standing = ridge(sin(wall * 13.0), 0.13);
    float env = 0.30 + 0.70 * pow(0.5 + 0.5 * cos(basin.x * 8.5 + t * 0.32), 2.0);
    col += shapeWarmPigment(vec3(0.76, 0.64, 0.36)) * (0.10 * standing + 0.055 * gaussian(wall * 3.4)) * env * higgs;
  }

  return col;
}

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  float aspect = uResolution.x / max(uResolution.y, 1.0);
  vec2 sc = vec2(ndc.x * aspect, ndc.y);

  vec3 rd = normalize(
    uCamForward +
    uCamRight * (sc.x * uTanHalfFov) +
    uCamUp * (sc.y * uTanHalfFov)
  );

  vec3 col = vec3(0.0);

  if (uWeights.x > 0.001) col += eval0AMembranes(rd) * uWeights.x;
  if (uWeights.y > 0.001) col += eval0BMetricWorld(rd) * uWeights.y;
  if (uWeights.z > 0.001) col += eval0CSpace(rd) * uWeights.z;
  if (uWeights.w > 0.001) col += eval0DThermal(rd) * uWeights.w;

  // Real physical volumetric standing-wave ripple during 0C->0D Vacuum Halt
  float halt = uMorphB.z;
  if (halt > 0.001) {
    float r = length(sc);
    float waveFront = halt * 1.85;
    float band = ridge(r - waveFront, 0.055) * (1.0 - smoothstep(0.75, 1.0, halt));
    float echo = sin((r - waveFront) * 34.0) * exp(-abs(r - waveFront) * 8.0) * (1.0 - halt);
    col += shapeWarmPigment(vec3(0.84, 0.54, 0.26)) * band * 0.40;
    col += shapeCoolPigment(vec3(0.36, 0.50, 0.74)) * max(0.0, echo) * 0.15;
  }

  fragColor = vec4(col, 1.0);
}
`;
