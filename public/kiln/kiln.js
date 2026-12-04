// Kiln — a declarative solid-modeling language for AI agents.
// Geometry kernel: Manifold (exact, guaranteed-manifold booleans). This file is the language,
// the JSON scene document (single source of truth), incremental evaluation and agent feedback.
// Works unchanged in Node and in the browser: createKiln(await ManifoldModule()).

export const SPEC = `Kiln (Z-up, units are yours; one statement per line, continue a chain with a leading "|").
Statements: name = expr | def name(a, b=1) = expr (your own shape or number; call it like any function, also after "|") | param name = value [min, max, step] | view cut = height (plan cut, display only) | view light = studio|day|dusk|overcast | view fog = 0…1 (volumetric fog with light shafts; 0.2 haze, 0.5 mist, 1 thick) | ? query(...) | # comment
Parts not used by another part are shown. Math: + - * / ^ ( ) sin cos tan sqrt abs min max pi deg.
Solids (centered on origin): box(x,y,z, r=0, chamfer=0) cyl(r,h, r2=, segs=, axis=z, fillet=0, chamfer=0) cone(r0,r1,h) sphere(r) torus(R,r)
  gear(teeth, module, h, bore=0, backlash=0.04) tube([(x,y,z),...], r) arc(radius, from, to, r, center=(x,y,z), plane=xz)
Lists: stair_profile(n, run, rise, thick=0.35) gives the (x,z) side outline of a stair, for extrude(…, width) | rot(90,0,0)
Solids from z=0 up: revolve([(r,z),...], angle=360) extrude(shape2d|[(x,y),...], h, twist=0, scale=1) thread(r, pitch, length, depth=)
Shapes 2D: circle(r) rect(w,h, r=0) ngon(n,r) poly([(x,y),...])   2D ops: offset(d) round(r) add cut move rot
Every primitive accepts at=(x,y,z) or at=[(..),(..)] (copies), z0= (put bottom at z), rot=(rx,ry,rz).
Ops (chain with |): add(b, at=) attaches (warns if it floats) · with(b, at=) groups separate objects · cut(b, at=) intersect(b) move(x,y,z) rot(rx,ry,rz) scale(s) mirror(x|y|z) sym(x|y|z)
  radial(n, r=0) array(n, (dx,dy,dz)) hull() round(r) (simple solids only) smooth(level=2, angle=50) clip((nx,ny,nz), d=0) z0(z) on(base)
  copies([(x,y,z),...], rot=deg|[deg,...]) scatter(n, (x0,y0,x1,y1), seed=, z=, spin=360, tilt=0, size=(min,max))
  mat(name, color=(r,g,b), metal=, rough=, glass=, emit=)  names pick a surface: wood ebony concrete stone plaster ruin tile fabric rubber leather
    steel brass aluminium black rust ceramic ivory plastic glass water ghost; emit>0 glows and lights the room
Queries: ? section(part, z)  ? gap(a, b)  ? volume(part)  ? bbox(part)
Feedback flags no-op cuts, floating (disconnected) adds and empty results. Booleans are exact: no nudging.`;

// ───────────────────────── tokenizer ─────────────────────────
function tokenize(src) {
  const toks = []; let i = 0, line = 1, depth = 0;
  const push = (t, v) => toks.push({ t, v, line });
  while (i < src.length) {
    const c = src[i];
    if (c === '#') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '\n') { if (depth === 0) push('nl'); line++; i++; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c) && /[0-9.]/.test(src[i + 1] ?? '') || /[0-9]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(src.slice(i));
      push('num', parseFloat(m[0])); i += m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
      push('id', m[0]); i += m[0].length; continue;
    }
    if (c === '"' || c === "'") {
      const j = src.indexOf(c, i + 1); if (j < 0) throw err(line, 'unterminated string');
      push('str', src.slice(i + 1, j)); i = j + 1; continue;
    }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) depth = Math.max(0, depth - 1);
    if ('()[],=|+-*/^?'.includes(c)) { push(c); i++; continue; }
    throw err(line, `unexpected character "${c}"`);
  }
  push('nl'); push('eof');
  // a line starting with "|" continues the previous statement
  return toks.filter((t, k) => !(t.t === 'nl' && toks.slice(k + 1).find(u => u.t !== 'nl')?.t === '|'));
}
function err(line, msg) { const e = new Error(`line ${line}: ${msg}`); e.line = line; return e; }

