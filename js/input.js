// Keyboard and mouse, or two thumbsticks and buttons on a touch screen.
const KEYS = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
};

export class Input {
  constructor(canvas) {
    this.keys = new Set();
    this.edges = new Set();
    this.mouse = { x: innerWidth / 2 + 100, y: innerHeight / 2, down: false };
    this.wheel = 0;
    this.touch = { used: false, move: null, aim: null };
    const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target?.tagName);
    addEventListener('keydown', (e) => {
      if (typing(e)) return;
      if (!this.keys.has(e.code)) this.edges.add(e.code);
      this.keys.add(e.code);
      if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; });
    canvas.addEventListener('mousemove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    canvas.addEventListener('mousedown', (e) => { if (e.button === 0) this.mouse.down = true; this.mouse.x = e.clientX; this.mouse.y = e.clientY; });
    addEventListener('mouseup', (e) => { if (e.button === 0) this.mouse.down = false; });
    canvas.addEventListener('wheel', (e) => { this.wheel += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // Touch: left half of the screen moves, right half aims (and fires when pushed far).
    const stick = (t) => ({ id: t.identifier, ox: t.clientX, oy: t.clientY, x: t.clientX, y: t.clientY });
    canvas.addEventListener('touchstart', (e) => {
      this.touch.used = true;
      for (const t of e.changedTouches) {
        if (t.clientX < innerWidth / 2 && !this.touch.move) this.touch.move = stick(t);
        else if (t.clientX >= innerWidth / 2 && !this.touch.aim) this.touch.aim = stick(t);
      }
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        for (const s of [this.touch.move, this.touch.aim]) if (s && s.id === t.identifier) { s.x = t.clientX; s.y = t.clientY; }
      }
      e.preventDefault();
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) {
        if (this.touch.move?.id === t.identifier) this.touch.move = null;
        if (this.touch.aim?.id === t.identifier) this.touch.aim = null;
      }
    };
    canvas.addEventListener('touchend', end);
    canvas.addEventListener('touchcancel', end);
  }

  /** A button on screen (touch) or in the HUD acts like a key press. */
  press(code) { this.edges.add(code); }
  down(name) { return KEYS[name].some((k) => this.keys.has(k)); }
  hit(...codes) { return codes.some((c) => this.edges.has(c)); }

  /** This frame's controls. (cx, cy): your player on screen, in CSS pixels. Clears one-off presses. */
  read(cx, cy) {
    let mx = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    let my = (this.down('down') ? 1 : 0) - (this.down('up') ? 1 : 0);
    let aim = Math.atan2(this.mouse.y - cy, this.mouse.x - cx);
    let fire = this.mouse.down;
    const t = this.touch;
    if (t.move) {
      const dx = t.move.x - t.move.ox, dy = t.move.y - t.move.oy, d = Math.hypot(dx, dy);
      if (d > 6) { mx = dx / Math.max(d, 55); my = dy / Math.max(d, 55); }
    }
    if (t.aim) {
      const dx = t.aim.x - t.aim.ox, dy = t.aim.y - t.aim.oy, d = Math.hypot(dx, dy);
      if (d > 8) aim = Math.atan2(dy, dx);
      fire = d > 38;
    } else if (t.used && !this.mouse.down) fire = false;
    const inp = {
      mx, my, aim, fire,
      reload: this.hit('KeyR'),
      interact: this.hit('KeyF', 'KeyE'),
      heal: this.hit('Digit4', 'KeyH') ? 'bandage' : this.hit('Digit5', 'KeyJ') ? 'medkit' : null,
      slot: this.hit('Digit1') ? 1 : this.hit('Digit2') ? 2 : this.hit('Digit3') ? 0 : null,
      swapLast: this.hit('KeyQ'),
      cycle: this.wheel,
      map: this.hit('KeyM', 'Tab'),
      pause: this.hit('Escape', 'KeyP'),
    };
    this.wheel = 0;
    this.edges.clear();
    return inp;
  }
}
