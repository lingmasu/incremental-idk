// Pass 3 (V3 Lookdev): Crisp Optical Halation, High-Threshold Bloom & Transparent Filmic Grade
// Zero milky bloom haze; deep obsidian shadow layers; bespoke per-element colors preserved cleanly.

export const BRIGHT_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform float uThreshold;

void main() {
  vec3 c = texture(uSceneTex, vUv).rgb;
  float peak = max(c.r, max(c.g, c.b));
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  // Strict high-threshold extraction: mid-tone ripples & membranes stay razor-sharp with zero fog!
  float soft = smoothstep(uThreshold, uThreshold + 0.55, max(peak, luma));
  vec3 cleanGlow = mix(vec3(luma), c, 0.76);
  fragColor = vec4(min(cleanGlow * soft, vec3(1.25)), 1.0);
}
`;

export const BLUR_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uTex;
uniform vec2 uDir;

void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  vec2 o1 = uDir * 1.28;
  vec2 o2 = uDir * 2.85;
  sum += texture(uTex, vUv + o1).rgb * 0.316216;
  sum += texture(uTex, vUv - o1).rgb * 0.316216;
  sum += texture(uTex, vUv + o2).rgb * 0.070270;
  sum += texture(uTex, vUv - o2).rgb * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FS = `#version 300 es
precision highp float;
precision highp int;

in vec2 vUv;
out vec4 fragColor;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform float uBloomStrength;
uniform float uExposure;
uniform float uChromaSplit;
uniform float uTime;
uniform vec3 uTone; // x=coolMix, y=warmMix, z=chromaScalar(0=soft, 0.5=standard, 1=vivid)

vec3 acesFilmic(vec3 x) {
  const float a = 2.51;
  const float b = 0.03;
  const float c = 2.43;
  const float d = 0.59;
  const float e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

// Gentle highlight chroma roll-off & black-gold/cool-silver film print balance
// Strict highlight protection ensures "vivid" mode never clips or overexposes!
vec3 cinemaPrintGrade(vec3 hdr) {
  float luma = dot(hdr, vec3(0.2126, 0.7152, 0.0722));
  float hiRoll = smoothstep(0.42, 1.95, luma);
  // Base chroma scales smoothly from soft(0.92) -> standard(1.06) -> vivid(1.20),
  // while bright peaks ALWAYS roll off cleanly to prevent clipping/neon blowout!
  float baseSat = mix(0.92, 1.20, uTone.z);
  float peakSat = mix(0.72, 0.80, uTone.z);
  float sat = mix(baseSat, peakSat, hiRoll);
  vec3 c = mix(vec3(luma), hdr, sat);

  // Subtle shadow & highlight print kiss harmonized with selected tone tendency
  float shadowMask = 1.0 - smoothstep(0.0, 0.22, luma);
  float hiMask = smoothstep(0.26, 1.20, luma);
  vec3 shadowKiss = mix(vec3(0.96, 0.98, 1.03), vec3(0.92, 0.97, 1.06), uTone.x);
  shadowKiss = mix(shadowKiss, vec3(1.02, 0.98, 0.94), uTone.y);
  vec3 hiKiss = mix(vec3(1.03, 0.99, 0.93), vec3(0.95, 0.99, 1.05), uTone.x);
  hiKiss = mix(hiKiss, vec3(1.06, 0.99, 0.89), uTone.y);

  c *= mix(vec3(1.0), shadowKiss, shadowMask * 0.36);
  c *= mix(vec3(1.0), hiKiss, hiMask * 0.34);
  return max(c, vec3(0.0));
}

void main() {
  vec2 centered = vUv - 0.5;
  float r2 = dot(centered, centered);

  vec3 scene;
  if (uChromaSplit > 0.0005) {
    vec2 shift = centered * uChromaSplit * 0.0075;
    scene.r = texture(uSceneTex, vUv + shift).r;
    scene.g = texture(uSceneTex, vUv).g;
    scene.b = texture(uSceneTex, vUv - shift).b;
  } else {
    scene = texture(uSceneTex, vUv).rgb;
  }

  vec3 bloom = texture(uBloomTex, vUv).rgb;
  vec3 hdr = scene + bloom * uBloomStrength;

  // Gentle exposure compensation in vivid mode prevents any highlight clipping/overexposure
  float toneExpo = uExposure * (1.0 - uTone.z * 0.045);
  hdr = cinemaPrintGrade(hdr * toneExpo);
  vec3 mapped = acesFilmic(hdr);

  // Subtle dark-floor contrast anchor keeps shadows rich obsidian without crushing detail
  mapped = mapped * (0.88 + 0.12 * smoothstep(0.01, 0.75, mapped));

  // Soft cinema optical vignette
  float vig = 1.0 - smoothstep(0.24, 0.88, r2) * 0.34;
  mapped *= vig;

  // Linear -> sRGB
  mapped = pow(clamp(mapped, 0.0, 1.0), vec3(1.0 / 2.2));

  // Whisper-fine luma-weighted anti-banding film grain
  float grain = (hash12(gl_FragCoord.xy + fract(uTime) * 19.0) - 0.5);
  float grainAmp = mix(0.009, 0.004, dot(mapped, vec3(0.333)));
  fragColor = vec4(clamp(mapped + grain * grainAmp, 0.0, 1.0), 1.0);
}
`;
