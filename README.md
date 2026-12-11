# Shrinkfall

A top-down 2D battle royale that runs in the browser. You land on an island with up to 59 bots, loot guns, armour and heals, and try to be the last one standing as the zone closes in.

**Play:** https://novaimario.github.io/shrinkfall/

## How a match goes

- **Start.** Everyone starts with fists, spread across the island.
- **Loot.**
  - Guns, ammo, bandages, medkits, vests, helmets and scopes lie on the ground and in cabins.
  - Crates break open into more loot. Red barrels explode.
- **The zone.** After 45 seconds it starts to shrink, in five phases.
  - Anyone outside takes damage, more each phase.
  - The white ring on the map shows where the zone closes to next.
- **Cover.**
  - Bushes hide you until you shoot.
  - Cabin roofs hide whoever is inside from anyone outside.
  - Walls, rocks and tree trunks stop bullets.
- **Death.** When you're eliminated you see your placement, can spectate whoever got you (with fast-forward), or play again.

## Weapons and gear

| | Damage | Notes |
|---|---|---|
| Fists | 22 | Also break crates |
| Marker P9 (9mm) | 15 | Quick, accurate pistol |
| Hornet SMG (9mm) | 11 | Very fast, wide spread |
| Breacher 12 (12 gauge) | 9 × 8 pellets | Shotgun: deadly close up |
| Kestrel AR (5.56) | 16 | All-rounder |
| Longreach (7.62) | 58 | Slow marksman rifle, long range |

- **Vests and helmets** (levels 1–3) take off up to 42% and 16% of bullet damage.
- **Healing.** Bandages heal 15, up to 75. Medkits heal to 100. You move at half speed while healing, and firing stops it.
- **Scopes** (2×, 4×) let you see further.

## Controls

| Action | Keyboard and mouse |
|---|---|
| Move | WASD or the arrow keys |
| Aim and shoot | Mouse; click to fire |
| Reload | R |
| Pick up or swap a gun | F (ammo, heals, armour and scopes are picked up by walking over them) |
| Guns, fists | 1, 2 for guns; 3 for fists |
| Last weapon | Q |
| Cycle weapons | Scroll wheel |
| Bandage, medkit | 4, 5 |
| Big map | M |
| Pause | Esc |

**Touch:** left thumb moves, right thumb aims and fires when pushed out. Buttons on the right do the rest.

## Bots

Bots use the same controls and rules as you.

**What they do:**
- loot what they need, swap for better guns, and break crates;
- heal when hurt;
- pick a gun to suit the distance;
- strafe and keep their preferred range, and lead moving targets;
- shoot back when hit;
- head for the zone in time.

**How they see:**
- they need a clear line of sight;
- they can't see you in a bush unless you're close or shooting.

**Difficulty** (Easy, Normal, Hard) changes their aim, reaction time, turning speed and how far they see.

**Pacing:** early on they mostly loot. Each bot starts hunting at its own moment, so the lobby thins out over a 3–4 minute match rather than all at once.

## Development

No build step and no dependencies.
- `npm test` runs the Node tests: map generation, collision, the zone, weapons, armour, healing, loot, and whole bots-only matches.
- Serve the folder over HTTP to play locally (ES modules don't load from `file://`).
- `window.shrinkfall` in the console exposes the running game.

It's an original game in the battle royale genre; the name, island, art, weapons and code are its own.
