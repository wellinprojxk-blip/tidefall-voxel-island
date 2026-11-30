// The HUD and the cards around the game. This file owns every DOM write; the game loop hands it a
// plain state object each frame and nothing here reaches back into the world.

import { BLOCKS, HOTBAR, GOAL } from './config.js';

const formatClock = (seconds) => {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

export class UI {
  constructor({ onStart, onAgain }) {
    const $ = (id) => document.getElementById(id);
    this.el = {
      hud: $('hud'),
      pearls: $('pearls'),
      score: $('score'),
      clock: $('clock'),
      tower: $('tower'),
      altitude: $('altitude'),
      nextLabel: $('next-label'),
      nextFill: $('next-fill'),
      nextIn: $('next-in'),
      beaconCount: $('beacon-count'),
      beaconPips: $('beacon-pips'),
      hearts: $('hearts'),
      tidePanel: document.querySelector('.tide'),
      tideState: $('tide-state'),
      tideArrow: $('tide-arrow'),
      tideSub: $('tide-sub'),
      tideFill: $('tide-fill'),
      tideLevel: $('tide-level'),
      tideTimer: $('tide-timer'),
      crosshair: $('crosshair'),
      prompt: $('prompt'),
      message: $('message'),
      messageMain: $('message-main'),
      messageSub: $('message-sub'),
      breath: $('breath'),
      breathFill: $('breath-fill'),
      hotbar: $('hotbar'),
      title: $('title-screen'),
      end: $('end-screen'),
      bestScore: $('best-score'),
      endKicker: $('end-kicker'),
      endHeadline: $('end-headline'),
      endBlurb: $('end-blurb'),
      endScore: $('end-score'),
      endTime: $('end-time'),
      endPearls: $('end-pearls'),
      tint: $('tint'),
      keysHint: $('keys-hint'),
    };
    this.slots = [];
    this.pips = [];
    this.messageTimer = 0;
    this.buildHotbar();
    this.buildPips();
    $('start-btn').addEventListener('click', onStart);
    $('again-btn').addEventListener('click', onAgain);
  }

  buildHotbar() {
    this.el.hotbar.innerHTML = '';
    HOTBAR.forEach((id, i) => {
      const slot = document.createElement('div');
      slot.className = 'slot';
      const hex = `#${BLOCKS[id].color.toString(16).padStart(6, '0')}`;
      slot.innerHTML = `<span class="num">${i + 1}</span>
        <span class="swatch" style="background:${hex}"></span>
        <span class="name">${BLOCKS[id].name}</span>
        <span class="count">0</span>`;
      this.el.hotbar.appendChild(slot);
      this.slots.push({ root: slot, count: slot.querySelector('.count') });
    });
  }

  buildPips() {
    this.el.beaconPips.innerHTML = '';
    for (let i = 0; i < GOAL.towerBlocks; i++) {
      const pip = document.createElement('i');
      pip.className = 'pip';
      this.el.beaconPips.appendChild(pip);
      this.pips.push(pip);
    }
  }

  showTitle(best) {
    this.el.title.classList.remove('hidden');
    this.el.end.classList.add('hidden');
    this.el.hud.classList.add('hidden');
    this.el.bestScore.textContent = String(best);
  }

  begin() {
    this.el.title.classList.add('hidden');
    this.el.end.classList.add('hidden');
    this.el.hud.classList.remove('hidden');
  }

  showEnd({ won, reason, score, time, pearls, best }) {
    this.el.message.classList.remove('show');
    this.el.end.classList.toggle('lost', !won);
    this.el.end.classList.toggle('won', won);
    this.el.endKicker.textContent = won ? 'TIDEFALL · LIGHTHOUSE' : 'TIDEFALL · GAME OVER';
    this.el.endHeadline.textContent = won ? 'THE LIGHTHOUSE IS LIT!' : reason || 'YOU DROWNED';
    this.el.endBlurb.textContent = won
      ? 'The light stands ten blocks above the highest tide. The sea can come back now — it cannot reach you.'
      : 'The tide took the last of your three hearts. The seabed is still full of pearls; go back out at low water.';
    this.el.endScore.textContent = String(score);
    this.el.endTime.textContent = formatClock(time);
    this.el.endPearls.textContent = `${pearls}/${GOAL.pearls}`;
    this.el.bestScore.textContent = String(best);
    this.el.end.classList.remove('hidden');
  }

  showMessage(main, sub = '', seconds = 3.4) {
    this.el.messageMain.textContent = main;
    this.el.messageSub.textContent = sub;
    this.el.message.classList.add('show');
    clearTimeout(this.messageTimer);
    this.messageTimer = setTimeout(() => this.el.message.classList.remove('show'), seconds * 1000);
  }

  hurt() {
    this.el.tint.classList.remove('hurt');
    void this.el.tint.offsetWidth;
    this.el.tint.classList.add('hurt');
    setTimeout(() => this.el.tint.classList.remove('hurt'), 500);
  }

  update(state) {
    const { tide, player } = state;
    this.el.pearls.textContent = `${state.pearls}/${GOAL.pearls}`;
    this.el.score.textContent = String(state.score);
    this.el.clock.textContent = formatClock(state.time);

    const tower = state.tower;
    const shown = Math.min(GOAL.towerBlocks, tower.length);
    this.el.tower.textContent = tower.ready ? 'READY!' : `${shown}/${GOAL.towerBlocks}`;
    this.el.tower.style.color = tower.ready ? 'var(--sand)' : 'var(--teal)';

    const above = player.pos.y - tide.level;
    this.el.altitude.textContent = `${above >= 0 ? '+' : ''}${above.toFixed(1)} m`;
    this.el.altitude.style.color = above >= 0 ? 'var(--teal)' : 'var(--coral)';

    const nextHigh = tide.phase === 'rising' || tide.phase === 'low';
    this.el.nextLabel.textContent = nextHigh ? 'NEXT HIGH TIDE' : 'NEXT LOW TIDE';
    const left = Math.max(0, Math.min(1, tide.secondsToChange / Math.max(1, tide.duration)));
    this.el.nextFill.style.width = `${Math.round(left * 100)}%`;
    this.el.nextIn.textContent = `${Math.ceil(tide.secondsToChange)}s`;

    this.el.beaconCount.textContent = `${shown}/${GOAL.towerBlocks}`;
    this.pips.forEach((pip, i) => pip.classList.toggle('on', i < shown));

    this.el.hearts.innerHTML = [0, 1, 2].map((i) => `<i class="${i < state.hearts ? '' : 'off'}">♥</i>`).join('');

    const label = tide.label();
    this.el.tideState.textContent = label.word;
    this.el.tideArrow.textContent = label.arrow;
    this.el.tideSub.textContent = label.gloss;
    this.el.tideFill.style.height = `${Math.round(tide.fill * 100)}%`;
    this.el.tideLevel.textContent = `${tide.level.toFixed(1)} m`;
    this.el.tideTimer.textContent = `${Math.ceil(tide.secondsToChange)}s`;
    this.el.tidePanel.classList.toggle('rising', tide.incoming);

    HOTBAR.forEach((id, i) => {
      this.slots[i].root.classList.toggle('active', i === state.selected);
      this.slots[i].count.textContent = String(state.inventory[id] ?? 0);
    });

    if (state.prompt) {
      this.el.prompt.textContent = state.prompt;
      this.el.prompt.classList.remove('hidden');
    } else {
      this.el.prompt.classList.add('hidden');
    }

    const breath = player.breath / player.maxBreath;
    if (player.headUnder && breath < 0.99) {
      this.el.breath.classList.remove('hidden');
      this.el.breathFill.style.width = `${Math.max(0, breath * 100)}%`;
    } else {
      this.el.breath.classList.add('hidden');
    }

    this.el.tint.classList.toggle('underwater', player.headUnder);
  }
}
