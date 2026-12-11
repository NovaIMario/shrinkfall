// The shrinking zone: each phase waits, then closes in to a smaller circle inside the current one.
import * as C from './config.js';

export class Zone {
  constructor(rng, size) {
    this.rng = rng;
    this.size = size;
    this.phase = 0;
    this.stage = 'wait'; // wait | shrink | final
    this.cur = { x: size / 2, y: size / 2, r: C.ZONE_START_R };
    this.from = { ...this.cur };
    this.next = this.pick(this.cur, C.ZONE[0].r);
    this.t = C.ZONE[0].wait;
  }

  /** A circle of radius r wholly inside circle c, kept on the island. */
  pick(c, r) {
    const room = Math.max(0, c.r - r);
    const m = Math.min(r + 150, this.size / 2);
    for (let i = 0; i < 40; i++) {
      const a = this.rng.angle(), d = Math.sqrt(this.rng.float()) * room * 0.92;
      const x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
      if (x >= m && y >= m && x <= this.size - m && y <= this.size - m) return { x, y, r };
    }
    return { x: c.x, y: c.y, r };
  }

  step(dt) {
    if (this.stage === 'final') return;
    this.t -= dt;
    const ph = C.ZONE[this.phase];
    if (this.stage === 'wait') {
      if (this.t <= 0) { this.stage = 'shrink'; this.t = ph.shrink; this.from = { ...this.cur }; }
      return;
    }
    const k = Math.min(1, Math.max(0, 1 - this.t / ph.shrink));
    this.cur = {
      x: this.from.x + (this.next.x - this.from.x) * k,
      y: this.from.y + (this.next.y - this.from.y) * k,
      r: this.from.r + (this.next.r - this.from.r) * k,
    };
    if (this.t > 0) return;
    this.cur = { ...this.next };
    this.phase++;
    if (this.phase < C.ZONE.length) {
      this.stage = 'wait';
      this.t = C.ZONE[this.phase].wait;
      this.next = this.pick(this.cur, C.ZONE[this.phase].r);
    } else {
      this.stage = 'final';
      this.t = Infinity;
    }
  }

  get dps() { return this.phase < C.ZONE.length ? C.ZONE[this.phase].dps : C.ZONE_FINAL_DPS; }
  outside(x, y) { return (x - this.cur.x) ** 2 + (y - this.cur.y) ** 2 > this.cur.r * this.cur.r; }
}
