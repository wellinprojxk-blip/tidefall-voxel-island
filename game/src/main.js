// TIDEFALL's loop. This module wires the world, the tide, the player, the renderer and the HUD
// together, owns the run's score and hearts, and stages the screenshots behind ?shot=.

import { SEA, GOAL, SCORE, B, HOTBAR, START_INVENTORY, STORAGE_KEY, WORLD } from './config.js';
import { World } from './world.js';
import { Tide } from './tide.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Mining } from './mining.js';
import { WorldRenderer } from './render.js';
import { UI } from './ui.js';
import { GameAudio } from './audio.js';

const THREE = window.THREE;
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') ?? 7);
const shot = params.get('shot');

const canvas = document.getElementById('view');
const world = new World(seed);
const tide = new Tide();
const player = new Player(world);
const input = new Input(canvas);
const miner = new Mining();
const renderer = new WorldRenderer(canvas, world);
const audio = new GameAudio();

const DROP = {
  [B.SAND]: B.SAND,
  [B.WET_SAND]: B.SAND,
  [B.STONE]: B.STONE,
  [B.WOOD]: B.WOOD,
  [B.PALM_LOG]: B.WOOD,
  [B.LEAF]: B.LEAF,
  [B.PALM_LEAF]: B.LEAF,
  [B.CORAL]: B.CORAL,
  [B.GLASS]: B.GLASS,
};

const state = {
  mode: 'title',
  score: 0,
  pearls: 0,
  hearts: 3,
  time: 0,
  cycles: 0,
  inventory: { ...START_INVENTORY },
  selected: 0,
  tower: { top: 0, length: 0, ready: false },
  towerAt: null,
  best: 0,
  prompt: '',
  lastPhase: tide.phase,
};

try {
  state.best = Number(localStorage.getItem(STORAGE_KEY)) || 0;
} catch {
  state.best = 0;
}

const ui = new UI({ onStart: () => beginRun(true), onAgain: () => beginRun(true) });

function saveBest() {
  try {
    localStorage.setItem(STORAGE_KEY, String(state.best));
  } catch {
    /* storage may be unavailable; the run still counts */
  }
}

function newRun() {
  world.generate(seed);
  renderer.buildAll();
  player.reset(world);
  tide.setTime(SEA.rise + SEA.holdHigh + SEA.fall + 1);
  state.score = 0;
  state.pearls = 0;
  state.hearts = 3;
  state.time = 0;
  state.cycles = 0;
  state.inventory = { ...START_INVENTORY };
  state.selected = 0;
  state.tower = { top: 0, length: 0, ready: false };
  state.towerAt = null;
  state.prompt = '';
  state.lastPhase = tide.phase;
  renderer.beam.visible = false;
  renderer.setWater(tide.level);
}

function beginRun(withLock = true) {
  audio.unlock();
  newRun();
  ui.begin();
  state.mode = 'playing';
  input.enabled = true;
  input.reset();
  if (withLock) input.requestLock();
  ui.showMessage('LOW TIDE', 'The seabed is open — dig the pearls before the sea returns.', 4.2);
}

function endRun(won, reason) {
  state.mode = won ? 'won' : 'lost';
  input.enabled = false;
  input.releaseLock();
  if (state.score > state.best) {
    state.best = state.score;
    saveBest();
  }
  if (won) audio.win();
  else audio.lose();
  ui.showEnd({ won, reason, score: state.score, time: state.time, pearls: state.pearls, best: state.best });
}

function damage(reason, backToShore) {
  state.hearts -= 1;
  ui.hurt();
  audio.hurt();
  if (state.hearts <= 0) {
    endRun(false, reason);
    return;
  }
  ui.showMessage(reason, backToShore ? 'One heart lost — back to high ground.' : 'One heart lost.', 3);
  if (backToShore) player.respawn(world);
}

