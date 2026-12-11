// Bot players. Every ~0.15 s a bot picks what to do (fight, run for the zone, heal, loot, break a
// crate, wander); every step it turns that into the same inputs a person gives.
import * as C from './config.js';

const TAU = Math.PI * 2;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
// How far from a target each weapon likes to fight.
const KEEP = { fists: 0, pistol: 330, smg: 260, shotgun: 140, rifle: 420, dmr: 640 };

export function newBrain(rng, difficulty) {
  return {
    d: C.DIFFICULTY[difficulty], skill: 0.75 + rng.float() * 0.5,
    think: rng.float() * 0.2, mode: 'loot', aggro: 0.65 + rng.float() * 0.6, huntAt: 35 + rng.float() * 160, target: null, visible: false, dist: Infinity, seen: 0,
    strafe: rng.chance(0.5) ? 1 : -1, strafeT: 0, side: rng.chance(0.5) ? 1 : -1,
    goal: null, lootId: null, needInteract: false, crate: null,
    aimErr: 0, aimErrT: 0, fireHold: 0, interactT: 0,
    lastX: 0, lastY: 0, checkT: 1, unstuck: 0, ux: 0, uy: 0, wantMove: false,
    out: { mx: 0, my: 0, aim: 0, fire: false, reload: false, heal: null, slot: null, interact: false, cycle: 0 },
  };
}

function hasAmmo(p, s) { return s && s.type !== 'fists' && (s.mag > 0 || p.ammo[C.WEAPONS[s.type].ammo] > 0); }

/** The slot whose gun suits this distance best (0 = fists if nothing has ammo). */
function bestSlot(p, dist) {
  const pref = dist < 230 ? { shotgun: 5, smg: 4, rifle: 3, pistol: 2, dmr: 1 }
    : dist < 560 ? { rifle: 5, smg: 4, dmr: 3, pistol: 2.5, shotgun: 1 }
      : { dmr: 5, rifle: 4, pistol: 2, smg: 1.5, shotgun: 0.5 };
  let best = 0, bs = -1;
  for (let i = 1; i <= 2; i++) {
    const s = p.slots[i];
    if (!hasAmmo(p, s)) continue;
    const sc = pref[s.type] + (s.mag > 0 ? 0.5 : 0);
    if (sc > bs) { bs = sc; best = i; }
  }
  return best;
}

/** How much the bot wants an item (0 = not at all), and whether it needs the interact button. */
function want(p, it) {
  switch (it.kind) {
    case 'gun': {
      if (p.slots.some((s) => s?.type === it.type)) return [0];
      if (!p.slots[1] || !p.slots[2]) return [10 + C.WEAPONS[it.type].rank, false];
      const worst = Math.min(C.WEAPONS[p.slots[1].type].rank, C.WEAPONS[p.slots[2].type].rank);
      return C.WEAPONS[it.type].rank > worst ? [4 + C.WEAPONS[it.type].rank - worst, true] : [0];
    }
    case 'ammo': {
      const uses = p.slots.some((s) => s && s.type !== 'fists' && C.WEAPONS[s.type].ammo === it.type);
      return [uses && p.ammo[it.type] < C.AMMO[it.type].max * 0.8 ? (p.ammo[it.type] < 20 ? 8 : 4) : 0];
    }
    case 'heal': return [p.items[it.type] < (it.type === 'bandage' ? 10 : 3) ? (it.type === 'medkit' ? 6 : 4) : 0];
    case 'vest': case 'helmet': return [it.level > p[it.kind] ? 6 + it.level : 0];
    case 'scope': return [it.level > p.scope ? 3 : 0];
    default: return [0];
  }
}

/** Someone else is nearer this spot (and close to it). */
function contested(g, p, x, y, mine) {
  for (const o of g.players) {
    if (o === p || !o.alive) continue;
    const d = Math.hypot(o.x - x, o.y - y);
    if (d < 260 && d < mine) return true;
  }
  return false;
}

