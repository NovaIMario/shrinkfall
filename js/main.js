// The page: menu (with a live bots-only match behind it), playing, results, spectating, pause.
import { Game } from './game.js';
import { Renderer, Minimap } from './render.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import * as C from './config.js';

const $ = (id) => document.getElementById(id);
const STEP = 1 / 60;
const canvas = $('game');
const renderer = new Renderer(canvas);
const input = new Input(canvas);
const sound = new Sound();

let game = null, minimap = null, mode = 'menu', focus = null, acc = 0, last = performance.now();
let fast = false, lastSlot = 1, bigMap = false, endShown = false, zoneKey = '', toastT = 0;

const settings = { name: '', players: 40, difficulty: 'normal' };
try { Object.assign(settings, JSON.parse(localStorage.getItem('shrinkfall.settings') || '{}')); } catch (e) { /* storage blocked */ }
const saveSettings = () => { try { localStorage.setItem('shrinkfall.settings', JSON.stringify(settings)); } catch (e) { /* storage blocked */ } };

const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const setText = (el, s) => { if (el._t !== s) { el._t = s; el.textContent = s; } };
const setHTML = (el, s) => { if (el._h !== s) { el._h = s; el.innerHTML = s; } };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const isTouch = () => input.touch.used || matchMedia('(pointer: coarse)').matches;

// ---------------------------------------------------------------- menu
function seg(id, key, cast) {
  const box = $(id);
  const paint = () => box.querySelectorAll('button').forEach((b) => b.classList.toggle('on', String(settings[key]) === b.dataset.v));
  box.querySelectorAll('button').forEach((b) => { b.onclick = () => { settings[key] = cast(b.dataset.v); saveSettings(); paint(); }; });
  paint();
}
seg('segPlayers', 'players', Number);
seg('segDiff', 'difficulty', String);
$('name').value = settings.name;
$('name').oninput = () => { settings.name = $('name').value.trim().slice(0, 14); saveSettings(); };
const paintMute = () => { const t = sound.muted ? 'Sound: off' : 'Sound: on'; $('muteMenu').textContent = t; $('mutePause').textContent = t; };
$('muteMenu').onclick = $('mutePause').onclick = () => { sound.setMuted(!sound.muted); paintMute(); };
paintMute();

function demo() {
  game = new Game({ seed: (Math.random() * 2 ** 31) >>> 0, bots: 30, human: false, difficulty: 'normal' });
  minimap = new Minimap(game.map);
  renderer.cam = null;
  renderer.fx = [];
  focus = game.players[0];
  endShown = false;
}

function toMenu() {
  mode = 'menu';
  fast = false;
  bigMap = false;
  document.body.classList.add('menu');
  for (const id of ['hud', 'result', 'pause', 'spectate', 'bigmap']) $(id).hidden = true;
  $('menu').hidden = false;
  demo();
}

function start() {
  sound.unlock();
  game = new Game({ seed: (Math.random() * 2 ** 31) >>> 0, bots: settings.players - 1, difficulty: settings.difficulty, name: settings.name || 'You' });
  minimap = new Minimap(game.map);
  renderer.cam = null;
  renderer.fx = [];
  renderer.roof.clear();
  focus = game.human;
  mode = 'play';
  fast = false;
  bigMap = false;
  endShown = false;
  zoneKey = '';
  lastSlot = 1;
  acc = 0;
  document.body.classList.remove('menu');
  for (const id of ['menu', 'result', 'pause', 'spectate', 'bigmap']) $(id).hidden = true;
  $('hud').hidden = false;
  $('touch').hidden = !isTouch();
  toast('Loot up. The zone starts closing soon.', 3);
}

$('play').onclick = start;
$('rAgain').onclick = start;
$('rMenu').onclick = toMenu;
$('quit').onclick = toMenu;
$('resume').onclick = () => togglePause(false);
$('pauseBtn').onclick = () => togglePause(true);
$('minimap').onclick = () => toggleBig();
$('bigmap').onclick = () => toggleBig(false);
$('rSpectate').onclick = () => {
  mode = 'spectate';
  $('result').hidden = true;
  $('spectate').hidden = false;
  focus = game.byId.get(game.human.killedBy) || nextAlive();
};
$('specNext').onclick = () => { focus = nextAlive(focus); };
$('specFast').onclick = () => { fast = !fast; $('specFast').classList.toggle('on', fast); };
$('specLeave').onclick = toMenu;
for (const b of document.querySelectorAll('#touch button')) b.addEventListener('pointerdown', (e) => { input.press(b.dataset.key); e.preventDefault(); });

function togglePause(on = mode === 'play') {
  if (on && mode === 'play') { mode = 'paused'; $('pause').hidden = false; }
  else if (!on && mode === 'paused') { mode = 'play'; $('pause').hidden = true; last = performance.now(); }
}
function toggleBig(on = !bigMap) {
  if (mode === 'menu') return;
  bigMap = on;
  $('bigmap').hidden = !on;
}
addEventListener('resize', () => renderer.resize());
document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'play') togglePause(true); });

