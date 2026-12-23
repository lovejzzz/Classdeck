// 造星, the paper: two sheets of stiff facets, really crushed. The crushing is worked out once at load (inextensible edges, folds that
// keep their crease, layers that can't pass through each other, a space that shrinks round them) and kept as positions over time, so any
// moment can be read back. One mesh carries the pack, the ball and the young planet: nothing is ever swapped for something that looks different.
import { T, RNG, PW, PH, cl, lerp } from "./engine.js";
const s3 = (a) => { a = cl(a); return a * a * (3 - 2 * a); };
const h2 = (x, y) => { const q = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return q - Math.floor(q); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), a = s3(x - i), b = s3(y - j); return lerp(lerp(h2(i, j), h2(i + 1, j), a), lerp(h2(i, j + 1), h2(i + 1, j + 1), a), b); };
const puff = (x, y) => { const c = Math.abs(x * 2 - 1); return Math.pow(Math.max(0, 1 - Math.pow(c, 2.6)), .62) * s3(y / .2) * s3((1 - y) / .24) * .34; };
/** Triangles between scattered points (Bowyer–Watson). */
function delaunay(P) {
  const n = P.length, A = P.concat([[-9, -9], [21, -9], [-9, 21]]), cc = (a, b, c) => { const [ax, ay] = A[a], [bx, by] = A[b], [cx, cy] = A[c], d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)), a2 = ax * ax + ay * ay, b2 = bx * bx + by * by, c2 = cx * cx + cy * cy, x = (a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by)) / d, y = (a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)) / d; return [a, b, c, x, y, (ax - x) ** 2 + (ay - y) ** 2]; };
  let F = [cc(n, n + 1, n + 2)];
  for (let i = 0; i < n; i++) { const [x, y] = A[i], E = new Map(), keep = []; for (const f of F) { if ((x - f[3]) ** 2 + (y - f[4]) ** 2 < f[5]) for (const [a, b] of [[f[0], f[1]], [f[1], f[2]], [f[2], f[0]]]) { const k = Math.min(a, b) * 4096 + Math.max(a, b); E.has(k) ? E.set(k, null) : E.set(k, [a, b]); } else keep.push(f); } F = keep; for (const e of E.values()) if (e) F.push(cc(e[0], e[1], i)); }
  return F.filter((f) => f[0] < n && f[1] < n && f[2] < n).map((f) => { const [a, b, c] = f, k = (A[b][0] - A[a][0]) * (A[c][1] - A[a][1]) - (A[b][1] - A[a][1]) * (A[c][0] - A[a][0]); return Math.abs(k) < 1e-6 ? null : k > 0 ? [a, b, c] : [a, c, b]; }).filter(Boolean);
}
export const STEPS = 84; let CR;
export function crush() {
  if (CR) return CR; const rnd = RNG(77), step = .30, q = [], tri = [], NB = [], put = (x, y) => q.push([x, y]) - 1;
  const nx = Math.round(PW / step), ny = Math.round(PH / step); for (let i = 0; i <= nx; i++) { NB.push(put(i / nx, 0)); NB.push(put(i / nx, 1)); } for (let j = 1; j < ny; j++) { NB.push(put(0, j / ny)); NB.push(put(1, j / ny)); }
  const side = q.map(() => 0);
  for (const s of [1, -1]) { // each sheet has its own scatter of points; the sealed edge is shared
    const own = [...NB]; for (let j = 1; j < ny; j++) for (let i = 0; i <= nx; i++) { const x = (i + (j % 2 ? .5 : 0) + (rnd() - .5) * .75) / nx, y = (j + (rnd() - .5) * .75) / ny; if (x < .045 || x > .955 || y < .03 || y > .97) continue; own.push(put(x, y)); side.push(s); }
    for (const t of delaunay(own.map((i) => [q[i][0] * PW, q[i][1] * PH]))) { const v = t.map((k) => own[k]); tri.push(s > 0 ? [...v, 1] : [v[0], v[2], v[1], -1]); }
  }
  const n = q.length, P = new Float32Array(n * 3), O = new Float32Array(n * 3), F = new Float32Array(n * 3 * STEPS), R0 = [], w = q.map(() => rnd());
  q.forEach(([x, y], i) => { P.set([(x - .5) * PW, (y - .5) * PH, puff(x, y) * side[i]], i * 3); }); const P0 = P.slice(); O.set(P);
  const D = (i, j, A = P) => Math.hypot(A[i * 3] - A[j * 3], A[i * 3 + 1] - A[j * 3 + 1], A[i * 3 + 2] - A[j * 3 + 2]), ed = new Map(), E = [], H = [];
  for (const t of tri) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3], key = Math.min(a, b) * 4096 + Math.max(a, b), o = ed.get(key); if (o === undefined) { ed.set(key, c); E.push([a, b, D(a, b)]); } else H.push([o, c, D(o, c)]); }
  const pull = (i, j, r, k) => { const a = i * 3, b = j * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], d = Math.sqrt(x * x + y * y + z * z) || 1e-6, f = (d - r) / d * .5 * k; P[a] += x * f; P[a + 1] += y * f; P[a + 2] += z * f; P[b] -= x * f; P[b + 1] -= y * f; P[b + 2] -= z * f; };
  const gap = .235, G = 34, head = new Int32Array(G * G * G), next = new Int32Array(n), where = new Int32Array(n), near = [], ax = (v) => Math.max(1, Math.min(G - 2, Math.floor(v / gap) + G / 2)), at = (i) => ax(P[i * 3]) + G * (ax(P[i * 3 + 1]) + G * ax(P[i * 3 + 2])); for (let u = -1; u < 2; u++) for (let v = -1; v < 2; v++) for (let e = -1; e < 2; e++) near.push(u + G * (v + G * e));
  F.set(P, 0);
  for (let s = 1; s < STEPS; s++) {
    const k = s / (STEPS - 1), Rc = lerp(3.15, .985, 1 - Math.pow(1 - k, 1.55)), wob = .34 * (1 - k) * (1 - k);
    for (let i = 0; i < n; i++) { const a = i * 3; let x = P[a], y = P[a + 1], z = P[a + 2]; const vx = (x - O[a]) * .80, vy = (y - O[a + 1]) * .80, vz = (z - O[a + 2]) * .80; O[a] = x; O[a + 1] = y; O[a + 2] = z;
      const push = .020 * Math.sin(Math.PI * Math.min(1, k * 2.4)) * Math.sin(P0[a + 1] * 1.5 + P0[a] * .8 + .7) + .012 * (vn(P0[a] * 1.1 + 9, P0[a + 1] * 1.1) - .5) * (k < .5 ? 1 : 0); x += vx - x * .0035; y += vy - y * .006; z += vz - z * .0035 + push; P[a] = x; P[a + 1] = y; P[a + 2] = z; }
    for (let it = 0; it < 9; it++) {
      for (const [a, b, r] of E) pull(a, b, r, .92); for (const h of H) pull(h[0], h[1], h[2], .10);
      for (let i = 0; i < n; i++) { const a = i * 3, r = Math.sqrt(P[a] * P[a] + P[a + 1] * P[a + 1] + P[a + 2] * P[a + 2]) || 1, m = Rc * (1 + wob * (vn(P[a] / r * 1.6 + 5, P[a + 1] / r * 1.6 + P[a + 2] / r * 1.3 + 5) - .55)); if (r > m) { const f = lerp(1, m / r, .55); P[a] *= f; P[a + 1] *= f; P[a + 2] *= f; } }
      if (it % 3 === 1) { head.fill(-1); for (let i = 0; i < n; i++) { const c = at(i); next[i] = head[c]; head[c] = i; where[i] = c; }
        for (let i = 0; i < n; i++) for (const o of near) for (let j = head[where[i] + o]; j >= 0; j = next[j]) if (j > i) { const a = i * 3, b = j * 3, x = P[a] - P[b], y = P[a + 1] - P[b + 1], z = P[a + 2] - P[b + 2], d = x * x + y * y + z * z; if (d < gap * gap) { const r = Math.min(gap, D(i, j, P0)); if (d < r * r) pull(i, j, r, .45); } } }
    }
    for (const h of H) h[2] = lerp(h[2], D(h[0], h[1]), .10); // a fold keeps its crease
    F.set(P, s * n * 3);
  }
  // The ball's own size, so the planet can be exactly as big.
  const r = []; for (let i = 0; i < n; i++) r.push(Math.hypot(P[i * 3], P[i * 3 + 1], P[i * 3 + 2])); r.sort((a, b) => a - b);
  // Drawn finer than it is bent: every facet cut into 25.
  const M = 5, vs = (M + 1) * (M + 2) / 2, id = new Float32Array(tri.length * vs * 4), ba = new Float32Array(tri.length * vs * 3), I = new Uint32Array(tri.length * M * M * 3); let v = 0, m = 0;
  for (const t of tri) { const b0 = v, at = (i, j) => b0 + i * (M + 1) - i * (i - 1) / 2 + j; for (let i = 0; i <= M; i++) for (let j = 0; j <= M - i; j++) { id.set([t[0], t[1], t[2], t[3]], v * 4); ba.set([1 - (i + j) / M, i / M, j / M], v * 3); v++; } for (let i = 0; i < M; i++) for (let j = 0; j < M - i; j++) { I.set([at(i, j), at(i + 1, j), at(i, j + 1)], m); m += 3; if (j < M - i - 1) { I.set([at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], m); m += 3; } } }
  return (CR = { n, q, tri, F, id, ba, I, H, R: r[Math.floor(n * .985)] });
}
/** The facets at crushing k (0…1), written into a small texture: row 0 = place + how sharply it is folded there, row 1 = the soft normal, row 2 = uv. */
export function sheet() {
  const C = crush(), { n, F, tri } = C, d = new Float32Array(n * 4 * 3), tx = new T.DataTexture(d, n, 3, T.RGBAFormat, T.FloatType), N = new Float32Array(n * 4); C.q.forEach(([x, y], i) => d.set([x, y, 0, 0], (n * 2 + i) * 4)); let had = -1;
  const set = (k) => { if (k === had) return; had = k; const x = cl(k) * (STEPS - 1), i = Math.min(STEPS - 2, Math.floor(x)), f = x - i, a = Math.max(0, i - 1) * n * 3, b = i * n * 3, c = (i + 1) * n * 3, e = Math.min(STEPS - 1, i + 2) * n * 3, f2 = f * f, f3 = f2 * f, A = -.5 * f3 + f2 - .5 * f, B = 1.5 * f3 - 2.5 * f2 + 1, G = -1.5 * f3 + 2 * f2 + .5 * f, H = .5 * f3 - .5 * f2;
    for (let j = 0; j < n; j++) for (let o = 0; o < 3; o++) { const g = j * 3 + o; d[j * 4 + o] = F[a + g] * A + F[b + g] * B + F[c + g] * G + F[e + g] * H; } N.fill(0);
    for (const t of tri) { const [p, q, r] = [t[0] * 4, t[1] * 4, t[2] * 4], ax = d[q] - d[p], ay = d[q + 1] - d[p + 1], az = d[q + 2] - d[p + 2], bx = d[r] - d[p], by = d[r + 1] - d[p + 1], bz = d[r + 2] - d[p + 2]; let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; for (const v of [p, q, r]) { N[v] += nx; N[v + 1] += ny; N[v + 2] += nz; N[v + 3]++; } }
    for (let j = 0; j < n; j++) { const o = j * 4, l = Math.hypot(N[o], N[o + 1], N[o + 2]) || 1; d[o + 3] = 1 - l / N[o + 3]; d[n * 4 + o] = N[o] / l; d[n * 4 + o + 1] = N[o + 1] / l; d[n * 4 + o + 2] = N[o + 2] / l; } tx.needsUpdate = true; };
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(C.ba, 3)); g.setAttribute("tri", new T.BufferAttribute(C.id, 4)); g.setIndex(new T.BufferAttribute(C.I, 1)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(C.ba.length).fill(.577), 3)); return { g, tx, set, R: C.R };
}
