// Procedural 3D Entity Builders for the Unified Inside-the-Universe Renderer
// All geometry is uploaded once to static GPU buffers for ultra-fast 4GB-VRAM rendering.

function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

function makeRng(seed = 2026) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

class EntityMeshBuilder {
  constructor() {
    this.positions = [];
    this.tangWidths = [];
    this.uvs = [];
    this.colors = [];
    this.metas = [];
    this.indices = [];
    this.vertexCount = 0;
  }

  addTubeRibbon(pts, opts) {
    const {
      width = 0.05,
      color = [0.7, 0.85, 1.0],
      colorEnd = null,
      meta = [0, 0, 0, 1],
      closed = false,
      taperEnds = false,
    } = opts;

    const n = pts.length;
    if (n < 2) return;
    const baseV = this.vertexCount;

    for (let i = 0; i < n; i++) {
      const prev = pts[i > 0 ? i - 1 : closed ? n - 2 : 0];
      const next = pts[i < n - 1 ? i + 1 : closed ? 1 : n - 1];
      const tang = normalize([next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]]);

      const u = i / (n - 1);
      const taper = taperEnds ? Math.sin(u * Math.PI) * 0.78 + 0.22 : 1.0;
      const hw = width * 0.5 * taper;
      const tx = tang[0] * hw;
      const ty = tang[1] * hw;
      const tz = tang[2] * hw;

      const c0 = colorEnd
        ? [
            color[0] + (colorEnd[0] - color[0]) * u,
            color[1] + (colorEnd[1] - color[1]) * u,
            color[2] + (colorEnd[2] - color[2]) * u,
          ]
        : color;

      for (let side = -1; side <= 1; side += 2) {
        this.positions.push(pts[i][0], pts[i][1], pts[i][2]);
        this.tangWidths.push(tx, ty, tz);
        this.uvs.push(u, side);
        this.colors.push(c0[0], c0[1], c0[2]);
        this.metas.push(meta[0], meta[1], meta[2], meta[3]);
      }

      if (i < n - 1) {
        const a = baseV + i * 2;
        this.indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }

    this.vertexCount += n * 2;
  }

  upload(gl) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);

    const buffers = [];
    const bind = (loc, arr, size) => {
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      buffers.push(buf);
    };

    bind(0, this.positions, 3);
    bind(1, this.tangWidths, 3);
    bind(2, this.uvs, 2);
    bind(3, this.colors, 3);
    bind(4, this.metas, 4);

    const ibo = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    const use32 = this.vertexCount > 65535;
    gl.bufferData(
      gl.ELEMENT_ARRAY_BUFFER,
      use32 ? new Uint32Array(this.indices) : new Uint16Array(this.indices),
      gl.STATIC_DRAW
    );
    buffers.push(ibo);

    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, null);

    return {
      vao,
      buffers,
      indexCount: this.indices.length,
      indexType: use32 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT,
    };
  }
}