function nextAlive(after) {
  const alive = game.players.filter((p) => p.alive);
  if (!alive.length) return focus;
  const i = after ? alive.indexOf(after) : -1;
  return alive[(i + 1) % alive.length];
}

function toast(text, secs = 2.2) {
  setText($('toast'), text);
  $('toast').hidden = false;
  toastT = secs;
}

// ---------------------------------------------------------------- results
function showResult() {
  const me = game.human, won = me.alive && game.over;
  const killer = game.byId.get(me.killedBy);
  setText($('rank'), `#${me.placement || 1}`);
  if (won) {
    setText($('resultTitle'), 'Last one standing');
    setText($('resultLine'), `You outlasted ${game.total - 1} other players.`);
  } else if (game.over && mode === 'spectate') {
    setText($('resultTitle'), `${game.winner.name} won`);
    setText($('resultLine'), `You placed #${me.placement} of ${game.total}.`);
  } else {
    setText($('resultTitle'), killer ? `Eliminated by ${killer.name}` : 'Caught by the zone');
    const how = game.feed.find((f) => f.victimId === me.id)?.how;
    setText($('resultLine'), `${killer && how ? `${how}. ` : ''}${game.aliveCount()} players left.`);
  }
  setText($('rKills'), String(me.kills));
  setText($('rDamage'), String(Math.round(me.damage)));
  setText($('rTime'), fmt(me.alive ? game.time : me.diedAt));
  $('rSpectate').hidden = won || game.over;
  $('result').hidden = false;
  $('spectate').hidden = true;
}

function checkState() {
  if (mode === 'menu') {
    if (!focus?.alive) focus = game.byId.get(focus?.killedBy) || nextAlive();
    if (game.over && game.time - (focus?.diedAt || 0) > 5 && game.time > 1 && !game.players.some((p) => p.alive && p !== game.winner)) {
      if (!endShown) { endShown = game.time; }
      if (game.time - endShown > 4) demo();
    }
    return;
  }
  const me = game.human;
  if (mode === 'play' && (!me.alive || game.over)) {
    mode = me.alive ? 'won' : 'dead';
    bigMap = false; $('bigmap').hidden = true;
    showResult();
  }
  if (mode === 'spectate') {
    if (!focus?.alive && !game.over) focus = game.byId.get(focus?.killedBy) || nextAlive();
    if (game.over && !endShown) { endShown = true; fast = false; showResult(); }
  }
}

// ---------------------------------------------------------------- events: sound and messages
function handleEvents(events) {
  const me = game.human;
  for (const e of events) {
    const d = focus ? Math.hypot(e.x - focus.x, e.y - focus.y) : 0;
    const mine = focus && (e.id === focus.id || e.by === focus.id);
    switch (e.type) {
      case 'shot': sound.play('shot', d, e.weapon); break;
      case 'hit': if (mine) sound.play('hit', 0); break;
      case 'punch': sound.play('punch', d); break;
      case 'explode': sound.play('explode', d); break;
      case 'break': sound.play('break', d); break;
      case 'pickup': case 'reload': case 'empty': case 'heal': if (e.id === focus?.id) sound.play(e.type, 0); break;
      case 'kill':
        if (me && e.by === me.id && mode === 'play') {
          sound.play('kill', 0);
          toast(`You eliminated ${game.byId.get(e.id).name}`);
        }
        break;
      default:
    }
  }
  const z = game.zone, key = `${z.phase}:${z.stage}`;
  if (key !== zoneKey) {
    if (zoneKey && z.stage === 'shrink' && mode !== 'menu') { sound.play('zone'); toast('The zone is closing!'); }
    zoneKey = key;
  }
}