/** The lighthouse counts only blocks the player placed, ten high and clear of the highest sea. */
function refreshTower(x, z) {
  const tower = world.towerAt(x, z);
  const ready = tower.length >= GOAL.towerBlocks && tower.top >= GOAL.towerTop;
  if (state.towerAt && state.towerAt.x === x && state.towerAt.z === z) {
    if (tower.length === 0) {
      state.tower = { top: 0, length: 0, ready: false };
      state.towerAt = null;
      return;
    }
    state.tower = { top: tower.top, length: tower.length, ready };
    state.towerAt.top = tower.top;
    return;
  }
  if (tower.length > state.tower.length) {
    state.tower = { top: tower.top, length: tower.length, ready };
    state.towerAt = { x, z, top: tower.top };
  }
}

function distanceToTowerTop() {
  if (!state.towerAt) return Infinity;
  const dx = player.pos.x - (state.towerAt.x + 0.5);
  const dz = player.pos.z - (state.towerAt.z + 0.5);
  const dy = player.pos.y - state.tower.top;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function handleMine() {
  const result = miner.mine(world, tide);
  if (!result.ok) {
    if (result.reason === 'water') {
      audio.deny();
      ui.showMessage('UNDERWATER', 'That block is under the sea — wait for low tide.', 2.6);
    } else if (result.reason === 'hard') {
      audio.deny();
      ui.showMessage('CANNOT MINE', 'This seabed floor stays put.', 2);
    }
    return;
  }
  audio.mine();
  state.score += result.pearl ? SCORE.pearl : SCORE.mine;
  if (result.pearl) {
    state.pearls += 1;
    audio.pearl();
    if (state.pearls >= GOAL.pearls) {
      ui.showMessage('8 PEARLS!', 'Now raise a lighthouse ten blocks above the high-tide line and light it with E.', 5);
    } else {
      ui.showMessage('PEARL +100', `${state.pearls}/${GOAL.pearls} pearls — keep digging.`, 2.2);
    }
  }
  const drop = DROP[result.block];
  if (drop !== undefined) state.inventory[drop] = (state.inventory[drop] ?? 0) + 1;
  refreshTower(result.at.x, result.at.z);
  renderer.refreshDirty();
}

function handlePlace() {
  const blockId = HOTBAR[state.selected];
  const result = miner.place(world, player, state.inventory, blockId);
  if (!result.ok) {
    if (result.reason === 'empty') {
      audio.deny();
      ui.showMessage('OUT OF BLOCKS', 'Mine more of that block, or pick another slot with 1–6.', 2.4);
    }
    return;
  }
  audio.place();
  state.score += SCORE.place;
  renderer.refreshDirty();
  refreshTower(result.x, result.z);
}

function handleIgnite() {
  if (!state.tower.ready) {
    ui.showMessage('LIGHTHOUSE NOT READY', `Ten blocks of your own, above y=${GOAL.towerTop}.`, 2.6);
    return;
  }
  if (state.pearls < GOAL.pearls) {
    ui.showMessage(`PEARLS ${state.pearls}/${GOAL.pearls}`, 'Eight pearls before the beacon can burn.', 2.4);
    return;
  }
  if (distanceToTowerTop() > 7) {
    ui.showMessage('TOO FAR', 'Climb to the top of your lighthouse and press E there.', 2.6);
    return;
  }
  const { x, z, top } = state.towerAt;
  renderer.setBeam(x, top, z);
  state.mode = 'won';
  endRun(true);
}

function onTideTurn(previous, now) {
  if (now === 'rising' && previous !== 'rising') {
    audio.tide(true);
    ui.showMessage('HIGH TIDE', 'The sea is climbing — get above the high-tide line.', 4);
  } else if (now === 'falling' && previous !== 'falling') {
    audio.tide(false);
    ui.showMessage('LOW TIDE', 'The seabed is opening again — go and dig.', 4);
  } else if (now === 'low' && previous !== 'low') {
    state.cycles += 1;
    state.score += SCORE.cycle;
    ui.showMessage('FULL CYCLE', '+50 for riding out the whole tide.', 2.4);
  }
}

function updatePlaying(dt) {
  state.time += dt;
  tide.update(dt);
  if (tide.phase !== state.lastPhase) {
    onTideTurn(state.lastPhase, tide.phase);
    state.lastPhase = tide.phase;
  }

  player.update(dt, input, world, tide);

  const eye = { x: player.pos.x, y: player.pos.y + player.eyeHeight, z: player.pos.z };
  miner.update(world, eye, player.lookDirection(), GOAL.reach);
  renderer.setTarget(miner.target);

  const presses = input.takePressed();
  for (let i = 0; i < 6; i++) {
    if (presses.has(`Digit${i + 1}`)) state.selected = i;
  }
  if (presses.has('KeyM')) {
    const muted = audio.toggleMute();
    ui.showMessage(muted ? 'SOUND OFF' : 'SOUND ON', '', 1.4);
  }
  if (presses.has('KeyR')) {
    beginRun(true);
    return;
  }
  if (presses.has('KeyE')) handleIgnite();

  for (const click of input.takeClicks()) {
    if (click === 'mine') handleMine();
    else handlePlace();
    miner.update(world, eye, player.lookDirection(), GOAL.reach);
    renderer.setTarget(miner.target);
  }

  if (player.drowned) {
    damage('YOU DROWNED', true);
    player.drowned = false;
  }
  if (player.fell > 0) {
    damage('YOU FELL', false);
    player.fell = 0;
  }

  // The prompt explains the one interaction that is not a click.
  state.prompt = '';
  if (state.tower.ready) {
    if (state.pearls < GOAL.pearls) state.prompt = `PEARLS ${state.pearls}/${GOAL.pearls} — collect them all first`;
    else if (distanceToTowerTop() < 7) state.prompt = 'E — LIGHT THE LIGHTHOUSE';
    else state.prompt = 'LIGHTHOUSE READY — climb to the top';
  } else if (state.pearls >= GOAL.pearls) {
    state.prompt = `BUILD 10 BLOCKS ABOVE THE HIGH-TIDE LINE (y ≥ ${GOAL.towerTop})`;
  }

  player.applyCamera(renderer.camera);
  renderer.setWater(tide.level);
  renderer.setUnderwater(player.headUnder, tide.level - (player.pos.y + player.eyeHeight));
  renderer.refreshDirty();
}

function updateTitle(dt, elapsed) {
  const angle = elapsed * 0.045 + 0.7;
  renderer.camera.position.set(24 + Math.cos(angle) * 40, 23, 24 + Math.sin(angle) * 40);
  renderer.camera.lookAt(24, 16, 24);
  tide.setTime(SEA.rise + SEA.holdHigh + SEA.fall + 1);
  renderer.setWater(tide.level);
  renderer.setUnderwater(false);
  renderer.setTarget(null);
}

// ---------------------------------------------------------------- screenshots

function surfaceAt(x, z) {
  return world.topSolidY(x, z);
}

function putPlayer(x, z, lookX, lookZ, pitch, lift = 0) {
  const y = surfaceAt(x, z) + 1.01 + lift;
  player.pos = { x: x + 0.5, y, z: z + 0.5 };
  player.vel = { x: 0, y: 0, z: 0 };
  const dx = lookX - player.pos.x;
  const dz = lookZ - player.pos.z;
  player.yaw = Math.atan2(-dx, -dz);
  player.pitch = pitch;
  player.onGround = true;
  player.peakY = y;
}

function buildLighthouse(x, z) {
  const base = surfaceAt(x, z);
  for (let i = 1; i <= GOAL.towerBlocks; i++) {
    world.set(x, base + i, z, i % 4 === 0 ? B.STONE : B.WOOD, true);
  }
  // A little glass lantern room, and a 3x3 footing so the tower does not look dropped in.
  world.set(x, base + GOAL.towerBlocks + 1, z, B.GLASS, true);
  world.set(x + 1, base + GOAL.towerBlocks + 1, z, B.GLASS, true);
  world.set(x - 1, base + GOAL.towerBlocks + 1, z, B.GLASS, true);
  world.set(x, base + GOAL.towerBlocks + 1, z + 1, B.GLASS, true);
  world.set(x, base + GOAL.towerBlocks + 1, z - 1, B.GLASS, true);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dz = -1; dz <= 1; dz++) {
      if (world.get(x + dx, base + 1, z + dz) === B.AIR) world.set(x + dx, base + 1, z + dz, B.SAND, true);
    }
  }
  const top = base + GOAL.towerBlocks;
  state.tower = { top, length: GOAL.towerBlocks, ready: true };
  state.towerAt = { x, z, top };
  return top;
}