// ============================================================================
// 1) Tri-Color Chromodynamic Flux Tubes (Gemini's acclaimed sci-fi signature!)
//    Monumental braided arches enveloping the first-person observer from left, right & above.
// ============================================================================
export function buildTriColorFluxTubes(gl) {
  const b = new EntityMeshBuilder();
  // Refined cinema mineral pigments for Strong Force color charges (zero neon/fluorescent RGB!)
  const triad = [
    [0.76, 0.34, 0.30], // Burnished cinnabar-garnet
    [0.34, 0.50, 0.76], // Soft steel-sapphire
    [0.28, 0.58, 0.48], // Mist-patina jade
  ];

  // 4 grand sweeping braided tunnel/cathedral arches surrounding the observer
  const archConfigs = [
    { xSide: -1, radX: 5.4, radY: 3.4, zCenter: -6.5, zSpan: 18.0, twist: 2.6 },
    { xSide: 1, radX: 5.4, radY: 3.4, zCenter: -6.5, zSpan: 18.0, twist: -2.6 },
    { xSide: -1, radX: 8.2, radY: 4.9, zCenter: -12.0, zSpan: 24.0, twist: 2.0 },
    { xSide: 1, radX: 8.2, radY: 4.9, zCenter: -12.0, zSpan: 24.0, twist: -2.0 },
  ];

  archConfigs.forEach((cfg, aIdx) => {
    for (let c = 0; c < 3; c++) {
      const braidPhase = (c / 3) * Math.PI * 2 + aIdx * 0.7;
      const pts = [];
      const steps = 110;

      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const archAng = -0.35 * Math.PI + u * 1.15 * Math.PI;
        const bx = cfg.xSide * (cfg.radX * Math.cos(archAng * 0.55) + 1.2 * Math.sin(u * Math.PI * 2));
        const by = cfg.radY * Math.sin(archAng) + 0.5;
        const bz = cfg.zCenter + (u - 0.5) * cfg.zSpan;

        // Helical 3-strand strong-force braid offset
        const bAng = u * Math.PI * 2 * cfg.twist + braidPhase;
        const bRad = 0.42;
        const ox = Math.cos(bAng) * bRad;
        const oy = Math.sin(bAng) * bRad;
        const oz = Math.sin(bAng * 0.5) * 0.18;

        pts.push([bx + ox, by + oy, bz + oz]);
      }

      // Luminous inner plasma core
      b.addTubeRibbon(pts, {
        width: 0.14,
        color: triad[c],
        meta: [(aIdx * 3 + c) / 12, aIdx, 0.0, 0.78],
        taperEnds: true,
      });

      // Tighter translucent outer energy sheath so flux tubes stay sculptural and crisp (zero muddy glow!)
      b.addTubeRibbon(pts, {
        width: 0.36,
        color: triad[c],
        meta: [(aIdx * 3 + c) / 12, aIdx, 1.0, 0.16],
        taperEnds: true,
      });
    }
  });

  return b.upload(gl);
}

// ============================================================================
// 2) 18 Naturally Bending, Independently Moving Dynamic String Modes (Gemini!)
//    Open & softly curved organic 3D filaments floating around the observer at varied depths.
// ============================================================================
export function buildDynamicStringModes(gl) {
  const b = new EntityMeshBuilder();
  const rng = makeRng(1800);

  const palette = [
    [0.54, 0.74, 0.80], // Mist cyan
    [0.86, 0.68, 0.44], // Burnished amber-gold
    [0.64, 0.60, 0.78], // Smoked slate-lavender
    [0.44, 0.68, 0.60], // Patina sage
    [0.78, 0.50, 0.42], // Muted terracotta-copper
    [0.78, 0.82, 0.88], // Champagne titanium
  ];

  for (let m = 0; m < 18; m++) {
    const seed = rng();
    const depthLayer = m % 3; // 0=foreground/near, 1=midground, 2=far horizon
    const cx = (rng() - 0.5) * (6.5 + depthLayer * 3.8);
    const cy = (rng() - 0.5) * (3.2 + depthLayer * 1.8) + 0.35;
    const cz = -3.4 - depthLayer * 3.8 - rng() * 3.5;

    const yaw = (rng() - 0.5) * Math.PI * 1.4;
    const pitch = (rng() - 0.5) * 0.9;
    const len = 2.6 + rng() * 2.4;
    const arcBow = (rng() - 0.5) * 1.2;

    const cyw = Math.cos(yaw), syw = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);

    const pts = [];
    const segs = 56;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const lx = (u - 0.5) * len;
      const ly = Math.sin(u * Math.PI) * arcBow + Math.sin(u * Math.PI * 2.5 + m) * 0.24;
      const lz = Math.cos(u * Math.PI * 1.8 + m) * 0.32;

      const y1 = ly * cp - lz * sp;
      const z1 = ly * sp + lz * cp;
      const x2 = lx * cyw + z1 * syw;
      const z2 = -lx * syw + z1 * cyw;

      pts.push([cx + x2, cy + y1, cz + z2]);
    }

    const colA = palette[m % palette.length];
    const colB = palette[(m + 2) % palette.length];

    b.addTubeRibbon(pts, {
      width: 0.062 + (2 - depthLayer) * 0.016,
      color: colA,
      colorEnd: colB,
      meta: [seed, m, 0.0, 0.96],
      taperEnds: true,
    });
  }

  return b.upload(gl);
}

