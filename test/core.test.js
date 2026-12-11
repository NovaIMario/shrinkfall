import test from 'node:test';
import assert from 'node:assert/strict';
import { RNG } from '../js/rng.js';
import { generateMap } from '../js/map.js';
import { pushOut, segCircle, segRect, circleHits } from '../js/physics.js';
import { Zone } from '../js/zone.js';
import { Game } from '../js/game.js';
import * as C from '../js/config.js';

test('random numbers repeat for a seed', () => {
  const a = new RNG(42), b = new RNG(42);
  for (let i = 0; i < 20; i++) assert.equal(a.float(), b.float());
  const r = new RNG(1);
  for (let i = 0; i < 200; i++) { const v = r.int(3, 7); assert.ok(v >= 3 && v <= 7); }
});

test('the island is the same for a seed, stays in bounds, and has plenty of loot', () => {
  const m1 = generateMap(7), m2 = generateMap(7);
  assert.deepEqual(m1.obstacles.map((o) => [o.kind, Math.round(o.x), Math.round(o.y)]), m2.obstacles.map((o) => [o.kind, Math.round(o.x), Math.round(o.y)]));
  assert.ok(m1.buildings.length >= 10, `${m1.buildings.length} cabins`);
  assert.ok(m1.loot.length >= 150, `${m1.loot.length} loot`);
  assert.ok(m1.loot.filter((l) => l.kind === 'gun').length >= 40);
  for (const o of m1.obstacles) {
    const [x, y] = o.shape === 'circle' ? [o.x, o.y] : [o.x + o.w / 2, o.y + o.h / 2];
    assert.ok(x > 0 && y > 0 && x < m1.size && y < m1.size);
  }
  // every cabin can be walked into: each has a doorway wider than a player
  for (const b of m1.buildings) {
    const walls = m1.obstacles.filter((o) => o.kind === 'wall' && o.x >= b.x - 1 && o.y >= b.y - 1 && o.x + o.w <= b.x + b.w + 1 && o.y + o.h <= b.y + b.h + 1);
    const perimeter = 2 * (b.w + b.h);
    const covered = walls.filter((o) => o.x === b.x || o.y === b.y || o.x + o.w === b.x + b.w || o.y + o.h === b.y + b.h).reduce((s, o) => s + Math.max(o.w, o.h), 0);
    assert.ok(perimeter - covered > 2 * C.PLAYER_R * 2, 'two doorways');
  }
});

test('collision pushes players out of rocks and walls, and rays hit them', () => {
  const p = { x: 105, y: 100, r: 20 };
  assert.ok(pushOut(p, { shape: 'circle', x: 100, y: 100, r: 30 }));
  assert.ok(Math.hypot(p.x - 100, p.y - 100) >= 49.99);
  const q = { x: 52, y: 10, r: 20 };
  assert.ok(pushOut(q, { shape: 'rect', x: 0, y: 0, w: 50, h: 50 }));
  assert.ok(!circleHits({ shape: 'rect', x: 0, y: 0, w: 50, h: 50 }, q.x, q.y, q.r - 0.01));
  assert.ok(Math.abs(segCircle(0, 0, 100, 0, 50, 0, 10) - 0.4) < 1e-9);
  assert.equal(segCircle(0, 0, 100, 0, 50, 30, 10), -1);
  assert.ok(Math.abs(segRect(0, 25, 100, 25, 40, 0, 20, 50) - 0.4) < 1e-9);
  assert.equal(segRect(0, 80, 100, 80, 40, 0, 20, 50), -1);
});

test('the zone shrinks in phases, each circle inside the last, down to nothing', () => {
  const z = new Zone(new RNG(3), C.WORLD);
  let prev = { ...z.cur }, t = 0;
  const phases = [];
  while (z.stage !== 'final' && t < 2000) {
    const before = z.phase;
    z.step(0.5); t += 0.5;
    if (z.phase !== before) {
      assert.ok(Math.hypot(z.cur.x - prev.x, z.cur.y - prev.y) + z.cur.r <= prev.r + 1, 'inside the last circle');
      phases.push(Math.round(z.cur.r));
      prev = { ...z.cur };
    }
  }
  assert.deepEqual(phases, C.ZONE.map((p) => p.r));
  const total = C.ZONE.reduce((s, p) => s + p.wait + p.shrink, 0);
  assert.ok(Math.abs(t - total) <= 1, `${t} vs ${total}`);
  assert.ok(z.outside(z.cur.x + 1, z.cur.y));
});

function duel() {
  const g = new Game({ seed: 5, bots: 1, human: true });
  const [me, bot] = g.players;
  bot.brain = null; bot.isBot = false; // hold still
  me.x = 1000; me.y = 1000; bot.x = 1200; bot.y = 1000;
  g.grid.query(900, 900, 1300, 1100).forEach((o) => { o.dead = true; });
  g.map.bushes.length = 0;
  g.loot.length = 0;
  return { g, me, bot };
}

