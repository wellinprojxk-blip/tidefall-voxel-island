// Looking at a block: a voxel raycast, then the two verbs of the genre. Mining a block under the sea
// is refused — that rule is the twist, and it is what makes low tide the only time to dig.

import { B, BLOCKS } from './config.js';

const AIR = B.AIR;

/** Walk the grid from `origin` along `dir`; the first solid block within `maxDist`, its face, or null. */
export function raycast(world, origin, dir, maxDist = 6) {
  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dir.x > 0 ? 1 : dir.x < 0 ? -1 : 0;
  const stepY = dir.y > 0 ? 1 : dir.y < 0 ? -1 : 0;
  const stepZ = dir.z > 0 ? 1 : dir.z < 0 ? -1 : 0;

  const deltaX = stepX === 0 ? Infinity : Math.abs(1 / dir.x);
  const deltaY = stepY === 0 ? Infinity : Math.abs(1 / dir.y);
  const deltaZ = stepZ === 0 ? Infinity : Math.abs(1 / dir.z);

  let maxX = stepX > 0 ? (x + 1 - origin.x) * deltaX : stepX < 0 ? (origin.x - x) * deltaX : Infinity;
  let maxY = stepY > 0 ? (y + 1 - origin.y) * deltaY : stepY < 0 ? (origin.y - y) * deltaY : Infinity;
  let maxZ = stepZ > 0 ? (z + 1 - origin.z) * deltaZ : stepZ < 0 ? (origin.z - z) * deltaZ : Infinity;

  let normal = { x: 0, y: 0, z: 0 };
  let distance = 0;
  let first = true;

  for (let steps = 0; steps < 256 && distance <= maxDist; steps++) {
    const id = world.get(x, y, z);
    if (id !== AIR && BLOCKS[id].solid) {
      return { x, y, z, id, normal, distance, inside: first };
    }
    if (maxX <= maxY && maxX <= maxZ) {
      x += stepX;
      distance = maxX;
      maxX += deltaX;
      normal = { x: -stepX, y: 0, z: 0 };
    } else if (maxY <= maxZ) {
      y += stepY;
      distance = maxY;
      maxY += deltaY;
      normal = { x: 0, y: -stepY, z: 0 };
    } else {
      z += stepZ;
      distance = maxZ;
      maxZ += deltaZ;
      normal = { x: 0, y: 0, z: -stepZ };
    }
    first = false;
  }
  return null;
}

export class Mining {
  constructor() {
    this.target = null;
    this.signature = '';
  }

  update(world, origin, direction, maxDist = 6) {
    const hit = raycast(world, origin, direction, maxDist);
    this.target = hit;
    this.signature = hit ? `${hit.x},${hit.y},${hit.z}` : '';
    return hit;
  }

  /** Mine the targeted block. Refuses blocks under the waterline, which is the tide rule. */
  mine(world, tide) {
    const target = this.target;
    if (!target) return { ok: false, reason: 'none' };
    if (!BLOCKS[target.id].breakable) return { ok: false, reason: 'hard', block: target.id };
    if (tide.covers(target.y)) return { ok: false, reason: 'water', block: target.id };
    const block = target.id;
    world.set(target.x, target.y, target.z, AIR, false);
    return { ok: true, block, pearl: block === B.PEARL, shell: block === B.SHELL, at: target };
  }

  /** Build against the targeted face. Refuses occupied cells, empty slots and building into yourself. */
  place(world, player, inventory, blockId) {
    const target = this.target;
    if (!target) return { ok: false, reason: 'none' };
    if (inventory[blockId] <= 0) return { ok: false, reason: 'empty' };
    const x = target.x + target.normal.x;
    const y = target.y + target.normal.y;
    const z = target.z + target.normal.z;
    if (!world.inside(x, y, z)) return { ok: false, reason: 'out' };
    if (world.get(x, y, z) !== AIR) return { ok: false, reason: 'occupied' };
    if (
      x + 1 > player.pos.x - 0.3 &&
      x < player.pos.x + 0.3 &&
      y + 1 > player.pos.y &&
      y < player.pos.y + 1.8 &&
      z + 1 > player.pos.z - 0.3 &&
      z < player.pos.z + 0.3
    ) {
      return { ok: false, reason: 'self' };
    }
    world.set(x, y, z, blockId, true);
    inventory[blockId] -= 1;
    return { ok: true, x, y, z, block: blockId };
  }
}