// ───────────────────────── parser → JSON document ─────────────────────────
export function parse(src) {
  const T = tokenize(src); let p = 0;
  const peek = () => T[p], next = () => T[p++];
  const show = k => k.t === 'nl' ? 'the end of the line' : k.t === 'eof' ? 'the end of the program' : `"${k.v ?? k.t}"`;
  const open = () => { let d = 0; for (let i = p - 1; i >= 0 && T[i].t !== 'nl'; i--) { if (')]'.includes(T[i].t)) d--; if ('(['.includes(T[i].t)) d++; } return d > 0; };
  const expect = t => { const k = next(); if (k.t !== t) throw err(k.line, `expected ${t === 'id' ? 'a name' : t === 'num' ? 'a number' : t === 'nl' ? 'the end of the line' : `"${t}"`} but found ${show(k)}${k.t === 'nl' && open() ? ' — is a ")" or "]" missing?' : ''}`); return k; };
  const doc = { kiln: 1, params: [], defs: [], parts: [], queries: [] };

  function primary() {
    const k = next();
    if (k.t === 'num') return { k: 'num', v: k.v };
    if (k.t === 'str') return { k: 'str', v: k.v };
    if (k.t === '(') {
      const items = [expr()];
      while (peek().t === ',') { next(); items.push(expr()); }
      expect(')');
      return items.length === 1 ? items[0] : { k: 'list', items };
    }
    if (k.t === '[') {
      const items = [];
      while (peek().t !== ']') { items.push(expr()); if (peek().t === ',') next(); else break; }
      expect(']'); return { k: 'list', items };
    }
    if (k.t === 'id') return peek().t === '(' ? call(k.v) : { k: 'ref', n: k.v, line: k.line };
    throw err(k.line, k.t === 'nl' || k.t === 'eof' ? `the line ends too early — is a value or a ")" missing?` : `unexpected "${k.v ?? k.t}"`);
  }
  function call(f) {
    const line = peek().line; expect('(');
    const node = { k: 'call', f, args: [], kw: {}, line };
    while (peek().t !== ')') {
      if (peek().t === 'id' && T[p + 1].t === '=') { const n = next().v; next(); node.kw[n] = expr(); }
      else node.args.push(expr());
      if (peek().t === ',') next(); else break;
    }
    expect(')'); return node;
  }
  function unary() {
    if (peek().t === '-') { next(); return { k: 'neg', a: unary() }; }
    const a = primary();
    if (peek().t === '^') { next(); return { k: 'bin', op: '^', a, b: unary() }; }
    return a;
  }
  function binary(sub, ops) {
    return () => { let a = sub(); while (ops.includes(peek().t)) { const op = next().t; a = { k: 'bin', op, a, b: sub() }; } return a; };
  }
  const mul = binary(unary, '*/'), add = binary(mul, '+-');
  function expr() {
    let a = add();
    while (peek().t === '|') {
      next(); const k = expect('id');
      const c = peek().t === '(' ? call(k.v) : { k: 'call', f: k.v, args: [], kw: {}, line: k.line };
      c.in = a; a = c;
    }
    return a;
  }
  while (peek().t !== 'eof') {
    const k = peek();
    if (k.t === 'nl') { next(); continue; }
    if (k.t === '?') { next(); doc.queries.push(expr()); expect('nl'); continue; }
    if (k.t === 'id' && k.v === 'view' && T[p + 1].t === 'id' && T[p + 2].t === '=') {
      next(); const key = next().v; next();
      if (key !== 'cut' && key !== 'light' && key !== 'fog') throw err(k.line, `unknown view setting "${key}" (use: view cut = height, view light = studio|day|dusk|overcast, view fog = 0…1)`);
      if (key === 'light') { const t = next(); if (!['studio', 'day', 'dusk', 'overcast'].includes(t.v)) throw err(k.line, 'view light is studio, day, dusk or overcast'); doc.view = { ...(doc.view || {}), light: t.v }; }
      else doc.view = { ...(doc.view || {}), [key]: expr() };
      expect('nl'); continue;
    }
    if (k.t === 'id' && k.v === 'def' && T[p + 1].t === 'id' && T[p + 2].t === '(') {
      next(); const name = next().v; next(); const params = [];
      while (peek().t !== ')') { const pn = expect('id').v, prm = { name: pn }; if (peek().t === '=') { next(); prm.default = expr(); } params.push(prm); if (peek().t === ',') next(); else break; }
      expect(')'); expect('=');
      if (doc.defs.some(d => d.name === name)) throw err(k.line, `def "${name}" is defined twice`);
      doc.defs.push({ name, params, body: expr(), line: k.line }); expect('nl'); continue;
    }
    if (k.t === 'id' && k.v === 'param') {
      next(); const name = expect('id').v; expect('=');
      const neg = peek().t === '-' ? (next(), -1) : 1;
      const value = neg * expect('num').v; const prm = { name, value };
      if (peek().t === '[') {
        next(); const r = [];
        while (peek().t !== ']') { const s = peek().t === '-' ? (next(), -1) : 1; r.push(s * expect('num').v); if (peek().t === ',') next(); }
        next(); [prm.min, prm.max, prm.step] = r;
      }
      doc.params.push(prm); expect('nl'); continue;
    }
    const name = expect('id').v; expect('='); const e = expr();
    if (doc.parts.some(q => q.name === name)) throw err(k.line, `"${name}" is defined twice`);
    doc.parts.push({ name, expr: e, line: k.line }); expect('nl');
  }
  return doc;
}

// ───────────────────────── printer: JSON document → source ─────────────────────────
const fmt = v => { const s = (+v.toFixed(6)).toString(); return s; };
export function print(doc) {
  const prec = { '+': 1, '-': 1, '*': 2, '/': 2, '^': 3 };
  const ex = (n, outer = 0) => {
    switch (n.k) {
      case 'num': return fmt(n.v);
      case 'str': return `"${n.v}"`;
      case 'ref': return n.n;
      case 'neg': return '-' + ex(n.a, 4);
      case 'list': return n.items.every(i => i.k !== 'list' || i.items.every(j => j.k === 'num'))
        && n.items.length <= 4 && n.items.every(i => i.k === 'num' || i.k === 'ref' || i.k === 'neg' || i.k === 'bin')
        ? `(${n.items.map(i => ex(i)).join(', ')})` : `[${n.items.map(i => ex(i)).join(', ')}]`;
      case 'bin': { const s = `${ex(n.a, prec[n.op])} ${n.op} ${ex(n.b, prec[n.op] + 1)}`; return prec[n.op] < outer ? `(${s})` : s; }
      case 'call': {
        const a = [...n.args.map(x => ex(x)), ...Object.entries(n.kw).map(([k, v]) => `${k}=${ex(v)}`)];
        const c = `${n.f}(${a.join(', ')})`;
        return n.in ? `${ex(n.in)}\n  | ${c}` : c;
      }
    }
  };
  const out = [];
  for (const q of doc.params) out.push(`param ${q.name} = ${fmt(q.value)}${q.min != null ? ` [${[q.min, q.max, q.step].filter(x => x != null).map(fmt).join(', ')}]` : ''}`);
  if (doc.params.length) out.push('');
  if (doc.view?.light) out.push(`view light = ${doc.view.light}`);
  if (doc.view?.cut) out.push(`view cut = ${ex(doc.view.cut)}`);
  if (doc.view?.fog) out.push(`view fog = ${ex(doc.view.fog)}`);
  for (const d of doc.defs ?? []) out.push(`def ${d.name}(${d.params.map(q => q.default ? `${q.name}=${ex(q.default)}` : q.name).join(', ')}) = ${ex(d.body)}`);
  for (const pt of doc.parts) out.push(`${pt.name} = ${ex(pt.expr)}`);
  for (const q of doc.queries) out.push(`? ${ex(q)}`);
  return out.join('\n') + '\n';
}