test('guns: pick up by walking over, shoot, hit, armour reduces damage, reload', () => {
  const { g, me, bot } = duel();
  g.loot.push({ id: 9001, kind: 'gun', type: 'rifle', mag: 30, x: me.x, y: me.y }, { id: 9002, kind: 'ammo', type: '556', amount: 60, x: me.x, y: me.y });
  g.step(1 / 60, { aim: 0 });
  assert.equal(me.slots[1]?.type, 'rifle');
  assert.equal(me.active, 1);
  assert.equal(me.ammo['556'], 60);
  for (let i = 0; i < 30; i++) g.step(1 / 60, { aim: 0 }); // switching delay
  const before = bot.hp;
  for (let i = 0; i < 10; i++) g.step(1 / 60, { aim: 0, fire: true });
  for (let i = 0; i < 10; i++) g.step(1 / 60, { aim: 0 });
  const unarmoured = before - bot.hp;
  assert.ok(unarmoured >= C.WEAPONS.rifle.dmg, `took ${unarmoured}`);
  assert.ok(me.damage > 0 && me.slots[1].mag < 30);
  // armour
  bot.hp = 100; bot.vest = 3; bot.helmet = 3;
  g.damage(bot, 100, me, 'rifle');
  assert.ok(Math.abs(bot.hp - 100 * (C.VEST[3] + C.HELMET[3])) < 1e-6);
  // reload
  const mag = me.slots[1].mag, reserve = me.ammo['556'];
  g.step(1 / 60, { aim: 0, reload: true });
  for (let i = 0; i < 60 * 2.3; i++) g.step(1 / 60, { aim: 0 });
  assert.equal(me.slots[1].mag, 30);
  assert.equal(me.ammo['556'], reserve - (30 - mag));
});

test('a kill drops loot, goes in the feed, and ends a two-player match', () => {
  const { g, me, bot } = duel();
  bot.slots[1] = { type: 'smg', mag: 12 };
  bot.ammo['9mm'] = 40;
  bot.items.bandage = 3;
  g.damage(bot, 500, me, 'pistol');
  assert.ok(!bot.alive);
  assert.equal(me.kills, 1);
  assert.equal(g.feed.at(-1).victim, bot.name);
  assert.equal(g.feed.at(-1).how, 'Marker P9');
  assert.ok(g.loot.some((l) => l.kind === 'gun' && l.type === 'smg' && l.mag === 12));
  assert.ok(g.loot.some((l) => l.kind === 'ammo' && l.amount === 40));
  assert.ok(g.over);
  assert.equal(g.winner, me);
  assert.equal(me.placement, 1);
  assert.equal(bot.placement, 2);
});

test('healing takes time, has a cap for bandages, and firing cancels it', () => {
  const { g, me } = duel();
  me.hp = 50; me.items.bandage = 2; me.items.medkit = 1;
  g.step(1 / 60, { heal: 'bandage' });
  assert.equal(me.action?.kind, 'heal');
  for (let i = 0; i < 60 * 2.3; i++) g.step(1 / 60, {});
  assert.equal(me.hp, 65);
  me.hp = 70;
  g.step(1 / 60, { heal: 'bandage' });
  for (let i = 0; i < 60 * 2.3; i++) g.step(1 / 60, {});
  assert.equal(me.hp, 75, 'bandages stop at 75');
  g.step(1 / 60, { heal: 'medkit' });
  g.step(1 / 60, { fire: true, aim: 0 });
  assert.equal(me.action, null, 'firing stopped the medkit');
  assert.equal(me.items.medkit, 1);
});

test('the F key swaps the gun in hand for one on the ground', () => {
  const { g, me } = duel();
  me.slots[1] = { type: 'pistol', mag: 3 };
  me.slots[2] = { type: 'smg', mag: 20 };
  me.active = 1;
  g.loot.push({ id: 9100, kind: 'gun', type: 'dmr', mag: 5, x: me.x + 10, y: me.y });
  g.step(1 / 60, {});
  assert.equal(me.slots[1].type, 'pistol', 'no free slot: not picked up automatically');
  g.step(1 / 60, { interact: true });
  assert.equal(me.slots[1].type, 'dmr');
  assert.ok(g.loot.some((l) => l.kind === 'gun' && l.type === 'pistol' && l.mag === 3), 'old gun dropped');
});

test('crates break into loot and barrels explode', () => {
  const g = new Game({ seed: 9, bots: 3, human: true });
  const crate = g.map.obstacles.find((o) => o.kind === 'crate');
  const n = g.loot.length;
  g.hitObstacle(crate, 999, g.human);
  assert.ok(crate.dead && g.loot.length > n);
  const barrel = g.map.obstacles.find((o) => o.kind === 'barrel');
  const p = g.players[1];
  p.x = barrel.x + 60; p.y = barrel.y;
  g.hitObstacle(barrel, 999, g.human);
  assert.ok(barrel.dead && p.hp < 100);
});

test('bots-only matches end with one winner, spread out over a few minutes', () => {
  for (const seed of [1, 2]) {
    const g = new Game({ seed, bots: 39, human: false });
    while (!g.over && g.time < 600) g.step(1 / 30);
    assert.ok(g.over, `seed ${seed} ended`);
    assert.equal(g.aliveCount(), 1);
    assert.equal(g.feed.length, g.total - 1);
    assert.ok(g.players.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
    const placements = g.players.map((p) => p.placement).sort((a, b) => a - b);
    assert.deepEqual(placements, Array.from({ length: g.total }, (_, i) => i + 1));
    const half = g.feed[19].t;
    assert.ok(half > 35, `half the lobby gone by ${half.toFixed(0)} s`);
    assert.ok(g.time > 100 && g.time < 420, `match lasted ${g.time.toFixed(0)} s`);
    assert.ok(g.feed.some((f) => f.how !== 'the zone'), 'bots shoot each other');
  }
});
