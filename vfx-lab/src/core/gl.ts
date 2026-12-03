import { hexToRgb } from './math'

export type GL = WebGLRenderingContext

export function tryGetGL(canvas: HTMLCanvasElement): GL | null {
  return (canvas.getContext('webgl', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    powerPreference: 'high-performance',
  }) ?? null) as GL | null
}

export const QUAD_VS = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`

export const GLSL_NOISE = `
float hash21(vec2 p) {
  p = fract(p * vec2(234.34, 435.345));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 p, int oct) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
  for (int i = 0; i < 5; i++) {
    if (i >= oct) break;
    v += amp * vnoise(p);
    p = rot * p * 2.03 + 11.7;
    amp *= 0.5;
  }
  return v;
}
`

function compileShader(gl: GL, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)
  if (!sh) throw new Error('createShader failed')
  gl.shaderSource(sh, src)
  gl.compileShader(sh)
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(sh)
    gl.deleteShader(sh)
    throw new Error(`Shader compile error: ${log}\n${src}`)
  }
  return sh
}

export class Program {
  readonly gl: GL
  readonly prog: WebGLProgram
  private locs = new Map<string, WebGLUniformLocation | null>()

  constructor(gl: GL, vsSrc: string, fsSrc: string, attribs: string[] = ['aPos']) {
    this.gl = gl
    const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc)
    const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc)
    const prog = gl.createProgram()
    if (!prog) throw new Error('createProgram failed')
    gl.attachShader(prog, vs)
    gl.attachShader(prog, fs)
    attribs.forEach((name, i) => gl.bindAttribLocation(prog, i, name))
    gl.linkProgram(prog)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog)
      gl.deleteProgram(prog)
      throw new Error(`Program link error: ${log}`)
    }
    this.prog = prog
  }

  use() {
    this.gl.useProgram(this.prog)
    return this
  }

  loc(name: string): WebGLUniformLocation | null {
    if (!this.locs.has(name)) this.locs.set(name, this.gl.getUniformLocation(this.prog, name))
    return this.locs.get(name) ?? null
  }

  f1(name: string, v: number) { this.gl.uniform1f(this.loc(name), v); return this }
  f2(name: string, x: number, y: number) { this.gl.uniform2f(this.loc(name), x, y); return this }
  f3(name: string, x: number, y: number, z: number) { this.gl.uniform3f(this.loc(name), x, y, z); return this }
  i1(name: string, v: number) { this.gl.uniform1i(this.loc(name), v); return this }
  fv3(name: string, arr: Float32Array) { this.gl.uniform3fv(this.loc(name), arr); return this }
  color(name: string, hex: string) {
    const [r, g, b] = hexToRgb(hex)
    this.gl.uniform3f(this.loc(name), r, g, b)
    return this
  }

  dispose() {
    this.gl.deleteProgram(this.prog)
    this.locs.clear()
  }
}

/** 全屏四边形（TRIANGLE_STRIP），属性位置 0 = aPos */
export function makeQuad(gl: GL): { buffer: WebGLBuffer; draw: () => void; dispose: () => void } {
  const buffer = gl.createBuffer()
  if (!buffer) throw new Error('createBuffer failed')
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  return {
    buffer,
    draw() {
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.enableVertexAttribArray(0)
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
    },
    dispose() {
      gl.deleteBuffer(buffer)
    },
  }
}

/** WebGL 不可用时的兜底画面（保留实验室可操作性） */
export function drawGLFallback(canvas: HTMLCanvasElement, message: string) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const dpr = Math.min(window.devicePixelRatio || 1, 2)
  const w = canvas.clientWidth || 640
  const h = canvas.clientHeight || 360
  canvas.width = Math.round(w * dpr)
  canvas.height = Math.round(h * dpr)
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  const g = ctx.createLinearGradient(0, 0, w, h)
  g.addColorStop(0, '#0a0d1f')
  g.addColorStop(1, '#1a1030')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, w, h)
  ctx.fillStyle = '#8b93b8'
  ctx.font = '14px system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText(message, w / 2, h / 2)
}