// ───────────────────────── JSON Patch (RFC 6902 subset) ─────────────────────────
export function applyPatch(doc, ops) {
  const d = structuredClone(doc);
  for (const op of ops) {
    const keys = op.path.split('/').slice(1).map(k => k.replace(/~1/g, '/').replace(/~0/g, '~'));
    // allow addressing parts and params by name: /parts/gear/expr
    let parent = d;
    for (let i = 0; i < keys.length - 1; i++) parent = step(parent, keys[i]);
    const last = keys.at(-1);
    if (op.op === 'replace' || op.op === 'add') {
      if (Array.isArray(parent)) { const i = last === '-' ? parent.length : idx(parent, last); op.op === 'add' ? parent.splice(i, 0, op.value) : (parent[i] = op.value); }
      else parent[last] = op.value;
    } else if (op.op === 'remove') {
      if (Array.isArray(parent)) parent.splice(idx(parent, last), 1); else delete parent[last];
    } else throw new Error(`patch op "${op.op}" not supported`);
  }
  return d;
  function idx(arr, k) { const i = /^\d+$/.test(k) ? +k : arr.findIndex(x => x.name === k); if (i < 0) throw new Error(`patch: no "${k}"`); return i; }
  function step(o, k) { return Array.isArray(o) ? o[idx(o, k)] : o[k]; }
}

// ───────────────────────── kernel binding ─────────────────────────
const MATERIALS = {
  steel: { color: [0.62, 0.64, 0.67], metal: 0.95, rough: 0.28 },
  brass: { color: [0.86, 0.66, 0.32], metal: 0.95, rough: 0.3 },
  black: { color: [0.06, 0.06, 0.07], metal: 0.3, rough: 0.45 },
  aluminium: { color: [0.8, 0.81, 0.83], metal: 0.9, rough: 0.35 },
  ceramic: { color: [0.93, 0.92, 0.89], metal: 0, rough: 0.25 },
  ivory: { color: [0.93, 0.89, 0.8], metal: 0, rough: 0.4 },
  ebony: { color: [0.08, 0.07, 0.07], metal: 0, rough: 0.3 },
  rubber: { color: [0.1, 0.1, 0.1], metal: 0, rough: 0.9 },
  glass: { color: [0.85, 0.92, 0.95], metal: 0, rough: 0.05, glass: 1 },
  ghost: { color: [0.92, 0.95, 1], metal: 0, rough: 0.15 },
  water: { color: [0.18, 0.5, 0.52], metal: 0, rough: 0.02, glass: 1 },
  concrete: { color: [0.86, 0.85, 0.82], metal: 0, rough: 0.85 },
  stone: { color: [0.55, 0.54, 0.51], metal: 0, rough: 0.9 },
  plaster: { color: [0.9, 0.89, 0.86], metal: 0, rough: 0.9 },
  fabric: { color: [0.45, 0.43, 0.41], metal: 0, rough: 0.95 },
  leather: { color: [0.42, 0.25, 0.15], metal: 0, rough: 0.55 },
  tile: { color: [0.85, 0.86, 0.84], metal: 0, rough: 0.35 },
  rust: { color: [0.42, 0.24, 0.14], metal: 0.4, rough: 0.85 },
  ruin: { color: [0.55, 0.54, 0.51], metal: 0, rough: 0.92 },
  wood: { color: [0.55, 0.36, 0.2], metal: 0, rough: 0.6 },
  plastic: { color: [0.9, 0.3, 0.2], metal: 0, rough: 0.45 },
};

