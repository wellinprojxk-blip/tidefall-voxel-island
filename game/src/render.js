// Everything the eye sees: the island as a handful of merged chunk meshes, one animated sea plane, a
// gradient sky, drifting clouds and the outline of the block under the crosshair. Three.js is vendored
// as a classic script, so it arrives as a global.

const THREE = window.THREE;

import { B, BLOCKS, WORLD, CHUNK } from './config.js';

// Each cube face: its neighbour offset, four corners wound counter-clockwise from outside, and how much
// light it catches. Baked into vertex colours, so the world keeps its flat voxel look with no lights.
const FACES = [
  { n: [1, 0, 0], shade: 0.86, c: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], shade: 0.72, c: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], shade: 1.0, c: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], shade: 0.54, c: [[0, 0, 1], [0, 0, 0], [1, 0, 0], [1, 0, 1]] },
  { n: [0, 0, 1], shade: 0.94, c: [[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 0, 1]] },
  { n: [0, 0, -1], shade: 0.78, c: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

export class WorldRenderer {
  constructor(canvas, world) {
    this.canvas = canvas;
    this.world = world;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0xf3c19b, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xf0b58f, 64, 172);

    this.camera = new THREE.PerspectiveCamera(72, 1, 0.08, 420);
    this.camera.rotation.order = 'YXZ';

    this.sky = this.buildSky();
    this.scene.add(this.sky);
    this.sun = this.buildSun();
    this.scene.add(this.sun);
    this.clouds = this.buildClouds();
    this.scene.add(this.clouds);

    this.water = this.buildWater();
    this.scene.add(this.water);

    this.chunks = new Map();
    this.buildAll();

    this.highlight = this.buildHighlight();
    this.scene.add(this.highlight);

    this.beam = this.buildBeam();
    this.scene.add(this.beam);

    this.landmarkGlow = this.buildLandmarkGlow();
    this.scene.add(this.landmarkGlow);

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    const width = this.canvas.clientWidth || window.innerWidth;
    const height = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  buildSky() {
    const geo = new THREE.SphereGeometry(240, 24, 16);
    const colors = [];
    const top = new THREE.Color(0x214a75);
    const mid = new THREE.Color(0x9c6b9c);
    const horizon = new THREE.Color(0xffb06e);
    const pos = geo.attributes.position;
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const t = Math.max(0, Math.min(1, (pos.getY(i) + 40) / 240));
      // Sunset: a warm orange horizon, a rose band above it, then the deepening blue overhead.
      if (t < 0.32) c.copy(horizon).lerp(mid, Math.pow(t / 0.32, 0.9));
      else c.copy(mid).lerp(top, Math.pow((t - 0.32) / 0.68, 0.8));
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'sky';
    return mesh;
  }

  buildSun() {
    const group = new THREE.Group();
    const disc = new THREE.Mesh(
      new THREE.SphereGeometry(9, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xffd58f, fog: false }),
    );
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(18, 20, 14),
      new THREE.MeshBasicMaterial({ color: 0xff9d63, transparent: true, opacity: 0.18, fog: false, depthWrite: false }),
    );
    group.add(disc, glow);
    group.position.set(96, 42, -130);
    return group;
  }

  buildClouds() {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: 0xffdccb, transparent: true, opacity: 0.8 });
    for (let i = 0; i < 22; i++) {
      const cloud = new THREE.Group();
      const pieces = 2 + Math.floor(Math.random() * 3);
      for (let p = 0; p < pieces; p++) {
        const w = 5 + Math.random() * 9;
        const h = 1.6 + Math.random() * 1.6;
        const d = 4 + Math.random() * 7;
        const box = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
        box.position.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 1.6, (Math.random() - 0.5) * 7);
        cloud.add(box);
      }
      cloud.position.set((Math.random() - 0.5) * 230, 34 + Math.random() * 15, (Math.random() - 0.5) * 230);
      cloud.userData.speed = 0.5 + Math.random() * 0.9;
      group.add(cloud);
    }
    return group;
  }

  buildWater() {
    const geo = new THREE.PlaneGeometry(320, 320, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x2b8fa8,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const water = new THREE.Mesh(geo, mat);
    water.name = 'sea';
    water.renderOrder = 2;
    water.position.set(24, 6, 24);
    this.waterLevel = 6;
    return water;
  }

  buildHighlight() {
    const geo = new THREE.EdgesGeometry(new THREE.BoxGeometry(1.006, 1.006, 1.006));
    const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 });
    const lines = new THREE.LineSegments(geo, mat);
    lines.visible = false;
    return lines;
  }

  buildBeam() {
    const group = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.9, 70, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xfff0b0, transparent: true, opacity: 0.34, side: THREE.DoubleSide, depthWrite: false }),
    );
    core.position.y = 35;
    const halo = new THREE.Mesh(
      new THREE.CylinderGeometry(1.5, 2.4, 70, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }),
    );
    halo.position.y = 35;
    group.add(core, halo);
    group.visible = false;
    return group;
  }

  /** The old lighthouse's warm beacon: a few additive shells and a cross flare, visible from the beach. */
  buildLandmarkGlow() {
    const group = new THREE.Group();
    const mark = this.world.landmark;
    if (!mark) {
      group.visible = false;
      return group;
    }
    const add = (radius, color, opacity) => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(radius, 16, 12),
        new THREE.MeshBasicMaterial({
          color,
          transparent: true,
          opacity,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          fog: false,
        }),
      );
      group.add(mesh);
    };
    add(0.85, 0xfff6c8, 0.95);
    add(2.3, 0xffd479, 0.3);
    add(5.2, 0xff9d5e, 0.1);
    const flareMat = new THREE.MeshBasicMaterial({
      color: 0xffe6a8,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const flareA = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.16, 0.16), flareMat);
    const flareB = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 8.4), flareMat);
    group.add(flareA, flareB);

    // Two slow, wide beams sweeping out from the old lighthouse, so it reads as a landmark from every shot.
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const beamGeo = new THREE.CylinderGeometry(2.0, 0.12, 34, 10, 1, true);
    const beamA = new THREE.Mesh(beamGeo, beamMat);
    beamA.rotation.z = -Math.PI / 2;
    beamA.position.x = 17;
    const beamB = new THREE.Mesh(beamGeo, beamMat);
    beamB.rotation.z = Math.PI / 2;
    beamB.position.x = -17;
    group.add(beamA, beamB);

    group.position.set(mark.x + 0.5, mark.beaconY + 0.5, mark.z + 0.5);
    return group;
  }

  buildAll() {
    for (const key of this.chunks.keys()) this.disposeChunk(key);
    this.chunks.clear();
    for (const key of this.world.chunkKeys()) this.buildChunk(key);
  }

  disposeChunk(key) {
    const chunk = this.chunks.get(key);
    if (!chunk) return;
    for (const mesh of chunk) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.chunks.delete(key);
  }

  buildChunk(key) {
    const [cx, cz] = key.split(',').map(Number);
    const solid = { pos: [], col: [] };
    const glass = { pos: [], col: [] };

    const color = new THREE.Color();
    const shade = new THREE.Color();

    for (let z = cz * CHUNK; z < Math.min(WORLD.z, (cz + 1) * CHUNK); z++) {
      for (let x = cx * CHUNK; x < Math.min(WORLD.x, (cx + 1) * CHUNK); x++) {
        for (let y = 0; y < WORLD.y; y++) {
          const id = this.world.get(x, y, z);
          if (id === B.AIR) continue;
          const def = BLOCKS[id];
          // Seagrass is a plant, not a cube: draw a small two-sided tuft so the reef floor reads as
          // living vegetation instead of a bare plain of sand.
          if (id === B.SEAGRASS || id === B.GRASS || id === B.FLOWER) {
            const small = id !== B.SEAGRASS;
            const t = small ? 0.34 : 0.28;
            const u = small ? 0.66 : 0.72;
            const h = id === B.FLOWER
              ? 0.46
              : id === B.GRASS
                ? 0.5 + ((x * 3 + z * 5) % 4) * 0.05
                : 0.72 + ((x * 3 + z * 5) % 4) * 0.07;
            shade.set(def.color).multiplyScalar(0.82 + ((x + z) % 3) * 0.08);
            const quads = [
              [[t, 0, t], [t, 0, u], [t, h, u], [t, h, t]],
              [[u, 0, t], [u, 0, u], [u, h, u], [u, h, t]],
              [[t, 0, t], [u, 0, t], [u, h, t], [t, h, t]],
              [[t, 0, u], [u, 0, u], [u, h, u], [t, h, u]],
            ];
            for (const q of quads) {
              for (const index of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) {
                const c = q[index];
                solid.pos.push(x + c[0], y + c[1], z + c[2]);
                solid.col.push(shade.r, shade.g, shade.b);
              }
            }
            continue;
          }
          if (!def.opaque && !def.translucent) continue;
          const target = def.translucent ? glass : solid;
          color.set(def.color);
          for (const face of FACES) {
            const nx = x + face.n[0];
            const ny = y + face.n[1];
            const nz = z + face.n[2];
            const neighbour = this.world.get(nx, ny, nz);
            if (def.translucent) {
              if (neighbour === id) continue;
              if (neighbour !== B.AIR && BLOCKS[neighbour].opaque) continue;
            } else if (BLOCKS[neighbour].opaque) {
              continue;
            }
            shade.copy(color).multiplyScalar(face.shade);
            const corners = face.c;
            for (const index of [0, 1, 2, 0, 2, 3]) {
              const c = corners[index];
              target.pos.push(x + c[0], y + c[1], z + c[2]);
              target.col.push(shade.r, shade.g, shade.b);
            }
          }
        }
      }
    }

    const meshes = [];
    if (solid.pos.length > 0) meshes.push(this.makeMesh(solid, key, false));
    if (glass.pos.length > 0) meshes.push(this.makeMesh(glass, key, true));
    if (meshes.length > 0) this.chunks.set(key, meshes);
  }

  makeMesh(buffers, key, translucent) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(buffers.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(buffers.col, 3));
    geo.computeBoundingSphere();
    const mat = translucent
      ? new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide })
      : new THREE.MeshBasicMaterial({ vertexColors: true });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = `chunk:${key}${translucent ? ':glass' : ''}`;
    mesh.matrixAutoUpdate = false;
    this.scene.add(mesh);
    return mesh;
  }

  refreshDirty() {
    for (const key of this.world.consumeDirty()) {
      if (this.chunks.has(key)) this.disposeChunk(key);
      this.buildChunk(key);
    }
  }

  setWater(level) {
    this.waterLevel = level;
    this.water.position.y = level;
  }

  setTarget(target) {
    if (!target) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    this.highlight.visible = true;
  }

  setBeam(x, y, z) {
    this.beam.position.set(x + 0.5, y + 1, z + 0.5);
    this.beam.visible = true;
  }

  setUnderwater(under, depth = 0) {
    const deep = new THREE.Color(0x0d4a60);
    const surface = new THREE.Color(0xf0b58f);
    if (under) {
      this.scene.fog.color.copy(deep);
      this.scene.fog.near = 2;
      this.scene.fog.far = 40 - Math.min(16, depth);
      this.renderer.setClearColor(0x0a3d50, 1);
    } else {
      this.scene.fog.color.copy(surface);
      this.scene.fog.near = 62;
      this.scene.fog.far = 168;
      this.renderer.setClearColor(0xf3c19b, 1);
    }
  }

  update(dt) {
    // A hair of swell on top of the tide height, so the sea never looks frozen.
    this.water.position.y = this.waterLevel + Math.sin(performance.now() * 0.0012) * 0.05;
    for (const cloud of this.clouds.children) {
      cloud.position.x += cloud.userData.speed * dt;
      if (cloud.position.x > 128) cloud.position.x = -128;
    }
    this.sun.rotation.y += dt * 0.02;
    this.sky.position.copy(this.camera.position);
    this.sky.position.y = 0;
    if (this.landmarkGlow.visible) {
      this.landmarkGlow.rotation.y += dt * 0.45;
      const pulse = 1 + Math.sin(performance.now() * 0.0024) * 0.08;
      this.landmarkGlow.scale.set(pulse, pulse, pulse);
    }
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
