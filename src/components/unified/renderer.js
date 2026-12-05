import {
  createWebGL2Context,
  createProgram,
  createRenderTarget,
  destroyRenderTarget,
} from './webgl.js';
import { FULLSCREEN_VS, COSMOS_WORLD_FS } from './shaders/cosmosWorldShader.js';
import { ENTITY_VS, ENTITY_FS } from './shaders/entityShader.js';
import { BRIGHT_FS, BLUR_FS, COMPOSITE_FS } from './shaders/postShader.js';
import {
  buildTriColorFluxTubes,
  buildDynamicStringModes,
  buildCausalHorizonArcs,
  buildParticleCloudChamber,
  buildSpatialLandmarks,
} from './geometry/cosmosEntities.js';

const qualityProfiles = {
  low: { renderScale: 0.65, dprCap: 1, terrainSteps: 20, bloom: false },
  medium: { renderScale: 0.88, dprCap: 1.35, terrainSteps: 28, bloom: true },
  high: { renderScale: 1, dprCap: 1.45, terrainSteps: 32, bloom: true },
};

export class UnifiedCosmosRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    const { gl, useHalfFloat } = createWebGL2Context(canvas);
    this.gl = gl;
    this.useHalfFloat = useHalfFloat;
    this.maxSize = gl.getParameter(gl.MAX_TEXTURE_SIZE);

    this.emptyVao = gl.createVertexArray();

    this.meshes = {};
    try {
    this.worldProg = createProgram(gl, FULLSCREEN_VS, COSMOS_WORLD_FS, 'cosmosWorld');
    this.entityProg = createProgram(gl, ENTITY_VS, ENTITY_FS, 'cosmosEntity');
    this.brightProg = createProgram(gl, FULLSCREEN_VS, BRIGHT_FS, 'bright');
    this.blurProg = createProgram(gl, FULLSCREEN_VS, BLUR_FS, 'blur');
    this.compositeProg = createProgram(gl, FULLSCREEN_VS, COMPOSITE_FS, 'composite');

    // Static GPU meshes for Layer B
    this.meshes.fluxTubes = buildTriColorFluxTubes(gl);
    this.meshes.stringModes = buildDynamicStringModes(gl);
    this.meshes.causalArcs = buildCausalHorizonArcs(gl);
    this.meshes.particles = buildParticleCloudChamber(gl);
    this.meshes.landmarks = buildSpatialLandmarks(gl);
    } catch (error) {
      this.dispose();
      throw error;
    }

    this.sceneRT = null;
    this.bloomRT0 = null;
    this.bloomRT1 = null;
    this.internalW = 0;
    this.internalH = 0;
    this.qualityId = 'medium';
    this.lastDrawCalls = 0;
  }

  resize(cssWidth, cssHeight, qualityId = this.qualityId) {
    this.qualityId = qualityId;
    const q = qualityProfiles[qualityId];
    const dpr = Math.min(window.devicePixelRatio || 1, q.dprCap,
      Math.min(this.maxSize, 3840) / Math.max(1, cssWidth),
      Math.min(this.maxSize, 2160) / Math.max(1, cssHeight));

    const backingW = Math.max(2, Math.round(cssWidth * dpr));
    const backingH = Math.max(2, Math.round(cssHeight * dpr));
    if (this.canvas.width !== backingW || this.canvas.height !== backingH) {
      this.canvas.width = backingW;
      this.canvas.height = backingH;
    }

    const intW = Math.max(2, Math.round(backingW * q.renderScale));
    const intH = Math.max(2, Math.round(backingH * q.renderScale));
    if (intW === this.internalW && intH === this.internalH && this.sceneRT && q.bloom === Boolean(this.bloomRT0)) return;

    this.internalW = intW;
    this.internalH = intH;

    const gl = this.gl;
    destroyRenderTarget(gl, this.sceneRT);
    destroyRenderTarget(gl, this.bloomRT0);
    destroyRenderTarget(gl, this.bloomRT1);

    this.sceneRT = this.bloomRT0 = this.bloomRT1 = null;
    this.sceneRT = createRenderTarget(gl, intW, intH, this.useHalfFloat);
    if (!this.sceneRT.useHalfFloat) this.useHalfFloat = false;
    if (q.bloom) {
      const bw = Math.max(2, Math.round(intW * 0.42));
      const bh = Math.max(2, Math.round(intH * 0.42));
      this.bloomRT0 = createRenderTarget(gl, bw, bh, this.useHalfFloat);
      this.bloomRT1 = createRenderTarget(gl, bw, bh, this.useHalfFloat);
    }
  }

  dispose() {
    const gl = this.gl;
    for (const target of [this.sceneRT, this.bloomRT0, this.bloomRT1]) destroyRenderTarget(gl, target);
    this.sceneRT = this.bloomRT0 = this.bloomRT1 = null;
    for (const mesh of Object.values(this.meshes)) {
      gl.deleteVertexArray(mesh.vao);
      for (const buffer of mesh.buffers) gl.deleteBuffer(buffer);
    }
    this.meshes = {};
    for (const program of [this.worldProg, this.entityProg, this.brightProg, this.blurProg, this.compositeProg]) {
      if (program) gl.deleteProgram(program.program);
    }
    if (this.emptyVao) gl.deleteVertexArray(this.emptyVao);
  }

  render(time, camera, frame) {
    const gl = this.gl;
    if (!this.sceneRT) return;
    const q = qualityProfiles[this.qualityId];
    let drawCalls = 0;

    // -----------------------------------------------------------------------
    // PASS 1: Unified Inside-the-Universe Raymarched & Volumetric Cosmos -> sceneRT
    // -----------------------------------------------------------------------
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneRT.fbo);
    gl.viewport(0, 0, this.sceneRT.width, this.sceneRT.height);
    gl.disable(gl.BLEND);
    gl.disable(gl.DEPTH_TEST);

    const wp = this.worldProg;
    gl.useProgram(wp.program);
    gl.uniform2f(wp.uniforms.uResolution, this.sceneRT.width, this.sceneRT.height);
    gl.uniform1f(wp.uniforms.uTime, time);
    gl.uniform3fv(wp.uniforms.uCamPos, camera.eye);
    gl.uniform3fv(wp.uniforms.uCamForward, camera.basis.forward);
    gl.uniform3fv(wp.uniforms.uCamRight, camera.basis.right);
    gl.uniform3fv(wp.uniforms.uCamUp, camera.basis.up);
    gl.uniform1f(wp.uniforms.uTanHalfFov, camera.tanHalfFov);
    gl.uniform1i(wp.uniforms.uTerrainSteps, q.terrainSteps);

    gl.uniform4fv(wp.uniforms.uWeights, frame.weights);
    gl.uniform4f(
      wp.uniforms.uSimA,
      frame.gravity,
      frame.energy0A,
      frame.curvature,
      frame.inflationActive
    );
    gl.uniform4f(
      wp.uniforms.uSimB,
      frame.reheatProgress,
      frame.scaleNorm,
      0,
      frame.thermalBath
    );
    gl.uniform4f(
      wp.uniforms.uMorphA,
      frame.membraneFlatten,
      frame.terrainShockRadius,
      frame.terrainShockAmp,
      frame.terrainRise
    );
    gl.uniform4f(
      wp.uniforms.uMorphB,
      frame.strongErupt,
      frame.inflationSurge,
      frame.haltWave,
      frame.phaseHeatWave
    );
    gl.uniform4f(
      wp.uniforms.uPhaseAcc,
      frame.phaseAcc[0],
      frame.phaseAcc[1],
      frame.phaseAcc[2],
      frame.phaseAcc[3]
    );
    gl.uniform4fv(wp.uniforms.uCurvWaves, frame.curvWaves);
    gl.uniform4f(
      wp.uniforms.uExtra,
      frame.energy0ASurge,
      frame.inflationIgnite,
      frame.smoothDM,
      frame.smoothHiggs
    );
    gl.uniform3fv(wp.uniforms.uTone, frame.tone);

    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawCalls++;

    // -----------------------------------------------------------------------
    // PASS 2: True 3D Volumetric-Matched Entities (Flux Tubes, Dynamic Strings, Particles)
    // -----------------------------------------------------------------------
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const ep = this.entityProg;
    gl.useProgram(ep.program);
    gl.uniformMatrix4fv(ep.uniforms.uViewProj, false, camera.viewProjMat);
    gl.uniform3fv(ep.uniforms.uCamPos, camera.eye);
    gl.uniform1f(ep.uniforms.uTime, time);
    gl.uniform4f(
      ep.uniforms.uEntityPhase,
      frame.entityPhase[0],
      frame.entityPhase[1],
      frame.entityPhase[2],
      frame.entityPhase[3]
    );
    gl.uniform3fv(ep.uniforms.uTone, frame.tone);

    const drawMesh = (mesh) => {
      gl.bindVertexArray(mesh.vao);
      gl.drawElements(gl.TRIANGLES, mesh.indexCount, mesh.indexType, 0);
      drawCalls++;
    };

    // Spatial depth landmarks (subtle phase sparks providing crisp velocity & flight landmarks)
    if (frame.landmarkOpacity > 0.005) {
      gl.uniform1i(ep.uniforms.uMode, 4);
      gl.uniform4f(
        ep.uniforms.uParams,
        frame.landmarkSpeed,
        frame.landmarkWarmth,
        frame.landmarkTriColor,
        frame.landmarkOpacity
      );
      drawMesh(this.meshes.landmarks);
    }

    // 0B Causal horizon arcs
    if (frame.causalOpacity > 0.005) {
      gl.uniform1i(ep.uniforms.uMode, 2);
      gl.uniform4f(
        ep.uniforms.uParams,
        frame.curvature,
        frame.causalUnfoldIn,
        frame.causalStrongHint,
        frame.causalOpacity
      );
      drawMesh(this.meshes.causalArcs);
    }

    // Tri-Color Chromodynamic Flux Tubes (0B->0C eruption & 0C cathedral)
    if (frame.fluxOpacity > 0.005) {
      gl.uniform1i(ep.uniforms.uMode, 0);
      gl.uniform4f(
        ep.uniforms.uParams,
        frame.fluxErupt,
        frame.fluxStretch,
        frame.fluxHeat,
        frame.fluxOpacity
      );
      drawMesh(this.meshes.fluxTubes);
    }

    // 18 Naturally Bending Dynamic String Modes (with per-string organic birth & pulse!)
    if (frame.stringOpacity > 0.005) {
      gl.uniform1i(ep.uniforms.uMode, 1);
      gl.uniform4f(
        ep.uniforms.uParams,
        frame.stringCount,
        frame.stringInfFlow,
        frame.stringWarmth,
        frame.stringOpacity
      );
      gl.uniform1fv(ep.uniforms.uBirth, frame.stringBirth);
      gl.uniform1fv(ep.uniforms.uPulse, frame.stringPulse);
      drawMesh(this.meshes.stringModes);
    }

    // 0D Differentiated 18 Fundamental Particle Trajectories & Higgs Veil (with per-species birth!)
    if (frame.particleOpacity > 0.005) {
      gl.uniform1i(ep.uniforms.uMode, 3);
      gl.uniform4f(
        ep.uniforms.uParams,
        0,
        frame.thermalBath,
        frame.particlePrecip,
        frame.particleOpacity
      );
      gl.uniform1fv(ep.uniforms.uBirth, frame.particleBirth);
      gl.uniform1fv(ep.uniforms.uPulse, frame.particlePulse);
      drawMesh(this.meshes.particles);
    }

    // -----------------------------------------------------------------------
    // PASS 3: Filmic Halation/Bloom + ACES Composite -> Canvas
    // -----------------------------------------------------------------------
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.emptyVao);

    if (q.bloom) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomRT0.fbo);
      gl.viewport(0, 0, this.bloomRT0.width, this.bloomRT0.height);
      gl.useProgram(this.brightProg.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneRT.tex);
      gl.uniform1i(this.brightProg.uniforms.uSceneTex, 0);
      // High threshold (0.64) prevents midtone haze so membranes, contours, and strings stay razor-sharp!
      gl.uniform1f(this.brightProg.uniforms.uThreshold, 0.64);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      drawCalls++;

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomRT1.fbo);
      gl.useProgram(this.blurProg.program);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomRT0.tex);
      gl.uniform1i(this.blurProg.uniforms.uTex, 0);
      gl.uniform2f(this.blurProg.uniforms.uDir, 1.05 / this.bloomRT0.width, 0.0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      drawCalls++;

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomRT0.fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomRT1.tex);
      gl.uniform2f(this.blurProg.uniforms.uDir, 0.0, 1.05 / this.bloomRT0.height);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      drawCalls++;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.compositeProg.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneRT.tex);
    gl.uniform1i(this.compositeProg.uniforms.uSceneTex, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, (this.bloomRT0 ?? this.sceneRT).tex);
    gl.uniform1i(this.compositeProg.uniforms.uBloomTex, 1);
    gl.uniform1f(this.compositeProg.uniforms.uBloomStrength, q.bloom ? frame.bloomStrength : 0.0);
    gl.uniform1f(this.compositeProg.uniforms.uExposure, frame.exposure);
    gl.uniform1f(this.compositeProg.uniforms.uChromaSplit, frame.chromaSplit);
    gl.uniform1f(this.compositeProg.uniforms.uTime, time);
    gl.uniform3fv(this.compositeProg.uniforms.uTone, frame.tone);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    drawCalls++;

    gl.bindVertexArray(null);
    this.lastDrawCalls = drawCalls;
  }
}
