// 舞厅 — the cover turns over into little mirrors and closes up as a mirror ball; three pin spots aimed at it light the whole hall. The cards have shoes on.
import { T, E, seg, lerp, bump, put, V, Q, CZ, cl } from "./engine.js";
import { phys, studio, limb, glove, shoe, RoundedBoxGeometry } from "./kit.js";
import { dress } from "./wardrobe.js";
import { Y, R0, BP, facets, lit, litCard, room, ballMesh, beams, stars, sequins, shaft, BALL } from "./disco-parts.js";
const BT = .48, T0 = .92, OFF = 6.40, UP = 6.98, UPS = 4.2; // a beat; the tiles turn; the costumes come off; the cards leave; how far the ball is pulled up
// Who stands where on which beat (in card sizes): the body, the left foot, the right foot.
const BODY = [0, .34, .34, 0, 0, -.34, -.34, 0], FL = [-.27, -.27, .02, -.27, -.27, -.66, -.66, -.27], FR = [.27, .66, .66, .27, .27, .27, -.02, .27];
const hold = (q, bt, w = .42) => { const i = Math.floor(bt), k = E.io(cl((bt - i) / w)), a = q[((i - 1) % 8 + 8) % 8], b = q[(i % 8 + 8) % 8]; return [lerp(a, b, k), a === b ? 0 : Math.sin(k * Math.PI)]; };
export default {
  id: "disco", name: "舞厅", en: "Disco", dur: 8.9, peak: 3.4, warm: true, cover: "opal-gem", line: "封面翻成上千片小镜子，拼成一颗镜球；三束追光打在球上，满场光点跟着它转，卡片穿着各自的行头在暗下来的舞厅里齐舞。最后行头散成亮片飞回镜球，灯亮，卡片落成一排。",
  build(S) {
    const { pack } = S, N = S.n, hx = (c) => "#" + c.getHexString(), WH = new T.Color("#fff"), hue = (c, k) => { const q = c.clone().lerp(WH, k), m = Math.max(q.r, q.g, q.b); return q.multiplyScalar(1 / m); };
    // Three pin spots, all out of the picture: warm white, and two gels from the cover.
    const FC = facets(S, T0), G = [new T.Color(1, .69, .37), hue(S.pal[1], .06), hue(S.pal[2].clone().lerp(S.pal[3], .55), .02)], I = [1.25, 1.05, 1.0], LP = [V(-12, 7.4, 5.5), V(11, 5.4, 5.5), V(5, 11, -7)];
    const B = { bFac: { value: FC.t }, bSp: { value: 0 }, bT: { value: 0 }, bPx: { value: 0 }, bC: { value: BP.clone() }, bLp: { value: LP }, bLc: { value: G.map((c) => c.clone()) }, bSh: { get value() { return ball0.shadow.map ? ball0.shadow.map.depthTexture : null; } }, bShP: { get value() { return ball0.shadow.matrix; } } }, KEY = { uKey: { value: new T.Color() } };
    const NF = Math.min(24, N * 2), feet = Array.from({ length: NF }, () => new T.Vector4(0, 99, 0, 0)), vel = S.pal[1].clone().lerp(S.pal[0], .35); { const m = Math.max(vel.r, vel.g, vel.b); vel.multiplyScalar(.20 / m); vel.r += .012; }
    const u = { uC1: { value: S.pal[1] }, uC2: { value: S.pal[2] }, uC3: { value: S.pal[3] }, uMap: { value: S.tex[S.cover.id] }, uVel: { value: vel }, uDayK: { value: 1 }, uAsp: { value: 1 }, uUp: { value: 0 }, uFeet: { value: feet }, uBeat: { value: 0 }, uGlow: { value: 0 }, uSpotP: { value: 0 }, uCrew: { value: Array.from({ length: 12 }, (_, i) => S.cards[i % N].tint) }, uRow: { value: new T.Vector4(.2, 2, N, 0) }, ...KEY };
    const rim = studio(S, { sky: "#060507", mid: "#0b090b", ground: "#050405", boxes: [{ d: [-.9, .5, -.55], i: 5, s: [.10, .5], c: hx(G[1]) }, { d: [.9, .45, -.6], i: 5, s: [.10, .5], c: hx(G[2]) }, { d: [-.5, .75, .5], i: 5, s: [.10, .07], c: hx(G[0]) }, { d: [.55, .7, .45], i: 3, s: [.08, .06], c: hx(G[0]) }, { d: [0, -.2, 1], i: .10, s: [1.2, .3], c: "#ffe9d2" }], light: { p: [-7, 6, -8], i: 1, c: hx(G[1]) } }); rim.castShadow = false;
    const rim2 = new T.DirectionalLight(G[2], 1); rim2.position.set(7, 6, -8); S.fx.add(rim2, rim2.target);
    // The ball is the lamp: the one light that throws shadows stands where it hangs.
    const ball0 = new T.SpotLight("#fff", 1, 0, 1.22, .2, 0); ball0.position.copy(BP); ball0.target.position.set(0, -1.55, 0); ball0.castShadow = true; ball0.shadow.mapSize.setScalar(N > 6 ? 1024 : 2048); ball0.shadow.camera.near = .8; ball0.shadow.camera.far = 34; ball0.shadow.bias = -.0012; ball0.shadow.normalBias = .02; ball0.shadow.radius = 2.2; ball0.shadow.intensity = .82; S.fx.add(ball0, ball0.target); S.own({ dispose: () => { ball0.dispose(); S.r.shadowMap.autoUpdate = true; } });
    S.pre = () => { S.r.shadowMap.autoUpdate = false; S.r.shadowMap.needsUpdate = true; }; // one shadow map a frame, and the floor's picture has this frame's
    const mir = S.mirrorAt(Y), { hall, floor } = room(S, B, u, mir, NF), ball = ballMesh(S, B, u, FC.L, T0), beam = beams(S, B, u, FC.L), star = stars(S, B, u, FC.L), sh3 = [0, 1, 2].map((i) => shaft(S, B, u, i));
    for (const c of S.cards) litCard(c, B, KEY);
    const all = [], chrome = { color: "#8d8c90", metalness: 1, roughness: .22 }, hung = (g, m, y, o = 12) => { const x = phys(S, g, m, { order: o, cast: false }); x.y0 = y; x.position.set(BP.x, 0, BP.z); all.push([x]); return x; };
    const core = hung(new T.SphereGeometry(R0 * .985, 48, 32), { color: "#0d0c0d", roughness: .55 }, 0), cap = hung(new T.CylinderGeometry(.13, .24, .16, 40), chrome, R0 + .04), cap2 = hung(new T.CylinderGeometry(.055, .055, .18, 24), chrome, R0 + .18), chain = Array.from({ length: 22 }, (_, i) => { const m = hung(new T.TorusGeometry(.044, .013, 8, 18), chrome, R0 + .29 + i * .068); m.rotation.y = i % 2 ? Math.PI / 2 : 0; m.scale.set(.8, 1.1, 1); return m; }), hang = [core, cap, cap2, ...chain];
    // Dust: seen only where a beam goes through it.
    const motes = S.dust(700, { order: 22, uniforms: B, glsl: `${BALL}vec4 place(vec4 s,float t){vec3 p=vec3((s.x-.5)*19.+sin(t*.5+s.w*20.)*.5,mod(s.y*9.-t*(.10+.16*s.z),9.)-3.7,-3.+s.z*10.);return vec4(p,.016+.030*s.w*s.w);} vec4 tint(vec4 s,float t){vec3 p=place(s,t).xyz;return vec4(ballSpots(p)*7.,uK);}` });
    // The dancers.
    const many = N > 6, cols = many ? Math.ceil(N / 2) : N, wide = Math.min(6.3, S.asp * 4.35), sz = Math.min(many ? 1.18 : 1.62, wide * 2 / cols * (many ? .60 : .66)), LEG = .74, gapx = Math.min(sz * 1.62, wide * 2 / cols);
    u.uRow.value.set(.2, gapx, cols, Y + 1.86 * sz);
    const crew = Array.from({ length: N }, (_, i) => { const w = dress(S, i, S.cards[i].tint, sz, (a, b) => shoe(S, a, b)), gl = (s, f) => { const g = glove(S, s, f); g.material.color.set(w.glove); return g; }; const L = [-1, 1].map((s, j) => ({ s, leg: limb(S, .052 * sz, w.leg), arm: limb(S, .044 * sz, w.arm, { order: 8 }), sh: w.sh[j], op: gl(-s, false), fi: gl(-s, true) })); L.w = w; L.gone = { uGone: { value: V(9, Y, sz * 4.1) } };
      L.all = [...w.all, ...L.flatMap((l) => [l.leg, l.arm, l.sh, l.op, l.fi])]; for (const m of L.all) { m.material.envMapIntensity *= .8; all.push([m, L.gone]); } return L; });
    const RISE = 1.55, riser = many ? phys(S, new RoundedBoxGeometry(wide * 2 + 1.2, RISE, 2.6, 5, .06), { color: "#1b1416", metalness: 0, roughness: .28, clearcoat: 1, clearcoatRoughness: .12 }, { order: -40, fc: `{vec3 w0=vWb-vec3(0.,${(Y + RISE / 2).toFixed(3)},0.);float e=smoothstep(.05,.035,abs(w0.y-${(RISE / 2 - .09).toFixed(3)}));vec2 g=vec2(w0.x*.8,w0.y+.5);float pn=smoothstep(.0,.03,abs(max(abs(fract(g.x)-.5)*1.25,abs(w0.y+.10)*.95)-.52)-.012);diffuseColor.rgb*=mix(.35,1.,pn);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.62,.40,.14),e);}` }) : null; if (riser) { riser.position.set(0, Y + RISE / 2, -3.2); all.push([riser]); } lit(S, all, B, KEY);
    const START = 2.35, t0 = (i) => START + i * Math.min(.10, .5 / N), DZ = -.7;
    // The music runs on until the last pose, then lets go.
    const clock = (t) => (t < 6.16 ? t : 6.16 + .20 * (1 - Math.exp(-(t - 6.16) / .20)));
    const dance = (i, t) => {
      const back = many && i < cols, c = many && !back ? i - cols : i, m = many && !back ? N - cols : cols, tau = clock(t), bt = (tau - .24) / BT - i * (many ? .02 : .05), sg = (q) => hold(q, bt); const dn = Math.exp(-(bt - Math.floor(bt)) * 4) * (1 - seg(t, 6.16, 6.5)), jp = seg(t, 5.72, 6.16), jump = Math.sin(jp * Math.PI) * (back ? .4 : 1), cr = bump(t, 5.50, 5.70, 5.72, 5.80) + .55 * bump(t, 6.13, 6.20, 6.21, 6.42), dr = 1 - E.in2(seg(t, t0(i) - .32, t0(i))), drop = (t < t0(i) ? dr * 9 : 0), ld = t > t0(i) ? Math.exp(-(t - t0(i)) * 7) * Math.cos((t - t0(i)) * 14) : 0;
      const [bx0] = sg(BODY), spin = E.io(seg(t, 4.16, 4.60)) * Math.PI * 2, x0 = (c - (m - 1) / 2) * gapx + (many ? (back ? .25 : -.25) * gapx : 0), up = back ? RISE : 0, z0 = (back ? -2.2 : .9) + DZ; const calm = seg(t, t0(i), t0(i) + .3); const bob = (.10 * dn * calm + .16 * Math.max(0, ld) + .24 * cr) * sz;
      const lean = bx0 * -.34 * calm, p = V(x0 + bx0 * sz * .62 * calm, Y + (.42 + LEG + .70) * sz + up - bob + drop + jump * .76 * sz, z0);
      return { p, q: Q(.05 * dn + .12 * cr, spin + Math.sin(bt * Math.PI / 2) * .16, lean + Math.sin(bt * Math.PI) * .035), s: sz, x0, z0, bt, up, drop, jump, calm, cr, spin, dn };
    };
    const step = (t) => crew.forEach((L, i) => {
      const d = dance(i, t), v = t > t0(i) - .32 && t < OFF + .62; for (const l of L) { l.leg.visible = l.arm.visible = l.sh.visible = l.op.visible = l.fi.visible = v; } if (!v) return L.w.follow(null, null, 0, 0, false);
      const at = (x, y, z) => V(x, y, z).applyQuaternion(d.q).multiplyScalar(d.s).add(d.p); L.w.follow(at, d.q, d.s, 1, true); L.gone.uGone.value.set(t < OFF ? 9 : lerp(1.08, -.12, seg(t, OFF, OFF + .60)), Y + d.up, sz * 4.1);
      L.forEach((l, j) => {
        const s = l.s, [fx, li] = hold(s > 0 ? FR : FL, d.bt), spinning = d.spin > .01 && d.spin < 6.27; const foot = V(d.x0 + fx * d.s * .9 * d.calm + (1 - d.calm) * s * .27 * d.s, Y + .43 * .62 * d.s + li * .17 * d.s * d.calm + d.up + d.drop + d.jump * .82 * d.s, d.z0 + .05); let yaw = s * .38; if (spinning) { const o = V(s * .24 * d.s, 0, 0).applyAxisAngle(V(0, 1, 0), d.spin); foot.x = d.p.x + o.x; foot.z = d.z0 + o.z; foot.y += .03 * d.s; yaw += d.spin; } if (d.jump > 0) foot.x += s * d.jump * .30 * d.s;
        const hip = at(s * .29, -.67, 0), kn = hip.clone().lerp(foot, .5).add(V(s * (.10 + .55 * Math.max(0, .10 + d.cr * .3)) * d.s, 0, .30 * d.s)); l.leg.set(hip, kn, foot, 1.001); L.w.leg2(j, hip, kn, foot, 1.001); l.sh.position.copy(foot); l.sh.quaternion.copy(Q(-li * .35 + d.jump * .5, yaw, 0, "YXZ")); l.sh.scale.setScalar(d.s * .62); const f = feet[i * 2 + j]; if (f) f.set(foot.x, (foot.y - Y) / d.s + d.up * 9. - .27, foot.z + .1, 1 - seg(t, OFF + .3, OFF + .6));
        // Arms: point high and low on alternate beats; pump; and both up for the jump.
        const k4 = Math.floor(d.bt / 2) % 2, e2 = E.io(cl((d.bt / 2 - Math.floor(d.bt / 2)) * 3.2)), hi = V(s * .74, .74, .22), lo = V(s * .52, -.42, .36), pA = s > 0 ? hi : lo, pB = s > 0 ? lo : hi, fever = k4 ? pB.clone().lerp(pA, e2) : pA.clone().lerp(pB, e2), pu = Math.sin(d.bt * Math.PI + (s > 0 ? 0 : Math.PI)), pump = V(s * .60, .06 + .24 * pu, .52 + .10 * pu), tuck = V(s * .46, .10, .42), both = V(s * .60, .98, .10);
        const g = fever.lerp(tuck, bump(t, 4.0, 4.16, 4.52, 4.7)).lerp(pump, E.sin(seg(t, 4.62, 4.85))).lerp(both, E.out(seg(t, 5.66, 5.86))), h = at(g.x, g.y, g.z), sl = at(s * .485, .10, 0), el = sl.clone().lerp(h, .5).add(V(s * .14, -.17, .05).multiplyScalar(d.s)); l.arm.set(sl, el, h, 1.001); L.w.arm2(j, sl, el, h, 1.001);
        // An open hand folds its fingers, then it is a fist.
        const dir = h.clone().sub(el).normalize(), fold = bump(t, 3.97, 4.07, 5.66, 5.76), pumping = fold > .5, gl = pumping ? l.fi : l.op; (pumping ? l.op : l.fi).visible = false; gl.position.copy(h).addScaledVector(dir, -.02); gl.quaternion.setFromUnitVectors(V(0, 1, 0), dir); gl.scale.setScalar(d.s * .40); gl.scale.y *= pumping ? lerp(1.10, 1, fold * 2 - 1) : 1 - .55 * fold; gl.scale.z *= pumping ? 1 : 1 + .7 * fold;
      });
    });
    // The sequins: points of the clothes as they stand in the last pose.
    step(OFF + .02); const pts = [], per = Math.min(420, Math.round(2400 / N)); crew.forEach((L, i) => {
      const on = L.all.filter((m) => m.visible), tot = on.reduce((a, m) => a + Math.sqrt(m.geometry.attributes.position.count), 0), d = dance(i, OFF); for (const m of on) { m.updateMatrixWorld(); const p = m.geometry.attributes.position, c = m.geometry.attributes.color, n = Math.round(per * Math.sqrt(p.count) / tot); for (let k = 0; k < n; k++) {
        const j = Math.floor(S.rng() * p.count), w = V().fromBufferAttribute(p, j).applyMatrix4(m.matrixWorld), q = m.material.color.clone(); if (c) q.multiply(new T.Color().fromBufferAttribute(c, j)); const h = (w.y - Y - d.up) / (sz * 4.1), out = w.clone().sub(d.p).setY(0).normalize();
        pts.push({ p: w, c: q, t: OFF + cl((1.08 - h) / 1.20) * .60, d: V(out.x * (.5 + S.rng() * 1.1) + (S.rng() - .5) * .8, -.2 + S.rng() * 1.6, out.z * .8 + .5 + S.rng() * 1.2), r: (.030 + .034 * S.rng()) * Math.sqrt(sz / 1.62) }); } }
    }); const seq = sequins(S, B, u, pts);
    const run = (t) => {
      const night = E.sin(seg(t, .50, 1.10)), dawn = E.sin(seg(t, 7.10, 7.95)), day = 1 - night + dawn, c = night * (1 - dawn), gone = t > 8.26; S.day(day, S.pal[0].clone().multiplyScalar(.05), S.pal[0].clone().multiplyScalar(.02), new T.Color("#ffdcb0").multiplyScalar(.30)); u.uDayK.value = day; u.uAsp.value = S.asp; B.bPx.value = 2 * Math.tan(S.cam.fov * Math.PI / 360) / S.H;
      const a = S.lift(t); a.q.slerp(Q(), seg(t, .55, .9)); a.p.lerp(V(0, 0, 1.75), seg(t, .55, .9)); a.s = lerp(a.s, 1, seg(t, .55, .9)); put(pack, a); pack.visible = t < T0;
      // The first lamp finds the pack, and goes up with the mirrors; the gels come in once the ball is whole.
      const la = E.sin(seg(t, .62, 1.0)), lb = E.sin(seg(t, 1.75, 2.15)), lc = E.sin(seg(t, 2.05, 2.45)), dk = 1 - E.sin(seg(t, 7.35, 7.95)); [la, lb, lc].forEach((k, i) => B.bLc.value[i].copy(G[i]).multiplyScalar(I[i] * k * dk)); u.uSpotP.value = la; pack.u.uDim.value = lerp(.22 + .78 * la, 1, cl(day * 1.0));
      const up = E.in2(seg(t, 7.30, 8.25)) * UPS, down = UPS * (1 - E.out(seg(t, .95, 1.62))), whole = seg(t, 1.5, 2.3); B.bSp.value = .21 * Math.max(0, t - T0) + 2.2; B.bT.value = t; u.uUp.value = up; KEY.uKey.value.copy(G[0]).lerp(G[1], .25 * lb).multiplyScalar(.50 * whole * dk);
      ball.visible = t >= T0 && !gone; hall.visible = floor.visible = t > .5 && !gone; S.mirror.on = floor.visible; for (const m of hang) { m.visible = t > .95 && !gone; m.position.y = BP.y + m.y0 + up + down; }
      beam.visible = star.visible = t > 1.5 && !gone; motes.u.uK.value = c * whole; sh3.forEach((m, i) => { const q = m.material.uniforms, mv = i ? 1 : E.io(seg(t, 1.12, 1.72)); m.visible = t > .55 && !gone; q.uTo.value.copy(V(0, 0, 1.9)).lerp(BP, mv); q.uTo.value.y += up; q.uW.value = lerp(2.5, R0 * 1.02, mv); q.uI.value = [.022, .016, .015][i] * lerp(2, 1, mv); });
      u.uBeat.value = Math.exp(-((t / BT) % 1) * 4); u.uGlow.value = seg(t, 2.2, 2.8); const rk = whole * dk; rim.intensity = 1.7 * rk; rim2.intensity = 1.5 * rk; if (riser) riser.visible = t > 1.3 && t < 7.4, riser.position.y = Y + RISE / 2 - 1.7 * (1 - E.sin(seg(t, 1.3, 2.1))) - 1.7 * E.sin(seg(t, 6.95, 7.4));
      S.cam.position.set(Math.sin(t * .42 - 1.2) * 1.5 * c, 1.15 * c, CZ - 1.1 * E.sin(seg(t, 1.1, 3.2)) * (1 - E.sin(seg(t, 6.7, 7.9)))); S.cam.lookAt(0, .05 * c, 0); S.post.bloom = .55; S.post.vig = .42 * c; S.post.grain = .022 * c; S.post.dof = 0;
      feet.forEach((f) => { f.w = 0; }); step(t); seq.visible = t > OFF && t < OFF + 1.7;
      crew.forEach((L, i) => { if (t > t0(i) - .32) S.card(i, dance(i, Math.min(t, UP)), { lit: 0, gloss: 0 }).renderOrder = 10; });
      if (t > UP) S.land(t, (i) => dance(i, UP), { a: UP, d: .92, arc: .7 }); S.cards.forEach((q) => { const k = q.u.uBall.value = c * (1 - seg(t, 7.3, 7.9)); q.u.uBare.value = E.sin(seg(t, OFF + .05, OFF + .55)); q.u.uGloss.value *= 1 - k; q.u.uLit.value *= 1 - k; q.castShadow = t < 7.9; });
    };
    // Draw it once out of sight, so nothing is compiled or sent to the card while it plays.
    S.run = run; S.cam.updateMatrixWorld(); S.r.setRenderTarget(S.rt); S.r.compile(S.scene, S.cam); for (const t of [1.5, 4.3, OFF + .3]) S.frame(t); return run;
  },
};
