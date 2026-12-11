// The island: ponds, cabins with doorways, rocks, trees, crates, barrels, bushes and loot.
// Generated from a seed, so the same seed always gives the same island.
import { RNG } from './rng.js';
import * as C from './config.js';

/** A loot spec ("gun:rifle", "ammo:9mm", "vest:2"...) as items on the ground. Guns come with ammo. */
export function makeLoot(spec, x, y, rng, ids) {
  const [kind, type] = spec.split(':');
  const id = () => ids.next++;
  if (kind === 'gun') {
    const w = C.WEAPONS[type];
    return [
      { id: id(), kind: 'gun', type, mag: w.mag, x, y },
      { id: id(), kind: 'ammo', type: w.ammo, amount: C.AMMO[w.ammo].pack * 2, x: x + rng.range(-24, 24), y: y + rng.range(20, 30) },
    ];
  }
  if (kind === 'ammo') return [{ id: id(), kind, type, amount: C.AMMO[type].pack, x, y }];
  if (kind === 'heal') return [{ id: id(), kind, type, amount: C.HEALS[type].pack, x, y }];
  return [{ id: id(), kind, level: Number(type), x, y }]; // vest, helmet, scope
}

/** A random loot spec. Indoors (and in crates) guns and armour are likelier. */
export function rollSpec(rng, rich = false) {
  return rng.weighted(rich ? C.LOOT_TABLE.map(([s, w]) => [s, /^(gun|vest|helmet|scope)/.test(s) ? w * 1.6 : w]) : C.LOOT_TABLE);
}

export function generateMap(seed, size = C.WORLD) {
  const rng = new RNG(seed);
  const ids = { next: 1 };
  const obstacles = [], bushes = [], ponds = [], buildings = [], loot = [], patches = [];
  const taken = [];
  const EDGE = 70;
  const fits = (x, y, r) => taken.every((t) => (t.x - x) ** 2 + (t.y - y) ** 2 >= (t.r + r) ** 2);
  const spot = (r, keep = r) => {
    for (let i = 0; i < 120; i++) {
      const x = rng.range(EDGE + r, size - EDGE - r), y = rng.range(EDGE + r, size - EDGE - r);
      if (fits(x, y, r)) { taken.push({ x, y, r: keep }); return { x, y }; }
    }
    return null;
  };
  const add = (o) => { o.id = ids.next++; obstacles.push(o); return o; };
  const wall = (x, y, w, h) => add({ kind: 'wall', shape: 'rect', x, y, w, h, solid: true, blocks: true });
  const crate = (x, y) => add({ kind: 'crate', shape: 'rect', x, y, w: 50, h: 50, hp: 90, maxHp: 90, solid: true, blocks: true });

  for (let i = 0; i < 160; i++) patches.push({ x: rng.range(0, size), y: rng.range(0, size), r: rng.range(70, 240), tone: rng.int(0, 2) });

  for (let i = 0; i < 5; i++) {
    const r = rng.range(110, 200), s = spot(r + 30, r);
    if (s) ponds.push({ x: s.x, y: s.y, r });
  }

  // Cabins: four walls with two or more doorways, sometimes a partition, and loot inside.
  const T = 14, GAP = 82;
  const roofs = ['#9c4f3a', '#56606b', '#6d7f5a', '#8a6a45', '#7b4b5e'];
  for (let i = 0; i < 14; i++) {
    const w = rng.int(260, 420), h = rng.int(220, 340);
    const s = spot(Math.hypot(w, h) / 2 + 50, Math.hypot(w, h) / 2 + 20);
    if (!s) continue;
    const x = Math.round(s.x - w / 2), y = Math.round(s.y - h / 2);
    const doors = new Set([rng.pick(['n', 's', 'w', 'e'])]);
    while (doors.size < 2 || (doors.size < 4 && rng.chance(0.3))) doors.add(rng.pick(['n', 's', 'w', 'e']));
    const hwall = (x0, x1, yy, door) => {
      if (!door) return wall(x0, yy, x1 - x0, T);
      const d = Math.round(rng.range(x0 + 40, x1 - 40 - GAP));
      wall(x0, yy, d - x0, T);
      wall(d + GAP, yy, x1 - d - GAP, T);
    };
    const vwall = (y0, y1, xx, door) => {
      if (!door) return wall(xx, y0, T, y1 - y0);
      const d = Math.round(rng.range(y0 + 30, y1 - 30 - GAP));
      wall(xx, y0, T, d - y0);
      wall(xx, d + GAP, T, y1 - d - GAP);
    };
    hwall(x, x + w, y, doors.has('n'));
    hwall(x, x + w, y + h - T, doors.has('s'));
    vwall(y + T, y + h - T, x, doors.has('w'));
    vwall(y + T, y + h - T, x + w - T, doors.has('e'));
    const split = w > 340 && rng.chance(0.7);
    if (split) vwall(y + T, y + h - T, Math.round(x + w / 2 - T / 2), true);
    buildings.push({ id: ids.next++, x, y, w, h, roof: rng.pick(roofs), split });
    const n = rng.int(2, 4);
    for (let k = 0; k < n; k++) {
      let lx = rng.range(x + T + 36, x + w - T - 36);
      if (split && Math.abs(lx - (x + w / 2)) < 34) lx += 70 * (lx < x + w / 2 ? -1 : 1);
      loot.push(...makeLoot(rollSpec(rng, true), lx, rng.range(y + T + 36, y + h - T - 50), rng, ids));
    }
    if (rng.chance(0.5)) crate(rng.chance(0.5) ? x + T + 6 : x + w - T - 56, rng.chance(0.5) ? y + T + 6 : y + h - T - 56);
  }

  for (let i = 0; i < 60; i++) {
    const r = rng.range(26, 50), s = spot(r + 24, r);
    if (s) add({ kind: 'rock', shape: 'circle', x: s.x, y: s.y, r, solid: true, blocks: true, tone: rng.float() });
  }
  for (let i = 0; i < 150; i++) {
    const r = rng.range(15, 22), s = spot(r + 36, r + 12);
    if (s) add({ kind: 'tree', shape: 'circle', x: s.x, y: s.y, r, canopy: rng.range(55, 85), solid: true, blocks: true, tone: rng.float() });
  }
  for (let i = 0; i < 55; i++) {
    const s = spot(42, 36);
    if (s) crate(Math.round(s.x - 25), Math.round(s.y - 25));
  }
  for (let i = 0; i < 22; i++) {
    const s = spot(34, 28);
    if (s) add({ kind: 'barrel', shape: 'circle', x: s.x, y: s.y, r: 24, hp: 40, maxHp: 40, solid: true, blocks: true });
  }
  for (let i = 0; i < 85; i++) {
    const r = rng.range(40, 56), s = spot(r * 0.7, r * 0.7);
    if (s) bushes.push({ x: s.x, y: s.y, r, seed: rng.float() });
  }
  for (let i = 0; i < 100; i++) {
    const s = spot(16, 16);
    if (s) loot.push(...makeLoot(rollSpec(rng), s.x, s.y, rng, ids));
  }
  return { size, seed, obstacles, bushes, ponds, buildings, loot, patches, nextId: ids.next };
}
