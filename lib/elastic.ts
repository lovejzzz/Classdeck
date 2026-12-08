// The map's wires as elastic bands (map-wire-ideas.html option 3, elastic-snap-ideas.html "In the air"): taut and straight,
// thinner the more they're stretched; a new one twangs as it catches; cut, each half springs back to its own natural
// length as rubber does (a wave runs down it, it whips past its diamond, bounces out and wobbles) while it's drawn into
// its diamond, gone in about 0.95 s.

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
type P = { x: number; y: number };

/** A band's width at a stretched length: thinner the longer it is (px, at the map's own scale). */
export const bandWidth = (len: number) => clamp(3.4 * Math.sqrt(150 / Math.max(len, 1)), 1.1, 3.6);

/** A band through its points (two, or three when it's hooked round a peg), the middle of its last stretch pushed sideways
 *  by `off` (its twang): straight stretches, the last a quadratic through its shifted middle. */
export function bandPath(pts: P[], off = 0) {
  const a = pts[pts.length - 2], b = pts[pts.length - 1];
  const L = Math.hypot(b.x - a.x, b.y - a.y) || 1, nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L;
  const cx = (a.x + b.x) / 2 + nx * off * 2, cy = (a.y + b.y) / 2 + ny * off * 2;
  const head = pts.slice(0, -1).map((q, i) => `${i ? "L" : "M"} ${q.x.toFixed(1)} ${q.y.toFixed(1)}`).join(" ");
  return `${head} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`;
}
export const polyLength = (pts: P[]) => pts.slice(1).reduce((s, q, i) => s + Math.hypot(q.x - pts[i].x, q.y - pts[i].y), 0);
/** The point a fraction f along a band, and the band's direction there (degrees). */
export function along(pts: P[], f: number) {
  let left = polyLength(pts) * clamp(f, 0, 1);
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], d = Math.hypot(b.x - a.x, b.y - a.y);
    if (left <= d || i === pts.length - 1) { const t = d ? clamp(left / d, 0, 1) : 0; return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, deg: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI }; }
    left -= d;
  }
  return { ...pts[pts.length - 1], deg: 0 };
}
/** How far along a band (0–1) the point nearest q is. */
export function nearestF(pts: P[], q: P) {
  const total = polyLength(pts) || 1; let best = Infinity, at = 0, s = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy || 1, t = clamp(((q.x - a.x) * dx + (q.y - a.y) * dy) / l2, 0, 1);
    const d = Math.hypot(a.x + dx * t - q.x, a.y + dy * t - q.y), seg = Math.sqrt(l2);
    if (d < best) { best = d; at = (s + seg * t) / total; }
    s += seg;
  }
  return at;
}
/** The stretch of a band from its start to a fraction f along it. */
export function upTo(pts: P[], f: number) {
  const end = along(pts, f), out = [pts[0]]; let left = polyLength(pts) * clamp(f, 0, 1);
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); if (left <= d) break; out.push(pts[i]); left -= d; }
  out.push({ x: end.x, y: end.y });
  return out;
}

/** How far the middle of a band is pushed sideways t s after it caught: a quick shiver (15 Hz) that dies in ~0.4 s. */
export const twang = (t: number, amp = 9) => amp * Math.exp(-t / 0.13) * Math.sin(t * 2 * Math.PI * 15);

/** The physics of one half (XPBD chain), as on the ideas page: damping 5/s, stretch compliance 6e-5, bending 9e-5. */
export const IN_THE_AIR = { damp: 5, comp: 6e-5, bend: 9e-5 };