function decide(g, p, b) {
  const d = b.d;
  // Who will I pick a fight with? The nearest enemy in view, not hidden in a bush, with a clear
  // line. Early on bots mostly loot, and only take on people close by; that range widens as the
  // match goes on. Unarmed bots don't start fights.
  const armed = p.slots.some((s) => hasAmmo(p, s));
  // Each bot starts hunting at its own time; before then it only fights people it runs into.
  const engage = Math.min(d.view, (g.time < 15 ? 0 : g.time < b.huntAt ? 120 : g.time < 170 ? 420 : d.view) * b.aggro * (armed ? 1 : 0.4));
  let tgt = null, best = Infinity;
  for (const o of g.players) {
    if (!o.alive || o === p) continue;
    const dist = Math.hypot(o.x - p.x, o.y - p.y);
    if (dist > engage || dist >= best || g.hiddenFrom(o, dist)) continue;
    if (!g.clearLine(p.x, p.y, o.x, o.y)) continue;
    best = dist;
    tgt = o;
  }
  let visible = !!tgt;
  // Shot by someone I can't see: turn on them.
  if (!tgt && armed && g.time - p.lastHitT < 2.5) {
    const a = g.byId.get(p.lastHitBy);
    if (a?.alive) { tgt = a; best = Math.hypot(a.x - p.x, a.y - p.y); visible = false; }
  }
  if (tgt !== b.target) { b.target = tgt; b.seen = 0; }
  b.visible = visible;
  b.dist = best;

  const z = g.zone;
  const dNext = Math.hypot(p.x - z.next.x, p.y - z.next.y);
  const dCur = Math.hypot(p.x - z.cur.x, p.y - z.cur.y);
  const outsideCur = dCur > z.cur.r - 30;
  const outsideNext = dNext > Math.max(0, z.next.r - 60);
  const travel = (dNext - z.next.r) / C.BASE_SPEED;
  const urgent = outsideCur || (outsideNext && (z.stage !== 'wait' || z.t < travel + 10));

  if (tgt && (visible || best < 500)) {
    b.mode = armed || best < 160 ? 'fight' : 'flee';
    if (outsideCur && p.hp < 50) b.mode = 'zone';
    return;
  }
  if (urgent) { b.mode = 'zone'; return; }
  const healItem = p.hp < 40 && p.items.medkit ? 'medkit' : p.hp < 70 && p.items.bandage ? 'bandage' : p.hp < 60 && p.items.medkit ? 'medkit' : null;
  if (healItem) { b.mode = 'heal'; b.healItem = healItem; return; }

  // Loot worth walking to. Before a bot starts hunting it gives way to anyone nearer.
  const shy = g.time < b.huntAt;
  b.shy = shy;
  let bestIt = null, bs = 0;
  for (const it of g.loot) {
    const dist = Math.hypot(it.x - p.x, it.y - p.y);
    if (dist > 700) continue;
    const [v, inter] = want(p, it);
    if (!v) continue;
    if (shy && contested(g, p, it.x, it.y, dist)) continue;
    const sc = v / (1 + dist / 250);
    if (sc > bs) { bs = sc; bestIt = it; b.needInteract = !!inter; }
  }
  if (bestIt) { b.mode = 'loot'; b.lootId = bestIt.id; b.goal = { x: bestIt.x, y: bestIt.y }; return; }

  // A crate to break.
  let crate = null, cd = 420;
  for (const o of g.grid.query(p.x - 420, p.y - 420, p.x + 420, p.y + 420, [])) {
    if (o.kind !== 'crate') continue;
    if (shy && contested(g, p, o.x + 25, o.y + 25, Math.hypot(o.x + 25 - p.x, o.y + 25 - p.y))) continue;
    const dist = Math.hypot(o.x + 25 - p.x, o.y + 25 - p.y);
    if (dist < cd) { cd = dist; crate = o; }
  }
  if (crate) { b.mode = 'crate'; b.crate = crate; return; }

  b.mode = 'wander';
  if (!b.goal || Math.hypot(b.goal.x - p.x, b.goal.y - p.y) < 60 || g.zone.outside(b.goal.x, b.goal.y)) {
    const a = g.rng.angle(), r = Math.sqrt(g.rng.float()) * Math.max(50, z.next.r * 0.7);
    b.goal = { x: Math.min(g.size - 80, Math.max(80, z.next.x + Math.cos(a) * r)), y: Math.min(g.size - 80, Math.max(80, z.next.y + Math.sin(a) * r)) };
  }
}

