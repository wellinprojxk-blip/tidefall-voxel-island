// The voxel world: one flat block grid, a procedural island in the middle of a shallow sea, and the
// small bookkeeping the renderer needs (which chunks changed) and the goal needs (which blocks the
// player placed).

import { B, BLOCKS, WORLD, CHUNK, SEA } from './config.js';
import { mulberry32, fbm2 } from './random.js';

const SEA_FLOOR = 4;

export class World {
  constructor(seed = 7) {
    this.seed = seed;
    this.generate(seed);
  }

  index(x, y, z) {
    return x + WORLD.x * (z + WORLD.z * y);
  }

  inside(x, y, z) {
    return x >= 0 && x < WORLD.x && y >= 0 && y < WORLD.y && z >= 0 && z < WORLD.z;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return B.AIR;
    return this.blocks[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    return BLOCKS[this.get(x, y, z)].solid;
  }

  isOpaque(x, y, z) {
    return BLOCKS[this.get(x, y, z)].opaque;
  }

  isPlaced(x, y, z) {
    if (!this.inside(x, y, z)) return false;
    return this.placed[this.index(x, y, z)] === 1;
  }

  set(x, y, z, id, placed = false) {
    if (!this.inside(x, y, z)) return false;
    const i = this.index(x, y, z);
    if (this.blocks[i] === id && this.placed[i] === (placed ? 1 : 0)) return false;
    this.blocks[i] = id;
    this.placed[i] = placed ? 1 : 0;
    this.markDirty(x, z);
    return true;
  }

  markDirty(x, z) {
    const cx = Math.floor(x / CHUNK);
    const cz = Math.floor(z / CHUNK);
    this.dirty.add(`${cx},${cz}`);
    // A block on a chunk edge changes what the neighbour must draw.
    if (x % CHUNK === 0) this.dirty.add(`${cx - 1},${cz}`);
    if (x % CHUNK === CHUNK - 1) this.dirty.add(`${cx + 1},${cz}`);
    if (z % CHUNK === 0) this.dirty.add(`${cx},${cz - 1}`);
    if (z % CHUNK === CHUNK - 1) this.dirty.add(`${cx},${cz + 1}`);
  }

  consumeDirty() {
    const out = this.dirty;
    this.dirty = new Set();
    return out;
  }

  generate(seed = this.seed) {
    this.seed = seed;
    this.blocks = new Uint8Array(WORLD.x * WORLD.y * WORLD.z);
    this.placed = new Uint8Array(WORLD.x * WORLD.y * WORLD.z);
    this.dirty = new Set();
    const rng = mulberry32(seed * 7919 + 13);

    const heights = new Uint8Array(WORLD.x * WORLD.z);
    for (let z = 0; z < WORLD.z; z++) {
      for (let x = 0; x < WORLD.x; x++) {
        const h = this.islandHeight(x, z);
        heights[x + z * WORLD.x] = h;
        // Everything under the highest tide is wet sand: the beach keeps a visible tide line.
        const wet = h <= SEA.high;
        for (let y = 0; y <= h; y++) {
          let id;
          if (y === 0) id = B.BEDROCK;
          else if (y < h - 2) id = B.STONE;
          else id = wet ? B.WET_SAND : B.SAND;
          this.blocks[this.index(x, y, z)] = id;
        }
      }
    }
    this.heights = heights;

    this.growPalms();
    this.scatterCorals(rng);
    this.scatterSeagrass(rng);
    this.scatterShells(rng);
    this.seedPearls(rng);
    this.placeBoulders(rng);
    this.spawn = this.findSpawn();
    this.dirty = new Set(this.chunkKeys());
  }

  /** The island's surface height at a column: a dune-ringed hill, then a shallow seabed to the map edge. */
  islandHeight(x, z) {
    const cx = WORLD.x / 2 - 0.5;
    const cz = WORLD.z / 2 - 0.5;
    const dx = x - cx;
    const dz = z - cz;
    const d = Math.sqrt(dx * dx + dz * dz);
    const radius = 15.5 + fbm2(x * 0.07, z * 0.07, this.seed + 11) * 3.4;
    if (d < radius) {
      const t = d / radius;
      const dome = 1 - t * t;
      const ridge = fbm2(x * 0.16, z * 0.16, this.seed + 3) * 1.7;
      return Math.max(7, Math.round(8.4 + dome * dome * 10.6 + ridge));
    }
    const drop = Math.min(2.2, (d - radius) * 0.14);
    const bed = 6.2 + fbm2(x * 0.12, z * 0.12, this.seed + 7) * 1.8 - drop;
    return Math.max(SEA_FLOOR, Math.round(bed));
  }

  topSolidY(x, z) {
    for (let y = WORLD.y - 1; y >= 0; y--) {
      if (this.isSolid(x, y, z)) return y;
    }
    return 0;
  }

  findSpawn() {
    const cx = Math.floor(WORLD.x / 2);
    const cz = Math.floor(WORLD.z / 2);
    for (let ring = 0; ring < 9; ring++) {
      for (let dz = -ring; dz <= ring; dz++) {
        for (let dx = -ring; dx <= ring; dx++) {
          const x = cx + dx;
          const z = cz + dz;
          if (!this.inside(x, 0, z)) continue;
          const y = this.topSolidY(x, z);
          if (y + 2 < WORLD.y) return { x: x + 0.5, y: y + 1.01, z: z + 0.5 };
        }
      }
    }
    return { x: cx + 0.5, y: 20, z: cz + 0.5 };
  }

  growPalms() {
    const spots = [
      [19, 20, 5],
      [28, 18, 6],
      [22, 29, 5],
      [30, 27, 4],
      [16, 25, 4],
    ];
    for (const [x, z, trunkHeight] of spots) {
      const base = this.topSolidY(x, z);
      if (base < 13) continue;
      const top = Math.min(WORLD.y - 3, base + trunkHeight);
      for (let y = base + 1; y <= top; y++) this.blocks[this.index(x, y, z)] = B.PALM_LOG;
      const leaf = (lx, ly, lz) => {
        if (this.inside(lx, ly, lz) && this.get(lx, ly, lz) === B.AIR) this.blocks[this.index(lx, ly, lz)] = B.PALM_LEAF;
      };
      // A crown of five leaves, then four longer fronds that droop one level lower.
      leaf(x, top + 2, z);
      leaf(x + 1, top + 1, z);
      leaf(x - 1, top + 1, z);
      leaf(x, top + 1, z + 1);
      leaf(x, top + 1, z - 1);
      leaf(x + 2, top, z);
      leaf(x - 2, top, z);
      leaf(x, top, z + 2);
      leaf(x, top, z - 2);
      leaf(x + 1, top, z + 1);
      leaf(x - 1, top, z - 1);
      leaf(x + 1, top, z - 1);
      leaf(x - 1, top, z + 1);
    }
  }

  scatterCorals(rng) {
    for (let i = 0; i < 18; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = 16.5 + rng() * 6;
      const x = Math.round(WORLD.x / 2 + Math.cos(angle) * radius);
      const z = Math.round(WORLD.z / 2 + Math.sin(angle) * radius);
      if (!this.inside(x, 0, z)) continue;
      const base = this.topSolidY(x, z);
      if (base > 8.2) continue;
      // A coral stands on the seabed rather than replacing its top block, so it reads as a
      // little branched growth instead of a coloured square inlaid in the sand.
      if (base + 1 >= WORLD.y || this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.CORAL;
      if (rng() > 0.5 && base + 2 < WORLD.y && this.get(x, base + 2, z) === B.AIR) {
        this.blocks[this.index(x, base + 2, z)] = B.CORAL;
      }
    }
  }

  scatterSeagrass(rng) {
    for (let i = 0; i < 34; i++) {
      const x = 4 + Math.floor(rng() * (WORLD.x - 8));
      const z = 4 + Math.floor(rng() * (WORLD.z - 8));
      const base = this.topSolidY(x, z);
      if (base > 7 || base < 3) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.SEAGRASS;
    }
  }

  scatterShells(rng) {
    for (let i = 0; i < 22; i++) {
      const x = 3 + Math.floor(rng() * (WORLD.x - 6));
      const z = 3 + Math.floor(rng() * (WORLD.z - 6));
      const base = this.topSolidY(x, z);
      if (base > 9.5 || base < 4) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.SHELL;
    }
  }

  /** The eight-plus pearls sit on the seabed ring, so they only show when the tide is out. */
  seedPearls(rng) {
    this.pearlSpots = [];
    const cx = WORLD.x / 2;
    const cz = WORLD.z / 2;
    let tries = 0;
    while (this.pearlSpots.length < 10 && tries < 200) {
      tries++;
      const angle = (this.pearlSpots.length / 10) * Math.PI * 2 + (rng() - 0.5) * 0.42;
      const radius = 18 + rng() * 4.2;
      const x = Math.round(cx + Math.cos(angle) * radius);
      const z = Math.round(cz + Math.sin(angle) * radius);
      if (!this.inside(x, 1, z)) continue;
      const base = this.topSolidY(x, z);
      if (base > 7 || base < 4) continue;
      const y = base + 1;
      if (this.get(x, y, z) !== B.AIR) continue;
      this.blocks[this.index(x, y, z)] = B.PEARL;
      this.pearlSpots.push({ x, y, z });
      const sx = x + (rng() > 0.5 ? 1 : -1);
      if (this.inside(sx, base + 1, z) && this.get(sx, base + 1, z) === B.AIR) {
        this.blocks[this.index(sx, base + 1, z)] = B.SHELL;
      }
    }
  }

  placeBoulders(rng) {
    for (let i = 0; i < 10; i++) {
      const x = 6 + Math.floor(rng() * (WORLD.x - 12));
      const z = 6 + Math.floor(rng() * (WORLD.z - 12));
      const base = this.topSolidY(x, z);
      if (base < 15) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.STONE;
      if (rng() > 0.55 && base + 2 < WORLD.y) this.blocks[this.index(x, base + 2, z)] = B.STONE;
    }
  }

  chunkKeys() {
    const keys = [];
    for (let cx = 0; cx < WORLD.x / CHUNK; cx++) {
      for (let cz = 0; cz < WORLD.z / CHUNK; cz++) keys.push(`${cx},${cz}`);
    }
    return keys;
  }

  /**
   * The tallest run of player-placed solid blocks in a column: what the lighthouse goal counts.
   * Natural terrain never counts, so the tower has to be the player's own build.
   */
  towerAt(x, z) {
    let best = { top: 0, length: 0 };
    let run = 0;
    for (let y = 1; y < WORLD.y; y++) {
      const i = this.index(x, y, z);
      if (this.placed[i] === 1 && BLOCKS[this.blocks[i]].solid) {
        run++;
        if (run > best.length) best = { top: y, length: run };
      } else {
        run = 0;
      }
    }
    return best;
  }
}
