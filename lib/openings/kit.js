// The workshop: real materials, a lit studio, and a sculpting table. Openings that want them ask for them.
import { T, V, Q, cl, lerp, NOISE, PWs, PHs, PW, PH } from "./engine.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
export { RoundedBoxGeometry };

// ——— Materials ———
const patch = (o, depth) => (sh) => {
  Object.assign(sh.uniforms, o.u || {});
  const R = (a, b) => { sh.vertexShader = sh.vertexShader.replace(a, a + "\n" + b); };
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\n" + (o.vp || ""));
  if (!depth && o.vn) R("#include <beginnormal_vertex>", o.vn);
  if (o.vm) R("#include <begin_vertex>", o.vm);
  if (depth) return;
  const F = (a, b) => { if (b) sh.fragmentShader = sh.fragmentShader.replace(a, a + "\n" + b); };
  sh.fragmentShader = sh.fragmentShader.replace("#include <common>", "#include <common>\n" + (o.fp || ""));
  F("#include <color_fragment>", o.fc); F("#include <metalnessmap_fragment>", o.fr); F("#include <normal_fragment_maps>", o.fn); F("#include <emissivemap_fragment>", o.fe); F("#include <opaque_fragment>", o.fo);
};
/** A physically lit mesh. `o.u` uniforms; `o.vp/vn/vm` vertex GLSL (declarations, objectNormal, transformed); `o.fp/fc/fr/fn/fe/fo` fragment GLSL. */
export function phys(S, geo, p = {}, o = {}) {
  o = { ...o, u: { uTime: { value: 0 }, ...(o.u || {}) } };
  const m = new T.MeshPhysicalMaterial({ transparent: true, roughness: .5, metalness: 0, envMap: S.env, ...p }); m.envMap = S.env; m.uniforms = o.u; m.forceSinglePass = true;
  const key = [o.vp, o.vn, o.vm, o.fp, o.fc, o.fr, o.fn, o.fe, o.fo].join("|"); m.onBeforeCompile = patch(o); m.customProgramCacheKey = () => key;
  let x; if (o.inst) { x = new T.InstancedMesh(geo, m, o.inst); x.frustumCulled = false; x.renderOrder = o.order ?? 7; S.fx.add(x); S.own(geo); S.own(m); S.own(x); } else x = S.add(geo, m, o.order ?? 7);
  x.castShadow = o.cast !== false; x.receiveShadow = o.recv !== false; x.u = o.u;
  if (o.vm) { const d = S.own(new T.MeshDepthMaterial({ side: T.DoubleSide })); d.onBeforeCompile = patch(o, true); d.customProgramCacheKey = () => "d" + key; x.customDepthMaterial = d; }
  return x;
}
/** The studio: soft boxes round the set (they show in anything shiny) and one light that throws shadows. */
export function studio(S, o) {
  const ENV = (S.envs ||= new Map()), boxes = o.boxes || [], key = JSON.stringify([o.sky, o.mid, o.ground, boxes]);
  if (!ENV.has(key)) {
    if (ENV.size > 40) { const k = ENV.keys().next().value; ENV.get(k).dispose(); ENV.delete(k); }
    const g = new T.SphereGeometry(10, 64, 32), c = (x) => new T.Color(x);
    const m = new T.ShaderMaterial({ side: T.BackSide, uniforms: { a: { value: c(o.sky) }, h: { value: c(o.mid || o.sky) }, b: { value: c(o.ground) }, d: { value: Array.from({ length: 8 }, (_, i) => new T.Vector4(...(boxes[i] ? [...V(...boxes[i].d).normalize().toArray(), boxes[i].i ?? 6] : [0, 1, 0, 0]))) }, s: { value: Array.from({ length: 8 }, (_, i) => new T.Vector2(...(boxes[i]?.s || [.2, .2]))) }, c: { value: Array.from({ length: 8 }, (_, i) => c(boxes[i]?.c || "#fff")) } },
      vertexShader: "varying vec3 w;void main(){w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: "uniform vec3 a,h,b;uniform vec4 d[8];uniform vec2 s[8];uniform vec3 c[8];varying vec3 w;void main(){vec3 r=normalize(w);vec3 k=mix(h,a,smoothstep(0.,.9,r.y));k=mix(k,b,smoothstep(.02,-.5,r.y));for(int i=0;i<8;i++){vec3 n=d[i].xyz;vec3 x=normalize(cross(abs(n.y)>.95?vec3(0,0,1):vec3(0,1,0),n)),y=cross(n,x);float z=dot(r,n);if(z<=0.)continue;vec2 q=abs(vec2(dot(r,x),dot(r,y))/z)-s[i];float e=length(max(q,0.))+min(max(q.x,q.y),0.);k+=c[i]*d[i].w*smoothstep(.05,-.05,e)*(.75+.25*smoothstep(0.,-.3,e));}gl_FragColor=vec4(k,1.);}" });
    const sc = new T.Scene(); sc.add(new T.Mesh(g, m)); const pm = new T.PMREMGenerator(S.r); const rt = pm.fromScene(sc, 0, .1, 100); ENV.set(key, rt); pm.dispose(); g.dispose(); m.dispose();
  }
  S.env = ENV.get(key).texture;
  S.r.shadowMap.enabled = true; S.r.shadowMap.type = T.PCFShadowMap;
  const L = o.light || {}, l = S.key = new T.DirectionalLight(L.c || "#fff", L.i ?? 2.3); l.position.set(...(L.p || [-5, 9, 10])); l.castShadow = true; const w = L.w || 9; Object.assign(l.shadow.camera, { left: -w, right: w, top: w, bottom: -w, near: 1, far: L.far || 40 }); l.shadow.mapSize.set(2048, 2048); l.shadow.bias = -.0006; l.shadow.normalBias = .03; l.shadow.radius = L.r ?? 5; S.fx.add(l, l.target); S.owned.push({ dispose: () => l.dispose() }); l.target.position.set(...(L.at || [0, 0, 0]));
  for (const c of S.cards) c.castShadow = true;
  return l;
}
/** The paper pack as a lit, shadowed object. `o` as in phys, plus o.deform(vec3 p, vec2 q) in GLSL. */
export function paperPack(S, o = {}) {
  const c = S.cover, g = new T.Group(); S.fx.add(g);
  const u = { uTime: { value: 0 }, uPuff: { value: .34 }, uMap: { value: S.tex[c.id] }, uAlpha: { value: 1 }, uFlash: { value: 0 }, uPaper: { value: new T.Color(c.paper) }, ...(o.u || {}) };
  for (const side of [-1, 1]) {
    const x = phys(S, S.packGeo, { roughness: .82, specularIntensity: .55, envMapIntensity: .62, side: T.DoubleSide, ...(o.mat || {}) }, { order: side > 0 ? 12 : 2, u: { ...u, uSide: { value: side } },
      vp: `uniform float uPuff,uSide,uTime;varying vec2 q0;${NOISE}${o.deform || "vec3 deform(vec3 p,vec2 q){return p;}"}
      vec3 surf(vec2 q){vec2 c=q*2.-1.;float b=pow(max(1e-5,1.-pow(max(1e-5,abs(c.x)),2.6)),.62)*smoothstep(0.,.2,q.y)*smoothstep(0.,.24,1.-q.y);float w=(vn(q*vec2(5.,7.)+3.)-.5)*.10*b+(vn(vec2(q.x*26.,q.y*2.))-.5)*.05*(1.-b)*smoothstep(1.,.5,abs(c.x));w+=(vn(q*vec2(14.,3.)+9.)-.5)*.05*b*smoothstep(.55,1.,abs(c.y));return deform(vec3((q.x-.5)*${PWs},(q.y-.5)*${PHs},(b*uPuff+w*uPuff*2.)*uSide),q);}`,
      vn: "q0=uv;{vec3 p0=surf(uv);objectNormal=normalize(cross(surf(uv+vec2(.004,0.))-p0,surf(uv+vec2(0.,.004))-p0)+vec3(0.,0.,1e-6));}", vm: "transformed=surf(uv);",
      fp: `uniform sampler2D uMap;uniform vec3 uPaper;uniform float uSide,uAlpha,uFlash;varying vec2 q0;${NOISE}${o.fp || ""}`,
      fc: `{vec4 k=texture2D(uMap,q0);if(uSide<0.){if(q0.y<.03||q0.y>.985)discard;k.rgb=uPaper*.93;}if(k.a<.3)discard;diffuseColor=vec4(k.rgb*(.965+.05*vn(q0*vec2(220.,300.))),uAlpha);float front=uSide;${o.fc || ""}}`,
      fn: "{float k0=vn(q0*vec2(120.,170.));normal=normalize(normal+vec3(vn(q0*vec2(120.,170.)+vec2(.6,0.))-k0,vn(q0*vec2(120.,170.)+vec2(0.,.6))-k0,0.)*.055);}" + (o.fn || ""), fr: o.fr, fe: "totalEmissiveRadiance+=vec3(1.,.95,.85)*uFlash;" + (o.fe || "") });
    g.remove(x); S.fx.remove(x); g.add(x);
  }
  g.u = u; return g;
}
/** The same puff the shader makes, for things that sit on the paper. */
export const puffZ = (x, y, puff = .34) => { const qx = x / PW + .5, qy = y / PH + .5, c = Math.abs(qx * 2 - 1), s = (a) => { a = cl(a); return a * a * (3 - 2 * a); }; return Math.pow(Math.max(0, 1 - Math.pow(c, 2.6)), .62) * s(qy / .2) * s((1 - qy) / .24) * puff; };

// ——— Sculpting: a distance field becomes a smooth mesh with its own soft shading in the creases ———
export const sm = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; };
export const smx = (a, b, k) => -sm(-a, -b, k);
export const ell = (x, y, z, a, b, c) => { const k = Math.hypot(x / a, y / b, z / c), l = Math.hypot(x / a / a, y / b / b, z / c / c); return l < 1e-6 ? -Math.min(a, b, c) : k * (k - 1) / l; };
export const cap = (x, y, z, a, b, r0, r1 = r0) => { const px = x - a[0], py = y - a[1], pz = z - a[2], bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], h = cl((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)); return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - lerp(r0, r1, h); };
export const rbox = (x, y, z, a, b, c, r) => { const X = Math.abs(x) - a + r, Y = Math.abs(y) - b + r, Z = Math.abs(z) - c + r; return Math.hypot(Math.max(X, 0), Math.max(Y, 0), Math.max(Z, 0)) + Math.min(Math.max(X, Y, Z), 0) - r; };
export const tor = (x, y, z, R, r) => Math.hypot(Math.hypot(x, z) - R, y) - r;
const CACHE = new Map();
/** f(x,y,z) → distance. lo/hi: the box to look in. h: the size of a cell. paint(x,y,z,n) → a THREE.Color (kept out of the cache). */
export function sculpt(key, f, lo, hi, h, paint) {
  let m = CACHE.get(key);
  if (!m) {
    const N = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1), [nx, ny, nz] = N, D = new Float32Array(nx * ny * nz).fill(1e3), B = 6, at = (i, j, k) => i + nx * (j + ny * k);
    for (let k = 0; k < nz; k += B) for (let j = 0; j < ny; j += B) for (let i = 0; i < nx; i += B) {
      const c = f(lo[0] + (i + B / 2) * h, lo[1] + (j + B / 2) * h, lo[2] + (k + B / 2) * h), far = Math.abs(c) > h * B * 1.35;
      for (let c2 = k; c2 < Math.min(nz, k + B); c2++) for (let b = j; b < Math.min(ny, j + B); b++) for (let a = i; a < Math.min(nx, i + B); a++) D[at(a, b, c2)] = far ? c : f(lo[0] + a * h, lo[1] + b * h, lo[2] + c2 * h);
    }
    const id = new Int32Array(nx * ny * nz).fill(-1), P = [], I = []; const dx = [0, 1, 0, 1, 0, 1, 0, 1], dy = [0, 0, 1, 1, 0, 0, 1, 1], dz = [0, 0, 0, 0, 1, 1, 1, 1], ED = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      let mask = 0; const v = []; for (let c = 0; c < 8; c++) { const d = D[at(i + dx[c], j + dy[c], k + dz[c])]; v.push(d); if (d < 0) mask |= 1 << c; } if (mask === 0 || mask === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0; for (const [a, b] of ED) if ((v[a] < 0) !== (v[b] < 0)) { const t = v[a] / (v[a] - v[b]); sx += lerp(dx[a], dx[b], t); sy += lerp(dy[a], dy[b], t); sz += lerp(dz[a], dz[b], t); n++; }
      id[at(i, j, k)] = P.length / 3; P.push(lo[0] + (i + sx / n) * h, lo[1] + (j + sy / n) * h, lo[2] + (k + sz / n) * h);
    }
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = D[at(i, j, k)] < 0; const q = (a, b, c, d, fl) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; fl ? I.push(a, b, c, a, c, d) : I.push(a, c, b, a, d, c); };
      if (s !== D[at(i + 1, j, k)] < 0) q(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], s);
      if (s !== D[at(i, j + 1, k)] < 0) q(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], s);
      if (s !== D[at(i, j, k + 1)] < 0) q(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], s);
    }
    const n = P.length / 3, NN = new Float32Array(n * 3), AO = new Float32Array(n), e = h * .5;
    for (let i = 0; i < n; i++) {
      let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e), l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      const d = f(x, y, z), kk = Math.max(-h, Math.min(h, d)) * .8; x -= gx * kk; y -= gy * kk; z -= gz * kk; P[i * 3] = x; P[i * 3 + 1] = y; P[i * 3 + 2] = z; NN.set([gx, gy, gz], i * 3);
      let o = 0; for (let s = 1; s <= 4; s++) { const r = s * .05; o += Math.max(0, r - f(x + gx * r, y + gy * r, z + gz * r)) / r * [.4, .3, .2, .14][s - 1]; } AO[i] = Math.max(.12, 1 - o * 1.05);
    }
    CACHE.set(key, m = { P: new Float32Array(P), N: NN, AO, I });
  }
  const n = m.AO.length, C = new Float32Array(n * 3), v = V(); for (let i = 0; i < n; i++) { const c = paint(m.P[i * 3], m.P[i * 3 + 1], m.P[i * 3 + 2], v.set(m.N[i * 3], m.N[i * 3 + 1], m.N[i * 3 + 2])), a = m.AO[i]; C[i * 3] = c.r * a; C[i * 3 + 1] = c.g * a; C[i * 3 + 2] = c.b * a; }
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(m.P, 3)); g.setAttribute("normal", new T.BufferAttribute(m.N, 3)); g.setAttribute("color", new T.BufferAttribute(C, 3)); g.setIndex(m.I); return g;
}

