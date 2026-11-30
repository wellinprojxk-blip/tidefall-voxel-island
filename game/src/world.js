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
          else if (y < h) id = B.STONE;
          else if (y === h && !wet && h >= 12 && fbm2(x * 0.24, z * 0.24, this.seed + 31) > 0.24) {
            id = B.TURF;
          } else id = wet ? B.WET_SAND : B.SAND;
          this.blocks[this.index(x, y, z)] = id;
        }
      }
    }
    this.heights = heights;

    // The spawn is decided from the bare terrain first, so the palms can keep clear of it.
    this.spawn = this.findSpawn();

    this.growPalms();
    this.placeBoulders(rng);
    this.scatterReefRocks(rng);
    this.seedPearls(rng);
    this.scatterCorals(rng);
    this.scatterShells(rng);
    this.scatterStarfish(rng);
    this.scatterSeagrass(rng);
    this.scatterGrass(rng);
    this.scatterFlowers(rng);
    this.scatterBushes(rng);
    this.buildPier();
    this.buildHut();
    this.buildWreck();
    this.buildRuin();
    this.buildBuoys();
    this.buildRowboat();
    this.buildLandmark();
    this.dirty = new Set(this.chunkKeys());
  }

  /**
   * The island's surface height at a column: a dune-ringed hill, a smaller offshore islet, then a
   * shallow seabed to the map edge. The islet gives the horizon a second silhouette and one more
   * palm cluster to find at low water.
   */
  islandHeight(x, z) {
    const cx = WORLD.x / 2 - 0.5;
    const cz = WORLD.z / 2 - 0.5;
    const dx = x - cx;
    const dz = z - cz;
    const d = Math.sqrt(dx * dx + dz * dz);
    const radius = 15.5 + fbm2(x * 0.07, z * 0.07, this.seed + 11) * 3.4;
    let height;
    if (d < radius) {
      const t = d / radius;
      const dome = 1 - t * t;
      const ridge = fbm2(x * 0.16, z * 0.16, this.seed + 3) * 1.7;
      height = Math.max(7, Math.round(8.4 + dome * dome * 10.6 + ridge));
    } else {
      const drop = Math.min(2.2, (d - radius) * 0.14);
      const bed = 6.2 + fbm2(x * 0.12, z * 0.12, this.seed + 7) * 1.8 - drop;
      height = Math.max(SEA_FLOOR, Math.round(bed));
    }

    // A second, smaller islet offshore: a low sandy crown with a rubble skirt, visible from the beach.
    const ix = x - 40;
    const iz = z - 38;
    const id = Math.sqrt(ix * ix + iz * iz);
    const isletRadius = 4.6 + fbm2(x * 0.3, z * 0.3, this.seed + 21) * 1.1;
    if (id < isletRadius) {
      const t = id / isletRadius;
      const islet = Math.round(11.4 + (1 - t * t) * 4.2 + fbm2(x * 0.35, z * 0.35, this.seed + 5) * 1.1);
      height = Math.max(height, islet);
    }
    return height;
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
    // Scattered around the island's upper slopes, none of them close to the spawn or in the
    // forward sightline the player faces on the first frame.
    const spots = [
      [33, 24, 6],
      [15, 24, 5],
      [32, 29, 4],
      [23, 15, 5],
      [26, 14, 4],
      [13, 22, 4],
      [14, 20, 4],
      [35, 22, 4],
      [30, 33, 5],
      [21, 34, 4],
      [36, 31, 4],
      [11, 28, 5],
      [25, 29, 3],
      [38, 20, 4],
      [19, 12, 4],
      [39, 35, 4],
      [42, 39, 3],
      [10, 31, 5],
      [12, 35, 4],
      [18, 29, 4],
      [20, 31, 5],
      [27, 33, 4],
      [31, 35, 5],
      [34, 27, 4],
      [37, 25, 5],
      [39, 24, 4],
      [28, 12, 5],
      [31, 13, 4],
      [33, 17, 5],
      [35, 18, 3],
      [37, 19, 4],
      [44, 28, 5],
      [43, 32, 4],
      [41, 42, 4],
      [37, 41, 3],
      [19, 37, 5],
      [17, 35, 4],
      [9, 25, 4],
      [8, 29, 5],
      [10, 33, 3],
      [28, 36, 4],
      [24, 35, 5],
      [22, 37, 3],
    ];
    for (const [x, z, trunkHeight] of spots) {
      const base = this.topSolidY(x, z);
      if (base < 13) continue;
      // Keep the spawn's view of the island, the sea and the lighthouse clear of fronds.
      if (Math.hypot(x + 0.5 - this.spawn.x, z + 0.5 - this.spawn.z) < 7) continue;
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
    // A rich reef ring: many clusters around the exposed seabed, some branched two or three blocks
    // high, so the drained ring reads as a coral garden rather than empty sand.
    for (let i = 0; i < 196; i++) {
      const angle = rng() * Math.PI * 2;
      const radius = 14.5 + rng() * 9.5;
      const x = Math.round(WORLD.x / 2 + Math.cos(angle) * radius);
      const z = Math.round(WORLD.z / 2 + Math.sin(angle) * radius);
      if (!this.inside(x, 0, z)) continue;
      const base = this.topSolidY(x, z);
      if (base > 8.8) continue;
      // A coral stands on the seabed rather than replacing its top block, so it reads as a
      // little branched growth instead of a coloured square inlaid in the sand.
      if (base + 1 >= WORLD.y || this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.CORAL;
      const height = 1 + Math.floor(rng() * 4);
      for (let h = 2; h <= height + 1 && base + h < WORLD.y; h++) {
        if (this.get(x, base + h, z) !== B.AIR) break;
        this.blocks[this.index(x, base + h, z)] = B.CORAL;
      }
      // Side branches make a cluster rather than a lone post.
      if (rng() > 0.42) {
        const sx = x + (rng() > 0.5 ? 1 : -1);
        if (this.inside(sx, base + 1, z) && this.get(sx, base + 1, z) === B.AIR) {
          this.blocks[this.index(sx, base + 1, z)] = B.CORAL;
        }
      }
    }
  }

  scatterSeagrass(rng) {
    // Tufts, most one or two blocks tall, spread generously over the whole reef floor. They are
    // non-solid, so walking over them is free and only the look changes.
    for (let i = 0; i < 920; i++) {
      const x = 3 + Math.floor(rng() * (WORLD.x - 6));
      const z = 3 + Math.floor(rng() * (WORLD.z - 6));
      const base = this.topSolidY(x, z);
      if (base > 8.4 || base < 3) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      const height = rng() > 0.72 ? 2 : 1;
      for (let h = 1; h <= height; h++) {
        if (base + h >= WORLD.y || this.get(x, base + h, z) !== B.AIR) break;
        this.blocks[this.index(x, base + h, z)] = B.SEAGRASS;
      }
    }
  }

  scatterShells(rng) {
    for (let i = 0; i < 250; i++) {
      const x = 3 + Math.floor(rng() * (WORLD.x - 6));
      const z = 3 + Math.floor(rng() * (WORLD.z - 6));
      const base = this.topSolidY(x, z);
      if (base > 9.5 || base < 4) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.SHELL;
      // A little scatter of shells beside the first, not just isolated specks.
      if (rng() > 0.5) {
        const sx = x + (rng() > 0.5 ? 1 : -1);
        if (this.inside(sx, base + 1, z) && this.get(sx, base + 1, z) === B.AIR) {
          this.blocks[this.index(sx, base + 1, z)] = B.SHELL;
        }
      }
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
    for (let i = 0; i < 46; i++) {
      const x = 6 + Math.floor(rng() * (WORLD.x - 12));
      const z = 6 + Math.floor(rng() * (WORLD.z - 12));
      const base = this.topSolidY(x, z);
      if (base < 15) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.STONE;
      if (rng() > 0.55 && base + 2 < WORLD.y) this.blocks[this.index(x, base + 2, z)] = B.STONE;
    }
  }

  /** A few dark basalt rocks on the exposed reef floor, for contrast among the sand and coral. */
  scatterReefRocks(rng) {
    for (let i = 0; i < 82; i++) {
      const x = 4 + Math.floor(rng() * (WORLD.x - 8));
      const z = 4 + Math.floor(rng() * (WORLD.z - 8));
      const base = this.topSolidY(x, z);
      if (base > 8.6 || base < 4) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      const stack = base + 1 + Math.floor(rng() * 3);
      for (let y = base + 1; y <= stack && y < WORLD.y; y++) {
        if (this.get(x, y, z) !== B.AIR) break;
        this.blocks[this.index(x, y, z)] = B.STONE;
      }
      // A broken shoulder makes the stack a formation rather than a lone post.
      if (rng() > 0.55 && this.inside(x + 1, base + 1, z) && this.get(x + 1, base + 1, z) === B.AIR) {
        this.blocks[this.index(x + 1, base + 1, z)] = B.STONE;
      }
    }
  }

  /** Orange starfish scattered over the wet sand and reef floor, one more fleck of colour at low tide. */
  scatterStarfish(rng) {
    for (let i = 0; i < 270; i++) {
      const x = 3 + Math.floor(rng() * (WORLD.x - 6));
      const z = 3 + Math.floor(rng() * (WORLD.z - 6));
      const base = this.topSolidY(x, z);
      if (base > 10 || base < 4) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.STARFISH;
    }
  }

  /** Grass tufts on the dry island: green flecks that break up the broad sand dome. */
  scatterGrass(rng) {
    for (let i = 0; i < 2000; i++) {
      const x = 3 + Math.floor(rng() * (WORLD.x - 6));
      const z = 3 + Math.floor(rng() * (WORLD.z - 6));
      const base = this.topSolidY(x, z);
      if (base < 10 || base > 20) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.GRASS;
      if (rng() > 0.4 && base + 2 < WORLD.y && this.get(x, base + 2, z) === B.AIR) {
        this.blocks[this.index(x, base + 2, z)] = B.GRASS;
      }
    }
  }

  /** Warm yellow flowers among the grass, so the island's crown is not just green and sand. */
  scatterFlowers(rng) {
    for (let i = 0; i < 420; i++) {
      const x = 3 + Math.floor(rng() * (WORLD.x - 6));
      const z = 3 + Math.floor(rng() * (WORLD.z - 6));
      const base = this.topSolidY(x, z);
      if (base < 12 || base > 20) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.FLOWER;
    }
  }

  /** Low leaf-bushes around the slopes: solid little clumps of green that give the island a canopy. */
  scatterBushes(rng) {
    for (let i = 0; i < 250; i++) {
      const x = 4 + Math.floor(rng() * (WORLD.x - 8));
      const z = 4 + Math.floor(rng() * (WORLD.z - 8));
      const base = this.topSolidY(x, z);
      if (base < 11 || base > 19) continue;
      if (Math.hypot(x + 0.5 - this.spawn.x, z + 0.5 - this.spawn.z) < 5) continue;
      if (this.get(x, base + 1, z) !== B.AIR) continue;
      this.blocks[this.index(x, base + 1, z)] = B.LEAF;
      if (rng() > 0.5 && this.inside(x + 1, base + 1, z) && this.get(x + 1, base + 1, z) === B.AIR) {
        this.blocks[this.index(x + 1, base + 1, z)] = B.LEAF;
      }
      if (rng() > 0.5 && this.inside(x, base + 2, z) && this.get(x, base + 2, z) === B.AIR) {
        this.blocks[this.index(x, base + 2, z)] = B.LEAF;
      }
    }
  }

  /** A plank pier on the south beach, high enough to stay dry when the sea floods back. */
  buildPier() {
    const x = 24;
    const deck = 13;
    for (let z = 37; z <= 45; z++) {
      const ground = this.topSolidY(x, z);
      for (let dx = -1; dx <= 1; dx++) {
        const i = this.index(x + dx, deck, z);
        if (this.inside(x + dx, deck, z) && this.blocks[i] === B.AIR) this.blocks[i] = B.WOOD;
      }
      // Piles go down to whatever seabed or sand the deck crosses.
      for (let y = ground + 1; y < deck; y++) {
        if (this.inside(x, y, z) && this.get(x, y, z) === B.AIR) {
          this.blocks[this.index(x, y, z)] = B.PALM_LOG;
        }
      }
      if (z % 2 === 0) {
        for (const dx of [-1, 1]) {
          if (this.inside(x + dx, deck + 1, z)) this.blocks[this.index(x + dx, deck + 1, z)] = B.WOOD;
        }
      }
    }
    // A small landing platform and a mooring post at the end.
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        if (this.inside(x + dx, deck, 45 + dz) && this.get(x + dx, deck, 45 + dz) === B.AIR) {
          this.blocks[this.index(x + dx, deck, 45 + dz)] = B.WOOD;
        }
      }
    }
    if (this.inside(x + 2, deck + 1, 45)) this.blocks[this.index(x + 2, deck + 1, 45)] = B.PALM_LOG;
    if (this.inside(x + 2, deck + 2, 45)) this.blocks[this.index(x + 2, deck + 2, 45)] = B.PALM_LOG;
  }

  /** Red-and-white marker buoys in the shallows, so the water has points of colour too. */
  buildBuoys() {
    for (const [x, z] of [[33, 43], [19, 40], [44, 33], [12, 39], [30, 45]]) {
      const base = this.topSolidY(x, z);
      if (base > 8) continue;
      for (let y = base + 1; y <= 11; y++) {
        if (this.inside(x, y, z) && this.get(x, y, z) === B.AIR) this.blocks[this.index(x, y, z)] = B.PALM_LOG;
      }
      if (this.inside(x, 12, z)) this.blocks[this.index(x, 12, z)] = B.TOWER_RED;
      if (this.inside(x, 13, z)) this.blocks[this.index(x, 13, z)] = B.TOWER_WHITE;
    }
  }

  /** A little rowboat tied beside the pier. */
  buildRowboat() {
    const x = 20;
    const z = 42;
    const y = 12;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        const edge = dx === -1 || dx === 1 || dz === -2 || dz === 2;
        if (!this.inside(x + dx, y, z + dz)) continue;
        this.blocks[this.index(x + dx, y, z + dz)] = edge ? B.WOOD : B.AIR;
        if (edge && this.inside(x + dx, y + 1, z + dz)) this.blocks[this.index(x + dx, y + 1, z + dz)] = B.WOOD;
      }
    }
    for (const dx of [-1, 1]) {
      if (this.inside(x + dx * 2, y + 1, z)) this.blocks[this.index(x + dx * 2, y + 1, z)] = B.PALM_LOG;
    }
  }

  /** A palm-roofed dock hut on the upper beach, with a door open toward the sea. */
  buildHut() {
    const x = 28;
    const z = 27;
    const base = this.topSolidY(x, z);
    if (base < 15 || base + 6 >= WORLD.y) return;
    const set = (sx, sy, sz, id) => {
      if (this.inside(sx, sy, sz)) this.blocks[this.index(sx, sy, sz)] = id;
    };
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) {
        set(x + dx, base, z + dz, B.WOOD);
        if (Math.abs(dx) === 2 || Math.abs(dz) === 2) {
          set(x + dx, base + 1, z + dz, B.WOOD);
          set(x + dx, base + 2, z + dz, B.WOOD);
        }
      }
    }
    // Doorway on the seaward (south) wall.
    set(x, base + 1, z + 2, B.AIR);
    set(x, base + 2, z + 2, B.AIR);
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) set(x + dx, base + 3, z + dz, B.PALM_LEAF);
    }
    set(x, base + 4, z, B.PALM_LEAF);
  }

  /** A broken timber wreck on the low reef, its mast still pointing at the sky. */
  buildWreck() {
    const z = 42;
    const x = 36;
    const base = this.topSolidY(x, z);
    if (base > 9) return;
    const set = (sx, sy, sz, id) => {
      if (this.inside(sx, sy, sz)) this.blocks[this.index(sx, sy, sz)] = id;
    };
    for (let i = 0; i < 9; i++) {
      const y = base + 1 + Math.max(0, 2 - Math.abs(i - 4));
      set(x - 4 + i, y, z, B.WOOD);
      set(x - 4 + i, y, z + 1, B.WOOD);
      if (i % 3 === 0) set(x - 4 + i, y + 1, z, B.PALM_LOG);
    }
    for (let y = base + 2; y <= base + 8; y++) set(x, y, z, B.PALM_LOG);
    for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      set(x + dx, base + 9, z + dz, B.PALM_LEAF);
    }
    this.wreck = { x, z, y: base + 8 };
  }

  /** A weathered stone arch on the islet: a second silhouette out on the water. */
  buildRuin() {
    const x = 40;
    const z = 38;
    const base = this.topSolidY(x, z);
    if (base < 12) return;
    const set = (sx, sy, sz, id) => {
      if (this.inside(sx, sy, sz)) this.blocks[this.index(sx, sy, sz)] = id;
    };
    for (const dx of [-2, 2]) {
      for (let y = base + 1; y <= base + 4; y++) set(x + dx, y, z, B.STONE);
      set(x + dx, base + 1, z + 1, B.STONE);
    }
    for (let dx = -2; dx <= 2; dx++) set(x + dx, base + 5, z, B.STONE);
    set(x, base + 3, z, B.SHELL);
    this.ruin = { x, z, top: base + 5 };
  }

  /**
   * The island's old striped lighthouse: a tall landmark on the high ground south of the spawn. It is
   * made of unbreakable tower blocks so the silhouette is always there, and its beacon is lit by the
   * renderer as a warm glow. The player's own ten-block lighthouse remains the goal.
   */
  buildLandmark() {
    const x = 16;
    const z = 33;
    const base = this.topSolidY(x, z);
    const height = Math.min(16, WORLD.y - base - 5);
    if (height < 12) return;
    const top = base + height;
    const set = (sx, sy, sz, id) => {
      if (this.inside(sx, sy, sz)) this.blocks[this.index(sx, sy, sz)] = id;
    };

    // A broad five-wide plinth, then a 3x3 shaft in two-block stripes.
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) set(x + dx, base + 1, z + dz, B.TOWER_WHITE);
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        set(x + dx, base + 2, z + dz, B.TOWER_WHITE);
        for (let y = base + 3; y <= top; y++) {
          const band = Math.floor((y - base) / 2) % 2;
          set(x + dx, y, z + dz, band === 0 ? B.TOWER_RED : B.TOWER_WHITE);
        }
      }
    }

    // A five-wide gallery, a glass lantern room and a red roof around the glowing beacon.
    for (let dx = -2; dx <= 2; dx++) {
      for (let dz = -2; dz <= 2; dz++) set(x + dx, top + 1, z + dz, B.TOWER_WHITE);
    }
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) set(x + dx, top + 2, z + dz, B.GLASS);
    }
    set(x, top + 2, z, B.BEACON);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) set(x + dx, top + 3, z + dz, B.TOWER_RED);
    }
    set(x, top + 3, z, B.AIR);
    this.landmark = { x, z, top, beaconY: top + 2 };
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
