// Tuning: the island, weapons, items, the zone and the bots.

export const WORLD = 3200; // the island is WORLD x WORLD units
export const PLAYER_R = 22;
export const BASE_SPEED = 300; // units per second
export const HUMAN_COLOR = '#f2c14e';

export const AMMO = {
  '9mm': { name: '9mm', color: '#e3b04b', max: 180, pack: 30 },
  '12g': { name: '12 gauge', color: '#d0563f', max: 45, pack: 10 },
  '556': { name: '5.56', color: '#5fa86a', max: 150, pack: 30 },
  '762': { name: '7.62', color: '#4f83c2', max: 40, pack: 10 },
};

// spread is the half-angle in radians; move scales walking speed while it's in hand.
export const WEAPONS = {
  fists: { name: 'Fists', melee: true, dmg: 22, cooldown: 0.32, range: 62, arc: 1.0, move: 1, len: 0, rank: 0 },
  pistol: { name: 'Marker P9', ammo: '9mm', dmg: 15, cooldown: 0.17, mag: 15, reload: 1.3, spread: 0.045, speed: 1700, range: 750, pellets: 1, move: 1, len: 24, width: 7, tracer: '#ffe9a8', rank: 1, sound: 'pistol' },
  smg: { name: 'Hornet SMG', ammo: '9mm', dmg: 11, cooldown: 0.075, mag: 30, reload: 1.8, spread: 0.11, speed: 1700, range: 620, pellets: 1, move: 1, len: 34, width: 8, tracer: '#ffe9a8', rank: 3, sound: 'smg' },
  shotgun: { name: 'Breacher 12', ammo: '12g', dmg: 9, cooldown: 0.85, mag: 5, reload: 2.4, spread: 0.19, speed: 1500, range: 380, pellets: 8, move: 0.95, len: 42, width: 9, tracer: '#ffc9a0', rank: 3, sound: 'shotgun' },
  rifle: { name: 'Kestrel AR', ammo: '556', dmg: 16, cooldown: 0.105, mag: 30, reload: 2.1, spread: 0.05, speed: 2100, range: 950, pellets: 1, move: 0.95, len: 46, width: 8, tracer: '#c9ffd0', rank: 4, sound: 'rifle' },
  dmr: { name: 'Longreach', ammo: '762', dmg: 58, cooldown: 1.25, mag: 5, reload: 2.8, spread: 0.008, speed: 2800, range: 1700, pellets: 1, move: 0.9, len: 58, width: 8, tracer: '#cfe2ff', rank: 4, sound: 'dmr' },
};
export const GUNS = ['pistol', 'smg', 'shotgun', 'rifle', 'dmr'];

export const HEALS = {
  bandage: { name: 'Bandage', heal: 15, cap: 75, time: 2.2, max: 15, pack: 5 },
  medkit: { name: 'Medkit', heal: 100, cap: 100, time: 5, max: 4, pack: 1 },
};
// Share of bullet damage taken off by each level of vest and helmet.
export const VEST = [0, 0.2, 0.3, 0.42];
export const HELMET = [0, 0.08, 0.12, 0.16];
// World units visible from top to bottom of the screen with each scope.
export const SCOPE_VIEW = { 1: 1000, 2: 1250, 4: 1600 };

// The zone: wait, then shrink over `shrink` seconds to radius r. dps hurts anyone outside.
export const ZONE_START_R = 2400;
export const ZONE = [
  { wait: 45, shrink: 30, r: 1300, dps: 1.5 },
  { wait: 35, shrink: 25, r: 760, dps: 3 },
  { wait: 28, shrink: 22, r: 420, dps: 5 },
  { wait: 22, shrink: 18, r: 200, dps: 8 },
  { wait: 18, shrink: 16, r: 0, dps: 14 },
];
export const ZONE_FINAL_DPS = 25;

export const LOOT_TABLE = [
  ['gun:pistol', 14], ['gun:smg', 10], ['gun:shotgun', 10], ['gun:rifle', 8], ['gun:dmr', 3],
  ['ammo:9mm', 10], ['ammo:12g', 6], ['ammo:556', 8], ['ammo:762', 4],
  ['heal:bandage', 16], ['heal:medkit', 5],
  ['vest:1', 8], ['vest:2', 5], ['vest:3', 1.5],
  ['helmet:1', 8], ['helmet:2', 5], ['helmet:3', 1.5],
  ['scope:2', 5], ['scope:4', 1.5],
];

// Bots: aim error (radians), reaction time before the first shot, how far they see,
// how much they lead a moving target, and an extra pause between shots.
export const DIFFICULTY = {
  easy: { aim: 0.17, react: 0.7, view: 760, lead: 0.3, fireGap: 0.22, turn: 6 },
  normal: { aim: 0.12, react: 0.4, view: 860, lead: 0.6, fireGap: 0.1, turn: 9 },
  hard: { aim: 0.05, react: 0.22, view: 960, lead: 0.9, fireGap: 0.04, turn: 13 },
};

export const BOT_NAMES = [
  'Moss', 'Pike', 'Juniper', 'Rook', 'Tansy', 'Bram', 'Wren', 'Quill', 'Sorrel', 'Flint', 'Hazel', 'Corvo', 'Nettle',
  'Basil', 'Ember', 'Thatch', 'Rowan', 'Marrow', 'Sable', 'Pippin', 'Dusk', 'Larch', 'Clover', 'Gale', 'Bryony', 'Cobble',
  'Fennel', 'Heron', 'Ivo', 'Kestrel', 'Lumen', 'Mire', 'Nox', 'Oriel', 'Pebble', 'Ruse', 'Saffron', 'Tarn', 'Umber',
  'Vetch', 'Wick', 'Yarrow', 'Zephyr', 'Alder', 'Birch', 'Cinder', 'Drift', 'Echo', 'Fable', 'Gorse', 'Holly', 'Inkcap',
  'Jasper', 'Knot', 'Loam', 'Murk', 'Nimbus', 'Onyx', 'Plume', 'Quarry', 'Rill', 'Spindle', 'Thorn', 'Vale',
];