/** Head (dx, dy), turning to the first clear direction if something's in the way. */
function steer(g, p, b, dx, dy, dt) {
  if (b.unstuck > 0) { b.unstuck -= dt; return [b.ux, b.uy]; }
  const L = Math.hypot(dx, dy);
  if (L < 1e-6) return [0, 0];
  const base = Math.atan2(dy, dx);
  for (const off of [0, 0.4, 0.8, 1.2, 1.6, 2.1, 2.6]) {
    for (const s of off ? [b.side, -b.side] : [1]) {
      const a = base + off * s;
      if (!g.blocked(p.x + Math.cos(a) * 46, p.y + Math.sin(a) * 46, p.r - 3)) return [Math.cos(a), Math.sin(a)];
    }
  }
  return [dx / L, dy / L];
}

/** Turn toward an angle no faster than this bot can. */
function turnTo(p, b, want, dt) {
  const max = b.d.turn * b.skill * dt;
  const diff = wrap(want - p.angle);
  return p.angle + Math.max(-max, Math.min(max, diff));
}

export function botThink(g, p, dt) {
  const b = p.brain, out = b.out;
  out.mx = 0; out.my = 0; out.fire = false; out.reload = false; out.heal = null; out.slot = null; out.interact = false; out.cycle = 0;
  out.aim = p.angle;
  b.think -= dt;
  if (b.think <= 0 || (b.target && !b.target.alive)) { b.think = 0.15 + g.rng.float() * 0.08; decide(g, p, b); }
  b.interactT -= dt;
  b.fireHold -= dt;

  // Stuck on something? Walk a random way for a moment.
  b.checkT -= dt;
  if (b.checkT <= 0) {
    if (b.wantMove && Math.hypot(p.x - b.lastX, p.y - b.lastY) < 30 && b.mode !== 'fight') {
      const a = g.rng.angle();
      b.unstuck = 0.7; b.ux = Math.cos(a); b.uy = Math.sin(a); b.side = -b.side;
    }
    b.lastX = p.x; b.lastY = p.y; b.checkT = 0.9;
  }

  let dx = 0, dy = 0, face = null;
  const t = b.target;
  const s = p.slots[p.active];
  const w = C.WEAPONS[s.type];

  const shootAt = (o) => {
    const dist = Math.hypot(o.x - p.x, o.y - p.y);
    const slot = bestSlot(p, dist);
    if (slot !== p.active && p.cd <= 0 && !(p.action?.kind === 'reload' && s.mag === 0 && slot === 0)) out.slot = slot;
    const ww = C.WEAPONS[p.slots[p.active].type];
    b.aimErrT -= dt;
    if (b.aimErrT <= 0) { b.aimErr = g.rng.gauss() * b.d.aim / b.skill * (Math.hypot(o.vx, o.vy) > 50 ? 1.3 : 1); b.aimErrT = 0.25 + g.rng.float() * 0.4; }
    const lead = ww.speed ? (dist / ww.speed) * b.d.lead : 0;
    const want = Math.atan2(o.y + o.vy * lead - p.y, o.x + o.vx * lead - p.x) + b.aimErr;
    out.aim = turnTo(p, b, want, dt);
    const onTarget = Math.abs(wrap(want - out.aim)) < 0.2;
    const inRange = ww.melee ? dist < ww.range + o.r : dist < ww.range * 0.95;
    if (b.visible && b.seen > b.d.react && onTarget && inRange && b.fireHold <= 0) {
      out.fire = true;
      if (p.cd <= 0) b.fireHold = b.d.fireGap * g.rng.float();
    }
    return dist;
  };

  switch (b.mode) {
    case 'fight': {
      if (!t?.alive) break;
      if (b.visible) b.seen += dt;
      const dist = shootAt(t);
      const keep = KEEP[p.slots[p.active].type] ?? 300;
      const ux = (t.x - p.x) / (dist || 1), uy = (t.y - p.y) / (dist || 1);
      const radial = !b.visible ? 1 : dist > keep + 70 ? 1 : dist < keep - 70 ? -1 : 0;
      b.strafeT -= dt;
      if (b.strafeT <= 0) { b.strafe = -b.strafe; b.strafeT = 0.5 + g.rng.float() * 1.1; }
      dx = ux * radial - uy * b.strafe * 0.9;
      dy = uy * radial + ux * b.strafe * 0.9;
      // Out of the zone in a fight: drift toward safety while shooting.
      if (g.zone.outside(p.x, p.y)) { const zx = g.zone.cur.x - p.x, zy = g.zone.cur.y - p.y, zl = Math.hypot(zx, zy) || 1; dx += (zx / zl) * 1.5; dy += (zy / zl) * 1.5; }
      face = out.aim;
      break;
    }
    case 'flee': {
      if (!t) break;
      dx = p.x - t.x; dy = p.y - t.y;
      const zx = g.zone.next.x - p.x, zy = g.zone.next.y - p.y, zl = Math.hypot(zx, zy) || 1, l = Math.hypot(dx, dy) || 1;
      dx = dx / l + (zx / zl) * 0.6; dy = dy / l + (zy / zl) * 0.6;
      break;
    }
    case 'zone': {
      dx = g.zone.next.x - p.x; dy = g.zone.next.y - p.y;
      if (t?.alive && b.visible) { b.seen += dt; shootAt(t); face = out.aim; }
      break;
    }
    case 'heal': {
      if (!p.action) out.heal = b.healItem;
      if (g.zone.outside(p.x, p.y) || Math.hypot(p.x - g.zone.next.x, p.y - g.zone.next.y) > g.zone.next.r) { dx = g.zone.next.x - p.x; dy = g.zone.next.y - p.y; }
      if (p.action?.kind === 'heal' || (p.hp >= 70 && !p.items.medkit)) b.think = Math.min(b.think, 0.05);
      break;
    }
    case 'loot': {
      const it = g.loot.find((x) => x.id === b.lootId);
      if (!it) { b.think = 0; break; }
      dx = it.x - p.x; dy = it.y - p.y;
      if (Math.hypot(dx, dy) < p.r + 30 && b.needInteract && b.interactT <= 0) { out.interact = true; b.interactT = 0.6; b.think = 0; }
      break;
    }
    case 'crate': {
      const o = b.crate;
      if (!o || o.dead) { b.think = 0; break; }
      const cx = o.x + 25, cy = o.y + 25, dist = Math.hypot(cx - p.x, cy - p.y);
      if (p.active !== 0) out.slot = 0;
      if (dist > 62) { dx = cx - p.x; dy = cy - p.y; }
      else { out.aim = turnTo(p, b, Math.atan2(cy - p.y, cx - p.x), dt); face = out.aim; out.fire = true; }
      break;
    }
    default: {
      if (b.goal) { dx = b.goal.x - p.x; dy = b.goal.y - p.y; if (Math.hypot(dx, dy) < 40) { dx = 0; dy = 0; } }
    }
  }

  // Top up the magazine when nothing's around.
  if (b.mode !== 'fight' && !p.action && !w.melee && s.mag < w.mag && p.ammo[w.ammo] > 0) out.reload = true;
  if (b.mode !== 'fight' && b.mode !== 'crate' && p.active === 0) { const sl = bestSlot(p, 400); if (sl) out.slot = sl; }

  // Not hunting yet: keep some distance from other players.
  if (b.shy && b.mode !== 'fight' && b.mode !== 'zone') {
    let ax = 0, ay = 0;
    for (const o of g.players) {
      if (o === p || !o.alive) continue;
      const ox = p.x - o.x, oy = p.y - o.y, d = Math.hypot(ox, oy);
      if (d < 240 && d > 1) { ax += (ox / d) * (240 - d) / 240; ay += (oy / d) * (240 - d) / 240; }
    }
    if (ax || ay) {
      const l = Math.hypot(dx, dy) || 1;
      dx = dx / l + ax * 1.6; dy = dy / l + ay * 1.6;
    }
  }
  b.wantMove = Math.hypot(dx, dy) > 0.05;
  if (b.wantMove) {
    const [mx, my] = steer(g, p, b, dx, dy, dt);
    out.mx = mx; out.my = my;
    if (face == null) out.aim = turnTo(p, b, Math.atan2(my, mx), dt);
  }
  return out;
}

export { TAU };
