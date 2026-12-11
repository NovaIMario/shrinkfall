// Drawing the match on a 2D canvas: island, cabins, loot, players, tracers, effects, zone.
import * as C from './config.js';

const TAU = Math.PI * 2;
const PATCH = ['#6b8a48', '#74934f', '#6c8b49'];
const ARMOR = ['', '#a4acb6', '#6f93ba', '#3a5a86'];
const GUN_TAG = { pistol: 'P9', smg: 'SMG', shotgun: '12G', rifle: 'AR', dmr: 'LR' };

export class Renderer {
  constructor(canvas) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.fx = [];
    this.view = C.SCOPE_VIEW[1];
    this.cam = null;
    this.shake = 0;
    this.punch = new Map(); // player id -> time of last punch
    this.roof = new Map(); // building id -> alpha
    this.time = 0;
    this.resize();
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.dpr = dpr;
    this.c.width = Math.round(innerWidth * dpr);
    this.c.height = Math.round(innerHeight * dpr);
  }

  /** World-to-screen scale (device pixels per world unit) for the current view size. */
  scale() { return Math.sqrt((this.c.width * this.c.height) / (this.view * this.view * 1.6)); }

  /** Where the focused player is on screen, in CSS pixels (for aiming). */
  screenOf(x, y) {
    const s = this.scale();
    return { x: (this.c.width / 2 + (x - this.cam.x) * s) / this.dpr, y: (this.c.height / 2 + (y - this.cam.y) * s) / this.dpr };
  }

  // ---------------------------------------------------------------- effects from game events
  addEvents(game, events, focus) {
    for (const e of events) {
      if (e.type === 'shot') {
        const w = C.WEAPONS[e.weapon], p = game.byId.get(e.id);
        const r = (p?.r ?? 22) + (w.len || 0) + 4;
        this.fx.push({ k: 'flash', x: e.x + Math.cos(e.angle) * r, y: e.y + Math.sin(e.angle) * r, life: 0.06, max: 0.06, size: w.pellets > 1 ? 22 : 15 });
      } else if (e.type === 'hit') this.burst(e.x, e.y, 6, '#b8322a', 140, 3.5);
      else if (e.type === 'impact') this.burst(e.x, e.y, 3, e.kind === 'tree' || e.kind === 'crate' ? '#8a6436' : '#c9c4b8', 90, 2.5);
      else if (e.type === 'break') this.burst(e.x, e.y, 14, '#a7783f', 220, 5);
      else if (e.type === 'kill') this.burst(e.x, e.y, 16, '#8f2620', 200, 4.5);
      else if (e.type === 'heal') this.burst(e.x, e.y, 6, '#7fe08a', 60, 3);
      else if (e.type === 'punch') this.punch.set(e.id, this.time);
      else if (e.type === 'explode') {
        this.fx.push({ k: 'ring', x: e.x, y: e.y, life: 0.45, max: 0.45, size: e.r });
        this.fx.push({ k: 'flash', x: e.x, y: e.y, life: 0.12, max: 0.12, size: e.r * 0.7 });
        this.burst(e.x, e.y, 22, '#5b5550', 260, 9);
        if (focus && Math.hypot(focus.x - e.x, focus.y - e.y) < 700) this.shake = Math.max(this.shake, 14);
      }
    }
  }

  burst(x, y, n, color, speed, size) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * TAU, v = speed * (0.3 + Math.random() * 0.7), life = 0.3 + Math.random() * 0.35;
      this.fx.push({ k: 'dot', x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life, max: life, size: size * (0.6 + Math.random() * 0.6), color });
    }
  }

  // ---------------------------------------------------------------- frame
  draw(game, focus, dt, { crosshair = null } = {}) {
    this.time += dt;
    const ctx = this.ctx, W = this.c.width, H = this.c.height;
    const target = C.SCOPE_VIEW[focus?.alive ? focus.scope : 1] ?? C.SCOPE_VIEW[1];
    this.view += (target - this.view) * Math.min(1, dt * 4);
    const fx = focus ? focus.x : game.size / 2, fy = focus ? focus.y : game.size / 2;
    if (!this.cam) this.cam = { x: fx, y: fy };
    const k = Math.min(1, dt * 12);
    this.cam.x += (fx - this.cam.x) * k;
    this.cam.y += (fy - this.cam.y) * k;
    const s = this.scale();
    this.shake = Math.max(0, this.shake - dt * 40);
    const sx = (Math.random() - 0.5) * this.shake, sy = (Math.random() - 0.5) * this.shake;
    ctx.setTransform(s, 0, 0, s, W / 2 - this.cam.x * s + sx, H / 2 - this.cam.y * s + sy);
    const x0 = this.cam.x - W / 2 / s - 100, y0 = this.cam.y - H / 2 / s - 100, x1 = this.cam.x + W / 2 / s + 100, y1 = this.cam.y + H / 2 / s + 100;
    const inView = (x, y, r) => x + r > x0 && x - r < x1 && y + r > y0 && y - r < y1;
    const map = game.map;

    // ground
    ctx.fillStyle = '#2d6580';
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    ctx.fillStyle = '#d6c08a';
    ctx.fillRect(-60, -60, game.size + 120, game.size + 120);
    ctx.fillStyle = '#6f8f4b';
    ctx.fillRect(0, 0, game.size, game.size);
    for (const p of map.patches) {
      if (!inView(p.x, p.y, p.r)) continue;
      ctx.fillStyle = PATCH[p.tone];
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.07)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let gx = Math.max(0, Math.ceil(x0 / 100) * 100); gx <= Math.min(game.size, x1); gx += 100) { ctx.moveTo(gx, Math.max(0, y0)); ctx.lineTo(gx, Math.min(game.size, y1)); }
    for (let gy = Math.max(0, Math.ceil(y0 / 100) * 100); gy <= Math.min(game.size, y1); gy += 100) { ctx.moveTo(Math.max(0, x0), gy); ctx.lineTo(Math.min(game.size, x1), gy); }
    ctx.stroke();
    for (const p of map.ponds) {
      if (!inView(p.x, p.y, p.r)) continue;
      ctx.fillStyle = '#c9b67f';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 10, 0, TAU); ctx.fill();
      ctx.fillStyle = '#4a86a3';
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (0.55 + 0.08 * Math.sin(this.time * 1.5 + p.x)), 0.4, 1.6); ctx.stroke();
    }
    for (const b of map.buildings) {
      if (!inView(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w, b.h))) continue;
      ctx.fillStyle = '#a88b64';
      ctx.fillRect(b.x, b.y, b.w, b.h);
      ctx.strokeStyle = 'rgba(70,50,30,0.25)'; ctx.lineWidth = 2;
      ctx.beginPath();
      for (let yy = b.y + 22; yy < b.y + b.h; yy += 22) { ctx.moveTo(b.x, yy); ctx.lineTo(b.x + b.w, yy); }
      ctx.stroke();
    }

    // loot
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const it of game.loot) if (inView(it.x, it.y, 20)) this.drawLoot(it);

    // obstacles (trees: trunk only, canopy later)
    for (const o of game.grid.query(x0, y0, x1, y1, [])) this.drawObstacle(o, game.time);

    // players
    for (const p of game.players) if (p.alive && inView(p.x, p.y, 80)) this.drawPlayer(p, p === focus, game);

    // tracers
    ctx.lineCap = 'round';
    for (const b of game.bullets) {
      if (!inView(b.x, b.y, 80)) continue;
      const sp = Math.hypot(b.vx, b.vy), len = Math.min(70, Math.hypot(b.x - b.px, b.y - b.py) + 30);
      const tx = b.x - (b.vx / sp) * len, ty = b.y - (b.vy / sp) * len;
      const g = ctx.createLinearGradient(tx, ty, b.x, b.y);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(1, C.WEAPONS[b.weapon].tracer || '#fff');
      ctx.strokeStyle = g;
      ctx.lineWidth = b.weapon === 'dmr' ? 4 : 3;
      ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(b.x, b.y); ctx.stroke();
    }

    // particles
    this.fx = this.fx.filter((f) => (f.life -= dt) > 0);
    for (const f of this.fx) {
      const a = f.life / f.max;
      if (f.k === 'dot') {
        f.x += f.vx * dt; f.y += f.vy * dt; f.vx *= 0.9; f.vy *= 0.9;
        ctx.globalAlpha = a; ctx.fillStyle = f.color;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.size, 0, TAU); ctx.fill();
      } else if (f.k === 'flash') {
        ctx.globalAlpha = a; ctx.fillStyle = '#fff3c4';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.size * (0.6 + a * 0.4), 0, TAU); ctx.fill();
      } else if (f.k === 'ring') {
        ctx.globalAlpha = a * 0.8; ctx.strokeStyle = '#ffcf7a'; ctx.lineWidth = 10 * a + 2;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.size * (1 - a * 0.7), 0, TAU); ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;

    // canopies, bushes and roofs, which hide what's under them
    for (const o of game.grid.query(x0, y0, x1, y1, [])) {
      if (o.kind !== 'tree') continue;
      const under = focus && Math.hypot(focus.x - o.x, focus.y - o.y) < o.canopy;
      ctx.globalAlpha = under ? 0.5 : 0.92;
      ctx.fillStyle = o.tone > 0.5 ? '#3d6a36' : '#456f38';
      ctx.beginPath(); ctx.arc(o.x, o.y, o.canopy, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.07)';
      ctx.beginPath(); ctx.arc(o.x - o.canopy * 0.25, o.y - o.canopy * 0.25, o.canopy * 0.55, 0, TAU); ctx.fill();
    }
    for (const b of map.bushes) {
      if (!inView(b.x, b.y, b.r)) continue;
      const inside = focus && Math.hypot(focus.x - b.x, focus.y - b.y) < b.r;
      ctx.globalAlpha = inside ? 0.55 : 0.95;
      ctx.fillStyle = '#4b7a37';
      ctx.beginPath();
      for (let i = 0; i < 5; i++) {
        const a = i * 1.26 + b.seed * 6, rr = b.r * 0.55;
        ctx.moveTo(b.x + Math.cos(a) * b.r * 0.42 + rr, b.y + Math.sin(a) * b.r * 0.42);
        ctx.arc(b.x + Math.cos(a) * b.r * 0.42, b.y + Math.sin(a) * b.r * 0.42, rr, 0, TAU);
      }
      ctx.fill();
      ctx.fillStyle = '#5a8b43';
      ctx.beginPath(); ctx.arc(b.x - 6, b.y - 6, b.r * 0.45, 0, TAU); ctx.fill();
    }
    for (const b of map.buildings) {
      const inside = focus && focus.x > b.x && focus.y > b.y && focus.x < b.x + b.w && focus.y < b.y + b.h;
      const cur = this.roof.get(b.id) ?? 1;
      const a = cur + ((inside ? 0 : 1) - cur) * Math.min(1, dt * 8);
      this.roof.set(b.id, a);
      if (a < 0.02 || !inView(b.x + b.w / 2, b.y + b.h / 2, Math.max(b.w, b.h))) continue;
      ctx.globalAlpha = a;
      ctx.fillStyle = b.roof;
      ctx.fillRect(b.x - 6, b.y - 6, b.w + 12, b.h + 12);
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(b.x - 6, b.y + b.h / 2, b.w + 12, b.h / 2 + 6);
      ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(b.x - 6, b.y + b.h / 2); ctx.lineTo(b.x + b.w + 6, b.y + b.h / 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;

    // the zone
    const z = game.zone;
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    ctx.arc(z.cur.x, z.cur.y, Math.max(0.1, z.cur.r), 0, TAU, true);
    ctx.fillStyle = 'rgba(190, 52, 38, 0.3)';
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(230, 70, 50, 0.9)'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(z.cur.x, z.cur.y, Math.max(0.1, z.cur.r), 0, TAU); ctx.stroke();
    if (z.stage !== 'final' && z.next.r > 0) {
      ctx.setLineDash([24, 18]); ctx.strokeStyle = 'rgba(255,255,255,0.75)'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(z.next.x, z.next.y, z.next.r, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }

    // screen space: crosshair and damage vignette
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (focus?.alive && (focus.hitFlash > 0 || focus.hp < 30 || game.zone.outside(focus.x, focus.y))) {
      const a = focus.hitFlash > 0 ? 0.35 : focus.hp < 30 ? 0.18 + 0.08 * Math.sin(this.time * 6) : 0.15;
      const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
      g.addColorStop(0, 'rgba(170,20,20,0)');
      g.addColorStop(1, `rgba(170,20,20,${a})`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    }
    if (crosshair) {
      const cx = crosshair.x * this.dpr, cy = crosshair.y * this.dpr, r = 9 * this.dpr;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)'; ctx.lineWidth = 4 * this.dpr;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * this.dpr;
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillRect(cx - this.dpr, cy - this.dpr, 2 * this.dpr, 2 * this.dpr);
    }
  }

  drawObstacle(o, now) {
    const ctx = this.ctx;
    const shakeX = o.hitT && now - o.hitT < 0.1 ? (Math.random() - 0.5) * 4 : 0;
    if (o.kind === 'wall') {
      ctx.fillStyle = '#4a3d33';
      ctx.fillRect(o.x, o.y, o.w, o.h);
    } else if (o.kind === 'crate') {
      const x = o.x + shakeX, k = o.hp / o.maxHp;
      ctx.fillStyle = '#7d5a2e'; ctx.fillRect(x, o.y, o.w, o.h);
      ctx.fillStyle = '#a7783f'; ctx.fillRect(x + 5, o.y + 5, o.w - 10, o.h - 10);
      ctx.strokeStyle = '#7d5a2e'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(x + 6, o.y + 6); ctx.lineTo(x + o.w - 6, o.y + o.h - 6); ctx.moveTo(x + o.w - 6, o.y + 6); ctx.lineTo(x + 6, o.y + o.h - 6); ctx.stroke();
      if (k < 0.6) { ctx.strokeStyle = 'rgba(40,25,10,0.6)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x + 10, o.y + 30); ctx.lineTo(x + 24, o.y + 20); ctx.lineTo(x + 32, o.y + 36); ctx.stroke(); }
    } else if (o.kind === 'barrel') {
      ctx.fillStyle = '#7f2a24'; ctx.beginPath(); ctx.arc(o.x + shakeX, o.y, o.r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#b5423a'; ctx.beginPath(); ctx.arc(o.x + shakeX, o.y, o.r - 5, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#7f2a24'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(o.x + shakeX, o.y, o.r * 0.5, 0, TAU); ctx.stroke();
    } else if (o.kind === 'rock') {
      ctx.fillStyle = '#7c7f84'; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill();
      ctx.fillStyle = '#979a9f'; ctx.beginPath(); ctx.arc(o.x - o.r * 0.2, o.y - o.r * 0.22, o.r * 0.7, 0, TAU); ctx.fill();
    } else if (o.kind === 'tree') {
      ctx.fillStyle = '#5b4330'; ctx.beginPath(); ctx.arc(o.x, o.y, o.r, 0, TAU); ctx.fill();
    }
  }

  drawLoot(it) {
    const ctx = this.ctx;
    let bg = '#2f3640', ring = 'rgba(255,255,255,0.7)', tag = '', fg = '#fff';
    if (it.kind === 'gun') { tag = GUN_TAG[it.type]; ring = C.WEAPONS[it.type].rank >= 4 ? '#f0c24b' : C.WEAPONS[it.type].rank >= 3 ? '#8fd3ff' : '#e6e6e6'; }
    else if (it.kind === 'ammo') { bg = C.AMMO[it.type].color; tag = it.type === '12g' ? '12' : it.type.replace('mm', ''); ring = 'rgba(0,0,0,0.35)'; }
    else if (it.kind === 'heal') { bg = '#f4f1ea'; fg = '#c0392b'; tag = it.type === 'medkit' ? '✚' : '+'; ring = 'rgba(0,0,0,0.3)'; }
    else if (it.kind === 'vest' || it.kind === 'helmet') { bg = ARMOR[it.level]; tag = (it.kind === 'vest' ? 'V' : 'H') + it.level; ring = 'rgba(0,0,0,0.35)'; }
    else if (it.kind === 'scope') { bg = '#3b3f46'; tag = `${it.level}x`; ring = '#f0c24b'; }
    const r = it.kind === 'gun' ? 18 : 14;
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.arc(it.x + 2, it.y + 3, r, 0, TAU); ctx.fill();
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.arc(it.x, it.y, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = ring; ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.font = `bold ${tag.length > 2 ? 11 : 13}px system-ui, sans-serif`;
    ctx.fillText(tag, it.x, it.y + 1);
  }

  drawPlayer(p, isFocus, game) {
    const ctx = this.ctx;
    const w = C.WEAPONS[p.slots[p.active].type];
    ctx.save();
    ctx.translate(p.x, p.y);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath(); ctx.arc(3, 4, p.r, 0, TAU); ctx.fill();
    ctx.rotate(p.angle);
    const hand = '#e3bd92', handLine = '#7a5a3c';
    if (w.melee) {
      const since = this.time - (this.punch.get(p.id) ?? -9), jab = since < 0.18 ? Math.sin((since / 0.18) * Math.PI) * 18 : 0;
      for (const [hx, hy] of [[p.r * 0.75 + jab, p.r * 0.55], [p.r * 0.75, -p.r * 0.55]]) {
        ctx.fillStyle = hand; ctx.strokeStyle = handLine; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.arc(hx, hy, 8, 0, TAU); ctx.fill(); ctx.stroke();
      }
    } else {
      ctx.fillStyle = '#26272b';
      ctx.fillRect(p.r * 0.3, -w.width / 2, w.len + p.r * 0.7, w.width);
      ctx.fillStyle = '#3a3c42';
      ctx.fillRect(p.r * 0.3, -w.width / 2, Math.min(18, w.len), w.width);
      ctx.fillStyle = hand; ctx.strokeStyle = handLine; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.arc(p.r * 0.75, 4, 7.5, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(p.r * 0.75 + Math.min(26, w.len * 0.55), -1, 7.5, 0, TAU); ctx.fill(); ctx.stroke();
    }
    // body: a round pack-carrier, pack on the back
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath(); ctx.ellipse(-p.r * 0.75, 0, p.r * 0.45, p.r * 0.7, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(0, 0, p.r, 0, TAU); ctx.fill();
    ctx.lineWidth = p.vest ? 6 : 3;
    ctx.strokeStyle = p.vest ? ARMOR[p.vest] : 'rgba(0,0,0,0.55)';
    ctx.stroke();
    if (p.helmet) {
      ctx.fillStyle = ARMOR[p.helmet];
      ctx.beginPath(); ctx.arc(-2, 0, p.r * 0.56, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 2; ctx.stroke();
    }
    if (p.hitFlash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${p.hitFlash / 0.12 * 0.6})`;
      ctx.beginPath(); ctx.arc(0, 0, p.r, 0, TAU); ctx.fill();
    }
    ctx.restore();
    if (isFocus && p.action) {
      ctx.strokeStyle = p.action.kind === 'heal' ? '#7fe08a' : '#ffffff'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r + 10, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - p.action.t / p.action.total)); ctx.stroke();
    }
    if (!isFocus) {
      ctx.font = '600 13px system-ui, sans-serif';
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillText(p.name, p.x + 1, p.y - p.r - 13);
      ctx.fillStyle = '#fff';
      ctx.fillText(p.name, p.x, p.y - p.r - 14);
    }
  }
}

/** The minimap (and the big map): a pre-drawn island plus the zone and you. */
export class Minimap {
  constructor(map) {
    this.map = map;
    const N = 512;
    this.base = document.createElement('canvas');
    this.base.width = this.base.height = N;
    const ctx = this.base.getContext('2d'), k = N / map.size;
    ctx.fillStyle = '#2d6580'; ctx.fillRect(0, 0, N, N);
    ctx.fillStyle = '#d6c08a'; ctx.fillRect(0, 0, N, N);
    ctx.fillStyle = '#6f8f4b'; ctx.fillRect(6, 6, N - 12, N - 12);
    for (const p of map.ponds) { ctx.fillStyle = '#4a86a3'; ctx.beginPath(); ctx.arc(p.x * k, p.y * k, p.r * k, 0, TAU); ctx.fill(); }
    for (const o of map.obstacles) {
      if (o.kind === 'tree') { ctx.fillStyle = '#3d6a36'; ctx.beginPath(); ctx.arc(o.x * k, o.y * k, Math.max(2, o.canopy * k * 0.8), 0, TAU); ctx.fill(); }
      else if (o.kind === 'rock') { ctx.fillStyle = '#8a8d92'; ctx.beginPath(); ctx.arc(o.x * k, o.y * k, Math.max(1.5, o.r * k), 0, TAU); ctx.fill(); }
    }
    for (const b of map.buildings) { ctx.fillStyle = b.roof; ctx.fillRect(b.x * k, b.y * k, b.w * k, b.h * k); }
  }

  draw(canvas, game, focus) {
    const ctx = canvas.getContext('2d'), N = canvas.width, k = N / game.size;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.base, 0, 0, N, N);
    const z = game.zone;
    ctx.beginPath();
    ctx.rect(0, 0, N, N);
    ctx.arc(z.cur.x * k, z.cur.y * k, Math.max(0.1, z.cur.r * k), 0, TAU, true);
    ctx.fillStyle = 'rgba(190,52,38,0.38)';
    ctx.fill('evenodd');
    if (z.stage !== 'final' && z.next.r > 0) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = Math.max(1.5, N / 200);
      ctx.beginPath(); ctx.arc(z.next.x * k, z.next.y * k, z.next.r * k, 0, TAU); ctx.stroke();
    }
    if (focus) {
      const x = focus.x * k, y = focus.y * k, r = Math.max(4, N / 60);
      if (z.stage !== 'final' && z.next.r > 0 && Math.hypot(focus.x - z.next.x, focus.y - z.next.y) > z.next.r) {
        ctx.setLineDash([4, 4]); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(z.next.x * k, z.next.y * k); ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.save(); ctx.translate(x, y); ctx.rotate(focus.angle);
      ctx.fillStyle = focus.alive ? '#f2c14e' : '#ccc'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(r * 1.4, 0); ctx.lineTo(-r, r); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r, -r); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }
}
