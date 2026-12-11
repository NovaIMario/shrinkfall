// Collision and ray tests for circles (players, rocks, trees, barrels) and boxes (walls, crates).

export class Grid {
  constructor(size, cell = 128) {
    this.cell = cell;
    this.n = Math.ceil(size / cell) + 2;
    this.cells = Array.from({ length: this.n * this.n }, () => []);
    this.stamp = 0;
  }
  idx(v) { return Math.max(0, Math.min(this.n - 1, Math.floor(v / this.cell) + 1)); }
  insert(o) {
    const [x0, y0, x1, y1] = bounds(o);
    for (let cy = this.idx(y0); cy <= this.idx(y1); cy++) for (let cx = this.idx(x0); cx <= this.idx(x1); cx++) this.cells[cy * this.n + cx].push(o);
  }
  /** Live objects whose cells touch the box. Reuses `out`. */
  query(x0, y0, x1, y1, out = []) {
    out.length = 0;
    const s = ++this.stamp;
    for (let cy = this.idx(y0), ey = this.idx(y1); cy <= ey; cy++) {
      for (let cx = this.idx(x0), ex = this.idx(x1); cx <= ex; cx++) {
        for (const o of this.cells[cy * this.n + cx]) {
          if (o._s === s || o.dead) continue;
          o._s = s;
          out.push(o);
        }
      }
    }
    return out;
  }
}

export function bounds(o) {
  return o.shape === 'circle' ? [o.x - o.r, o.y - o.r, o.x + o.r, o.y + o.r] : [o.x, o.y, o.x + o.w, o.y + o.h];
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** Does a circle at (x, y) with radius r overlap obstacle o? */
export function circleHits(o, x, y, r) {
  if (o.shape === 'circle') return (o.x - x) ** 2 + (o.y - y) ** 2 < (o.r + r) ** 2;
  const nx = clamp(x, o.x, o.x + o.w), ny = clamp(y, o.y, o.y + o.h);
  return (x - nx) ** 2 + (y - ny) ** 2 < r * r;
}

/** Push circle p ({x, y, r}) out of obstacle o. True if it moved. */
export function pushOut(p, o) {
  if (o.shape === 'circle') {
    let dx = p.x - o.x, dy = p.y - o.y;
    const min = p.r + o.r, d2 = dx * dx + dy * dy;
    if (d2 >= min * min) return false;
    let d = Math.sqrt(d2);
    if (d < 1e-6) { dx = 1; dy = 0; d = 1; }
    p.x = o.x + (dx / d) * min;
    p.y = o.y + (dy / d) * min;
    return true;
  }
  const nx = clamp(p.x, o.x, o.x + o.w), ny = clamp(p.y, o.y, o.y + o.h);
  const dx = p.x - nx, dy = p.y - ny, d2 = dx * dx + dy * dy;
  if (d2 >= p.r * p.r) return false;
  if (d2 > 1e-9) {
    const d = Math.sqrt(d2);
    p.x = nx + (dx / d) * p.r;
    p.y = ny + (dy / d) * p.r;
    return true;
  }
  // Centre inside the box: leave by the nearest side.
  const l = p.x - o.x, r = o.x + o.w - p.x, t = p.y - o.y, b = o.y + o.h - p.y;
  const m = Math.min(l, r, t, b);
  if (m === l) p.x = o.x - p.r;
  else if (m === r) p.x = o.x + o.w + p.r;
  else if (m === t) p.y = o.y - p.r;
  else p.y = o.y + o.h + p.r;
  return true;
}

/** First t in [0, 1] where segment (x0,y0)-(x1,y1) enters the circle, or -1. 0 if it starts inside. */
export function segCircle(x0, y0, x1, y1, cx, cy, r) {
  const dx = x1 - x0, dy = y1 - y0, fx = x0 - cx, fy = y0 - cy;
  const c = fx * fx + fy * fy - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dy * dy;
  if (a < 1e-12) return -1;
  const b = 2 * (fx * dx + fy * dy);
  const disc = b * b - 4 * a * c;
  if (disc < 0) return -1;
  const t = (-b - Math.sqrt(disc)) / (2 * a);
  return t >= 0 && t <= 1 ? t : -1;
}

/** First t in [0, 1] where the segment enters the box, or -1. */
export function segRect(x0, y0, x1, y1, rx, ry, rw, rh) {
  let tmin = 0, tmax = 1;
  const d = [x1 - x0, y1 - y0], p = [x0, y0], lo = [rx, ry], hi = [rx + rw, ry + rh];
  for (let i = 0; i < 2; i++) {
    if (Math.abs(d[i]) < 1e-9) {
      if (p[i] < lo[i] || p[i] > hi[i]) return -1;
    } else {
      let t1 = (lo[i] - p[i]) / d[i], t2 = (hi[i] - p[i]) / d[i];
      if (t1 > t2) [t1, t2] = [t2, t1];
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return -1;
    }
  }
  return tmin;
}

export function segObstacle(x0, y0, x1, y1, o) {
  return o.shape === 'circle' ? segCircle(x0, y0, x1, y1, o.x, o.y, o.r) : segRect(x0, y0, x1, y1, o.x, o.y, o.w, o.h);
}