// ============================================================================
// 3) 0B Overhead Causal Horizon Arcs & Sweeping Metric Flow Filaments
// ============================================================================
export function buildCausalHorizonArcs(gl) {
  const b = new EntityMeshBuilder();
  const rng = makeRng(2088);

  for (let i = 0; i < 16; i++) {
    const span = 12.0 + rng() * 14.0;
    const height = 2.2 + rng() * 5.2;
    const zBase = -rng() * 34.0;
    const xOff = (rng() - 0.5) * 8.0;

    const pts = [];
    const segs = 96;
    const archLift = 1.2 + rng() * 0.4;
    for (let s = 0; s <= segs; s++) {
      const u = s / segs;
      const x = xOff + (u - 0.5) * span;
      const y = height + Math.sin(u * Math.PI) * archLift;
      const z = zBase - Math.sin(u * Math.PI) * 3.5;
      pts.push([x, y, z]);
    }

    b.addTubeRibbon(pts, {
      width: 0.045,
      color: i % 3 === 0 ? [0.80, 0.56, 0.30] : [0.38, 0.64, 0.70],
      meta: [i / 16, i, 0.0, 0.40],
      taperEnds: true,
    });
  }

  return b.upload(gl);
}

// ============================================================================
// 4) 0D Differentiated 18 Fundamental Particle Trajectories (G1 -> G5)
//    Layered cleanly in 3D space around the first-person observer (never cluttered!)
// ============================================================================
export function buildParticleCloudChamber(gl) {
  const b = new EntityMeshBuilder();
  const rng = makeRng(4099);

  const place = (localPts, center, yaw, pitch, roll) => {
    const cy = Math.cos(yaw), sy = Math.sin(yaw);
    const cp = Math.cos(pitch), sp = Math.sin(pitch);
    const cr = Math.cos(roll), sr = Math.sin(roll);
    return localPts.map(([x, y, z]) => {
      const x1 = x * cr - y * sr;
      const y1 = x * sr + y * cr;
      const y2 = y1 * cp - z * sp;
      const z2 = y1 * sp + z * cp;
      const x3 = x1 * cy + z2 * sy;
      const z3 = -x1 * sy + z2 * cy;
      return [center[0] + x3, center[1] + y2, center[2] + z3];
    });
  };

  // Pick distributed 3D positions in front of/around the first-person camera (clear depth strata!)
  const pickPos = (spreadX, spreadY, zMin, zMax) => [
    (rng() - 0.5) * spreadX,
    (rng() - 0.5) * spreadY + 0.2,
    -(zMin + rng() * (zMax - zMin)),
  ];

  // Particle 0 (G1): Dark Matter (chi) — 6 cool indigo lensing halo arcs framing depth
  for (let i = 0; i < 6; i++) {
    const rad = 2.6 + i * 0.95;
    const pts = [];
    const steps = 80;
    for (let s = 0; s <= steps; s++) {
      const a = (s / steps) * Math.PI * 2;
      const w = 1.0 + 0.07 * Math.sin(a * 3.0 + i);
      pts.push([Math.cos(a) * rad * w - 1.5, (i - 2.5) * 0.45 + 0.4, Math.sin(a) * rad * w - 7.5]);
    }
    b.addTubeRibbon(pts, {
      width: 0.11,
      color: [0.36, 0.46, 0.70],
      colorEnd: [0.24, 0.30, 0.48],
      meta: [i / 6, 0, 0.0, 0.40],
      closed: true,
    });
  }

  const addQuarkKnots = (pIdx, count, colA, colB, scale) => {
    for (let c = 0; c < count; c++) {
      const center = pickPos(11.5, 4.8, 3.8, 12.5);
      const pts = [];
      const steps = 56;
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * Math.PI * 2;
        const x = (Math.sin(t) + 2.0 * Math.sin(2.0 * t)) * 0.19 * scale;
        const y = (Math.cos(t) - 2.0 * Math.cos(2.0 * t)) * 0.19 * scale;
        const z = -Math.sin(3.0 * t) * 0.24 * scale;
        pts.push([x, y, z]);
      }
      b.addTubeRibbon(place(pts, center, rng() * 6.28, rng() * 3.14, rng() * 3.14), {
        width: 0.044,
        color: colA,
        colorEnd: colB,
        meta: [rng(), pIdx, 1.0, 0.88],
        closed: true,
      });
    }
  };

  const addLeptonHelices = (pIdx, count, colA, colB, turns, radius) => {
    for (let c = 0; c < count; c++) {
      const center = pickPos(11.0, 4.6, 3.6, 11.5);
      const pts = [];
      const steps = 68;
      const handed = c % 2 === 0 ? 1 : -1;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const a = u * Math.PI * 2 * turns * handed;
        const r = radius * (1.0 - u * 0.62);
        pts.push([Math.cos(a) * r, (u - 0.5) * 2.2, Math.sin(a) * r]);
      }
      b.addTubeRibbon(place(pts, center, rng() * 6.28, (rng() - 0.5) * 2.2, rng() * 3.14), {
        width: 0.032,
        color: colA,
        colorEnd: colB,
        meta: [rng(), pIdx, 2.0, 0.90],
        taperEnds: true,
      });
    }
  };

  const addNeutrinos = (pIdx, count, col) => {
    for (let c = 0; c < count; c++) {
      const center = pickPos(10.0, 4.5, 4.0, 12.0);
      const pts = [];
      const steps = 28;
      const len = 6.4 + rng() * 3.5;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        pts.push([(u - 0.5) * len, Math.sin(u * Math.PI) * 0.14, 0]);
      }
      b.addTubeRibbon(place(pts, center, rng() * 6.28, (rng() - 0.5) * 1.2, (rng() - 0.5) * 1.1), {
        width: 0.018,
        color: col,
        meta: [rng(), pIdx, 3.0, 0.66],
        taperEnds: true,
      });
    }
  };

  const addPhotons = (pIdx, count, colA, colB) => {
    for (let c = 0; c < count; c++) {
      const center = pickPos(11.5, 4.6, 3.5, 11.5);
      const pts = [];
      const steps = 60;
      const len = 4.2 + rng() * 2.4;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        pts.push([(u - 0.5) * len, Math.sin(u * Math.PI * 12.0) * 0.16 * Math.sin(u * Math.PI), 0]);
      }
      b.addTubeRibbon(place(pts, center, rng() * 6.28, (rng() - 0.5) * 1.6, rng() * 3.14), {
        width: 0.030,
        color: colA,
        colorEnd: colB,
        meta: [rng(), pIdx, 4.0, 0.92],
        taperEnds: true,
      });
    }
  };

  // G2 (1..5): u, d, e-, ve, gamma — restrained cinema black-gold / mist-teal / soft-blue palette
  addQuarkKnots(1, 4, [0.82, 0.54, 0.36], [0.70, 0.38, 0.32], 1.0);
  addQuarkKnots(2, 4, [0.80, 0.62, 0.42], [0.64, 0.44, 0.30], 0.95);
  addLeptonHelices(3, 5, [0.48, 0.74, 0.80], [0.32, 0.54, 0.68], 2.6, 0.78);
  addNeutrinos(4, 5, [0.72, 0.78, 0.88]);
  addPhotons(5, 6, [0.92, 0.82, 0.60], [0.80, 0.58, 0.34]);

  // G3 (6..9): c, s, mu, vmu
  addQuarkKnots(6, 3, [0.76, 0.48, 0.54], [0.60, 0.36, 0.48], 1.15);
  addQuarkKnots(7, 3, [0.40, 0.68, 0.58], [0.28, 0.50, 0.48], 1.10);
  addLeptonHelices(8, 4, [0.66, 0.56, 0.78], [0.46, 0.42, 0.68], 2.1, 0.96);
  addNeutrinos(9, 4, [0.64, 0.72, 0.84]);

  // G4 (10..13): t, b, tau, vtau
  addQuarkKnots(10, 3, [0.84, 0.48, 0.36], [0.84, 0.68, 0.44], 1.32);
  addQuarkKnots(11, 3, [0.72, 0.42, 0.44], [0.54, 0.34, 0.46], 1.20);
  addLeptonHelices(12, 3, [0.84, 0.62, 0.46], [0.68, 0.44, 0.52], 1.8, 1.12);
  addNeutrinos(13, 3, [0.76, 0.72, 0.82]);

  // G5 (14..17): g, W, Z, H
  for (let c = 0; c < 5; c++) {
    const center = pickPos(10.5, 4.2, 4.2, 11.0);
    const pts = [];
    for (let i = 0; i <= 56; i++) {
      const t = (i / 56) * Math.PI * 2;
      pts.push([Math.sin(t) * 0.92, Math.sin(t) * Math.cos(t) * 0.68, Math.cos(t * 2.0) * 0.26]);
    }
    b.addTubeRibbon(place(pts, center, rng() * 6.28, rng() * 3.14, rng() * 3.14), {
      width: 0.036,
      color: c % 2 === 0 ? [0.36, 0.68, 0.56] : [0.78, 0.44, 0.40],
      colorEnd: [0.42, 0.58, 0.78],
      meta: [rng(), 14, 5.0, 0.80],
      closed: true,
    });
  }

  for (const [pIdx, col] of [[15, [0.60, 0.72, 0.86]], [16, [0.74, 0.70, 0.84]]]) {
    for (let c = 0; c < 4; c++) {
      const center = pickPos(10.5, 4.0, 4.2, 11.2);
      const pts = [];
      for (let i = 0; i <= 32; i++) {
        const u = i / 32;
        const zig = Math.sin(u * Math.PI * 6.0) * 0.17 * (1.0 - Math.abs(u - 0.5) * 1.4);
        pts.push([(u - 0.5) * 2.6, Math.sin(u * Math.PI) * 0.48 + zig, 0]);
      }
      b.addTubeRibbon(place(pts, center, rng() * 6.28, (rng() - 0.5) * 1.5, rng() * 3.14), {
        width: 0.028,
        color: col,
        meta: [rng(), pIdx, 6.0, 0.86],
        taperEnds: true,
      });
    }
  }

  // Particle 17: Higgs Field (H) — Grand golden-ivory overarching horizon standing-wave lattice
  for (let h = 0; h < 6; h++) {
    const rad = 5.0 + h * 1.35;
    const tilt = (h - 2.5) * 0.16;
    const ct = Math.cos(tilt), st = Math.sin(tilt);
    const pts = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const x0 = Math.cos(a) * rad;
      const z0 = Math.sin(a) * rad;
      const y0 = Math.sin(a * 4.0 + h) * 0.22;
      pts.push([x0, y0 * ct - z0 * st + 0.2, y0 * st + z0 * ct - 6.5]);
    }
    b.addTubeRibbon(pts, {
      width: 0.068,
      color: [0.96, 0.82, 0.50],
      colorEnd: [0.82, 0.60, 0.34],
      meta: [h / 6, 17, 7.0, 0.46],
      closed: true,
    });
  }

  return b.upload(gl);
}

// ============================================================================
// 5) Spatial Depth Landmarks / Quantum Phase Sparks (NO stars!)
//    Provides crisp near/mid/far parallax during flights and all 3 transitions.
// ============================================================================
export function buildSpatialLandmarks(gl) {
  const b = new EntityMeshBuilder();
  const rng = makeRng(9090);

  for (let i = 0; i < 64; i++) {
    // Distribute around periphery so central view stays crystal clear!
    const angle = rng() * Math.PI * 2;
    const rad = 2.4 + rng() * 9.5;
    const x = Math.cos(angle) * rad;
    const y = Math.sin(angle) * rad * 0.55 + 0.5;
    const z = -rng() * 34.0;
    const len = 0.65 + rng() * 1.45;

    b.addTubeRibbon(
      [
        [x, y, z],
        [x, y, z + len * 0.5],
        [x, y, z + len],
      ],
      {
        width: 0.022 + rng() * 0.014,
        color: [0.75, 0.88, 1.0],
        meta: [rng(), i, 0.0, 0.42],
        taperEnds: true,
      }
    );
  }

  return b.upload(gl);
}
