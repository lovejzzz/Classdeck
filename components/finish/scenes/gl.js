// The scenes (lib/finishes.ts `scene`): a card as a window on something alive. One WebGL2 canvas is shared by every card; each scene's
// program is compiled the first time a card wears it. Each scene is GLSL: vec3 skin(vec2 uv, vec2 px).
export const HEAD = `#version 300 es
precision highp float;
in vec2 vUv; out vec4 outC;
uniform vec2 uRes, uTilt; uniform vec3 uPtr; uniform vec3 uTrail[8]; uniform float uTime, uAmt, uSeed, uPx;
const float PI = 3.14159265, TAU = 6.2831853;
float h11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec2 h22(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
float vn3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); vec2 e = vec2(0, 1); return mix(mix(mix(h31(i), h31(i + e.yxx), f.x), mix(h31(i + e.xyx), h31(i + e.yyx), f.x), f.y), mix(mix(h31(i + e.xxy), h31(i + e.yxy), f.x), mix(h31(i + e.xyy), h31(i + e.yyy), f.x), f.y), f.z); }
float fbm(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 7.3; a *= .5; } return v; }
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
// —— The printer's craft, shared by the set: one lamp over the card, metal foil, holographic foil, pressed relief, spot varnish. ——
vec3 lamp(vec2 uv){ return normalize(vec3(vec2(.42, .30) - uv + uTilt * vec2(1.5, 1.7) + .10 * vec2(sin(uTime * .31), cos(uTime * .23)), .75)); } // toward the lamp; it wanders a little by itself
vec3 pressed(float hx, float hy){ return normalize(vec3(-hx, -hy, 1.)); }                       // normal from a height's slope (height per px)
float gloss(vec2 uv, vec3 n, float k){ return pow(max(dot(normalize(lamp(uv) + vec3((.5 - uv) * .5, 1.)), n), 0.), k); } // highlight of a varnished or metal surface
vec3 metal(vec2 uv, vec3 n, vec3 tint){ vec3 r = reflect(vec3((uv - .5) * -.35, -1.), n); vec2 q = r.xy + uTilt * 1.1 + vec2(.06 * sin(uTime * .27), 0.); float b = .16 + .30 * smoothstep(-.7, .5, -q.y) + .95 * exp(-((q.x * .8 + q.y + .12) * 3.6) * ((q.x * .8 + q.y + .12) * 3.6)) + .45 * exp(-((q.x * .7 + q.y - .55) * 6.) * ((q.x * .7 + q.y - .55) * 6.)); return tint * b + vec3(1., .97, .9) * pow(clamp(b, 0., 1.6) / 1.6, 5.) * .8; } // stamped metal foil: dark, then a band of light that slides
vec3 holo(vec2 uv, vec3 n, float phase){ float t = dot(uv, vec2(.55, .9)) * 1.3 + dot(n.xy, vec2(1.6, 1.1)) + uTilt.x * 1.5 + uTilt.y * 1.1 + phase + uTime * .012; vec3 c = .5 + .5 * cos(TAU * (t + vec3(0., .33, .67))); return pow(max(c, 0.), vec3(1.35)); } // diffraction colour, to be masked and mixed, never laid over everything
float rbox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; } // rounded box in px
float aa(float d){ return smoothstep(.75, -.75, d * uPx); }                                      // sharp edge of a distance in px
`;
const TAIL = `\nvoid main(){ outC = vec4(clamp(skin(vUv, vUv * uRes), 0., 1.), 1.); }`;
let GL;
// —— What a card remembers of the hand, one memory for each canvas (a scene is shared by every card that wears it) ——
// A scene never sees the pointer live. It gets two things, and stays a function of what it is given:
//   s.slow {x, y, e}: the card's lean, followed slowly (as heavy water would), and how stirred it is, 0–1: up in about a second, down in several.
//   s.rest {x, y, at, left, n}: the hand came to rest at (x, y) (fractions of the card) at time `at` and moved off or left at `left` (null while it stays).
// Which rests count is the module's to say: rest: { after: seconds still, lasts: from `at` until another may begin, back: the same from `left`, chance: 0–1 after the first, area: [x0, y0, x1, y1], min: px wide, loose: px a still hand may tremble, hold: (mem, t) → not now }.
//   With many: n, up to n go on at once, and s.rests has them all, oldest first (each the same object from frame to frame; the scene writes on it  set: worked out, the next may begin, and  over: when it no longer counts among the n); a hand that stays on brings the next after `again` seconds.
// A module that is touched (only the cat) says  mind: { make(seed) → mem, step(mem, i) }: a mind of its own for each card, handed to draw as s.mem.
//   i = { t, dt, p, vx, vy, w, h, tilt, clock }: p {x, y} the bare pointer as fractions of the card (null: away, or a button is down), vx, vy in card px a second, clock 0–24 the hour of the day.
// What the hand has brought about, for whoever wants to know (LiveFinish tells its host): did(s) → a word or null while it lasts, or  did  in what draw returns.
// How soon it will come about, if the hand goes on as it does: due(s, y) → seconds, y: since the hand came to rest (below 0: until that counts), null: it doesn't rest where that counts; or  part(s) → 0–1, for what a hand does rather than waits for; or  due  in what draw returns (s.wait: seconds until the rest counts, or null).
//   dt is at most .05 (longer times come as several steps); after a gap of more than 2 s it is called once with gap: seconds, to be settled at a stroke.
const MINDS = new Map();
function think(ctx, mod, s, w, h) {
  if (s.mem) return s.mem; if (!s.time || s.still) { const z = mod.mind.make(s.seed || 7); mod.mind.step(z, { t: s.time, dt: 0, p: null, vx: 0, vy: 0, w, h, tilt: s.tilt, clock: s.clock ?? 20.5, still: true }); return z; }
  const key = s.card ?? ctx; let k = MINDS.get(key); if (!k) { if (MINDS.size > 40) MINDS.delete(MINDS.keys().next().value); MINDS.set(key, k = { mem: mod.mind.make(s.seed || 7), t: s.time - .016, p: null, by: null, vx: 0, vy: 0 }); }
  const p = s.spot || s.raw || null; if (!p && k.by && k.by !== ctx && s.time - k.t < .1) return k.mem; // two views of one card: the one under the hand leads
  k.by = p ? ctx : null; let dt = Math.max(0, s.time - k.t); if (!dt) return k.mem; k.t = s.time; const base = { t: s.time, w, h, tilt: s.tilt, clock: s.clock ?? 20.5 };
  if (dt > 2) { mod.mind.step(k.mem, { ...base, dt: 0, gap: dt, p: null, vx: 0, vy: 0 }); k.p = null; return k.mem; }
  const from = p && k.p ? k.p : p, vx = p ? (p.x - from.x) * w / dt : 0, vy = p ? (p.y - from.y) * h / dt : 0, n = Math.ceil(dt / .05); for (let i = 1; i <= n; i++) mod.mind.step(k.mem, { ...base, t: s.time - dt + dt * i / n, dt: dt / n, vx, vy, p: p && { x: from.x + (p.x - from.x) * i / n, y: from.y + (p.y - from.y) * i / n } });
  k.p = p && { x: p.x, y: p.y }; return k.mem;
}
const MEM = new WeakMap(), STILL = 4;
/** Seconds until a hand that keeps still counts as resting; null where it doesn't. */
const until = (m, c, t, w, at) => { const a = c.area || [.06, .05, .94, .68]; return m.p && at && w >= (c.min || 150) && at.x > a[0] && at.x < a[2] && at.y > a[1] && at.y < a[3] ? Math.max(0, Math.max(m.since + c.after, m.no, m.ev && c.back && m.ev.left !== null ? m.ev.left + c.back : 0) - t) : null; };
function feel(ctx, mod, s, w, h) {
  const lean = Math.min(1, Math.hypot(s.tilt.x, s.tilt.y) / .55); if (!s.time || s.still) return { slow: s.slow || { x: s.tilt.x, y: s.tilt.y, e: lean }, rest: s.rest || null };
  let m = MEM.get(ctx); if (!m || m.mod !== mod) MEM.set(ctx, m = { mod, t: s.time, x: 0, y: 0, e: 0, p: null, since: 0, ev: null, n: 0, no: 0, z: (s.seed || 7) * 7919 % 2147483647 || 1 });
  const t = s.time, dt = Math.max(0, Math.min(.25, t - m.t)), k = 1 - Math.exp(-dt / .7); m.t = t; m.x += (s.tilt.x - m.x) * k; m.y += (s.tilt.y - m.y) * k; m.e += (lean - m.e) * (1 - Math.exp(-dt / (lean > m.e ? .6 : 2.4)));
  const c = mod.rest, q = s.raw; if (c) {
    const a = c.area || [.06, .05, .94, .68], inside = (p) => p.x > a[0] && p.x < a[2] && p.y > a[1] && p.y < a[3];
    if (!q) m.p = null; else if (!m.p || Math.hypot((q.x - m.p.x) * w, (q.y - m.p.y) * h) > (c.loose || STILL)) { m.p = { x: q.x, y: q.y }; m.since = t; m.no = 0; if (m.ev && m.ev.left === null && !(c.stay && inside(q))) m.ev.left = t; } // (stay: once begun, a hand may move about the picture; it ends when the hand leaves it.)
    if (!q && m.ev && m.ev.left === null) m.ev.left = t;
    const at = s.spot || q;
    if (c.many) {
      const evs = m.evs = (m.evs || []).filter((r) => t >= r.at && t < r.at + c.lasts), last = evs[evs.length - 1]; if (last && last.left === null && (!m.p || m.since > last.at)) last.left = t;
      if (m.p && t - m.since >= c.after && t >= m.no && w >= (c.min || 150) && at.x > a[0] && at.x < a[2] && at.y > a[1] && at.y < a[3] && (!last || last.set) && evs.filter((r) => !(r.over <= t)).length < c.many) { evs.push({ x: at.x, y: at.y, at: t, left: null, n: m.n++ }); m.no = t + c.again; }
      const now = evs[evs.length - 1] || null; return { slow: { x: m.x, y: m.y, e: m.e }, rest: now, rests: evs, wait: now && now.left === null ? null : until(m, c, t, w, at) };
    }
    if (m.ev && m.ev.left === null && at) { m.ev.px = at.x; m.ev.py = at.y; }
    if (m.was && t >= m.was.left + c.back) m.was = null; if ((s.sure || c.stay) && c.pair && m.ev && m.ev.left !== null && !m.was) { m.was = m.ev; m.ev = null; } // (Two that take turns: the next may come while the last is still on its way home.)
    const busy = m.ev && ((c.lasts && t < m.ev.at + c.lasts) || (c.back && (m.ev.left === null || t < m.ev.left + c.back))); if (!busy) m.ev = null;
    if (!busy && !(c.hold && c.hold(MINDS.get(s.card ?? ctx)?.mem ?? {}, t)) && m.p && t - m.since >= c.after && t >= m.no && w >= (c.min || 150) && (!c.cursor || s.cursor) && at.x > a[0] && at.x < a[2] && at.y > a[1] && at.y < a[3]) {
      m.z = m.z * 16807 % 2147483647; if (!m.n || c.chance === undefined || s.sure || m.z / 2147483647 < c.chance) m.ev = { x: at.x, y: at.y, px: at.x, py: at.y, at: t, left: null, n: m.n++ }; else m.no = t + 2.5; }
  }
  return { slow: { x: m.x, y: m.y, e: m.e }, rest: m.ev && { ...m.ev }, was: m.was && { ...m.was }, wait: c && !(m.ev && m.ev.left === null) && (!c.cursor || s.cursor) && !(c.hold && c.hold(MINDS.get(s.card ?? ctx)?.mem ?? {}, t)) ? until(m, c, t, w, s.spot || q) : null };
}

