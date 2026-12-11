// Sound effects made on the fly with Web Audio: no audio files.
const SHOT = {
  pistol: { f: 1900, q: 0.9, dur: 0.12, vol: 0.45, thump: 0 },
  smg: { f: 2300, q: 0.9, dur: 0.08, vol: 0.32, thump: 0 },
  shotgun: { f: 900, q: 0.7, dur: 0.28, vol: 0.75, thump: 90 },
  rifle: { f: 1500, q: 1, dur: 0.12, vol: 0.45, thump: 0 },
  dmr: { f: 700, q: 0.8, dur: 0.4, vol: 0.85, thump: 70 },
};

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    try { this.muted = localStorage.getItem('shrinkfall.muted') === '1'; } catch (e) { /* storage blocked */ }
    this.shotsThisFrame = 0;
  }

  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setMuted(m) {
    this.muted = m;
    try { localStorage.setItem('shrinkfall.muted', m ? '1' : '0'); } catch (e) { /* storage blocked */ }
  }

  frame() { this.shotsThisFrame = 0; }

  noiseBurst(freq, q, dur, vol, type = 'bandpass') {
    const c = this.ctx, t = c.currentTime;
    const src = c.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = c.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f); f.connect(g); g.connect(this.master);
    src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
  }

  tone(type, f0, f1, dur, vol) {
    const c = this.ctx, t = c.currentTime;
    const o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + dur + 0.02);
  }

  /** dist: world units from the listener; far sounds are quieter, very far ones are skipped. */
  play(kind, dist = 0, weapon) {
    if (this.muted || !this.ctx) return;
    const v = Math.max(0, 1 - dist / 1500);
    if (v < 0.04) return;
    if (kind === 'shot') {
      if (++this.shotsThisFrame > 6) return;
      const s = SHOT[weapon] || SHOT.pistol;
      this.noiseBurst(s.f, s.q, s.dur, s.vol * v);
      if (s.thump) this.tone('sine', s.thump * 2, s.thump * 0.6, s.dur, 0.5 * v);
    } else if (kind === 'hit') this.tone('triangle', 260, 90, 0.08, 0.35 * v);
    else if (kind === 'punch') this.noiseBurst(400, 1, 0.06, 0.4 * v, 'lowpass');
    else if (kind === 'explode') { this.noiseBurst(300, 0.5, 0.9, 1 * v, 'lowpass'); this.tone('sine', 120, 35, 0.7, 0.7 * v); }
    else if (kind === 'break') this.noiseBurst(700, 0.8, 0.18, 0.5 * v);
    else if (kind === 'pickup') this.tone('square', 660, 990, 0.07, 0.12 * v);
    else if (kind === 'reload') { this.noiseBurst(3000, 4, 0.04, 0.25 * v); setTimeout(() => this.ctx && this.noiseBurst(2400, 4, 0.05, 0.25 * v), 120); }
    else if (kind === 'empty') this.noiseBurst(4000, 6, 0.03, 0.25 * v);
    else if (kind === 'heal') this.tone('sine', 520, 780, 0.18, 0.18 * v);
    else if (kind === 'kill') this.tone('sawtooth', 180, 60, 0.25, 0.18 * v);
    else if (kind === 'zone') { this.tone('sine', 440, 440, 0.25, 0.25); setTimeout(() => this.ctx && this.tone('sine', 330, 330, 0.35, 0.25), 280); }
  }
}
