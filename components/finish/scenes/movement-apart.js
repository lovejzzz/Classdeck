// The watch comes apart (scene: movement.js). Every pass of the hand over a screw turns it out a little. It stays where it was left, and what it
// held goes loose the way it would in a watch:
//   the balance cock's: the balance flutters, then leans over on its hairspring; nothing beats any more and the hands stop.
//   the lever cock's: the lever drops out, nothing holds the escape wheel, the train runs away and the hands race till the mainspring is down.
//   the train cock's: the third and the escape wheel fall over, out of their teeth; the great wheel and the second spin free.
//   the click's: the ratchet flies back and the spring is let down; the balance dies away and it stops.
//   one of the great bridge's: it hangs on the other, and the barrel and the second wheel lean after it. Both, and the mainspring throws it all apart.
// Left alone, everything finds its way home.
const TAU = Math.PI * 2, cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => { x = cl((x - a) / (b - a)); return x * x * (3 - 2 * x); };

// The rubies can't be turned: they only shiver when they're touched. And once all of it has come down, the bird leaves; it is back as the watch is put together.
export const LOOSE = ({ W1, W2, W3, W4, FK, BL, BOX }) => {
  // the screws: place, plane they sit on, radius, how the slot stands. The first five hold a cock or the bridge, the sixth the click, then four of the striped plate, three of the main plate.
  const SCREWS = [[-.905, -.945, -.045, .056, .7], [1.115, -.085, -.34, .060, 1.1], [-1.02, .735, -.57, .062, .3], [1.015, .585, -.57, .062, 2], [.112, -.965, -.415, .042, .4], [-.86, .275, -.985, .032, 1.2], [1.13, .13, -1.02, .054, .9], [.30, -1.16, -1.02, .054, 2.4], [.62, 1.05, -1.02, .054, .2], [1.02, -.62, -1.02, .048, 1.9], [-1.02, -.18, -1.55, .056, 1], [-.18, -1.16, -1.55, .052, .1], [-.3, 1.2, -1.55, .052, 1.7]], NS = SCREWS.length, RISE = .34;
  const COCK = 0, TCOCK = 1, BRIDGE = 2, LCOCK = 3, LEVER = 4, BAL = 5, G4 = 6, G3 = 7, G2 = 8, G1 = 9, CLICK = 10, RATCHET = 11, S0 = 12;
  // c: the middle; r: room it needs in the round case; lift: how much higher it comes to lie; box: room it needs from the bird box (0: it passes over); pitch: a turn after which it looks the same; rest: how far over it lies
  const BODY = [
    { c: [-.80, -.82, -.08], r: .30, lift: .02, box: 0, pitch: TAU, rest: .10 }, { c: [.85, -.08, -.39], r: .36, lift: .10, box: .40, pitch: TAU, rest: .09 }, { c: [0, .60, -.63], r: 0, lift: .22, box: 0, pitch: TAU, rest: .05 }, { c: [.10, -.88, -.44], r: .16, lift: .10, box: .40, pitch: TAU, rest: .2 },
    { c: [...FK, -.49], r: .20, lift: .12, box: .42, pitch: TAU, rest: .22 }, { c: [...BL, -.25], r: .55, lift: .04, box: .62, pitch: TAU, rest: .13 }, { c: [...W4, -.52], r: .27, lift: .06, box: .52, pitch: TAU / 15, rest: .24 }, { c: [...W3, -.68], r: .41, lift: .04, box: .66, pitch: TAU / 60, rest: .15 },
    { c: [...W2, -.88], r: .51, lift: .09, box: .76, pitch: TAU / 75, rest: .11 }, { c: [...W1, -1.10], r: .82, lift: .20, box: 1.05, pitch: TAU / 96, rest: .05 }, { c: [-.86, .275, -1.0], r: .10, lift: .55, box: .36, pitch: TAU, rest: .3 }, { c: [...W1, -1.0], r: 0, lift: 0, box: 0, pitch: TAU / 48, rest: 0 },
    ...SCREWS.map(([x, y, z, r]) => ({ c: [x, y, z], r: r * 1.5, lift: -.42 - z - RISE, box: .34, pitch: TAU, rest: 1.25 }))];
  // which may not lie closer to each other than this: a wheel stops at its neighbour's arbor
  const NEAR = [[G1, G2, .80], [G2, G3, .42], [G3, G4, .27], [LCOCK, LEVER, .15], [CLICK, G4, .22], [G2, G4, .30], [TCOCK, LCOCK, .30]]; for (let i = 0; i < NS; i++) for (let j = 0; j < i; j++) NEAR.push([S0 + i, S0 + j, (SCREWS[i][3] + SCREWS[j][3]) * 1.25]);
  // the rubies: place, height, radius, and what each is set in
  const JEWELS = [[...BL, -.040, .056, COCK], [...W3, -.336, .050, TCOCK], [...W4, -.336, .038, TCOCK], [...W1, -.566, .072, BRIDGE], [...W2, -.566, .054, BRIDGE], [...FK, -.412, .028, LCOCK]], NJ = JEWELS.length;
  const TURNS = 2.6, STEP = .35, // three passes and it is out
     ORDER = [2.1, 1.35, .95, 1.75, 1.45, 1.75, .85, .6, .3, 0, .5, 0]; // when each goes home
  const SETTLED = 4.6; // (the bird: from its first being seen again until the lid is down)
  const HOME = 4.6, fresh = () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, a: 0, va: 0, tx: 0, ty: 0, wx: 0, wy: 0, free: false, qx: 0, qy: 0 });

  const make = (seed) => ({ z: seed * 7919 % 2147483647 || 1, u: Array(NS).fill(0), uv: Array(NS).fill(0), to: Array(NS).fill(0), out: Array(NS).fill(false), b: BODY.map(fresh), done: Array(NS).fill(false), on: -1, last: null, idle: 0, wreck: 0, due: [], home: -1, spring: 0, sv: 0, power: 1, run: 0, stop: 0, beat: 0, amp: 1, hands: 0, t: 0, jw: Array(NJ).fill(0), jon: Array(NJ).fill(false), nah: 0, away: 0, back: 0, quiet: true, still: true });
  const rnd = (m) => (m.z = m.z * 16807 % 2147483647) / 2147483647, r2 = (m) => rnd(m) * 2 - 1;
  const reset = (m) => { const { stop, z, away, back, quiet, jon } = m; Object.assign(m, make(7), { z, stop, beat: stop, away, back, quiet, jon }); };

  // what a screw let go of, and how hard it is thrown
  const free = (m, i, f = 1) => { const b = m.b[i]; if (b.free) return; const a = rnd(m) * TAU; b.free = true; b.vx += Math.cos(a) * .8 * f; b.vy += (Math.sin(a) * .8 + .5) * f; b.vz += (1 + rnd(m)) * f; b.va += r2(m) * 5 * f; b.wx += r2(m) * 4 * f; b.wy += r2(m) * 4 * f; b.qx = r2(m) * BODY[i].rest; b.qy = r2(m) * BODY[i].rest; };
  const pop = (m, i, f = 1) => { if (m.out[i]) return; m.out[i] = true; m.to[i] = m.u[i] = 1; m.uv[i] = 0; m.idle = 0; const b = m.b[S0 + i], a = rnd(m) * TAU; free(m, S0 + i, .55 * f); b.va = 9; b.qx = Math.cos(a) * 1.25; b.qy = Math.sin(a) * 1.25;
    if (i === 0) free(m, COCK, .5); if (i === 1) free(m, TCOCK, .45); if (i === 4) { free(m, LCOCK, .5); free(m, LEVER, .6); } if (i === 5) free(m, CLICK, .9);
    const o = m.out; if (!m.wreck && ((o[2] && o[3]) || (o[0] && o[1] && o[4]) || (o[6] && o[7] && o[8] && o[9]) || o.filter(Boolean).length > 7)) burst(m); };
  // the mainspring has nothing over it any more
  const burst = (m) => { m.wreck = 1e-3; for (const [i, f] of [[G1, .7], [BRIDGE, 1.2], [G2, 1.5], [CLICK, 1.3]]) free(m, i, f); m.b[BRIDGE].va = r2(m) * 1.5; m.b[RATCHET].va = -26; m.b[G2].va = 16; m.due = [[2, .02], [3, .06], [1, .20], [4, .32], [0, .46], [5, .1]].filter(([i]) => !m.out[i]); };

  // i: { dt, tilt, at: the hand on the watch { x, y } as the eye's ray at depth 0, eye, clear: the film lets one see }
  const step = (m, i) => {
    const dt = i.dt, B = m.b; if (m.still && !i.at) return;
    // —— the hand ——
    const hit = (i, q, k) => { const [x, y, z, r] = i, w = z / k.eye[2], X = q.x + (k.eye[0] - q.x) * w, Y = q.y + (k.eye[1] - q.y) * w; return [X - x, Y - y, Math.max(r * 1.5, .075)]; };
    if (i.at && i.clear && m.home < 0) { const was = m.last || i.at; let on = -1;
      for (let j = 0; j < NS; j++) { if (m.out[j]) continue; const [ax, ay, R] = hit(SCREWS[j], was, i), [bx, by] = hit(SCREWS[j], i.at, i), dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, f = L > 1e-9 ? cl(-(ax * dx + ay * dy) / L) : 1, near = Math.hypot(ax + dx * f, ay + dy * f) < R, far = Math.hypot(bx, by), here = far < R; // (One pass is counted once: the hand has to get clear of a screw first. Rushing by on the way to somewhere else is none.)
        if (here) on = j; if (far > R * 1.5 && !near) m.done[j] = false; if (!m.done[j] && (here || (near && L < .12))) { m.done[j] = far <= R * 1.5 || near; m.still = false; m.to[j] = Math.min(1.05, m.to[j] + STEP); m.idle = 0; } }
      for (let j = 0; j < NJ; j++) { const J = JEWELS[j], b = m.b[J[4]]; if (b.free) continue; const at = [J[0] + b.x, J[1] + b.y, J[2] + b.z, J[3]], [ax, ay, R] = hit(at, was, i), [bx, by] = hit(at, i.at, i), dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, f = L > 1e-9 ? cl(-(ax * dx + ay * dy) / L) : 1, near = Math.hypot(ax + dx * f, ay + dy * f) < R, far = Math.hypot(bx, by); if (far > R * 1.4 && !near) m.jon[j] = false; if (!m.jon[j] && (far < R || (near && L < .3))) { m.jon[j] = true; if (m.last) { m.jw[j] = 1; m.nah = 1; m.still = false; } /* (Not one the hand happened to lie on when the film cleared.) */ } }
      m.on = on; m.last = { ...i.at }; } else { m.last = null; m.on = -1; }
    if (m.still) return;
    m.idle += dt; m.t += dt; m.nah = Math.max(0, m.nah - dt); for (let j = 0; j < NJ; j++) m.jw[j] = m.jw[j] < .01 ? 0 : m.jw[j] * Math.exp(-dt * 4.2);
    if (m.wreck > .7 && !m.away) m.away = 1e-3; if (m.away) { m.away += dt; if (m.home > 2.4 && !m.back) m.back = 1e-3; if (m.back) { m.back += dt; if (m.back > SETTLED && m.quiet) m.away = m.back = 0; } }
    // —— the screws ——
    for (let j = 0; j < NS; j++) { if (m.out[j]) continue; if (m.idle > 7 && m.on !== j) m.to[j] = Math.max(0, m.to[j] - dt * .3); m.uv[j] += (100 * (m.to[j] - m.u[j]) - 19 * m.uv[j]) * dt; m.u[j] += m.uv[j] * dt; if (m.u[j] > .96) pop(m, j); }
    if (m.wreck) { m.wreck += dt; m.due = m.due.filter(([j, w]) => { if (m.wreck < w) return true; pop(m, j, 1.5); if (j === 1) { free(m, G3, 1.1); free(m, G4, 1.6); } if (j === 0) free(m, BAL, 1); return false; }); if (m.wreck > .5) for (const j of [G3, G4, BAL, LEVER]) free(m, j, .6); }
    // —— what goes, and what stops ——
    const o = m.out, u = m.u, go = !o[0] && !o[1] && !o[4] && !o[5] && !m.wreck && m.home < 0; m.amp += ((go ? 1 - .55 * u[0] - .25 * Math.max(u[2], u[3]) : 0) - m.amp) * (1 - Math.exp(-dt * (o[0] || m.wreck ? 7 : go ? 1.6 : .9)));
    const beats = go || (o[5] && !o[0] && !o[1] && !o[4] && !m.wreck && m.home < 0 && m.amp > .2); if (!beats) { m.stop -= dt; m.hands -= dt; if (m.amp < .02) m.beat = m.stop; }
    const race = !m.wreck && m.home < 0 && m.power > 0 && !o[5]; const w4 = race && o[4] && !o[1] ? 17 * ss(0, .35, m.power) : 0, w2 = race && o[1] ? 7 * ss(0, .35, m.power) : 0; if (w4 || w2) m.power = Math.max(0, m.power - dt / 6);
    m.run += (w4 - m.run) * (1 - Math.exp(-dt * 3)); if (m.home < 0 && !B[G4].free) { B[G4].a += m.run * dt; m.hands += m.run * dt * 14; } if (!m.wreck && m.home < 0) { B[G2].va += (w2 - B[G2].va) * (1 - Math.exp(-dt * 3)); B[G2].a += B[G2].va * dt; }
    if (o[5] && !m.wreck && m.home < 0) { const r = B[RATCHET]; if (m.power > 0) r.va += (-22 * m.power - r.va) * (1 - Math.exp(-dt * 8)); else r.va *= Math.exp(-dt * 3); m.power = Math.max(0, m.power - dt / 1.6); r.a += r.va * dt; }
    m.sv += (46 * ((m.wreck && m.home < 0 ? 1 : 0) - m.spring) - (m.home < 0 ? 4.2 : 13) * m.sv) * dt; m.spring = Math.max(0, m.spring + m.sv * dt);
    // —— leaning: still in its lower jewel, no longer held above ——
    const gx = 2.6 * cl(i.tilt.x, -.8, .8), gy = -2.0 - 1.6 * cl(i.tilt.y, -.6, .6), gl = Math.hypot(gx, gy), lean = (j, tx, ty) => { const b = B[j]; if (b.free || m.home >= 0) return; b.wx += (60 * (tx - b.tx) - 5 * b.wx) * dt; b.wy += (60 * (ty - b.ty) - 5 * b.wy) * dt; b.tx += b.wx * dt; b.ty += b.wy * dt; const h = BODY[j].c[2] + 1.5; b.x = b.tx * h; b.y = b.ty * h; };
    const ph = m.t * 9, fl = u[0] * u[0] * .05, G = [gx / gl, gy / gl]; lean(BAL, o[0] ? G[0] * .17 : fl * Math.sin(ph), o[0] ? G[1] * .17 : fl * Math.cos(ph * 1.13));
    if (!o[0]) { const b = B[COCK]; if (m.home < 0) { b.z = .05 * u[0]; b.tx = .035 * u[0] * u[0] * Math.sin(ph * .7); b.ty = .03 * u[0] * u[0] * Math.cos(ph * .9); } }
    { const w = o[1] ? 1 : u[1] * u[1] * .12; lean(G3, w * (G[0] * .13 - .05), w * G[1] * .13); lean(G4, w * (G[0] * .24 + .08), w * G[1] * .24); if (!o[1] && m.home < 0) { const b = B[TCOCK]; b.z = .05 * u[1]; b.a = .02 * u[1] * u[1]; } }
    if (!o[4] && m.home < 0) { const b = B[LCOCK]; b.z = .04 * u[4]; b.a = .05 * u[4] * u[4]; }
    { const b = B[BRIDGE]; if (!b.free && m.home < 0) { const [p, a] = o[2] ? [3, .125] : o[3] ? [2, -.125] : u[2] > u[3] ? [3, .02 * u[2] * u[2]] : [2, -.02 * u[3] * u[3]]; b.va += (50 * (a - b.a) - 4.5 * b.va) * dt; b.a += b.va * dt; const [px, py] = [SCREWS[p][0] - BODY[BRIDGE].c[0], SCREWS[p][1] - BODY[BRIDGE].c[1]], c = Math.cos(b.a), s = Math.sin(b.a); b.x = px - (c * px - s * py); b.y = py - (s * px + c * py); b.z = .05 * Math.max(u[2], u[3]); b.tx = (o[2] ? .035 : 0) - (o[3] ? .035 : 0);
        for (const [j, W] of [[G1, W1], [G2, W2]]) { const x = W[0] - BODY[BRIDGE].c[0], y = W[1] - BODY[BRIDGE].c[1]; lean(j, (b.x + c * x - s * y - x) / .95, (b.y + s * x + c * y - y) / .95); } } }
    // —— loose in the case ——
    const n = Math.max(1, Math.ceil(dt / .012)), h = dt / n; if (m.home < 0) for (let q = 0; q < n; q++) {
      for (let j = 0; j < B.length; j++) { const b = B[j], d = BODY[j]; if (!b.free) continue; b.vx += gx * h; b.vy += gy * h; b.vz -= 5 * h; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h; if (b.z < d.lift && b.vz < 0) { const f = b.vz < -.5; b.vz = f ? -b.vz * .32 : 0; if (!f) b.z += (d.lift - b.z) * Math.min(1, h * 9); }
        const drag = b.z < d.lift + .06 ? 1.5 : .3; b.vx *= Math.exp(-drag * h); b.vy *= Math.exp(-drag * h); b.a += b.va * h; b.va *= Math.exp(-(drag + .5) * h); const k = j >= S0 ? 30 : 42; b.wx += (k * (b.qx - b.tx) - 3.4 * b.wx) * h; b.wy += (k * (b.qy - b.ty) - 3.4 * b.wy) * h; b.tx = cl(b.tx + b.wx * h, -1.4, 1.4); b.ty = cl(b.ty + b.wy * h, -1.4, 1.4);
        const push = (nx, ny, over, e = .28) => { b.x += nx * over; b.y += ny * over; const v = b.vx * nx + b.vy * ny; if (v < 0) { b.vx -= (1 + e) * v * nx; b.vy -= (1 + e) * v * ny; const t = b.vx * -ny + b.vy * nx; b.va += (-t / Math.max(.12, d.r) - b.va) * .06; if (v < -.35) { b.wx += nx * v * .8; b.wy += ny * v * .8; } } };
        if (j === BRIDGE) { if (b.y < -.82) push(0, 1, -.82 - b.y); if (b.y > .06) push(0, -1, b.y - .06); if (Math.abs(b.x) > .06) push(-Math.sign(b.x), 0, Math.abs(b.x) - .06); const A = .30; if (Math.abs(b.a) > A) { b.a = Math.sign(b.a) * A; b.va *= -.3; } continue; }
        const X = d.c[0] + b.x, Y = d.c[1] + b.y, R = Math.hypot(X, Y), max = 1.33 - d.r; if (R > max) push(-X / R, -Y / R, Math.min(R - max, .8 * h + (R - max) * .25)); if (d.box) { const ex = X - BOX[0], ey = Y - BOX[1], E = Math.hypot(ex, ey) || 1; if (E < d.box) push(ex / E, ey / E, (d.box - E) * .3); } }
      for (const [p, q2, near] of NEAR) { const a = B[p], b = B[q2]; if (!a.free || !b.free) continue; const x = BODY[q2].c[0] + b.x - BODY[p].c[0] - a.x, y = BODY[q2].c[1] + b.y - BODY[p].c[1] - a.y, D = Math.hypot(x, y) || 1; if (D >= near) continue; const nx = x / D, ny = y / D, ma = BODY[p].r ** 2, mb = BODY[q2].r ** 2, wa = mb / (ma + mb), over = (near - D) * .4, v = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny; a.x -= nx * over * wa; a.y -= ny * over * wa; b.x += nx * over * (1 - wa); b.y += ny * over * (1 - wa); if (v < 0) { a.vx += 1.25 * v * nx * wa; a.vy += 1.25 * v * ny * wa; b.vx -= 1.25 * v * nx * (1 - wa); b.vy -= 1.25 * v * ny * (1 - wa); } }
    }
    if (m.wreck && m.home < 0) { const r = B[RATCHET]; r.a += r.va * dt; r.va *= Math.exp(-dt * 1.4); }
    // —— home again: first what lies deepest, then the bridges over it, then every screw into its hole ——
    const any = o.some(Boolean); if (m.home < 0 && any && m.idle > (i.at ? 12 : 4)) { m.home = 0; for (const b of B) b.from = { x: b.x, y: b.y, z: b.z, a: b.a, tx: b.tx, ty: b.ty }; }
    if (m.home >= 0) { m.home += dt; for (let j = 0; j < B.length; j++) { const b = B[j], f = b.from, s = j - S0, at = s >= 0 ? 2.5 + s * .06 : ORDER[j], k = ss(at, at + (s >= 0 ? .7 : 1.0), m.home), w = 1 - k, z = BODY[j].pitch, a1 = Math.round(f.a / z) * z, out = s >= 0 && o[s]; b.x = f.x * w; b.y = f.y * w; b.z = f.z * w + .35 * Math.sin(Math.PI * k) * (Math.hypot(f.x, f.y) > .05 ? 1 : 0); b.tx = f.tx * w; b.ty = f.ty * w; b.a = f.a + (a1 - f.a) * k; if (out) { const d = ss(at + .7, at + 1.35, m.home); m.u[s] = 1 - d; } else if (s >= 0) { m.to[s] = 0; } }
      m.hands *= Math.exp(-dt * 1.6); if (m.home > HOME) { const h2 = m.hands; reset(m); m.still = false; m.hands = h2; m.amp = 0; } }
    else if (!any && go) { m.hands *= Math.exp(-dt * 1.6); if (Math.abs(m.hands) < .02) m.hands = 0; if (m.amp > .97 && !m.hands && !m.away && m.jw.every((x) => !x) && u.every((x, j) => x < .002 && !m.to[j])) { const { amp } = m; reset(m); m.amp = amp; } }
  };
  /** Where a part stands now (column by column). from: true when its shape was drawn in place, not about its own middle; spin: turned by this as well */
  const pose = (M, k, b, c, { inPlace = false, spin = 0, own = true } = {}) => {
    const n = Math.hypot(b.tx, b.ty), a = (own ? b.a : 0) + spin, ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(n), st = Math.sin(n), x = n ? b.tx / n : 1, y = n ? b.ty / n : 0, v = 1 - ct;
    const R = [1 - v * x * x, -v * x * y, st * x, -v * x * y, 1 - v * y * y, st * y, -st * x, -st * y, ct], C = [R[0] * ca + R[1] * sa, R[3] * ca + R[4] * sa, R[6] * ca + R[7] * sa], D = [R[1] * ca - R[0] * sa, R[4] * ca - R[3] * sa, R[7] * ca - R[6] * sa], E = [R[2], R[5], R[8]], q = inPlace ? c : [0, 0, inPlace === null ? 0 : c[2]];
    M.set([...C, 0, ...D, 0, ...E, 0, ...[0, 1, 2].map((i) => c[i] + [b.x, b.y, b.z][i] - C[i] * q[0] - D[i] * q[1] - E[i] * q[2]), 1], k * 16);
  };
  const screwPose = (M, k, m, j) => { const [x, y, z, , a] = SCREWS[j], b = m.b[S0 + j], u = m.u[j], w = .42 * ss(.15, .85, u) * (m.out[j] ? 0 : 1), t = u * TURNS * TAU; pose(M, k, { ...b, z: b.z + RISE * u, tx: b.tx + w * Math.cos(t * .5 + j), ty: b.ty + w * Math.sin(t * .5 + j) }, [x, y, z], { inPlace: null, spin: a + t }); };
  /** A ruby: with what it's set in (P, that part's matrix), and shivering in its seat. */
  const jewelPose = (M, k, m, j, parent) => { const J = JEWELS[j], a = m.jw[j], t = m.t, P = M.subarray(parent * 16, parent * 16 + 16); pose(M, k, { x: a * .34 * J[3] * Math.sin(t * 71 + j), y: a * .34 * J[3] * Math.cos(t * 83), z: a * J[3] * (.30 + .10 * Math.abs(Math.sin(t * 47))), a: a * .20 * Math.sin(t * 59), tx: a * .20 * Math.sin(t * 67), ty: a * .20 * Math.cos(t * 61) }, J, { inPlace: true }); const Q = Array.from(M.subarray(k * 16, k * 16 + 16)); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) M[k * 16 + c * 4 + r] = P[r] * Q[c * 4] + P[4 + r] * Q[c * 4 + 1] + P[8 + r] * Q[c * 4 + 2] + P[12 + r] * Q[c * 4 + 3]; };
  return { JEWELS, NJ, jewelPose, SETTLED, SCREWS, NS, BODY, make, step, reset, pose, screwPose, id: { COCK, TCOCK, BRIDGE, LCOCK, LEVER, BAL, G4, G3, G2, G1, CLICK, RATCHET } };
};
