// The player: a 1.8-block body that walks, jumps, swims and drowns. Collision is resolved one axis at
// a time against the block grid, which is enough for a world made of cubes.

import { WORLD } from './config.js';

const WALK = 5.0;
const SPRINT = 7.4;
const SWIM = 3.4;
const GRAVITY = 24;
const SWIM_GRAVITY = 7;
const JUMP = 8.6;
const RADIUS = 0.3;
const HEIGHT = 1.8;
const EYE = 1.62;
const BREATH_SECONDS = 5;

export class Player {
  constructor(world) {
    this.reset(world);
  }

  reset(world) {
    this.pos = world.spawn ? { ...world.spawn } : { x: WORLD.x / 2, y: 22, z: WORLD.z / 2 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = Math.PI;
    this.pitch = -0.22;
    this.onGround = false;
    this.headUnder = false;
    this.feetWet = false;
    this.breath = BREATH_SECONDS;
    this.maxBreath = BREATH_SECONDS;
    this.drowned = false;
    this.fell = 0;
    this.peakY = this.pos.y;
    this.walkPhase = 0;
  }

  get eyeHeight() {
    return EYE;
  }

  lookDirection() {
    const cp = Math.cos(this.pitch);
    return {
      x: -Math.sin(this.yaw) * cp,
      y: Math.sin(this.pitch),
      z: -Math.cos(this.yaw) * cp,
    };
  }

  applyCamera(camera) {
    camera.position.set(this.pos.x, this.pos.y + EYE, this.pos.z);
    camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  /** True when any block in the player's box is solid. */
  collides(world) {
    const minX = Math.floor(this.pos.x - RADIUS + 0.001);
    const maxX = Math.floor(this.pos.x + RADIUS - 0.001);
    const minY = Math.floor(this.pos.y + 0.001);
    const maxY = Math.floor(this.pos.y + HEIGHT - 0.001);
    const minZ = Math.floor(this.pos.z - RADIUS + 0.001);
    const maxZ = Math.floor(this.pos.z + RADIUS - 0.001);
    for (let y = minY; y <= maxY; y++) {
      for (let z = minZ; z <= maxZ; z++) {
        for (let x = minX; x <= maxX; x++) {
          if (world.isSolid(x, y, z)) return true;
        }
      }
    }
    return false;
  }

  move(world, axis, amount) {
    if (amount === 0) return;
    const before = this.pos[axis];
    this.pos[axis] += amount;
    if (this.collides(world)) {
      this.pos[axis] = before;
      if (axis === 'y') {
        if (amount < 0) this.onGround = true;
        this.vel.y = 0;
      } else {
        this.vel[axis] = 0;
      }
    }
  }

  update(dt, input, world, tide) {
    const mouse = input.takeMouse();
    this.yaw -= mouse.dx * 0.0022;
    this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch - mouse.dy * 0.0022));

    const forward = input.down('KeyW') - input.down('KeyS');
    const strafe = input.down('KeyD') - input.down('KeyA');
    const sprint = input.down('ShiftLeft') || input.down('ShiftRight');

    this.headUnder = tide.level > this.pos.y + EYE - 0.08;
    this.feetWet = tide.level > this.pos.y + 0.3;

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let wishX = -sin * forward + cos * strafe;
    let wishZ = -cos * forward - sin * strafe;
    const wishLength = Math.hypot(wishX, wishZ);
    if (wishLength > 1) {
      wishX /= wishLength;
      wishZ /= wishLength;
    }

    const speed = this.headUnder ? SWIM : sprint ? SPRINT : WALK;
    const accel = this.onGround ? 26 : this.headUnder ? 14 : 10;
    this.vel.x += (wishX * speed - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (wishZ * speed - this.vel.z) * Math.min(1, accel * dt);

    if (this.headUnder) {
      this.vel.y -= SWIM_GRAVITY * dt;
      this.vel.y *= 1 - Math.min(1, 3.2 * dt);
      if (input.down('Space')) this.vel.y = Math.min(3.6, this.vel.y + 16 * dt);
    } else {
      this.vel.y -= GRAVITY * dt;
      if (this.onGround && input.down('Space')) {
        this.vel.y = JUMP;
        this.onGround = false;
      }
      if (this.feetWet && !this.onGround && this.vel.y < -6) this.vel.y = -6;
    }

    this.onGround = false;
    this.move(world, 'y', this.vel.y * dt);
    this.move(world, 'x', this.vel.x * dt);
    this.move(world, 'z', this.vel.z * dt);

    const limitX = Math.max(1.2, Math.min(WORLD.x - 1.2, this.pos.x));
    const limitZ = Math.max(1.2, Math.min(WORLD.z - 1.2, this.pos.z));
    if (limitX !== this.pos.x) {
      this.pos.x = limitX;
      this.vel.x = 0;
    }
    if (limitZ !== this.pos.z) {
      this.pos.z = limitZ;
      this.vel.z = 0;
    }

    if (this.pos.y < -6) this.drowned = true;

    // Fall damage: a drop of more than eight blocks costs a heart on landing.
    if (this.onGround) {
      const drop = this.peakY - this.pos.y;
      if (drop > 8.5) this.fell = Math.floor(drop);
      this.peakY = this.pos.y;
    } else {
      this.peakY = Math.max(this.peakY, this.pos.y);
    }

    if (this.headUnder) {
      this.breath -= dt;
      if (this.breath <= 0) this.drowned = true;
    } else {
      this.breath = Math.min(this.maxBreath, this.breath + dt * 2.4);
    }

    if (this.onGround && (Math.abs(this.vel.x) > 0.4 || Math.abs(this.vel.z) > 0.4)) {
      this.walkPhase += dt * (sprint ? 14 : 10);
    }
  }

  /** A dry spot near the middle of the island, for a fresh start or after a wipe-out. */
  respawn(world) {
    this.pos = { x: world.spawn.x, y: world.spawn.y, z: world.spawn.z };
    this.vel = { x: 0, y: 0, z: 0 };
    this.breath = this.maxBreath;
    this.drowned = false;
    this.fell = 0;
    this.peakY = this.pos.y;
    this.onGround = false;
  }
}