// ---------------------------------------------------------------- HUD
function hud(dt) {
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').hidden = true;
  if (mode === 'menu') return;
  const me = game.human, z = game.zone, view = focus || me;
  setText($('alive'), `${game.aliveCount()} alive`);
  setText($('kills'), `${view.kills} kill${view.kills === 1 ? '' : 's'}`);
  const outside = view.alive && z.outside(view.x, view.y);
  setText($('zoneMsg'), outside ? 'Outside the zone! Get to safety' : z.stage === 'wait' ? `Zone closes in ${fmt(Math.max(0, z.t))}` : z.stage === 'shrink' ? `Zone closing · ${fmt(Math.max(0, z.t))}` : 'Final zone');
  $('zoneMsg').classList.toggle('warn', outside || z.stage === 'shrink');

  const feed = game.feed.filter((f) => game.time - f.t < 7).slice(-5);
  setHTML($('feed'), feed.map((f) => `<div class="${f.killerId === me?.id || f.victimId === me?.id ? 'me' : ''}">${f.killer ? `${esc(f.killer)} <i>[${esc(f.how)}]</i> ${esc(f.victim)}` : `${esc(f.victim)} <i>was taken by ${esc(f.how)}</i>`}</div>`).join(''));

  if (mode === 'spectate') setText($('specName'), `Spectating ${view.name} · ${view.kills} kill${view.kills === 1 ? '' : 's'}`);

  const p = view;
  const s = p.slots[p.active], w = C.WEAPONS[s.type];
  setText($('mag'), w.melee ? '—' : String(s.mag));
  setText($('reserve'), w.melee ? '' : `/ ${p.ammo[w.ammo]}`);
  setHTML($('slots'), [1, 2, 0].map((i) => {
    const sl = p.slots[i];
    const ww = sl && C.WEAPONS[sl.type];
    const key = i === 0 ? 3 : i;
    if (!sl) return `<div class="empty" data-slot="${i}"><span>${key} · empty</span></div>`;
    return `<div class="${p.active === i ? 'on' : ''}" data-slot="${i}"><span>${key} · ${esc(ww.name)}</span>${ww.melee ? '' : `<small>${sl.mag}/${ww.mag} · ${C.AMMO[ww.ammo].name}</small>`}</div>`;
  }).join(''));
  setHTML($('items'), `<span class="${p.items.bandage ? '' : 'none'}">4 · Bandage ×${p.items.bandage}</span><span class="${p.items.medkit ? '' : 'none'}">5 · Medkit ×${p.items.medkit}</span>`);
  setHTML($('gear'), [p.vest ? `<span>Vest ${p.vest}</span>` : '', p.helmet ? `<span>Helmet ${p.helmet}</span>` : '', p.scope > 1 ? `<span>${p.scope}× scope</span>` : ''].join(''));
  const hp = Math.max(0, Math.ceil(p.hp));
  $('hpFill').style.width = `${hp}%`;
  $('hpFill').classList.toggle('low', hp <= 30);
  setText($('hpText'), String(hp));
  if (p.action) {
    $('action').hidden = false;
    setText($('actionLabel'), p.action.kind === 'reload' ? 'Reloading…' : `Using ${C.HEALS[p.action.item].name.toLowerCase()}…`);
    $('actionFill').style.width = `${100 * (1 - p.action.t / p.action.total)}%`;
  } else $('action').hidden = true;
  const gun = mode === 'play' && me.alive ? game.nearestGun(me) : null;
  if (gun) {
    setHTML($('prompt'), `<kbd>F</kbd> ${me.slots.some((x) => x?.type === gun.type) ? 'Swap for another' : me.slots[1] && me.slots[2] || me.active > 0 && me.slots[me.active] ? 'Swap for' : 'Pick up'} ${esc(C.WEAPONS[gun.type].name)}`);
    $('prompt').hidden = false;
  } else $('prompt').hidden = true;
}
$('slots').addEventListener('pointerdown', (e) => {
  const d = e.target.closest('[data-slot]');
  if (d) input.press(['Digit3', 'Digit1', 'Digit2'][Number(d.dataset.slot)]);
});

// ---------------------------------------------------------------- loop
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  sound.frame();
  const at = renderer.cam && focus ? renderer.screenOf(focus.x, focus.y) : { x: innerWidth / 2, y: innerHeight / 2 };
  const inp = input.read(at.x, at.y);
  if (inp.pause) togglePause(mode === 'play');
  if (inp.map) toggleBig();
  if (mode !== 'paused') {
    let human;
    if (mode === 'play' && game.human?.alive) {
      const me = game.human;
      if (inp.swapLast && me.slots[lastSlot]) inp.slot = lastSlot;
      if (inp.slot != null && inp.slot !== me.active && me.slots[inp.slot]) lastSlot = me.active;
      if (inp.cycle) lastSlot = me.active;
      human = { ...inp, cycle: Math.sign(inp.cycle) };
    }
    acc += dt * (fast ? 4 : 1);
    let n = 0;
    while (acc >= STEP && n < 16) {
      game.step(STEP, human);
      if (human) human = { ...human, reload: false, interact: false, heal: null, slot: null, cycle: 0 };
      acc -= STEP;
      n++;
    }
    if (n >= 16) acc = 0;
    handleEvents(game.drain());
    checkState();
  }
  renderer.draw(game, focus, dt, { crosshair: mode === 'play' && !input.touch.used ? input.mouse : null });
  minimap.draw($('minimap'), game, focus);
  if (bigMap) minimap.draw($('bigmapCanvas'), game, focus);
  hud(dt);
  requestAnimationFrame(frame);
}

toMenu();
requestAnimationFrame(frame);

// For scripted checks in the console.
window.shrinkfall = {
  get game() { return game; }, get mode() { return mode; }, get focus() { return focus; },
  start, toMenu, setFast(v) { fast = v; },
};