let tries = 0;
export function sceneGL() {
  if (GL !== undefined) return GL;
  const LOST = { draw: () => false }; if (++tries > 6) return (GL = null);
  try {
    const cv = document.createElement("canvas"); cv.width = 680; cv.height = 960;
    cv.addEventListener("webglcontextlost", () => { GL = LOST; setTimeout(() => { if (GL === LOST) GL = undefined; }, 1500); }); // (Begun again on a new canvas; the cards keep their last picture meanwhile.)
    const gl = cv.getContext("webgl2", { premultipliedAlpha: false, preserveDrawingBuffer: true, antialias: false }); if (!gl) return (GL = null);
    const vs = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(vs, "#version 300 es\nin vec2 a; out vec2 vUv; void main(){ vUv = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }"); gl.compileShader(vs);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const made = new Map();
    const program = (id, src) => {
      if (made.has(id)) return made.get(id);
      const f = gl.createShader(gl.FRAGMENT_SHADER), p = gl.createProgram(); gl.shaderSource(f, HEAD + src + TAIL); gl.compileShader(f);
      gl.attachShader(p, vs); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p); let o = null;
      if (gl.getProgramParameter(p, gl.LINK_STATUS)) { o = { p, u: {} }; for (const n of ["uRes", "uTilt", "uPtr", "uTrail", "uTime", "uAmt", "uSeed", "uPx"]) o.u[n] = gl.getUniformLocation(p, n); }
      else console.error("card scene " + id + ": " + gl.getShaderInfoLog(f));
      made.set(id, o); return o;
    };
    // —— Built scenes: real geometry, several passes, pictures painted once. A module gives make(gl, K) → { draw(s) }; draw ends by painting the screen (K.screen()). ——
    const built = new Map(); let size = [0, 0];
    const link = (v, f, name) => { const p = gl.createProgram(); for (const [t, x] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const q = gl.createShader(t); gl.shaderSource(q, x); gl.compileShader(q); if (!gl.getShaderParameter(q, gl.COMPILE_STATUS)) throw Error("card scene " + name + ": " + gl.getShaderInfoLog(q)); gl.attachShader(p, q); } gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error("card scene " + name + ": " + gl.getProgramInfoLog(p)); const u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace("[0]", "")] = { l: gl.getUniformLocation(p, a.name), t: a.type, n: a.size }; } return { p, u }; };
    const VS = "#version 300 es\nin vec2 a; out vec2 vUv; void main(){ vUv = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }";
    const quad = gl.createVertexArray(); gl.bindVertexArray(quad); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindVertexArray(null);
    const K = {
      HEAD,
      /** A whole-picture pass: GLSL with void main() writing outC; HEAD's helpers and uniforms are there. */
      frag: (src, name = "frag") => link(VS, HEAD + src, name),
      /** Your own vertex + fragment shader (complete sources, #version 300 es). */
      prog: (v, f, name = "mesh") => link(v, f, name),
      /** Values by name: numbers, arrays, or a target / texture (bound to the next unit). */
      use(o, vals = {}) { gl.useProgram(o.p); let unit = 0; for (const k in vals) { const q = o.u[k]; if (!q) continue; let v = vals[k]; const L = q.l; if (v && (v.tex || v instanceof WebGLTexture)) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v.tex || v); gl.uniform1i(L, unit++); continue; } if (typeof v === "number") v = [v]; switch (q.t) { case gl.FLOAT: gl.uniform1fv(L, v); break; case gl.FLOAT_VEC2: gl.uniform2fv(L, v); break; case gl.FLOAT_VEC3: gl.uniform3fv(L, v); break; case gl.FLOAT_VEC4: gl.uniform4fv(L, v); break; case gl.FLOAT_MAT4: gl.uniformMatrix4fv(L, false, v); break; case gl.FLOAT_MAT3: gl.uniformMatrix3fv(L, false, v); break; default: gl.uniform1iv(L, v); } } },
      /** HEAD's uniforms, ready to spread into use(). `res` in card px. */
      std: (s) => { const tr = new Float32Array(24); (s.trail || []).slice(-8).forEach((q, i) => tr.set(q, i * 3)); return { uRes: [s.w, s.h], uTilt: [s.tilt.x, s.tilt.y], uPtr: [s.ptr ? s.ptr.x : .5, s.ptr ? s.ptr.y : .5, s.near], uTime: s.time, uAmt: s.amt, uSeed: s.seed, uPx: s.d, uTrail: tr }; },
      full() { gl.bindVertexArray(quad); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null); },
      /** An off-screen picture. {depth, float, samples, mips, data}. bind() draws into it, done() resolves it, .tex reads it. */
      target(w, h, o = {}) {
        w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h)); const fl = o.float && gl.getExtension("EXT_color_buffer_float"), IF = fl ? gl.RGBA16F : gl.RGBA8, tex = gl.createTexture(), fb = gl.createFramebuffer(), kill = [];
        gl.bindTexture(gl.TEXTURE_2D, tex); gl.texStorage2D(gl.TEXTURE_2D, o.mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, IF, w, h); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, o.mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, o.repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0); let ms = null; const n = o.samples ? Math.min(o.samples, gl.getParameter(gl.MAX_SAMPLES)) : 0;
        const rb = (F, at) => { const r = gl.createRenderbuffer(); kill.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); if (n) gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, F, w, h); else gl.renderbufferStorage(gl.RENDERBUFFER, F, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, r); };
        if (n) { ms = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, ms); rb(IF, gl.COLOR_ATTACHMENT0); } let dt = null;
        if (o.depth === "read" && !n) { dt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dt); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, w, h); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dt, 0); } else if (o.depth) rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT);
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        return { tex, depth: dt, w, h, bind(clear = [0, 0, 0, 0]) { gl.bindFramebuffer(gl.FRAMEBUFFER, ms || fb); gl.viewport(0, 0, w, h); if (clear) { gl.clearColor(...clear); gl.depthMask(true); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); } }, done() { if (ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); } if (o.mips) { gl.bindTexture(gl.TEXTURE_2D, tex); gl.generateMipmap(gl.TEXTURE_2D); } gl.bindFramebuffer(gl.FRAMEBUFFER, null); }, free() { gl.deleteTexture(tex); if (dt) gl.deleteTexture(dt); gl.deleteFramebuffer(fb); if (ms) gl.deleteFramebuffer(ms); kill.forEach((r) => gl.deleteRenderbuffer(r)); } };
      },
      /** Paint once and keep: K.paint(frag, 720, 1008, {uniforms}, {mips:true}) → target. */
      paint(o, w, h, vals = {}, opt = {}) { const t = K.target(w, h, opt); t.bind(); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); K.use(o, { uRes: [w, h], uPx: 1, ...vals }); K.full(); t.done(); return t; },
      /** Geometry: {name: [size, Float32Array]}, index → draw(program, count of copies). */
      mesh(attrs, index) { const made = new Map(), bufs = Object.entries(attrs).map(([k, [n, data, div]]) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return { k, n, b, div, len: data.length / n }; }); let ib = null; const big = index && index.length && bufs[0].len > 65535; if (index) { ib = gl.createBuffer(); gl.bindVertexArray(null); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, big ? new Uint32Array(index) : new Uint16Array(index), gl.STATIC_DRAW); }
        return { draw(o, copies = 0, mode = gl.TRIANGLES) { let v = made.get(o); if (!v) { v = gl.createVertexArray(); gl.bindVertexArray(v); for (const { k, n, b, div } of bufs) { const l = gl.getAttribLocation(o.p, k); if (l < 0) continue; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 0, 0); if (div) gl.vertexAttribDivisor(l, div); } if (ib) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); made.set(o, v); } gl.bindVertexArray(v); const T = big ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; if (ib) copies ? gl.drawElementsInstanced(mode, index.length, T, 0, copies) : gl.drawElements(mode, index.length, T, 0); else copies ? gl.drawArraysInstanced(mode, 0, bufs[0].len, copies) : gl.drawArrays(mode, 0, bufs[0].len); gl.bindVertexArray(null); } }; },
      /** The card itself: call before the last pass. (Its picture is upright: vUv (0,0) is the card's top left.) */
      screen() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, size[0], size[1]); },
      /** Column-major matrices. The window: a camera whose frustum always passes through the card's edges at z = 0 (as if the card were a real opening): things behind it (z < 0) slide with the lean, things in front (z > 0) come out over the frame. x −w/2…w/2, y up. */
      window(s, W = 5, H = 7, D = 14, sway = 5) { const ex = s.tilt.x * sway, ey = -s.tilt.y * sway, n = .5, f = 200, l = (-W / 2 - ex) * n / D, r = (W / 2 - ex) * n / D, b = (-H / 2 - ey) * n / D, t = (H / 2 - ey) * n / D; const P = [2 * n / (r - l), 0, 0, 0, 0, 2 * n / (t - b), 0, 0, (r + l) / (r - l), (t + b) / (t - b), -(f + n) / (f - n), -1, 0, 0, -2 * f * n / (f - n), 0], V = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -ex, -ey, -D, 1]; return { eye: [ex, ey, D], view: V, proj: P, vp: K.mul(P, V) }; },
      mul(a, b) { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; },
    };
    const drawBuilt = (ctx, w, h, d, id, mod, s) => {
      const W = Math.round(w * d), H = Math.round(h * d); if (W > cv.width || H > cv.height) { cv.width = Math.max(W, cv.width); cv.height = Math.max(H, cv.height); } size = [W, H];
      let o = built.get(id); if (o === undefined) { try { o = mod.make(gl, K); } catch (e) { console.error(String(e?.message || e)); o = null; } built.set(id, o); } if (!o) return false;
      gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true);
      const S = { ...s, ...feel(ctx, mod, s, w, h), ...(mod.mind ? { mem: think(ctx, mod, s, w, h), clock: s.clock ?? 20.5 } : null), w, h, d, W, H }, told = o.draw(S), did = told?.did ?? (s.time && mod.did?.(S)) ?? null, live = S.rest && S.rest.left == null, due = did || !s.time ? null : told?.due ?? mod.due?.(S, live ? s.time - S.rest.at : S.wait == null ? null : -S.wait) ?? null, part = did || !s.time ? null : mod.part?.(S) ?? null, said = did || told?.cover || due !== null || part !== null ? { ...told, did, due, part } : null;
      gl.bindVertexArray(null); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(true); gl.colorMask(true, true, true, true); gl.activeTexture(gl.TEXTURE0); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cv, 0, cv.height - H, W, H, 0, 0, W, H); return said || true;
    };
    GL = { gl, cv, program, K,
      draw(ctx, w, h, d, id, src, s) {
        if (typeof src !== "string") return drawBuilt(ctx, w, h, d, id, src, s);
        const o = program(id, src); if (!o) return false; const W = Math.round(w * d), H = Math.round(h * d), u = o.u;
        if (W > cv.width || H > cv.height) { cv.width = Math.max(W, cv.width); cv.height = Math.max(H, cv.height); }
        gl.useProgram(o.p); gl.viewport(0, 0, W, H); gl.uniform2f(u.uRes, w, h); gl.uniform2f(u.uTilt, s.tilt.x, s.tilt.y); gl.uniform3f(u.uPtr, s.ptr ? s.ptr.x : .5, s.ptr ? s.ptr.y : .5, s.near); gl.uniform1f(u.uTime, s.time); gl.uniform1f(u.uAmt, s.amt); gl.uniform1f(u.uSeed, s.seed); gl.uniform1f(u.uPx, d);
        const tr = new Float32Array(24); (s.trail || []).slice(-8).forEach((q, i) => tr.set(q, i * 3)); gl.uniform3fv(u.uTrail, tr);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cv, 0, cv.height - H, W, H, 0, 0, W, H); return true;
      } };
  } catch { GL = null; }
  return GL;
}