/** One half of a cut band: a chain of small masses held at its diamond, its other end free (the cut). */
export class Chain {
  n: number;
  p: { x: number; y: number; px: number; py: number }[] = [];
  r: number;
  r0: number;
  rStart: number;
  h = 1 / 960;
  /** `path`: from its diamond (held) to the cut (free), round a peg if it went round one. */
  constructor(path: P[], n: number, restTotal: number, private o = IN_THE_AIR, seed = 1) {
    this.n = n;
    const L = polyLength(path) || 1;
    let s = seed;
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647 - 0.5);
    // (A hair's breadth of unevenness, so it can buckle as real rubber does.)
    for (let i = 0; i <= n; i++) {
      const q = along(path, i / n), r = (q.deg * Math.PI) / 180, j = i && i < n ? rnd() * 0.6 : 0;
      const x = q.x - Math.sin(r) * j, y = q.y + Math.cos(r) * j;
      this.p.push({ x, y, px: x, py: y });
    }
    this.r = this.rStart = restTotal / n;
    this.r0 = L / n;
  }
  step(dt: number, a: P) {
    const { p, n, o } = this, sub = 16, h = dt / sub, keep = Math.exp(-o.damp * h);
    this.h = h;
    const aS = o.comp / (h * h), aB = o.bend / (h * h), bendRest = 2 * this.r;
    for (let s = 0; s < sub; s++) {
      p[0].x = p[0].px = a.x; p[0].y = p[0].py = a.y;
      for (let i = 1; i <= n; i++) { const q = p[i], vx = (q.x - q.px) * keep, vy = (q.y - q.py) * keep; q.px = q.x; q.py = q.y; q.x += vx; q.y += vy; }
      for (let i = 0; i < n; i++) {
        const u = p[i], v = p[i + 1], dx = v.x - u.x, dy = v.y - u.y, d = Math.hypot(dx, dy) || 1e-6, wu = i === 0 ? 0 : 1, dl = -(d - this.r) / (wu + 1 + aS);
        u.x -= (dx / d) * dl * wu; u.y -= (dy / d) * dl * wu; v.x += (dx / d) * dl; v.y += (dy / d) * dl;
      }
      for (let i = 1; i < n; i++) {
        const u = p[i - 1], v = p[i + 1], dx = v.x - u.x, dy = v.y - u.y, d = Math.hypot(dx, dy) || 1e-6, wu = i - 1 === 0 ? 0 : 1, dl = -(d - bendRest) / (wu + 1 + aB);
        u.x -= (dx / d) * dl * wu; u.y -= (dy / d) * dl * wu; v.x += (dx / d) * dl; v.y += (dy / d) * dl;
      }
    }
    for (const q of p) if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) { q.x = q.px = a.x; q.y = q.py = a.y; }
  }
  /** Its outline: thick where it has relaxed (it keeps its volume), tapering at the cut end. */
  shape(w0: number) {
    const { p, n } = this, ws: number[] = [];
    for (let i = 0; i < n; i++) { const u = p[i], v = p[i + 1], d = Math.max(Math.hypot(v.x - u.x, v.y - u.y), this.r * 0.35); ws.push(Math.min(w0 * Math.sqrt(this.r0 / d), w0 * 2.6)); }
    const L: string[] = [], R: string[] = [];
    for (let i = 0; i <= n; i++) {
      const a = p[Math.max(0, i - 1)], b = p[Math.min(n, i + 1)], dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      const w = (i === n ? ws[n - 1] * 0.55 : ws[Math.min(i, n - 1)]) / 2;
      L.push(`${(p[i].x - (dy / d) * w).toFixed(1)} ${(p[i].y + (dx / d) * w).toFixed(1)}`);
      R.push(`${(p[i].x + (dy / d) * w).toFixed(1)} ${(p[i].y - (dx / d) * w).toFixed(1)}`);
    }
    // Through its points as a smooth curve (each point a control, the curve passing midway between them), so it reads
    // as rubber, not as a line of straight bits with corners.
    return `M ${L[0]} ${smooth(L)} L ${R.reverse()[0]} ${smooth(R)} Z`;
  }
}

/** The rest of a path through "x y" points, smoothly: a curve from midpoint to midpoint, each point its control. */
function smooth(q: string[]) {
  const n = q.map((t) => t.split(" ").map(Number));
  if (n.length < 3) return n.slice(1).map((t) => `L ${t[0]} ${t[1]}`).join(" ");
  const mid = (u: number[], v: number[]) => `${((u[0] + v[0]) / 2).toFixed(1)} ${((u[1] + v[1]) / 2).toFixed(1)}`;
  let d = `L ${mid(n[0], n[1])}`;
  for (let i = 1; i < n.length - 1; i++) d += ` Q ${n[i][0]} ${n[i][1]} ${mid(n[i], n[i + 1])}`;
  return `${d} L ${n[n.length - 1][0]} ${n[n.length - 1][1]}`;
}

/** How much of a cut half (and of its diamond) is left `age` s after the cut: slowly at first, so the bounce shows, then
 *  faster; nothing after 0.95 s. Both the half's natural length and its diamond's opacity follow it, so they go together. */
export const leftAfterCut = (age: number) => { const k = clamp((age - 0.05) / 0.9, 0, 1); return Math.max(0, 1 - k * k); };
export const CUT_MS = 950;