function stageShot(name) {
  input.enabled = false;
  if (name === 'title') {
    state.mode = 'title';
    ui.showTitle(state.best);
    tide.setTime(SEA.rise + SEA.holdHigh + SEA.fall + 1);
    renderer.setWater(tide.level);
    return;
  }

  newRun();
  ui.begin();
  state.mode = 'playing';

  if (name === 'low') {
    tide.setTime(SEA.rise + SEA.holdHigh + SEA.fall + 2);
    const cx = WORLD.x / 2;
    const cz = WORLD.z / 2;
    // Stand on the beach nine blocks inland from a pearl, so the exposed seabed, the pearl and the
    // low water line are all in one frame.
    const spot = world.pearlSpots.find((p) => {
      const len = Math.hypot(p.x - cx, p.z - cz);
      const px = Math.round(cx + ((p.x - cx) / len) * (len - 6.5));
      const pz = Math.round(cz + ((p.z - cz) / len) * (len - 6.5));
      return surfaceAt(px, pz) >= 8 && surfaceAt(px, pz) <= 13;
    }) ?? world.pearlSpots[0];
    const len = Math.hypot(spot.x - cx, spot.z - cz);
    const px = Math.round(cx + ((spot.x - cx) / len) * (len - 6.5));
    const pz = Math.round(cz + ((spot.z - cz) / len) * (len - 6.5));
    putPlayer(px, pz, spot.x, spot.z, -0.2);
    state.pearls = 3;
    state.score = 684;
    state.time = 71;
    state.hearts = 3;
    ui.showMessage('LOW TIDE', 'The seabed is exposed — mine the pearls now.', 14);
    // A few single coral heads and shells around the pearls, so the exposed seabed reads as a reef
    // worth exploring without filling the frame.
    for (const [ox, oz] of [[-3, 2], [3, 1], [5, -2], [-5, -3], [6, 3], [-4, 5], [2, -4]]) {
      const gx = spot.x + ox;
      const gz = spot.z + oz;
      const gy = surfaceAt(gx, gz);
      if (gy > 9 || world.get(gx, gy + 1, gz) !== B.AIR) continue;
      world.set(gx, gy + 1, gz, B.CORAL, false);
      if (gy + 2 < WORLD.y && world.get(gx, gy + 2, gz) === B.AIR) world.set(gx, gy + 2, gz, B.CORAL, false);
    }
    for (const [ox, oz] of [[-1, 2], [2, 2], [4, 1], [-3, -2], [5, 4], [0, 4], [-4, 3], [3, -1]]) {
      const gx = spot.x + ox;
      const gz = spot.z + oz;
      const gy = surfaceAt(gx, gz);
      if (world.get(gx, gy + 1, gz) === B.AIR) world.set(gx, gy + 1, gz, B.SHELL, false);
    }
    // Starfish and one more coral cluster in the foreground, so the low-tide ring is never bare.
    for (const [ox, oz] of [[-2, 5], [3, 4], [-4, 0], [1, -2], [5, 1], [-1, -4], [4, 5], [-3, 6], [2, 6], [6, 2]]) {
      const gx = spot.x + ox;
      const gz = spot.z + oz;
      const gy = surfaceAt(gx, gz);
      if (gy > 10 || world.get(gx, gy + 1, gz) !== B.AIR) continue;
      world.set(gx, gy + 1, gz, B.STARFISH, false);
    }
    // Seagrass tufts across the drained ring in front of the camera, so the cover frame reads as a
    // living reef rather than bare sand.
    for (const [ox, oz] of [[-4, -1], [-2, 3], [0, 1], [2, -3], [4, 2], [-3, 4], [5, 3], [1, 4], [-5, 0], [3, -4], [-1, -3], [6, 0]]) {
      const gx = spot.x + ox;
      const gz = spot.z + oz;
      const gy = surfaceAt(gx, gz);
      if (gy > 8 || world.get(gx, gy + 1, gz) !== B.AIR) continue;
      world.set(gx, gy + 1, gz, B.SEAGRASS, false);
      if (world.get(gx, gy + 2, gz) === B.AIR) world.set(gx, gy + 2, gz, B.SEAGRASS, false);
    }
    renderer.buildAll();
    renderer.setWater(tide.level);
    // Out over the low water looking back across the drained ring: the reef's coral, seagrass and
    // shells fill the foreground, the island and palms sit behind them, and the sea shows beyond.
    renderer.camera.position.set(56, 26, 54);
    renderer.camera.lookAt(28, 12, 23);
  } else if (name === 'high' || name === 'win') {
    tide.setTime(SEA.rise + 2);
    const top = buildLighthouse(23, 23);
    state.pearls = 8;
    state.score = name === 'win' ? 1832 : 1466;
    state.time = name === 'win' ? 68 : 54;
    ui.showMessage('HIGH TIDE', 'The sea is at its highest — the beacon stands clear above it.', 14);
    // From out on the high water, looking back at the drowned beach and the tower on the hill.
    player.pos = { x: 44 + 0.5, y: 12, z: 38 + 0.5 };
    player.vel = { x: 0, y: 0, z: 0 };
    renderer.buildAll();
    renderer.setWater(tide.level);
    renderer.camera.position.set(64, 36, 62);
    renderer.camera.lookAt(24, 13, 22);
    if (name === 'win') {
      state.mode = 'won';
      renderer.setBeam(23, top, 23);
      ui.showEnd({ won: true, score: state.score, time: state.time, pearls: 8, best: state.best });
      // Keep the lit lighthouse and its beam beside the end card, not behind it.
      renderer.camera.position.set(40, 28, 52);
      renderer.camera.lookAt(6, 18, 24);
    }
  }
}