// ——— A small cast's arms, legs, gloves and shoes ———
/** A bendy limb: a tube along a curve a → m → b, thicker at the ends. */
export function limb(S, r, color, o = {}) {
  const N = 26, M = 14, g = new T.BufferGeometry(), P = new Float32Array((N + 1) * (M + 1) * 3), NN = new Float32Array(P.length), I = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const a = i * (M + 1) + j, b = a + M + 1; I.push(a, a + 1, b, b, a + 1, b + 1); }
  g.setAttribute("position", new T.BufferAttribute(P, 3)); g.setAttribute("normal", new T.BufferAttribute(NN, 3)); g.setIndex(I);
  const x = phys(S, g, { color, roughness: .42, clearcoat: .25, clearcoatRoughness: .4, envMapIntensity: .5, side: T.DoubleSide }, { order: 9, ...o }); const p = V(), t = V(), n = V(1, 0, 0), b = V(), c0 = V();
  x.set = (A, C, B, s = 1) => { n.set(.3, .1, 1); for (let i = 0; i <= N; i++) { const k = i / N, q = 1 - k; p.set(0, 0, 0).addScaledVector(A, q * q).addScaledVector(C, 2 * q * k).addScaledVector(B, k * k); t.set(0, 0, 0).addScaledVector(c0.copy(C).sub(A), 2 * q).addScaledVector(c0.copy(B).sub(C), 2 * k).normalize(); n.addScaledVector(t, -n.dot(t)).normalize(); b.crossVectors(t, n); const w = r * s * (1 + .28 * Math.pow(Math.abs(k * 2 - 1), 5)); for (let j = 0; j <= M; j++) { const a = j / M * Math.PI * 2, u = Math.cos(a), v = Math.sin(a), o3 = (i * (M + 1) + j) * 3; for (let d = 0; d < 3; d++) { const e = n.getComponent(d) * u + b.getComponent(d) * v; NN[o3 + d] = e; P[o3 + d] = p.getComponent(d) + e * w; } } } g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true; return x; };
  return x;
}
const W = new T.Color("#f7f2e8"), INK = new T.Color("#17120f"), tmp = new T.Color(), CUFF = new T.Color("#ffffff");
/** A cartoon glove, wrist at the origin, fingers up +y, palm to +z. `s` = side (thumb inwards for the left hand). */
export function glove(S, s, fist, o = {}) {
  const f = (x, y, z) => {
    x *= s; let d = ell(x, y - .30, z, .235, .25, .15);
    if (fist) { d = sm(d, ell(x, y - .36, z + .02, .25, .22, .20), .08); for (let i = 0; i < 3; i++) d = sm(d, cap(x, y, z, [-.15 + i * .15, .50, .02], [-.14 + i * .14, .36, .19], .088, .08), .035); d = sm(d, cap(x, y, z, [.20, .26, .08], [.02, .32, .245], .082, .075), .04); }
    else { [[-.16, .50, -.30, .86, .02], [.0, .54, .0, .97, .03], [.16, .50, .28, .88, .02]].forEach((q) => { d = sm(d, cap(x, y, z, [q[0], q[1], 0], [q[2], q[3], q[4]], .088, .098), .07); }); d = sm(d, cap(x, y, z, [.17, .22, .03], [.46, .44, .10], .085, .092), .09); }
    d = sm(d, ell(x, y - .08, z, .13, .12, .11), .06); for (const k of [-.07, 0, .07]) d = smx(d, -cap(x, y, z, [k, .30, -.165], [k * 1.25, .44, -.165], .013), .02); // three stitched darts on the back
    return Math.min(d, sm(tor(x, y - .02, z, .135, .062), tor(x, y + .045, z, .125, .05), .03));
  };
  return phys(S, sculpt("glove" + s + fist, f, [-.62, -.16, -.32], [.62, 1.12, .38], .021, (x, y) => (y < .07 ? CUFF : W)), { vertexColors: true, roughness: .62, sheen: .5, sheenRoughness: .5 }, { order: 11, ...o });
}
/** A canvas trainer, ankle at the origin, toe to +z. */
export function shoe(S, color, trim, o = {}) {
  const c = new T.Color(color), k = new T.Color(trim), up = (x, y, z) => { let d = ell(x, y + .20, z - .36, .245, .20, .34); d = sm(d, ell(x, y + .13, z + .02, .205, .26, .25), .16); return smx(d, -(y + .335), .02); };
  const f = (x, y, z) => {
    let d = up(x, y, z); d = smx(d, -ell(x, y - .17, z + .03, .135, .20, .155), .03); d = sm(d, tor(x, y - .055, (z + .03) * .92, .155, .034), .03);
    for (let i = 0; i < 4; i++) { const zz = .20 + i * .085, yy = .035 - i * .038; d = Math.min(d, cap(Math.abs(x), y, z, [0, yy + .012, zz], [.105, yy - .03, zz + .012], .0185)); }
    for (const s of [-1, 1]) d = Math.min(d, Math.max(Math.abs(Math.hypot((x - s * .07) * 1., (y - .085) * 1.5, z - .165) - .055) - .013, Math.abs(z - .165) - .04));
    const sole = Math.hypot(Math.max(Math.abs(x) - .045 - .045 * cl((z + .1) * 2), 0), Math.max(Math.abs(z - .195) - .315, 0)); const so = smx(sole - .155, Math.abs(y + .385) - .065, .035); d = Math.min(d, so); return Math.min(d, smx(sole - .163, Math.abs(y + .37) - .008, .01));
  };
  return phys(S, sculpt("shoe", f, [-.34, -.50, -.34], [.34, .24, .78], .0165, (x, y, z) => { const e = .012, st = (a) => { a = cl(a / e * .5 + .5); return a * a * (3 - 2 * a); }; if (y < -.318) return tmp.copy(W).lerp(c, st(.011 - Math.abs(y + .37))); tmp.copy(c).lerp(k, st(Math.abs(x) - .15) * st(.03 - Math.abs(z - .06 - (y + .2) * .5))); tmp.lerp(W, st(.225 - Math.hypot(x, (y + .13) * .9, z - .58))); const lace = Math.min(st(.135 - Math.abs(x)), st(z - .165), st(.50 - z), Math.max(...[0, 1, 2, 3].map((i) => st(.026 - Math.hypot((y - (.047 - i * .038 - Math.abs(x) * .4)) * .8, z - (.205 + i * .085)))))); tmp.lerp(W, Math.max(lace, st(y - .035) * st(z - .11))); return tmp.lerp(INK, st(y + .03) * st(.14 - Math.hypot(x, z + .03))); }), { vertexColors: true, roughness: .55, clearcoat: .25, clearcoatRoughness: .5 }, { order: 10, ...o });
}
/** Paper confetti: real little curled sheets that tumble, catch the light, and lie down on the floor. path(vec4 s, float a) → place after a seconds. */
export function confetti(S, n, { t0, spread = .3, size = .13, floor = -99, path, order = 5, life = 9 }) {
  const b = new T.PlaneGeometry(1, .56, 5, 1), g = new T.InstancedBufferGeometry(); g.index = b.index; for (const k of ["position", "normal", "uv"]) g.setAttribute(k, b.attributes[k]); const s = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) s[i] = S.rng(); g.setAttribute("seed", new T.InstancedBufferAttribute(s, 4)); g.instanceCount = n; S.own(b);
  return S.add(g, S.shader({ uniforms: { uA: { value: 1 }, uC1: { value: S.pal[1] }, uC2: { value: S.pal[2] }, uC3: { value: S.pal[3] } }, vertexShader: `attribute vec4 seed;uniform float uTime;uniform vec3 uC1,uC2,uC3;varying vec3 vN,vP,vC;${NOISE}${path}
    void main(){float a=uTime-${t0.toFixed(3)}-seed.w*${spread.toFixed(3)};if(a<0.||a>${life.toFixed(2)}){gl_Position=vec4(9.);return;}vec3 c=path(seed,a);float lie=smoothstep(.35,0.,c.y-(${floor.toFixed(3)}));c.y=max(c.y,${floor.toFixed(3)}+.015+.02*seed.x);
    float sz=${size.toFixed(3)}*(.6+.8*seed.z);float b=(position.x)*(1.6+seed.y);vec3 p=vec3(sin(b)/(1.6+seed.y),position.y,(1.-cos(b))/(1.6+seed.y)*2.)*sz;vec3 n=normalize(vec3(-sin(b)*1.4,0.,cos(b)));
    float w=(5.+9.*seed.x)*(a+seed.y*5.);mat2 A=rot(w*(1.-lie)+lie*1.5708),B=rot(w*.43+seed.z*20.);p.yz=A*p.yz;n.yz=A*n.yz;p.xz=B*p.xz;n.xz=B*n.xz;vN=normalMatrix*n;float k=fract(seed.w*7.31);vC=k<.32?uC1:k<.58?uC2:k<.82?uC3:vec3(.93,.91,.87);vec4 m=modelViewMatrix*vec4(c+p,1.);vP=m.xyz;gl_Position=projectionMatrix*m;}`,
    fragmentShader: "uniform float uA;varying vec3 vN,vP,vC;void main(){vec3 n=normalize(vN),v=normalize(-vP);float back=dot(n,v)<0.?1.:0.;if(back>.5)n=-n;vec3 L=normalize(vec3(-.45,.7,.6));vec3 c=vC*mix(1.,.80,back)*(.74+.42*max(0.,dot(n,L)));c+=vec3(.9)*pow(max(dot(reflect(-L,n),v),0.),24.)*.55;gl_FragColor=vec4(c,uA);}" }), order);
}
/** A soft tile of noise, for smoke and fire. r: billows, g: finer, b: wisps. */
export const NOISETEX = (() => { let t; return () => { if (t) return t; const n = 256, d = new Uint8Array(n * n * 4), h = (x, y, s) => { const q = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return q - Math.floor(q); }, vn = (x, y, p, s) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), m = (k) => ((k % p) + p) % p; return lerp(lerp(h(m(i), m(j), s), h(m(i + 1), m(j), s), u), lerp(h(m(i), m(j + 1), s), h(m(i + 1), m(j + 1), s), u), v); }; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 3; c++) { let a = .55, s = 0, p = [4, 8, 6][c]; for (let o = 0; o < 5; o++) { const q = vn(x / n * p, y / n * p, p, c * 9 + o); s += a * (c === 2 ? 1 - Math.abs(q * 2 - 1) : q); a *= .5; p *= 2; } d[(y * n + x) * 4 + c] = Math.min(255, s / 1.07 * 255); d[(y * n + x) * 4 + 3] = 255; } t = new T.DataTexture(d, n, n); t.wrapS = t.wrapT = T.RepeatWrapping; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t; }; })();
export const PUFF = `uniform sampler2D uNz;varying vec4 vC;varying vec4 vA;void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p);if(r>1.)discard;float c0=cos(vA.x),s0=sin(vA.x);vec2 q=mat2(c0,-s0,s0,c0)*p*.23+vA.yz;float n=texture2D(uNz,q).r,m=texture2D(uNz,q*2.3+.3).g;float h=sqrt(1.-r*r)*1.15-(1.-n)*1.05-(1.-m)*.30-vA.w;float a=smoothstep(.0,.36,h);if(a*vC.a<.004)discard;float e=.03;vec2 g=vec2(texture2D(uNz,q+mat2(c0,-s0,s0,c0)*vec2(e,0.)).r-n,texture2D(uNz,q+mat2(c0,-s0,s0,c0)*vec2(0.,e)).r-n);vec3 N=normalize(vec3(p.x*.75-g.x*4.5,-p.y*.75+g.y*4.5,.55));float d=.5+.5*dot(N,normalize(vec3(-.5,.75,.42)));`;
/** Lit smoke. The placing GLSL also writes `varying vec4 vA` = turn, noise place (2), how far worn away. */
export const SMOKE = PUFF + "vec3 c=vC.rgb*mix(vec3(.52,.56,.68),vec3(1.12,1.08,1.02),smoothstep(.15,.95,d))*(.82+.18*smoothstep(0.,.6,h));gl_FragColor=vec4(c,a*vC.a);}";
export const pt = (x) => (x instanceof T.Vector3 ? x : V(...x)); void Q;
/** Big soft sprites as real quads (points have a size limit). Same GLSL as dust: place(vec4 s,float t) → xyz + size, tint(vec4 s,float t); write vA too. frag uses SMOKE, FIRE or its own (it reads `pc`, 0…1). */
export function puffs(S, n, { glsl, frag = SMOKE, uniforms = {}, order = 5, add = false, stretch = "" }) {
  const g = new T.InstancedBufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < n * 4; i++) s[i] = S.rng(); g.setAttribute("seed", new T.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
  const m = S.add(g, S.shader({ depthWrite: false, blending: add ? T.AdditiveBlending : T.NormalBlending, uniforms: { uNz: { value: NOISETEX() }, uK: { value: 1 }, uC1: { value: S.pal[1] }, uC2: { value: S.pal[2] }, uC3: { value: S.pal[3] }, ...uniforms }, vertexShader: `attribute vec4 seed;uniform float uTime,uK;uniform vec3 uC1,uC2,uC3;varying vec4 vC,vA;varying vec2 pc;${NOISE}${glsl}\nvoid main(){vA=vec4(0.);vec4 a=place(seed,uTime);vC=tint(seed,uTime);if(vC.a<=.002||a.w<=0.){gl_Position=vec4(9.);return;}vec4 m=modelViewMatrix*vec4(a.xyz,1.);vec2 o=position.xy*a.w;${stretch}m.xy+=o;pc=vec2(position.x*.5+.5,.5-position.y*.5);gl_Position=projectionMatrix*m;}`, fragmentShader: "varying vec2 pc;\n#define gl_PointCoord pc\n" + frag }), order); m.u = m.material.uniforms; if (add) Object.assign(m.material, { blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }); return m;
}
/** Fire: vC.rgb is the flame's own colour, vA.w how burnt out it is. */
export const FIRE = `uniform sampler2D uNz;varying vec4 vC;varying vec4 vA;void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p);if(r>1.)discard;float c0=cos(vA.x),s0=sin(vA.x);vec2 q=mat2(c0,-s0,s0,c0)*p*.30+vA.yz;float w=texture2D(uNz,q*.7+.2).r;q+=(w-.5)*.16;float n=texture2D(uNz,q).b,m=texture2D(uNz,q*2.1).g;float h=(1.-r*r)*1.25-(1.-n)*.95-(1.-m)*.35-vA.w*.9+.12;float a=smoothstep(0.,.5,h);float hot=smoothstep(.25,.95,h);vec3 c=vC.rgb*(.25+1.1*a)+mix(vC.rgb,vec3(1.,.72,.26),.7)*hot*hot*.75;gl_FragColor=vec4(c*a*vC.a,a*vC.a*.72);}`;
/** Locks of hair, fur or fins: `list` = [[a×4, b×4, width, shade], …]; `crv` = GLSL "vec3 crv(vec4 a,vec4 b,float k)" → where the lock is at k (0 root … 1 tip). Colour runs from cA to cB. */
export function hair(S, list, crv, { cA, cB, order = 9, u = {}, head = "", mat = {}, flat = .55, seg: sg = 14 } = {}) {
  const M = 7, n = list.length, vN = (sg + 1) * (M + 1), P = new Float32Array(n * vN * 3), A = new Float32Array(n * vN * 4), B = new Float32Array(n * vN * 4), W2 = new Float32Array(n * vN * 2), I = new Uint32Array(n * sg * M * 6); let v = 0, q = 0;
  list.forEach(([a, b, w, sh = 0]) => { for (let i = 0; i <= sg; i++) for (let j = 0; j <= M; j++) { if (i < sg && j < M) { const c = v + M + 1; I.set([v, v + 1, c, c, v + 1, c + 1], q); q += 6; } P.set([i / sg, j / M * Math.PI * 2, 0], v * 3); A.set(a, v * 4); B.set(b, v * 4); W2.set([w, sh], v * 2); v++; } });
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(P, 3)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(P.length).fill(.57), 3)); g.setAttribute("la", new T.BufferAttribute(A, 4)); g.setAttribute("lb", new T.BufferAttribute(B, 4)); g.setAttribute("lw", new T.BufferAttribute(W2, 2)); g.setIndex(new T.BufferAttribute(I, 1));
  const f = `float k=position.x,an=position.y;vec3 c0=crv(la,lb,k),c1=crv(la,lb,k+.03);vec3 tg=normalize(c1-c0+vec3(0.,1e-5,0.));vec3 sx=normalize(cross(tg,abs(tg.y)>.93?vec3(1,0,0):vec3(0,1,0))),sy=cross(sx,tg);`;
  return phys(S, g, { color: "#fff", roughness: .5, sheen: .4, side: T.DoubleSide, ...mat }, { order, u: { cA: { value: new T.Color(cA) }, cB: { value: new T.Color(cB) }, ...u }, vp: `attribute vec4 la,lb;attribute vec2 lw;varying vec2 vK;\n${head}\n${crv}`, vn: `{${f}objectNormal=normalize(sx*cos(an)*${flat.toFixed(2)}+sy*sin(an));}`, vm: `{${f}float w=lw.x*pow(max(0.,1.-k),.65)*(.55+.45*smoothstep(0.,.25,k));transformed=c0+sx*cos(an)*w+sy*sin(an)*w*${flat.toFixed(2)};vK=vec2(k,lw.y);}`, fp: "varying vec2 vK;uniform vec3 cA,cB;", fc: "diffuseColor.rgb=mix(cA,cB,smoothstep(.15,1.,vK.x))*(.72+.45*vK.y);", fe: "totalEmissiveRadiance+=diffuseColor.rgb*.16;" });
}
