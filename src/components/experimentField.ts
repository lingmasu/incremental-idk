import type { SceneLayer } from './universeScene'
import type { PrototypeShot } from './universeExperiment'
import type { FrameDirection } from './universeTimeline'

export interface ExperimentFrame {
  width: number
  height: number
  pixels: number
  depthSamples: number
  shot: PrototypeShot
  progress: number
  quiet: number
  time: number
  direction: FrameDirection
  source: SceneLayer
  destination: SceneLayer
}

export interface ExperimentRenderer {
  draw(frame: ExperimentFrame): boolean
  dispose(): void
}

const vertexSource = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`

// Account for depth by integrating emissive layers and the light each layer absorbs.
const fragmentSource = `#version 300 es
precision highp float;
in vec2 uv;
out vec4 color;
uniform vec2 resolution;
uniform vec4 shot;       // progress, finale, quiet, time
uniform vec4 lens;       // dolly, roll, shift, cue
uniform vec4 conditions; // log scale, source charge, destination charge, visible signal count
uniform int depthSamples;

float rng(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}

mat2 turn(float a) {
  float c = cos(a), s = sin(a);
  return mat2(c, -s, s, c);
}

float ridge(float x, float width) {
  float d = x * width;
  return 1.0 / (1.0 + d * d);
}

vec3 atmosphere(vec2 screen) {
  float p = shot.x, ending = shot.y, quiet = shot.z;
  float front = smoothstep(.23, .58, p);
  float release = front * (1.0 - smoothstep(.64, .99, p));
  float pulse = smoothstep(.33, .57, p) * (1.0 - smoothstep(.57, .83, p));
  float aperture = .30 + .11 * conditions.x;
  float contrast = .68 + .32 * mix(conditions.y, conditions.z, front);
  float compression = 1.22 - .25 * front + .15 * ending;
  vec2 ray = turn(lens.y * .48 - .11) * screen / lens.x + vec2(-lens.z * .0011, 0.0);
  vec3 blue = vec3(.085, .37, 1.12);
  vec3 violet = vec3(.49, .14, .82);
  vec3 copper = vec3(1.72, .40, .071);
  vec3 gold = vec3(1.38, .77, .31);
  vec3 radiance = vec3(0.0);
  float transmission = 1.0;
  float jitter = rng(gl_FragCoord.xy);
  float t = shot.w * .075;

  for (int i = 0; i < 24; ++i) {
    if (i >= depthSamples) break;
    float s = (float(i) + .28 * jitter) / float(depthSamples);
    float z = s * 4.8 - 1.03;
    vec2 q = ray * (1.08 + z * (.23 + .12 * release));
    q.x -= .14 * sin(z * 1.23 - .35) + p * .075;
    q.y += .18 * sin(z * .63) - .055;
    q = turn(z * (.17 + front * .36) - lens.y * .32 + t) * q;
    q *= vec2(.87, compression);
    float phase = atan(q.y, q.x);
    float r = length(q);
    float tide = sin(phase * 3.0 + z * 1.7 - t);
    float fold = sin(phase * 5.0 - z * 2.1 + tide * .91 + t);
    float filaments = sin(phase * 27.0 + fold * 2.7 + z * 3.1 + tide * .98);
    float veil = aperture + .05 * z + .07 * tide + .034 * fold;
    float wave = mix(veil, .30 + release * .62 + z * .11 + .15 * tide + .083 * fold, front);
    wave += .08 * sin(phase * 2.0 - z * 1.45 + p * 3.7);
    float band = ridge(r - wave, 16.0) * (.47 + .53 * fold * fold);
    float strands = pow(.56 + .44 * filaments, 6.0);
    float farVeil = ridge(r - wave - .22 - .055 * tide, 8.5) * (.22 + .78 * strands);
    float edge = ridge(r - wave - .014 * fold, 47.0) * strands;
    float gate = smoothstep(.01, .18, s) * (1.0 - smoothstep(.78, 1.0, s));
    float side = smoothstep(-.65, .53, sin(phase * 2.0 + z * .7 + tide * .6) - .21 + q.x * .42);
    vec3 cool = mix(blue, violet, .33 + .26 * tide);
    vec3 warm = mix(copper, gold, .45 + .19 * tide);
    vec3 ink = mix(cool, warm, side * (.12 + .87 * front));
    float density = (band * (.31 + .18 * release) + farVeil * .22) * gate;
    float energy = (density * (.41 + .62 * front) + edge * gate * (.20 + .55 * release)) / 3.5;
    radiance += transmission * energy * ink * contrast * (25.0 / float(depthSamples));
    transmission *= 1.0 - (2.32 / float(depthSamples)) * density;
  }

  // A single grazing shear plane connects the cold and warm volumes during the handoff.
  vec2 split = turn(-.14 + lens.y * .5) * (screen + vec2(.05, .06));
  float axis = split.y + .09 * split.x * split.x;
  float falloff = 1.0 / (1.0 + 2.9 * split.x * split.x);
  float line = ridge(axis, 111.0) * falloff;
  float halo = ridge(axis, 24.0) * falloff;
  vec2 focus = split - vec2(-.38 + .39 * front, 0.0);
  float pocket = ridge(length(focus * vec2(1.0, 1.45)), 5.3);
  float contact = ridge(abs(axis) + .19 * abs(focus.x), 43.0);
  float arc = ridge(axis + .12 - .22 * sin(2.0 * split.x), 64.0) * ridge(split.x - .4, 2.9);
  radiance += (blue * (halo * .27 + arc * .28) + gold * (line * .73 + contact * .69) +
    copper * pocket * .25) * pulse * (1.0 - .56 * ending);
  radiance += blue * .014 * ridge(length(screen * vec2(.64, 1.0)), 2.0);
  return radiance * (1.0 - quiet * .976);
}

