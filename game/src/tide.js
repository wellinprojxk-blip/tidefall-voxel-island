// The twist: the sea itself is a clock. This module turns one 96-second loop into a water height, a
// named phase, and the seconds left before the sea changes direction.

import { SEA, CYCLE } from './config.js';

const easeInto = (p) => 0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, Math.min(1, p)));

export class Tide {
  constructor(time = SEA.rise + SEA.holdHigh + SEA.fall) {
    this.time = time % CYCLE;
    this.apply();
  }

  setTime(seconds) {
    this.time = ((seconds % CYCLE) + CYCLE) % CYCLE;
    this.apply();
    return this;
  }

  update(dt) {
    this.time = (this.time + dt) % CYCLE;
    this.apply();
  }

  apply() {
    const t = this.time;
    const riseEnd = SEA.rise;
    const highEnd = riseEnd + SEA.holdHigh;
    const fallEnd = highEnd + SEA.fall;
    if (t < riseEnd) {
      this.phase = 'rising';
      this.duration = SEA.rise;
      this.level = SEA.low + (SEA.high - SEA.low) * easeInto(t / SEA.rise);
      this.secondsToChange = SEA.rise - t;
    } else if (t < highEnd) {
      this.phase = 'high';
      this.duration = SEA.holdHigh;
      this.level = SEA.high;
      this.secondsToChange = highEnd - t;
    } else if (t < fallEnd) {
      this.phase = 'falling';
      this.duration = SEA.fall;
      this.level = SEA.high - (SEA.high - SEA.low) * easeInto((t - highEnd) / SEA.fall);
      this.secondsToChange = fallEnd - t;
    } else {
      this.phase = 'low';
      this.duration = SEA.holdLow;
      this.level = SEA.low;
      this.secondsToChange = CYCLE - t;
    }
    this.nextPhase = this.phase === 'rising' ? 'high' : this.phase === 'high' ? 'falling' : this.phase === 'falling' ? 'low' : 'rising';
    this.fill = (this.level - SEA.low) / (SEA.high - SEA.low);
    this.incoming = this.phase === 'rising';
    this.outgoing = this.phase === 'falling';
    this.low = this.level <= SEA.low + 0.4;
    this.high = this.level >= SEA.high - 0.4;
  }

  /** The HUD's two words and their English gloss. */
  label() {
    if (this.phase === 'rising') return { word: 'HIGH TIDE', gloss: 'THE SEA IS COMING IN', arrow: '↑' };
    if (this.phase === 'falling') return { word: 'LOW TIDE', gloss: 'THE SEA IS GOING OUT', arrow: '↓' };
    if (this.phase === 'high') return { word: 'HIGH TIDE', gloss: 'THE SEA AT ITS HIGHEST', arrow: '●' };
    return { word: 'LOW TIDE', gloss: 'THE SEABED IS OPEN', arrow: '●' };
  }

  /** Whether a block at this height is under the sea and cannot be worked from the air. */
  covers(y) {
    return y + 0.08 < this.level;
  }
}
