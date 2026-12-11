// One match: players (you and the bots), bullets, loot, the zone. No DOM here, so a whole
// bots-only match runs in Node for the tests.
import { RNG } from './rng.js';
import { generateMap, makeLoot, rollSpec } from './map.js';
import { Grid, pushOut, circleHits, segObstacle, segCircle } from './physics.js';
import { Zone } from './zone.js';
import { newBrain, botThink } from './bot.js';
import * as C from './config.js';

const IDLE = Object.freeze({ mx: 0, my: 0, aim: null, fire: false });
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Game {
  constructor({ seed = 1, bots = 39, difficulty = 'normal', name = 'You', human = true } = {}) {
    this.seed = seed >>> 0;
    this.rng = new RNG((Math.imul(this.seed, 2654435761) ^ 0x5bd1e995) >>> 0);
    this.map = generateMap(this.seed);
    this.size = this.map.size;
    this.grid = new Grid(this.size, 128);
    for (const o of this.map.obstacles) this.grid.insert(o);
    this.loot = this.map.loot;
    this.ids = { next: this.map.nextId };
    this.zone = new Zone(this.rng, this.size);
    this.difficulty = C.DIFFICULTY[difficulty] ? difficulty : 'normal';
    this.players = [];
    this.bullets = [];
    this.events = [];
    this.feed = [];
    this.time = 0;
    this.over = false;
    this.winner = null;
    this.human = null;
    this._q = [];
    this.total = bots + (human ? 1 : 0);
    const spots = this.spawnPoints(this.total);
    const names = this.rng.shuffle([...C.BOT_NAMES]);
    for (let i = 0; i < this.total; i++) {
      const isBot = !(human && i === 0);
      const hue = Math.round((i * 137.508) % 360);
      const nm = isBot ? names[i % names.length] + (i >= names.length ? ` ${Math.floor(i / names.length) + 1}` : '') : name;
      const p = this.makePlayer(i + 1, nm, spots[i], isBot, isBot ? `hsl(${hue} 40% 52%)` : C.HUMAN_COLOR);
      this.players.push(p);
      if (!isBot) this.human = p;
    }
    this.byId = new Map(this.players.map((p) => [p.id, p]));
  }

  makePlayer(id, name, at, isBot, color) {
    return {
      id, name, isBot, color, x: at.x, y: at.y, r: C.PLAYER_R, vx: 0, vy: 0, angle: this.rng.angle(),
      hp: 100, alive: true, vest: 0, helmet: 0, scope: 1,
      slots: [{ type: 'fists' }, null, null], active: 0,
      ammo: { '9mm': 0, '12g': 0, '556': 0, '762': 0 }, items: { bandage: 0, medkit: 0 },
      action: null, cd: 0, kills: 0, damage: 0, hitFlash: 0, lastHitBy: null, lastHitT: -99, lastShotT: -99,
      inBush: false, placement: 0, killedBy: null, diedAt: 0,
      brain: isBot ? newBrain(this.rng, this.difficulty) : null,
    };
  }

  spawnPoints(n) {
    const pts = [];
    let minD = 480;
    for (let tries = 0; pts.length < n && tries < 40000; tries++) {
      if (tries % 3000 === 2999) minD *= 0.8;
      const x = this.rng.range(150, this.size - 150), y = this.rng.range(150, this.size - 150);
      if (this.blocked(x, y, C.PLAYER_R + 10) || this.inPond(x, y) || this.inBuilding(x, y)) continue;
      if (pts.some((q) => (q.x - x) ** 2 + (q.y - y) ** 2 < minD * minD)) continue;
      pts.push({ x, y });
    }
    while (pts.length < n) pts.push({ x: this.size / 2 + pts.length, y: this.size / 2 });
    return pts;
  }

  // ---------------------------------------------------------------- world queries
  blocked(x, y, r) {
    if (x < r || y < r || x > this.size - r || y > this.size - r) return true;
    for (const o of this.grid.query(x - r, y - r, x + r, y + r, this._q)) if (o.solid && circleHits(o, x, y, r)) return true;
    return false;
  }
  /** Nothing solid between two points. */
  clearLine(x0, y0, x1, y1) {
    const list = this.grid.query(Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), this._q);
    for (const o of list) if (o.blocks && segObstacle(x0, y0, x1, y1, o) >= 0) return false;
    return true;
  }
  inPond(x, y) { return this.map.ponds.some((p) => (p.x - x) ** 2 + (p.y - y) ** 2 < p.r * p.r); }
  inBuilding(x, y) { return this.map.buildings.find((b) => x > b.x && y > b.y && x < b.x + b.w && y < b.y + b.h) || null; }
  /** Hidden in a bush: unseen past a short distance unless they've just fired. */
  hiddenFrom(o, dist) { return o.inBush && dist > 150 && this.time - o.lastShotT > 1.2; }
  alive() { return this.players.filter((p) => p.alive); }
  aliveCount() { let n = 0; for (const p of this.players) if (p.alive) n++; return n; }
  weapon(p) { return C.WEAPONS[p.slots[p.active].type]; }
  emit(e) { this.events.push(e); if (this.events.length > 400) this.events.splice(0, this.events.length - 400); }
  drain() { const e = this.events; this.events = []; return e; }

  // ---------------------------------------------------------------- the step
  step(dt, humanInput = IDLE) {
    this.time += dt;
    if (this.over) { this.stepBullets(dt); return; }
    this.zone.step(dt);
    for (const p of this.players) {
      if (!p.alive) continue;
      p.inBush = this.map.bushes.some((b) => (b.x - p.x) ** 2 + (b.y - p.y) ** 2 < (b.r - 8) ** 2);
      const inp = p.isBot ? botThink(this, p, dt) : humanInput || IDLE;
      this.control(p, inp, dt);
    }
    this.separate();
    this.stepBullets(dt);
    const dps = this.zone.dps;
    for (const p of this.players) if (p.alive && this.zone.outside(p.x, p.y)) this.damage(p, dps * dt, null, 'zone');
  }

  control(p, inp, dt) {
    p.cd -= dt;
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    if (inp.slot != null && inp.slot !== p.active && p.slots[inp.slot]) this.switchTo(p, inp.slot);
    if (inp.cycle) {
      for (let k = 1; k <= 2; k++) {
        const s = (p.active + k * Math.sign(inp.cycle) + 3) % 3;
        if (p.slots[s]) { this.switchTo(p, s); break; }
      }
    }
    if (p.action) {
      p.action.t -= dt;
      if (p.action.t <= 0) this.finishAction(p);
    }
    if (inp.reload) this.startReload(p);
    if (inp.heal) this.startHeal(p, inp.heal);

    let mx = inp.mx || 0, my = inp.my || 0;
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    const speed = C.BASE_SPEED * (this.weapon(p).move || 1) * (p.action?.kind === 'heal' ? 0.5 : 1) * (this.inPond(p.x, p.y) ? 0.6 : 1);
    p.vx = mx * speed;
    p.vy = my * speed;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    this.collide(p);
    if (inp.aim != null && Number.isFinite(inp.aim)) p.angle = inp.aim;
    if (inp.fire) this.fire(p);
    this.autoPickup(p);
    if (inp.interact) this.interact(p);
  }

  collide(p) {
    for (let k = 0; k < 2; k++) {
      const list = this.grid.query(p.x - p.r, p.y - p.r, p.x + p.r, p.y + p.r, this._q);
      let moved = false;
      for (const o of list) if (o.solid && pushOut(p, o)) moved = true;
      if (!moved) break;
    }
    p.x = Math.max(p.r, Math.min(this.size - p.r, p.x));
    p.y = Math.max(p.r, Math.min(this.size - p.r, p.y));
  }

  /** Players gently push each other apart. */
  separate() {
    const ps = this.players;
    for (let i = 0; i < ps.length; i++) {
      const a = ps[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < ps.length; j++) {
        const b = ps[j];
        if (!b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y, min = a.r + b.r, d2 = dx * dx + dy * dy;
        if (d2 >= min * min || d2 < 1e-6) continue;
        const d = Math.sqrt(d2), push = (min - d) / 2;
        a.x -= (dx / d) * push; a.y -= (dy / d) * push;
        b.x += (dx / d) * push; b.y += (dy / d) * push;
      }
    }
  }

  // ---------------------------------------------------------------- weapons
  switchTo(p, slot) {
    p.active = slot;
    p.action = null;
    p.cd = Math.max(p.cd, 0.25);
    this.emit({ type: 'switch', id: p.id, x: p.x, y: p.y });
  }

  startReload(p) {
    const s = p.slots[p.active], w = C.WEAPONS[s.type];
    if (w.melee || p.action || s.mag >= w.mag || p.ammo[w.ammo] <= 0) return false;
    p.action = { kind: 'reload', t: w.reload, total: w.reload };
    this.emit({ type: 'reload', id: p.id, x: p.x, y: p.y });
    return true;
  }

  startHeal(p, item) {
    const h = C.HEALS[item];
    if (!h || p.items[item] <= 0 || p.hp >= h.cap || p.action?.kind === 'heal') return false;
    p.action = { kind: 'heal', item, t: h.time, total: h.time };
    return true;
  }

  finishAction(p) {
    const a = p.action;
    p.action = null;
    if (a.kind === 'reload') {
      const s = p.slots[p.active], w = C.WEAPONS[s.type];
      if (w.melee) return;
      const take = Math.min(w.mag - s.mag, p.ammo[w.ammo]);
      s.mag += take;
      p.ammo[w.ammo] -= take;
    } else if (a.kind === 'heal') {
      const h = C.HEALS[a.item];
      if (p.items[a.item] <= 0) return;
      p.items[a.item]--;
      p.hp = Math.max(p.hp, Math.min(h.cap, p.hp + h.heal));
      this.emit({ type: 'heal', id: p.id, x: p.x, y: p.y });
    }
  }

  fire(p) {
    if (p.cd > 0) return;
    const s = p.slots[p.active], w = C.WEAPONS[s.type];
    if (p.action?.kind === 'heal') p.action = null; // firing stops healing
    if (w.melee) { p.cd = w.cooldown; this.melee(p, w); return; }
    if (p.action?.kind === 'reload') return;
    if (s.mag <= 0) {
      if (!this.startReload(p)) { p.cd = 0.35; this.emit({ type: 'empty', id: p.id, x: p.x, y: p.y }); }
      return;
    }
    s.mag--;
    p.cd = w.cooldown;
    p.lastShotT = this.time;
    const spread = w.spread * (p.vx || p.vy ? 1.5 : 1);
    for (let k = 0; k < w.pellets; k++) {
      const off = w.pellets > 1 ? ((k + 0.5) / w.pellets - 0.5) * 2 * spread + this.rng.range(-0.04, 0.04) : this.rng.range(-spread, spread);
      const a = p.angle + off;
      const sp = w.speed * (w.pellets > 1 ? this.rng.range(0.9, 1.05) : 1);
      this.bullets.push({ x: p.x, y: p.y, px: p.x, py: p.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, dmg: w.dmg, left: w.range, owner: p.id, weapon: s.type, dead: false });
    }
    this.emit({ type: 'shot', id: p.id, weapon: s.type, x: p.x, y: p.y, angle: p.angle });
    if (s.mag === 0) { p.cd = Math.max(p.cd, 0.2); this.startReload(p); }
  }

  melee(p, w) {
    const hx = p.x + Math.cos(p.angle) * 34, hy = p.y + Math.sin(p.angle) * 34;
    let hit = false;
    for (const o of this.players) {
      if (!o.alive || o === p) continue;
      const dx = o.x - p.x, dy = o.y - p.y, d = Math.hypot(dx, dy);
      if (d > w.range + o.r || Math.abs(wrap(Math.atan2(dy, dx) - p.angle)) > w.arc / 2) continue;
      this.damage(o, w.dmg, p, 'fists');
      hit = true;
      break;
    }
    if (!hit) {
      for (const o of this.grid.query(hx - 30, hy - 30, hx + 30, hy + 30, [])) {
        if (o.hp != null && circleHits(o, hx, hy, 30)) { this.hitObstacle(o, w.dmg, p); hit = true; break; }
      }
    }
    this.emit({ type: 'punch', id: p.id, x: hx, y: hy, hit });
  }

  stepBullets(dt) {
    // Bullets that hit something last step stay one step, so their final tracer is drawn.
    this.bullets = this.bullets.filter((b) => !b.dead);
    for (const b of this.bullets) {
      const sp = Math.hypot(b.vx, b.vy), stepLen = Math.min(sp * dt, b.left);
      const x1 = b.x + (b.vx / sp) * stepLen, y1 = b.y + (b.vy / sp) * stepLen;
      let best = 1, hitO = null, hitP = null;
      for (const o of this.grid.query(Math.min(b.x, x1), Math.min(b.y, y1), Math.max(b.x, x1), Math.max(b.y, y1), this._q)) {
        if (!o.blocks) continue;
        const t = segObstacle(b.x, b.y, x1, y1, o);
        if (t >= 0 && t < best) { best = t; hitO = o; }
      }
      for (const p of this.players) {
        if (!p.alive || p.id === b.owner) continue;
        const t = segCircle(b.x, b.y, x1, y1, p.x, p.y, p.r);
        if (t >= 0 && t < best) { best = t; hitP = p; hitO = null; }
      }
      b.px = b.x; b.py = b.y;
      b.x += (x1 - b.x) * best;
      b.y += (y1 - b.y) * best;
      b.left -= stepLen * best;
      const owner = this.byId.get(b.owner);
      if (hitP) { this.damage(hitP, b.dmg, owner, b.weapon); b.dead = true; }
      else if (hitO) {
        if (hitO.hp != null) this.hitObstacle(hitO, b.dmg, owner);
        this.emit({ type: 'impact', x: b.x, y: b.y, kind: hitO.kind });
        b.dead = true;
      }
      if (b.left <= 0.5) b.dead = true;
    }
  }

  hitObstacle(o, dmg, by) {
    if (o.dead) return;
    o.hp -= dmg;
    o.hitT = this.time;
    if (o.hp > 0) return;
    o.dead = true;
    if (o.kind === 'crate') {
      const n = this.rng.chance(0.4) ? 2 : 1;
      for (let i = 0; i < n; i++) this.loot.push(...makeLoot(rollSpec(this.rng, true), o.x + 25 + this.rng.range(-14, 14), o.y + 25 + this.rng.range(-14, 14), this.rng, this.ids));
      this.emit({ type: 'break', x: o.x + 25, y: o.y + 25 });
    } else if (o.kind === 'barrel') this.explode(o.x, o.y, by);
  }

  explode(x, y, by) {
    const R = 150;
    this.emit({ type: 'explode', x, y, r: R });
    for (const p of this.players) {
      if (!p.alive) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < R + p.r) this.damage(p, 75 * Math.max(0.15, 1 - d / (R + p.r)), by, 'explosion');
    }
    for (const o of this.grid.query(x - R, y - R, x + R, y + R, [])) {
      if (o.hp == null) continue;
      const ox = o.shape === 'circle' ? o.x : o.x + o.w / 2, oy = o.shape === 'circle' ? o.y : o.y + o.h / 2;
      const d = Math.hypot(ox - x, oy - y);
      if (d < R) this.hitObstacle(o, 90 * (1 - d / R), by);
    }
  }

  damage(t, amount, by, cause) {
    if (!t.alive || amount <= 0) return;
    if (cause !== 'zone') amount *= 1 - C.VEST[t.vest] - C.HELMET[t.helmet];
    t.hp -= amount;
    if (cause !== 'zone') {
      t.hitFlash = 0.12;
      if (by && by !== t) { t.lastHitBy = by.id; t.lastHitT = this.time; by.damage += amount; }
      this.emit({ type: 'hit', id: t.id, by: by?.id ?? null, x: t.x, y: t.y, amount });
    }
    if (t.hp <= 0) this.kill(t, by === t ? null : by, cause);
  }

  kill(t, by, cause) {
    t.alive = false;
    t.hp = 0;
    t.action = null;
    t.diedAt = this.time;
    t.placement = this.aliveCount() + 1;
    t.killedBy = by?.id ?? null;
    if (by) by.kills++;
    this.dropAll(t);
    const how = cause === 'zone' ? 'the zone' : cause === 'explosion' ? 'an explosion' : C.WEAPONS[cause]?.name || cause;
    this.feed.push({ t: this.time, killer: by?.name ?? null, killerId: by?.id ?? null, victim: t.name, victimId: t.id, how });
    this.emit({ type: 'kill', id: t.id, by: by?.id ?? null, x: t.x, y: t.y });
    if (this.aliveCount() <= 1) {
      this.over = true;
      this.winner = this.players.find((p) => p.alive) || t;
      if (this.winner.alive) this.winner.placement = 1;
      this.emit({ type: 'end', winner: this.winner.id });
    }
  }

  dropAll(t) {
    const out = [];
    for (const s of t.slots.slice(1)) if (s) out.push({ kind: 'gun', type: s.type, mag: s.mag });
    for (const [type, amount] of Object.entries(t.ammo)) if (amount > 0) out.push({ kind: 'ammo', type, amount });
    for (const [type, amount] of Object.entries(t.items)) if (amount > 0) out.push({ kind: 'heal', type, amount });
    if (t.vest) out.push({ kind: 'vest', level: t.vest });
    if (t.helmet) out.push({ kind: 'helmet', level: t.helmet });
    if (t.scope > 1) out.push({ kind: 'scope', level: t.scope });
    out.forEach((it, i) => {
      const a = (i / out.length) * Math.PI * 2 + this.rng.range(0, 0.5), d = out.length > 1 ? this.rng.range(22, 44) : 0;
      this.loot.push({ ...it, id: this.ids.next++, x: t.x + Math.cos(a) * d, y: t.y + Math.sin(a) * d });
    });
  }

  // ---------------------------------------------------------------- loot
  /** Pick up what needs no button: ammo, heals, better armour and scopes, and a gun if a slot is free. */
  autoPickup(p) {
    let took = false;
    for (let i = this.loot.length - 1; i >= 0; i--) {
      const it = this.loot[i];
      if ((it.x - p.x) ** 2 + (it.y - p.y) ** 2 > (p.r + 16) ** 2) continue;
      let gone = false;
      if (it.kind === 'ammo') {
        const take = Math.min(it.amount, C.AMMO[it.type].max - p.ammo[it.type]);
        if (take > 0) { p.ammo[it.type] += take; it.amount -= take; gone = it.amount <= 0; took = true; }
      } else if (it.kind === 'heal') {
        const take = Math.min(it.amount, C.HEALS[it.type].max - p.items[it.type]);
        if (take > 0) { p.items[it.type] += take; it.amount -= take; gone = it.amount <= 0; took = true; }
      } else if (it.kind === 'vest' || it.kind === 'helmet') {
        if (it.level > p[it.kind]) {
          const old = p[it.kind];
          p[it.kind] = it.level;
          if (old) { it.level = old; } else gone = true;
          took = true;
        }
      } else if (it.kind === 'scope') {
        if (it.level > p.scope) { p.scope = it.level; gone = true; took = true; }
      } else if (it.kind === 'gun') {
        const free = p.slots[1] ? (p.slots[2] ? -1 : 2) : 1;
        if (free > 0 && !p.slots.some((s) => s?.type === it.type)) {
          p.slots[free] = { type: it.type, mag: it.mag };
          if (p.active === 0) this.switchTo(p, free);
          gone = true;
          took = true;
        }
      }
      if (gone) this.loot.splice(i, 1);
      if (took) this.emit({ type: 'pickup', id: p.id, x: p.x, y: p.y });
    }
  }

  /** The gun on the ground close enough to swap for, if any. */
  nearestGun(p, reach = 44) {
    let best = null, bd = (p.r + reach) ** 2;
    for (const it of this.loot) {
      if (it.kind !== 'gun') continue;
      const d = (it.x - p.x) ** 2 + (it.y - p.y) ** 2;
      if (d < bd) { bd = d; best = it; }
    }
    return best;
  }

  /** Swap the gun in hand (or a free slot) for the nearest gun on the ground. */
  interact(p) {
    const it = this.nearestGun(p);
    if (!it) return false;
    const slot = p.active > 0 ? p.active : p.slots[1] ? (p.slots[2] ? 1 : 2) : 1;
    const old = p.slots[slot];
    p.slots[slot] = { type: it.type, mag: it.mag };
    this.loot.splice(this.loot.indexOf(it), 1);
    if (old) this.loot.push({ id: this.ids.next++, kind: 'gun', type: old.type, mag: old.mag, x: p.x + 6, y: p.y + 6 });
    this.switchTo(p, slot);
    this.emit({ type: 'pickup', id: p.id, x: p.x, y: p.y });
    return true;
  }
}