vec3 observations(vec2 position) {
  vec3 lights = vec3(0.0);
  float visibility = (1.0 - .93 * shot.z) * smoothstep(.07, .39, shot.x);
  for (int i = 0; i < 18; ++i) {
    float id = float(i);
    if (id >= conditions.w) break;
    float time = .18 + id / 18.0 * .41;
    float lit = smoothstep(time, time + .10, shot.x);
    float angle = id * 2.399963;
    float radius = .21 + .41 * sqrt((id + .5) / 18.0);
    vec2 spot = vec2(cos(angle) * radius * 1.45, sin(angle) * radius * .64 - .18);
    vec2 delta = turn(angle + .4) * (position - spot);
    float tail = ridge(length(delta * vec2(.44, 2.3)), 37.0);
    float glint = ridge(length(delta), 147.0);
    vec3 signal = mix(vec3(.21,.63,1.28), vec3(1.4,.65,.29), step(.50, fract(id * .347)));
    lights += signal * lit * (.067 * tail + .54 * glint);
  }
  return lights * visibility;
}

void main() {
  vec2 p = (uv * 2.0 - 1.0) * vec2(resolution.x / resolution.y, 1.0);
  vec3 light = atmosphere(p);
  if (shot.y > .5) light += observations(p);
  float vignette = 1.0 / (1.0 + dot(p * vec2(.42,.58), p * vec2(.42,.58)));
  light *= vignette;
  light = light / (1.0 + light);
  light = pow(light, vec3(.88));
  float grain = (rng(gl_FragCoord.xy + 3.7) - .5) * .015 * smoothstep(.01, .24, max(light.r, light.b));
  color = vec4(max(vec3(.013,.020,.037) + light + grain, vec3(0.0)), 1.0);
}`

function compile(gl: WebGL2RenderingContext, kind: number, source: string): WebGLShader | null {
  const shader = gl.createShader(kind)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader
  console.warn('实验性光场着色器编译失败', gl.getShaderInfoLog(shader))
  gl.deleteShader(shader)
  return null
}

export function createExperimentRenderer(canvas: HTMLCanvasElement): ExperimentRenderer | null {
  const gl = canvas.getContext('webgl2', {
    alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance',
  })
  if (!gl || gl.isContextLost()) return null
  const vertex = compile(gl, gl.VERTEX_SHADER, vertexSource)
  const fragment = compile(gl, gl.FRAGMENT_SHADER, fragmentSource)
  const program = gl.createProgram()
  if (program && vertex && fragment) {
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
  }
  gl.deleteShader(vertex)
  gl.deleteShader(fragment)
  if (!program || !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }

  const resolution = gl.getUniformLocation(program, 'resolution')
  const shot = gl.getUniformLocation(program, 'shot')
  const lens = gl.getUniformLocation(program, 'lens')
  const conditions = gl.getUniformLocation(program, 'conditions')
  const depthSamples = gl.getUniformLocation(program, 'depthSamples')
  let disposed = false
  return {
    draw(frame) {
      if (disposed || gl.isContextLost()) return false
      const density = Math.min(1, Math.sqrt(frame.pixels / (frame.width * frame.height)))
      const width = Math.max(1, Math.floor(frame.width * density))
      const height = Math.max(1, Math.floor(frame.height * density))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
        gl.viewport(0, 0, width, height)
      }
      gl.useProgram(program)
      gl.uniform2f(resolution, frame.width, frame.height)
      gl.uniform4f(shot, frame.progress, Number(frame.shot === 'finale'), frame.quiet, frame.time)
      gl.uniform4f(lens, frame.direction.scale, frame.direction.tilt, frame.direction.offset, frame.direction.cue)
      gl.uniform4f(conditions, frame.source.growth, frame.source.energy, frame.destination.energy,
        frame.destination.particles.length)
      gl.uniform1i(depthSamples, frame.depthSamples)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      return !gl.isContextLost()
    },
    dispose() {
      if (disposed) return
      disposed = true
      gl.useProgram(null)
      gl.deleteProgram(program)
      canvas.width = canvas.height = 1
    },
  }
}