export function createKiln(M) {
  M.setup();
  const { Manifold, CrossSection } = M;
  const SEG = 64; // default circle resolution

  class Solid { constructor(m, mat) { this.m = m; this.mat = mat; } }
  class Shape { constructor(cs) { this.cs = cs; } }

  // ── argument binding ──
  // spec: list of [name, default]; default undefined = required
  function bind(f, spec, args, kw, line) {
    const out = {}; const names = spec.map(s => s[0]);
    args.forEach((v, i) => { if (i >= spec.length) throw err(line, `${f}() takes at most ${spec.length} arguments`); out[names[i]] = v; });
    for (const [k, v] of Object.entries(kw)) {
      if (!names.includes(k)) throw err(line, `${f}() has no option "${k}" (options: ${names.join(', ')})`);
      out[k] = v;
    }
    for (const [n, d] of spec) if (out[n] === undefined) { if (d === undefined) throw err(line, `${f}() needs "${n}"`); out[n] = d; }
    return out;
  }
  const vec3 = (v, line, what) => {
    if (typeof v === 'number') return [v, v, v];
    if (Array.isArray(v) && v.length === 3 && v.every(x => typeof x === 'number')) return v;
    throw err(line, `${what} must be (x, y, z)`);
  };
  const pts = (v, line, dim) => {
    if (!Array.isArray(v) || !v.every(p => Array.isArray(p) && p.length === dim)) throw err(line, `expected a list of ${dim}D points`);
    return v;
  };
  const solid = (v, line, what = 'value') => { if (!(v instanceof Solid)) throw err(line, `${what} must be a 3D solid`); return v; };
  const shape2d = (v, line) => {
    if (v instanceof Shape) return v.cs;
    if (Array.isArray(v)) return new CrossSection([pts(v, line, 2)], 'NonZero');
    throw err(line, 'expected a 2D shape or a list of (x, y) points');
  };
  const axisVec = a => ({ x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }[a]);

  // common placement for primitives: rot → z0 → at (copies)
  const PLACE = [['at', null], ['z0', null], ['rot', null]];
  function place(m, a, line) {
    if (a.rot) m = m.rotate(vec3(a.rot, line, 'rot'));
    if (a.z0 != null) m = m.translate([0, 0, a.z0 - m.boundingBox().min[2]]);
    if (a.at) {
      const list = Array.isArray(a.at[0]) ? a.at : [a.at];
      const copies = list.map(p => m.translate(vec3(p, line, 'at')));
      m = copies.length === 1 ? copies[0] : Manifold.union(copies);
    }
    return m;
  }
  const segs = (r, s) => s || Math.max(24, Math.min(128, Math.round(SEG * Math.sqrt(Math.max(r, 0.05) / 0.5))));

  // Spur gear generated like a hobbing machine: a rack cutter rolls around the blank and is
  // subtracted at every step, so the involute flanks and the undercut come out exact.
  function gearSection(z, m, pa = 20, bl = 0.04) {
    const al = pa * Math.PI / 180, rp = m * z / 2, p = Math.PI * m, ra = rp + m;
    const yt = rp - 1.25 * m, yb = rp + 1.2 * m;
    const hw = y => p / 4 + bl * m / 2 - (rp - y) * Math.tan(al);
    const polys = [], steps = 20 * z;
    for (let i = 0; i < steps; i++) {
      const phi = 2 * Math.PI * i / steps, sft = ((rp * phi) % p + p) % p - p / 2, c = Math.cos(phi), sn = Math.sin(phi);
      for (let k = -2; k <= 2; k++) {
        const xc = (k + 0.5) * p + sft;
        polys.push([[xc - hw(yb), yb], [xc - hw(yt), yt], [xc + hw(yt), yt], [xc + hw(yb), yb]]
          .map(([x, y]) => [x * c - y * sn, x * sn + y * c]));
      }
    }
    const cutter = new CrossSection(polys, 'NonZero');
    const parts = CrossSection.circle(ra, Math.max(96, 8 * z)).subtract(cutter).decompose();
    parts.sort((u, v) => v.area() - u.area());
    return parts[0].rotate(-90);
  }

  const sphereAt = (p, r, s) => Manifold.sphere(r, s).translate(p);
  function tubeAlong(points, r, s = 20) {
    const parts = [];
    for (let i = 0; i + 1 < points.length; i++) parts.push(Manifold.hull([sphereAt(points[i], r, s), sphereAt(points[i + 1], r, s)]));
    return parts.length === 1 ? parts[0] : Manifold.union(parts);
  }

  // ── builtins ──
  // kind: 'prim' (no input), 'op' (needs input), 'fn' (math/list), 'shape'
  const B = {
    box: { s: [['x'], ['y', null], ['z', null], ['r', 0], ['chamfer', 0], ...PLACE], f(a, L) {
      const x = a.x, y = a.y ?? x, z = a.z ?? x, r = Math.min(a.r, x / 2, y / 2, z / 2) * 0.999, c = Math.min(a.chamfer, x / 2, y / 2, z / 2) * 0.999;
      let m;
      if (c > 0) { // the hull of three boxes, each shrunk on two axes, bevels every edge and corner at 45°
        m = Manifold.hull([Manifold.cube([x - 2 * c, y - 2 * c, z], true), Manifold.cube([x, y - 2 * c, z - 2 * c], true), Manifold.cube([x - 2 * c, y, z - 2 * c], true)]);
      } else if (r > 0) {
        const c = []; for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) c.push(sphereAt([sx * (x / 2 - r), sy * (y / 2 - r), sz * (z / 2 - r)], r, 24));
        m = Manifold.hull(c);
      } else m = Manifold.cube([x, y, z], true);
      return new Solid(place(m, a, L));
    } },
    cyl: { s: [['r'], ['h'], ['r2', null], ['segs', 0], ['axis', 'z'], ['fillet', 0], ['chamfer', 0], ...PLACE], f(a, L) {
      const r1 = a.r, r2 = a.r2 ?? a.r, h = a.h, n = segs(Math.max(r1, r2), a.segs);
      let m;
      const e = Math.min(Math.max(a.fillet, a.chamfer), Math.min(r1, r2) * 0.99, h / 2 * 0.99);
      if (e > 0) { // revolve an outline whose two outer corners are rounded or cut
        const p = [[0, -h / 2]], corner = (cx, cz, from, to) => {
          if (a.chamfer > 0 && !(a.fillet > 0)) return [[cx + e * Math.cos(from), cz + e * Math.sin(from)], [cx + e * Math.cos(to), cz + e * Math.sin(to)]];
          const out = []; for (let k = 0; k <= 8; k++) { const t = from + (to - from) * k / 8; out.push([cx + e * Math.cos(t), cz + e * Math.sin(t)]); } return out;
        };
        p.push(...corner(r1 - e, -h / 2 + e, -Math.PI / 2, 0), ...corner(r2 - e, h / 2 - e, 0, Math.PI / 2), [0, h / 2]);
        m = new CrossSection([p], 'NonZero').revolve(n);
        m = m.translate([0, 0, 0]);
      } else m = Manifold.cylinder(h, r1, r2, n, true);
      if (a.axis === 'x') m = m.rotate([0, 90, 0]); else if (a.axis === 'y') m = m.rotate([90, 0, 0]);
      return new Solid(place(m, a, L));
    } },
    cone: { s: [['r0'], ['r1'], ['h'], ['segs', 0], ...PLACE], f(a, L) { return new Solid(place(Manifold.cylinder(a.h, a.r0, a.r1, segs(Math.max(a.r0, a.r1), a.segs), true), a, L)); } },
    sphere: { s: [['r'], ['segs', 0], ...PLACE], f(a, L) { return new Solid(place(Manifold.sphere(a.r, segs(a.r, a.segs)), a, L)); } },
    torus: { s: [['R'], ['r'], ['segs', 0], ...PLACE], f(a, L) {
      return new Solid(place(CrossSection.circle(a.r, segs(a.r, 0) / 2 | 0).translate([a.R, 0]).revolve(segs(a.R + a.r, a.segs)), a, L));
    } },
    revolve: { s: [['profile'], ['angle', 360], ['segs', 0], ...PLACE], f(a, L) {
      const p = pts(a.profile, L, 2).map(([r, z]) => [Math.max(r, 0), z]);
      const rmax = Math.max(...p.map(q => q[0]));
      return new Solid(place(new CrossSection([p], 'NonZero').revolve(segs(rmax, a.segs), a.angle), a, L));
    } },
    extrude: { s: [['shape'], ['h'], ['twist', 0], ['scale', 1], ['divs', 0], ...PLACE], f(a, L) {
      const cs = shape2d(a.shape, L);
      const divs = a.divs || (a.twist ? Math.ceil(Math.abs(a.twist) / 6) : 0);
      const sc = Array.isArray(a.scale) ? a.scale : [a.scale, a.scale];
      return new Solid(place(cs.extrude(a.h, divs, a.twist, sc), a, L));
    } },
    gear: { s: [['teeth'], ['module'], ['h'], ['bore', 0], ['pressure', 20], ['backlash', 0.04], ...PLACE], f(a, L) {
      if (a.teeth < 6) throw err(L, 'gear() needs at least 6 teeth');
      let cs = gearSection(Math.round(a.teeth), a.module, a.pressure, a.backlash);
      if (a.bore > 0) cs = cs.subtract(CrossSection.circle(a.bore, segs(a.bore, 0)));
      return new Solid(place(cs.extrude(a.h, 0, 0, [1, 1], true), a, L));
    } },
    thread: { s: [['r'], ['pitch'], ['length'], ['depth', null], ...PLACE], f(a, L) {
      const depth = a.depth ?? a.pitch * 0.55, N = 60, prof = [];
      for (let i = 0; i < N; i++) {
        const u = i / N, t = Math.min(1, Math.max(0, (1 - Math.abs(2 * u - 1) - 0.12) / 0.76)); // V profile with flat crest/root
        const r = a.r - depth + depth * t, th = 2 * Math.PI * u;
        prof.push([r * Math.cos(th), r * Math.sin(th)]);
      }
      const turns = a.length / a.pitch;
      return new Solid(place(new CrossSection([prof], 'Positive').extrude(a.length, Math.ceil(turns * 24), 360 * turns), a, L));
    } },
    tube: { s: [['points'], ['r', 0.05], ['segs', 20], ...PLACE], f(a, L) { return new Solid(place(tubeAlong(pts(a.points, L, 3), a.r, a.segs), a, L)); } },
    arc: { s: [['radius'], ['from', 0], ['to', 180], ['r', 0.05], ['center', [0, 0, 0]], ['plane', 'xz'], ['n', 0], ...PLACE], f(a, L) {
      const n = a.n || Math.max(8, Math.ceil(Math.abs(a.to - a.from) / 6)), c = vec3(a.center, L, 'center'), P = [];
      for (let i = 0; i <= n; i++) {
        const t = (a.from + (a.to - a.from) * i / n) * Math.PI / 180, u = a.radius * Math.cos(t), v = a.radius * Math.sin(t);
        P.push(a.plane === 'xy' ? [c[0] + u, c[1] + v, c[2]] : a.plane === 'yz' ? [c[0], c[1] + u, c[2] + v] : [c[0] + u, c[1], c[2] + v]);
      }
      return new Solid(place(tubeAlong(P, a.r, 20), a, L));
    } },
    // 2D
    circle: { s: [['r'], ['segs', 0]], f: a => new Shape(CrossSection.circle(a.r, segs(a.r, a.segs))) },
    rect: { s: [['w'], ['h', null], ['r', 0]], f(a) {
      let cs = CrossSection.square([a.w, a.h ?? a.w], true);
      if (a.r > 0) cs = cs.offset(-a.r, 'Miter').offset(a.r, 'Round', 2, segs(a.r, 0));
      return new Shape(cs);
    } },
    ngon: { s: [['n'], ['r']], f: a => new Shape(CrossSection.circle(a.r, Math.round(a.n))) },
    poly: { s: [['points']], f: (a, L) => new Shape(new CrossSection([pts(a.points, L, 2)], 'NonZero')) },
    offset: { op: 1, s: [['d'], ['join', 'round']], f(i, a, L) {
      return new Shape(shape2d(i, L).offset(a.d, a.join === 'round' ? 'Round' : a.join === 'square' ? 'Square' : 'Miter', 2, 48));
    } },
    round: { op: 1, s: [['r']], f(i, a, L) { return new Shape(shape2d(i, L).offset(-a.r, 'Round', 2, 48).offset(a.r, 'Round', 2, 48)); } },
    // booleans
    add: { op: 1, s: [['b'], ['at', null]], f(i, a, L, ctx) { return bool(i, a, L, ctx, 'add'); } },
    with: { op: 1, s: [['b'], ['at', null]], f(i, a, L, ctx) { return bool(i, a, L, ctx, 'with'); } },
    cut: { op: 1, s: [['b'], ['at', null]], f(i, a, L, ctx) { return bool(i, a, L, ctx, 'cut'); } },
    intersect: { op: 1, s: [['b'], ['at', null]], f(i, a, L, ctx) { return bool(i, a, L, ctx, 'intersect'); } },
    // transforms
    move: { op: 1, s: [['x', 0], ['y', 0], ['z', 0]], f(i, a, L) { return xf(i, L, Array.isArray(a.x) ? a.x : [a.x, a.y, a.z], 'translate'); } },
    rot: { op: 1, s: [['x', 0], ['y', 0], ['z', 0]], f(i, a, L) { return xf(i, L, Array.isArray(a.x) ? a.x : [a.x, a.y, a.z], 'rotate'); } },
    scale: { op: 1, s: [['x', 1], ['y', null], ['z', null]], f(i, a, L) {
      const v = Array.isArray(a.x) ? a.x : a.y == null ? [a.x, a.x, a.x] : [a.x, a.y, a.z ?? 1]; return xf(i, L, v, 'scale');
    } },
    mirror: { op: 1, s: [['axis', 'x']], f(i, a, L) { const s = solid(i, L); return new Solid(s.m.mirror(axisVec(a.axis)), s.mat); } },
    sym: { op: 1, s: [['axis', 'x']], f(i, a, L) { const s = solid(i, L); return new Solid(s.m.add(s.m.mirror(axisVec(a.axis))), s.mat); } },
    radial: { op: 1, s: [['n'], ['r', 0], ['start', 0]], f(i, a, L) {
      const s = solid(i, L), base = s.m.translate([a.r, 0, 0]), c = [];
      for (let k = 0; k < a.n; k++) c.push(base.rotate([0, 0, a.start + 360 * k / a.n]));
      return new Solid(Manifold.union(c), s.mat);
    } },
    copies: { op: 1, s: [['points'], ['rot', 0]], f(i, a, L) {
      const s = solid(i, L), P = pts(a.points, L, 3), R = Array.isArray(a.rot) ? a.rot : P.map(() => a.rot);
      return new Solid(Manifold.union(P.map((p, k) => s.m.rotate([0, 0, R[k] ?? 0]).translate(p))), s.mat);
    } },
    scatter: { op: 1, s: [['n'], ['area'], ['seed', 1], ['z', 0], ['spin', 360], ['tilt', 0], ['size', [1, 1]]], f(i, a, L) {
      const s = solid(i, L), [x0, y0, x1, y1] = a.area, rnd = mulberry(a.seed), c = [];
      for (let k = 0; k < a.n; k++) {
        const sc = a.size[0] + (a.size[1] - a.size[0]) * rnd();
        c.push(s.m.scale(sc).rotate([(rnd() - 0.5) * 2 * a.tilt, (rnd() - 0.5) * 2 * a.tilt, rnd() * a.spin])
          .translate([x0 + (x1 - x0) * rnd(), y0 + (y1 - y0) * rnd(), a.z]));
      }
      return new Solid(Manifold.union(c), s.mat);
    } },
    array: { op: 1, s: [['n'], ['step']], f(i, a, L) {
      const s = solid(i, L), st = vec3(a.step, L, 'step'), c = [];
      for (let k = 0; k < a.n; k++) c.push(s.m.translate(st.map(v => v * k)));
      return new Solid(Manifold.union(c), s.mat);
    } },
    hull: { op: 1, s: [], f(i, a, L) { const s = solid(i, L); return new Solid(s.m.hull(), s.mat); } },
    round: { op: 1, s: [['r'], ['segs', 16]], f(i, a, L) { // Minkowski opening: rounds every convex edge by r
      const s = solid(i, L);
      if (s.m.numTri() > 3000) throw err(L, `round() is for simple solids (this one has ${s.m.numTri()} triangles, the limit is 3000): round the profile before revolve/extrude, or use box(…, r=), box(…, chamfer=) or cyl(…, fillet=)`);
      const ball = Manifold.sphere(a.r, a.segs), shrunk = s.m.minkowskiDifference(ball), out = shrunk.minkowskiSum(ball);
      ball.delete(); shrunk.delete();
      return new Solid(out, s.mat);
    } },
    smooth: { op: 1, s: [['level', 2], ['angle', 50]], f(i, a, L) { const s = solid(i, L); return new Solid(s.m.smoothOut(a.angle, 0).refine(2 ** a.level), s.mat); } },
    clip: { op: 1, s: [['normal', [0, -1, 0]], ['d', 0]], f(i, a, L) { const s = solid(i, L); return new Solid(s.m.trimByPlane(vec3(a.normal, L, 'normal'), a.d), s.mat); } },
    z0: { op: 1, s: [['z', 0]], f(i, a, L) { const s = solid(i, L); return new Solid(s.m.translate([0, 0, a.z - s.m.boundingBox().min[2]]), s.mat); } },
    on: { op: 1, s: [['base'], ['gap', 0]], f(i, a, L) {
      const s = solid(i, L), b = solid(a.base, L, 'base');
      return new Solid(s.m.translate([0, 0, b.m.boundingBox().max[2] + a.gap - s.m.boundingBox().min[2]]), s.mat);
    } },
    mat: { op: 1, s: [['name', 'plastic'], ['color', null], ['metal', null], ['rough', null], ['glass', null], ['emit', 0]], f(i, a, L) {
      const s = solid(i, L), base = MATERIALS[a.name] ?? MATERIALS.plastic;
      return new Solid(s.m, { name: a.name, color: a.color ?? base.color, metal: a.metal ?? base.metal, rough: a.rough ?? base.rough, glass: a.glass ?? base.glass ?? 0, emit: a.emit });
    } },
    // math
    sin: { fn: 1, f: x => Math.sin(x * Math.PI / 180) }, cos: { fn: 1, f: x => Math.cos(x * Math.PI / 180) }, tan: { fn: 1, f: x => Math.tan(x * Math.PI / 180) },
    sqrt: { fn: 1, f: Math.sqrt }, abs: { fn: 1, f: Math.abs }, min: { fn: 1, f: Math.min }, max: { fn: 1, f: Math.max },
    // side outline of a straight stair with n steps, for extrude(): (0,0) is the foot, it climbs along +x
    stair_profile: { fn: 1, f: (n, run, rise, thick = 0.35) => { n = Math.max(1, Math.round(n)); const P = [[0, 0]];
      for (let i = 0; i < n; i++) { P.push([i * run, (i + 1) * rise], [(i + 1) * run, (i + 1) * rise]); }
      P.push([n * run, n * rise - thick], [Math.min(run * 2, n * run), 0]); return P; } },
    round_to: { fn: 1, f: (x, s = 1) => Math.round(x / s) * s },
  };
  function mulberry(seed) { let t = (seed * 2654435761) >>> 0; return () => { t += 0x6D2B79F5; let r = Math.imul(t ^ t >>> 15, 1 | t); r ^= r + Math.imul(r ^ r >>> 7, 61 | r); return ((r ^ r >>> 14) >>> 0) / 4294967296; }; }
  const CONST = { pi: Math.PI, deg: Math.PI / 180, x: 'x', y: 'y', z: 'z', xy: 'xy', xz: 'xz', yz: 'yz', top: 'top' };

  function xf(i, L, v, how) {
    if (i instanceof Shape) return new Shape(how === 'rotate' ? i.cs.rotate(v[2] || v[0]) : i.cs[how]([v[0], v[1]]));
    const s = solid(i, L); return new Solid(s.m[how](v), s.mat);
  }
  function bool(i, a, L, ctx, kind) {
    if (i instanceof Shape || a.b instanceof Shape) {
      const A = shape2d(i, L), Bc = shape2d(a.b, L);
      return new Shape(kind === 'add' || kind === 'with' ? A.add(Bc) : kind === 'cut' ? A.subtract(Bc) : A.intersect(Bc));
    }
    const A = solid(i, L, 'left side'); let Bm = solid(a.b, L, `${kind}() argument`).m;
    if (a.at) {
      const list = Array.isArray(a.at[0]) ? a.at : [a.at];
      Bm = Manifold.union(list.map(p => Bm.translate(vec3(p, L, 'at'))));
    }
    const R = kind === 'add' || kind === 'with' ? A.m.add(Bm) : kind === 'cut' ? A.m.subtract(Bm) : A.m.intersect(Bm);
    // agent feedback: catch silent mistakes instead of hiding them
    const v0 = A.m.volume(), v1 = R.volume(), vb = Bm.volume(), tol = 1e-9 * Math.max(v0, vb, 1e-12);
    if (kind === 'cut' && Math.abs(v0 - v1) <= tol) ctx.warn(L, 'cut() removed nothing — the cutter does not touch the part');
    if (kind === 'cut' && R.isEmpty()) ctx.warn(L, 'cut() removed the whole part');
    if (kind === 'intersect' && R.isEmpty()) ctx.warn(L, 'intersect() is empty — the solids do not overlap');
    if (kind === 'add') {
      if (Math.abs(v1 - (v0 + vb)) <= tol) {
        const g = A.m.minGap(Bm, 0.05);
        if (g > 1e-9) ctx.warn(L, `add() piece is floating — ${g >= 0.05 ? 'more than 0.05' : fmt(g)} away from the part; it will not be attached`);
      }
    }
    return new Solid(R, A.mat ?? a.b.mat);
  }

  // ── evaluation with structural memoisation ──
  let cache = new Map(); // key → value; keys are canonical strings of resolved subtrees
  let stats = { hits: 0, misses: 0 };

  function own(v) { return v instanceof Solid ? v.m : v instanceof Shape ? v.cs : null; }

  function evaluate(doc, opts = {}) {
    const t0 = now();
    const params = Object.fromEntries(doc.params.map(p => [p.name, opts.params?.[p.name] ?? p.value]));
    const used = new Set(), warnings = [], partVals = {}, partKeys = {};
    stats = { hits: 0, misses: 0 };
    const ctx = { warn: (line, msg) => warnings.push({ line, msg }) };
    const defined = new Set(doc.parts.map(p => p.name));
    const refsUsed = new Set();

    function keyOf(n) { // canonical identity of a node's value
      switch (n.k) {
        case 'num': return '' + n.v;
        case 'str': return JSON.stringify(n.v);
        case 'ref': if (n.n in params) return '' + params[n.n]; if (n.n in partKeys) return partKeys[n.n]; return n.n;
        case 'neg': return `-(${keyOf(n.a)})`;
        case 'list': return `[${n.items.map(keyOf).join(',')}]`;
        case 'bin': return `(${keyOf(n.a)}${n.op}${keyOf(n.b)})`;
        case 'call': return `${n.f}(${n.in ? keyOf(n.in) + ';' : ''}${n.args.map(keyOf).join(',')};${Object.keys(n.kw).sort().map(k => k + '=' + keyOf(n.kw[k])).join(',')})`;
      }
    }
    function ev(n) {
      switch (n.k) {
        case 'num': return n.v;
        case 'str': return n.v;
        case 'ref':
          if (n.n in params) return params[n.n];
          if (n.n in partVals) return partVals[n.n];
          if (n.n in CONST) return CONST[n.n];
          if (defined.has(n.n)) throw err(n.line, `"${n.n}" is used before it is defined`);
          throw err(n.line, `unknown name "${n.n}"`);
        case 'neg': return -num(ev(n.a), n);
        case 'list': return n.items.map(ev);
        case 'bin': {
          const a = ev(n.a), b = ev(n.b);
          if (Array.isArray(a) && typeof b === 'number' && '*/'.includes(n.op)) return a.map(x => n.op === '*' ? x * b : x / b);
          if (Array.isArray(a) && Array.isArray(b) && '+-'.includes(n.op)) return a.map((x, i) => n.op === '+' ? x + b[i] : x - b[i]);
          const x = num(a, n), y = num(b, n);
          return n.op === '+' ? x + y : n.op === '-' ? x - y : n.op === '*' ? x * y : n.op === '/' ? x / y : x ** y;
        }
        case 'call': {
          const def = B[n.f];
          if (!def) throw err(n.line, `unknown function "${n.f}"${suggest(n.f)}`);
          if (def.fn) return def.f(...n.args.map(ev));
          const key = keyOf(n);
          used.add(key);
          if (cache.has(key)) { stats.hits++; return cache.get(key); }
          const input = n.in ? ev(n.in) : undefined;
          if (def.op && input === undefined) throw err(n.line, `${n.f}() is an operation — use it after "|"`);
          if (!def.op && n.in) throw err(n.line, `${n.f}() makes a new shape — it can't follow "|" (use add(${n.f}(...)))`);
          const a = bind(n.f, def.s, n.args.map(ev), Object.fromEntries(Object.entries(n.kw).map(([k, v]) => [k, ev(v)])), n.line);
          let v;
          try { v = def.op ? def.f(input, a, n.line, ctx) : def.f(a, n.line, ctx); }
          catch (e) { throw e.line ? e : err(n.line, `${n.f}(): ${e.message ?? e}`); }
          stats.misses++; cache.set(key, v); return v;
        }
      }
    }
    function num(v, n) { if (typeof v !== 'number') throw err(n.line ?? n.a?.line, 'expected a number'); return v; }

    // user functions are expanded into the tree before anything is evaluated (arguments are substituted by name),
    // so caching, reference tracking and reports work on them exactly as on hand-written code
    const defs = Object.fromEntries((doc.defs ?? []).map(d => [d.name, d]));
    const subst = (n, map) => {
      if (!n || typeof n !== 'object') return n;
      if (n.k === 'ref' && map.has(n.n)) return map.get(n.n);
      const o = { ...n };
      for (const f of ['a', 'b', 'in']) if (o[f]) o[f] = subst(o[f], map);
      if (o.items) o.items = o.items.map(x => subst(x, map));
      if (o.args) o.args = o.args.map(x => subst(x, map));
      if (o.kw) o.kw = Object.fromEntries(Object.entries(o.kw).map(([k, v]) => [k, subst(v, map)]));
      return o;
    };
    const expand = (n, depth = 0) => {
      if (!n || typeof n !== 'object') return n;
      const o = { ...n };
      for (const f of ['a', 'b', 'in']) if (o[f]) o[f] = expand(o[f], depth);
      if (o.items) o.items = o.items.map(x => expand(x, depth));
      if (o.args) o.args = o.args.map(x => expand(x, depth));
      if (o.kw) o.kw = Object.fromEntries(Object.entries(o.kw).map(([k, v]) => [k, expand(v, depth)]));
      const d = o.k === 'call' && defs[o.f];
      if (!d) return o;
      if (depth > 24) throw err(o.line, `def "${o.f}" calls itself without end`);
      const given = [...(o.in ? [o.in] : []), ...o.args], map = new Map();
      if (given.length > d.params.length) throw err(o.line, `${o.f}() takes at most ${d.params.length} arguments`);
      d.params.forEach((q, i) => {
        const v = given[i] ?? o.kw[q.name] ?? q.default;
        if (!v) throw err(o.line, `${o.f}() needs "${q.name}"`);
        map.set(q.name, v);
      });
      for (const k of Object.keys(o.kw)) if (!d.params.some(q => q.name === k)) throw err(o.line, `${o.f}() has no option "${k}" (options: ${d.params.map(q => q.name).join(', ')})`);
      return expand(subst(d.body, map), depth + 1);
    };
    let expanded = doc.parts, expandError = null;
    try { if (doc.defs?.length) expanded = doc.parts.map(p => ({ ...p, expr: expand(p.expr) })); }
    catch (e) { expandError = { line: e.line ?? null, msg: e.message.replace(/^line \d+: /, '') }; expanded = []; }
    // which parts are used by others is read from the program itself, never from evaluation:
    // a cache hit skips evaluating the inputs, so recording references while evaluating misses them
    const walk = n => { if (!n || typeof n !== 'object') return; if (n.k === 'ref' && defined.has(n.n)) refsUsed.add(n.n);
      for (const v of [n.a, n.b, n.in, ...(n.items ?? []), ...(n.args ?? []), ...Object.values(n.kw ?? {})]) walk(v); };
    for (const p of expanded) walk(p.expr);
    let error = expandError;
    try {
      for (const p of expanded) { partKeys[p.name] = keyOf(p.expr); partVals[p.name] = ev(p.expr); }
    } catch (e) { error = { line: e.line ?? null, msg: e.message.replace(/^line \d+: /, '') }; }

    // shown = parts no other part refers to
    const shown = doc.parts.filter(p => p.name in partVals && !refsUsed.has(p.name) && partVals[p.name] instanceof Solid);
    const parts = shown.map(p => {
      const s = partVals[p.name], bb = s.m.boundingBox(), comps = s.m.decompose(); const pieces = comps.length; comps.forEach(c => c.delete());
      const st = s.m.status();
      const size = [0, 1, 2].map(i => bb.max[i] - bb.min[i]);
      if (s.m.isEmpty()) warnings.push({ line: p.line, msg: `"${p.name}" is empty` });
      return { name: p.name, ok: st === 'NoError' || st?.value === 0, volume: s.m.volume(), area: s.m.surfaceArea(), genus: s.m.genus(), pieces,
        tris: s.m.numTri(), bbox: bb, size, mat: s.mat ?? { name: 'default', color: [0.8, 0.8, 0.82], metal: 0.1, rough: 0.5, glass: 0 }, solid: s };
    });
    const queries = [];
    if (!error) for (const q of doc.queries) {
      try { queries.push(runQuery(q, partVals)); } catch (e) { queries.push(`error: ${e.message}`); }
    }
    // evict cache entries not used by this evaluation
    // (several entries can share one kernel object, e.g. mat() reuses its input's geometry)
    const keep = new Map(), alive = new Set(), dead = new Set();
    for (const [k, v] of cache) if (used.has(k)) { keep.set(k, v); alive.add(own(v)); }
    if (opts.keep) { for (const [k, v] of cache) keep.set(k, v); }
    else for (const [k, v] of cache) { const o = own(v); if (!used.has(k) && o && !alive.has(o) && !dead.has(o)) { dead.add(o); o.delete(); } }
    cache = keep;
    let view = null;
    if (doc.view?.light) view = { light: doc.view.light };
    if (!error && doc.view?.cut) { try { const c = ev(doc.view.cut); if (typeof c === 'number') view = { ...view, cut: c }; } catch (e) { warnings.push({ line: null, msg: 'view cut: ' + e.message }); } }
    if (!error && doc.view?.fog) { try { const f = ev(doc.view.fog); if (typeof f === 'number') view = { ...view, fog: Math.max(0, Math.min(f, 3)) }; } catch (e) { warnings.push({ line: null, msg: 'view fog: ' + e.message }); } }
    return { error, warnings, parts, queries, view, ms: now() - t0, cache: { ...stats, nodes: stats.hits + stats.misses } };
  }

  function runQuery(q, vals) {
    const get = n => { if (n.k !== 'ref' || !(vals[n.n] instanceof Solid)) throw new Error('query needs a part name'); return vals[n.n].m; };
    const num = n => { if (n.k === 'num') return n.v; if (n.k === 'neg' && n.a.k === 'num') return -n.a.v; throw new Error('expected a number'); };
    switch (q.f) {
      case 'section': { const cs = get(q.args[0]).slice(num(q.args[1])); const r = `section(${q.args[0].n}, z=${fmt(num(q.args[1]))}): area=${fmt(cs.area())} loops=${cs.numContour()}`; cs.delete(); return r; }
      case 'gap': { const g = get(q.args[0]).minGap(get(q.args[1]), 0.1); return `gap(${q.args[0].n}, ${q.args[1].n}) = ${g >= 0.1 ? '> 0.1' : fmt(g)}${g === 0 ? ' (touching or overlapping)' : ''}`; }
      case 'volume': return `volume(${q.args[0].n}) = ${fmt(get(q.args[0]).volume())}`;
      case 'bbox': { const b = get(q.args[0]).boundingBox(); return `bbox(${q.args[0].n}) = [${b.min.map(fmt)}]..[${b.max.map(fmt)}]`; }
    }
    throw new Error(`unknown query "${q.f}"`);
  }

  function report(r) {
    if (r.error) return `ERROR line ${r.error.line ?? '?'}: ${r.error.msg}`;
    const L = [`OK ${r.ms.toFixed(1)} ms · ${r.cache.misses} of ${r.cache.nodes} nodes recomputed`];
    for (const p of r.parts) L.push(`${p.name}: ${p.ok ? 'manifold' : 'INVALID'} vol=${fmt(p.volume)} size=[${p.size.map(v => fmt(+v.toFixed(4)))}] genus=${p.genus}${p.pieces > 1 ? ` pieces=${p.pieces}` : ''} tris=${p.tris}`);
    for (const w of r.warnings) L.push(`warn line ${w.line}: ${w.msg}`);
    for (const q of r.queries) L.push(q);
    return L.join('\n');
  }

  function mesh(part, cut) {
    // the section cut is a view: it trims what is drawn, never the model or its report
    let m = part.solid.m, tmp = null;
    if (cut != null && cut < m.boundingBox().max[2]) m = tmp = m.trimByPlane([0, 0, -1], -cut);
    const g = m.getMesh(); tmp?.delete();
    const np = g.numProp, P = new Float32Array(g.vertProperties.length / np * 3);
    for (let i = 0, j = 0; i < g.vertProperties.length; i += np, j += 3) { P[j] = g.vertProperties[i]; P[j + 1] = g.vertProperties[i + 1]; P[j + 2] = g.vertProperties[i + 2]; }
    return { positions: P, indices: g.triVerts };
  }

  function suggest(f) {
    const names = Object.keys(B); let best = null, bd = 3;
    for (const n of names) { const d = lev(f, n); if (d < bd) { bd = d; best = n; } }
    return best ? ` — did you mean ${best}()?` : '';
  }
  function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
    return d[a.length][b.length];
  }

  return { parse, print, applyPatch, evaluate, report, mesh, SPEC, MATERIALS };
}
function now() { return globalThis.performance?.now?.() ?? Date.now(); }
