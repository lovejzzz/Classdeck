// A canvas that keeps the shapes instead of the pixels: draw on it like a 2D context, get triangles. Sharp at any distance.
import { T } from "./engine.js";
const TAU = Math.PI * 2, C = new T.Color();
export class Vec {
  constructor() { this.pos = []; this.col = []; this.kind = []; this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; this.subs = []; this.fillStyle = "#000"; this.strokeStyle = "#000"; this.lineWidth = 1; this.lineCap = this.lineJoin = "round"; this.globalAlpha = 1; this.k = 0; }
  save() { this.stack.push([this.m.slice(), this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.k]); }
  restore() { [this.m, this.fillStyle, this.strokeStyle, this.lineWidth, this.globalAlpha, this.k] = this.stack.pop(); }
  mul(a, b, c, d, e, f) { const m = this.m; this.m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; }
  translate(x, y) { this.mul(1, 0, 0, 1, x, y); } scale(x, y) { this.mul(x, 0, 0, y, 0, 0); } rotate(a) { const c = Math.cos(a), s = Math.sin(a); this.mul(c, s, -s, c, 0, 0); }
  clip() { this.k = 1; } // the only clip there is: "under the ridge", done in the shader
  beginPath() { this.subs = []; } get p() { return this.subs.at(-1); }
  moveTo(x, y) { this.subs.push([[x, y]]); } lineTo(x, y) { this.p ? this.p.push([x, y]) : this.moveTo(x, y); }
  closePath() { const p = this.p; if (p) { p.closed = true; } }
  quadraticCurveTo(a, b, x, y) { const [u, v] = this.p.at(-1); for (let i = 1; i <= 18; i++) { const t = i / 18, s = 1 - t; this.p.push([s * s * u + 2 * s * t * a + t * t * x, s * s * v + 2 * s * t * b + t * t * y]); } }
  bezierCurveTo(a, b, c, d, x, y) { const [u, v] = this.p.at(-1); for (let i = 1; i <= 24; i++) { const t = i / 24, s = 1 - t; this.p.push([s * s * s * u + 3 * s * s * t * a + 3 * s * t * t * c + t * t * t * x, s * s * s * v + 3 * s * s * t * b + 3 * s * t * t * d + t * t * t * y]); } }
  ellipse(x, y, rx, ry, rot, a, b, ccw) { let d = b - a; if (ccw ? d > 0 : d < 0) d += ccw ? -TAU : TAU; d = Math.max(-TAU, Math.min(TAU, d)); const full = Math.abs(d) > TAU - 1e-4, n = Math.max(6, Math.ceil(Math.abs(d) / TAU * 72)); if (full) this.subs.push([]); else if (!this.p) this.subs.push([]); const c = Math.cos(rot), s = Math.sin(rot); for (let i = 0; i <= n - (full ? 1 : 0); i++) { const q = a + d * i / n, u = rx * Math.cos(q), v = ry * Math.sin(q); this.p.push([x + u * c - v * s, y + u * s + v * c]); } if (full) this.p.closed = true; }
  arc(x, y, r, a, b, ccw) { this.ellipse(x, y, r, r, 0, a, b, ccw); }
  roundRect(x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); this.subs.push([]); for (const [cx, cy, a] of [[x + w - r, y + r, -1], [x + w - r, y + h - r, 0], [x + r, y + h - r, 1], [x + r, y + r, 2]]) for (let i = 0; i <= 8; i++) { const q = (a + i / 8) * Math.PI / 2; this.p.push([cx + r * Math.cos(q), cy + r * Math.sin(q)]); } this.p.closed = true; }
  tri(st, ...v) { const dots = typeof st === "object", m = this.m; C.set(dots ? st.dots : st); for (const [x, y] of v) { this.pos.push(m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5], 0); this.col.push(C.r, C.g, C.b, this.globalAlpha); this.kind.push(dots ? 2 : this.k); } }
  fill() { for (const s of this.subs) { const q = s.filter((a, i) => { const b = s[(i + 1) % s.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]) > 1e-6; }); if (q.length < 3) continue; const v = q.map((a) => new T.Vector2(...a)); for (const f of T.ShapeUtils.triangulateShape(v, [])) this.tri(this.fillStyle, ...f.map((i) => [v[i].x, v[i].y])); } }
  fillRect(x, y, w, h) { this.tri(this.fillStyle, [x, y], [x + w, y], [x + w, y + h], [x, y], [x + w, y + h], [x, y + h]); }
  stroke() {
    const h = this.lineWidth / 2, st = this.strokeStyle, fan = (p) => { const n = 18; for (let i = 0; i < n; i++) { const a = i / n * TAU, b = (i + 1) / n * TAU; this.tri(st, p, [p[0] + h * Math.cos(a), p[1] + h * Math.sin(a)], [p[0] + h * Math.cos(b), p[1] + h * Math.sin(b)]); } };
    for (const s of this.subs) { const q = s.filter((a, i) => !i || Math.hypot(a[0] - s[i - 1][0], a[1] - s[i - 1][1]) > 1e-6); if (s.closed && q.length > 2) q.push(q[0]); if (q.length < 2) { if (q.length) fan(q[0]); continue; }
      const N = []; for (let i = 0; i < q.length - 1; i++) { const dx = q[i + 1][0] - q[i][0], dy = q[i + 1][1] - q[i][1], l = Math.hypot(dx, dy); N.push([-dy / l * h, dx / l * h]); }
      const at = (i, k) => { const a = N[k], b = N[i === k ? k - 1 : k + 1]; if (!b) return a; const c = (a[0] * b[0] + a[1] * b[1]) / (h * h); if (c < .94) return a; const x = a[0] + b[0], y = a[1] + b[1], z = 2 * h * h / (x * x + y * y); return [x * z, y * z]; };
      N.forEach((n, i) => { const a = at(i, i), b = at(i + 1, i), P = q[i], R = q[i + 1]; this.tri(st, [P[0] - a[0], P[1] - a[1]], [R[0] - b[0], R[1] - b[1]], [R[0] + b[0], R[1] + b[1]], [P[0] - a[0], P[1] - a[1]], [R[0] + b[0], R[1] + b[1]], [P[0] + a[0], P[1] + a[1]]); if (i && (n[0] * N[i - 1][0] + n[1] * N[i - 1][1]) / (h * h) < .94) fan(P); });
      if (!s.closed) { fan(q[0]); fan(q.at(-1)); } else fan(q[0]); }
  }
  /** Cut every triangle along x = 0, so the shape can fold there. */
  crease() { const P = this.pos, L = this.col, K = this.kind; this.pos = []; this.col = []; this.kind = []; for (let i = 0; i < P.length / 3; i += 3) { const v = [0, 1, 2].map((k) => [P[(i + k) * 3], P[(i + k) * 3 + 1]]), c = L.slice(i * 4, i * 4 + 4); for (const s of [1, -1]) { const o = []; v.forEach((a, k) => { const b = v[(k + 1) % 3]; if (a[0] * s >= 0) o.push(a); if (a[0] * b[0] < 0) { const f = a[0] / (a[0] - b[0]); o.push([0, a[1] + (b[1] - a[1]) * f]); } }); for (let k = 1; k < o.length - 1; k++) for (const q of [o[0], o[k], o[k + 1]]) { this.pos.push(q[0] || s * 1e-5, q[1], 0); this.col.push(...c); this.kind.push(K[i]); } } } }
  geo(copies) { const g = copies ? new T.InstancedBufferGeometry() : new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute("ink", new T.BufferAttribute(new Float32Array(this.col), 4)); g.setAttribute("kind", new T.BufferAttribute(new Float32Array(this.kind), 1)); if (copies) { g.instanceCount = copies.length; g.setAttribute("tile", new T.InstancedBufferAttribute(new Float32Array(copies), 1)); } return g; }
}
