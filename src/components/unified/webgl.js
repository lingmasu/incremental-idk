export function createWebGL2Context(canvas) {
  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });

  if (!gl) {
    throw new Error('当前浏览器或显卡未提供 WebGL2。');
  }

  const floatExt = gl.getExtension('EXT_color_buffer_float');
  const halfFloatExt = gl.getExtension('EXT_color_buffer_half_float');
  const linearExt = gl.getExtension('OES_texture_float_linear');
  const halfLinearExt = gl.getExtension('OES_texture_half_float_linear');
  const useHalfFloat = Boolean((floatExt || halfFloatExt) && (halfLinearExt || linearExt));

  return { gl, useHalfFloat };
}

export function compileShader(gl, type, source, label) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const log = gl.getShaderInfoLog(shader) || 'Unknown shader compile error';
    gl.deleteShader(shader);
    throw new Error(`[${label}] Shader compile failed:\n${log}`);
  }
  return shader;
}

export function createProgram(gl, vsSource, fsSource, label) {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSource, `${label}:VS`);
  let fs;
  try {
    fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSource, `${label}:FS`);
  } catch (error) {
    gl.deleteShader(vs);
    throw error;
  }
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = gl.getProgramInfoLog(program) || 'Unknown link error';
    gl.deleteProgram(program);
    throw new Error(`[${label}] Program link failed:\n${log}`);
  }

  const uniforms = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < count; i++) {
    const info = gl.getActiveUniform(program, i);
    if (info) {
      const cleanName = info.name.replace(/\[0\]$/, '');
      uniforms[cleanName] = gl.getUniformLocation(program, cleanName);
    }
  }

  return { program, uniforms };
}

export function createRenderTarget(gl, width, height, useHalfFloat) {
  const fbo = gl.createFramebuffer();
  const tex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, tex);

  const internalFormat = useHalfFloat ? gl.RGBA16F : gl.RGBA8;
  const type = useHalfFloat ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;

  gl.texImage2D(gl.TEXTURE_2D, 0, internalFormat, width, height, 0, gl.RGBA, type, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);

  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);

  if (status !== gl.FRAMEBUFFER_COMPLETE) {
    destroyRenderTarget(gl, { fbo, tex });
    if (useHalfFloat) {
      return createRenderTarget(gl, width, height, false);
    }
    throw new Error(`Framebuffer incomplete: 0x${status.toString(16)}`);
  }

  return { fbo, tex, width, height, useHalfFloat };
}

export function destroyRenderTarget(gl, rt) {
  if (!rt) return;
  if (rt.fbo) gl.deleteFramebuffer(rt.fbo);
  if (rt.tex) gl.deleteTexture(rt.tex);
}