// ---------------------------------------------------------------- boot

let shotFrames = 0;
renderer.setWater(tide.level);

if (shot) {
  stageShot(shot);
} else {
  ui.showTitle(state.best);
}

const clock = { last: performance.now() };
const started = performance.now();

function frame(now) {
  const dt = Math.min(0.05, (now - clock.last) / 1000);
  clock.last = now;
  const elapsed = (now - started) / 1000;

  const frozen = Boolean(shot);
  if (state.mode === 'title') {
    updateTitle(dt, elapsed);
    renderer.update(dt);
    renderer.render();
  } else {
    if (state.mode === 'playing' && !frozen) updatePlaying(dt);

    if (state.mode !== 'playing' || shot === 'win') {
      // The end cards keep the finished island behind them.
      if (shot !== 'win') player.applyCamera(renderer.camera);
      renderer.setWater(tide.level);
      renderer.setUnderwater(player.headUnder, 0);
      renderer.refreshDirty();
    }

    // R restarts from the end card too, where the playing loop is no longer running.
    if ((state.mode === 'won' || state.mode === 'lost') && input.takePressed().has('KeyR')) {
      beginRun(true);
    }

    renderer.update(dt);
    renderer.render();
    ui.update({ ...state, tide, player });
  }

  if (shot && shotFrames === 2) window.__shotReady = true;
  shotFrames += 1;
  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);

// Expose a tiny handle so the shot script can nudge the camera if a scene needs it.
window.TIDEFALL = { state, world, tide, renderer, player };
