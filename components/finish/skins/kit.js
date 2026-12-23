// Draws the foils and materials (./<id>.js) for engine.js: one hidden WebGL2 canvas for all of them, one small program for
// each, made the first time a card wears it (compiled beside the page where the browser can, the cover showing till then).
// A skin is `export default { frag, still?, rate?, raw? }` (or `{ flakes }`, glitter drawn by flakes.js):
//   frag  its `vec3 skin(vec2 uv, vec2 px)`: linear light out (0–1, brighter is rolled off), uv 0–1 from the top left, px in page pixels
//   still true when it doesn't use the clock (uT): once the pointer and the lean have settled it isn't drawn again
//   raw   true when its colours are written as they show (sRGB): nothing is done to them
//   rate  how many milliseconds between frames while nobody points at it (33 by default; slow drifts take 66–100)
// zoom-safe: the pointer arrives as a fraction of the card (0–1); sizes are the canvas's own.
const HEAD = `#version 300 es
precision highp float; precision highp int;
in vec2 vUv; out vec4 outColor;
uniform vec2 uRes;      // the card, page pixels
uniform float uPx;      // device pixels in a page pixel
uniform vec2 uTilt;     // how it leans, about -.6 to .6 each way (0 at rest); eased by the host
uniform vec3 uPtr;      // the pointer: where (0-1), and how present (0-1, eased)
uniform float uT, uSeed, uAmt; // seconds; a number of the card's own (0-1000); how steep the lean is (0-1)
uniform sampler2D uTex;
const float PI = 3.14159265, TAU = 6.2831853;
const vec3 L1 = vec3(-.3638, -.4851, .7954), L2 = vec3(.6418, .3209, .6965); // the key light (up left) and the fill
float sat(float x){ return clamp(x, 0., 1.); }
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
vec3 lin(vec3 c){ return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); } // a colour as written (sRGB) -> light
mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float hash(vec2 p){ ivec2 i = ivec2(floor(p)); return float(pcg(uint(i.x) + pcg(uint(i.y) + 7919u))) / 4294967295.; }
vec2 hash2(vec2 p){ ivec2 i = ivec2(floor(p)); uint a = pcg(uint(i.x) + pcg(uint(i.y) + 104729u)); return vec2(a, pcg(a)) / 4294967295.; }
vec3 hash3(vec2 p){ ivec2 i = ivec2(floor(p)); uint a = pcg(uint(i.x) + pcg(uint(i.y) + 15485863u)), b = pcg(a); return vec3(a, b, pcg(b)) / 4294967295.; }
// gradient noise, about -1..1, with no blocks in it (x: value, yz: slope)
vec3 gnoise(vec2 p){ vec2 i = floor(p), f = fract(p), u = f*f*f*(f*(f*6.-15.)+10.), du = 30.*f*f*(f*(f-2.)+1.);
  float aa = hash(i) * TAU, ba = hash(i + vec2(1,0)) * TAU, ca = hash(i + vec2(0,1)) * TAU, da = hash(i + vec2(1,1)) * TAU;
  vec2 ga = vec2(cos(aa), sin(aa)), gb = vec2(cos(ba), sin(ba)), gc = vec2(cos(ca), sin(ca)), gd = vec2(cos(da), sin(da));
  float va = dot(ga, f), vb = dot(gb, f - vec2(1,0)), vc = dot(gc, f - vec2(0,1)), vd = dot(gd, f - vec2(1,1));
  return 1.4 * vec3(va + u.x*(vb-va) + u.y*(vc-va) + u.x*u.y*(va-vb-vc+vd),
    ga + u.x*(gb-ga) + u.y*(gc-ga) + u.x*u.y*(ga-gb-gc+gd) + du * (u.yx*(va-vb-vc+vd) + vec2(vb,vc) - va)); }
float fbm(vec2 p, int n){ float s = 0., a = .5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < n; i++) { s += a * gnoise(p).x; p = m * p + 11.3; a *= .5; } return s; }
// cells: distance to the nearest edge, to the point, and the cell's own id
vec4 cells(vec2 p, float jitter){ vec2 n = floor(p), f = fract(p), mg = vec2(0.), mr = vec2(0.); float md = 8.;
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){ vec2 g = vec2(i,j), r = g + .5 + (hash2(n+g)-.5)*jitter - f; float d = dot(r,r); if (d<md){ md=d; mr=r; mg=g; } }
  float e = 8.; for (int j=-2;j<=2;j++) for (int i=-2;i<=2;i++){ vec2 g = mg + vec2(i,j), r = g + .5 + (hash2(n+g)-.5)*jitter - f; if (dot(mr-r,mr-r)>1e-5) e = min(e, dot(.5*(mr+r), normalize(r-mr))); }
  return vec4(e, sqrt(md), n + mg); }
// the light a thin clear film sends back: 'd' its thickness in nanometres (150-900 is where the colours are), 'c' the cosine of the view
vec3 thinFilm(float d, float c){ float ct = sqrt(1. - (1. - c*c) / (1.38*1.38)); vec3 ph = TAU * 1.38 * d * ct * 2. / vec3(612., 549., 464.); return .5 - .5 * cos(ph) * exp(-vec3(1.,1.1,1.3) * d * d * 5e-7); }
// the colour a fine ruled foil throws at 'x' (0-1 is one full spectrum, red outermost), as light: real spectrum shape, no neon
vec3 spectrum(float x){ x = fract(x); vec3 d = (vec3(x) - vec3(.80, .50, .22)) / vec3(.20, .19, .17); vec3 c = exp(-d*d); c.r += .22 * exp(-pow((x-.06)/.08, 2.)); return c; }
// an even colour wheel (OKLCH): hue 'x' (0-1 all the way round, no seam; 0 pink, .12 orange, .3 yellow, .4 green, .55 cyan, .72 blue, .85 violet), lightness 'l' (0-1), strength 'c' (0-.3; .05-.1 is pearl, .14 a good foil)
vec3 hue(float x, float l, float c){ float h = x * TAU; float a = c * cos(h), b = c * sin(h); float A = l + .3963378*a + .2158038*b, B = l - .1055613*a - .0638542*b, D = l - .0894842*a - 1.2914855*b; A*=A*A; B*=B*B; D*=D*D;
  return max(vec3(4.0767417*A - 3.3077116*B + .2309699*D, -1.2684380*A + 2.6097574*B - .3413194*D, -.0041961*A - .7034186*B + 1.7076147*D), 0.); }
// what the room looks like in it, along 'R' (z towards you): two soft windows over a grey room
float room(vec3 R, float rough){ float k = mix(90., 5., rough); return .16 - .10 * R.y + 1.5 * exp((dot(R, L1) - 1.) * k) + .5 * exp((dot(R, L2) - 1.) * k * .6); }
float lobe(vec3 R, float k){ return exp((dot(R, L1) - 1.) * k) + .5 * exp((dot(R, L2) - 1.) * k * .7); }
vec3 leanN(){ float a = uTilt.x * .5, b = uTilt.y * .5; return normalize(vec3(sin(a), sin(b), cos(a) * cos(b))); } // the card's own normal
vec3 eye(vec2 uv){ return normalize(vec3(-(uv - .5) * uRes, 1300.)); }                                        // to the viewer
`;
const TAIL = `
void main(){ vec2 px = vUv * uRes; vec3 c = max(skin(vUv, px), 0.);
  c = mix(c, .8 + (1. - exp(-(c - .8) / .2)) * .2, step(.8, c));                     // bright light rolls off, never clips
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
  c += (hash(gl_FragCoord.xy) + hash(gl_FragCoord.xy + 91.7) - 1.) / 255.;             // no banding in the slow gradients
  outColor = vec4(c, 1.); }`;
const RAW = `
void main(){ outColor = vec4(skin(vUv, vUv * uRes), 1.); }`;
const VERT = `#version 300 es
out vec2 vUv; void main(){ vec2 a = vec2(gl_VertexID & 1, gl_VertexID >> 1); vUv = vec2(a.x, 1. - a.y); gl_Position = vec4(a * 2. - 1., 0., 1.); }`;
let KIT;
export function skinGL() {
  if (KIT !== undefined) return KIT;
  const cv = document.createElement("canvas"); cv.width = 16; cv.height = 16;
  const gl = cv.getContext("webgl2", { alpha: false, antialias: false, depth: false });
  if (!gl) return (KIT = null);
  let progs = new Map(), side = gl.getExtension("KHR_parallel_shader_compile");
  const shader = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  cv.addEventListener("webglcontextlost", (e) => e.preventDefault());
  cv.addEventListener("webglcontextrestored", () => { progs = new Map(); side = gl.getExtension("KHR_parallel_shader_compile"); });
  // The skin's program once it's ready; null while it compiles. One that won't compile throws: its card keeps the cover.
  const get = (skin) => {
    let p = progs.get(skin);
    if (!p) { const pr = gl.createProgram(), fs = shader(gl.FRAGMENT_SHADER, HEAD + skin.frag + (skin.raw ? RAW : TAIL)); gl.attachShader(pr, shader(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, fs); gl.linkProgram(pr); progs.set(skin, (p = { pr, fs, U: null })); if (side) return null; }
    if (p.U) return p;
    if (gl.isContextLost() || (side && !gl.getProgramParameter(p.pr, side.COMPLETION_STATUS_KHR))) return null;
    if (!gl.getProgramParameter(p.pr, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(p.fs) || gl.getProgramInfoLog(p.pr) || "A card's skin didn't compile");
    p.U = {}; for (const n of ["uRes", "uPx", "uTilt", "uPtr", "uT", "uSeed", "uAmt"]) p.U[n] = gl.getUniformLocation(p.pr, n);
    return p;
  };
  return (KIT = {
    /** One frame of a skin onto a 2D canvas of W×H device pixels, showing a card w×h page pixels. False: not ready yet. */
    draw(ctx, w, h, W, H, skin, s) {
      const p = get(skin); if (!p) return false;
      if (W > cv.width || H > cv.height) { cv.width = Math.max(W, cv.width); cv.height = Math.max(H, cv.height); }
      const { pr, U } = p; gl.useProgram(pr); gl.viewport(0, 0, W, H);
      gl.uniform2f(U.uRes, w, h); gl.uniform1f(U.uPx, W / w); gl.uniform2f(U.uTilt, s.tilt.x, s.tilt.y); gl.uniform3f(U.uPtr, s.ptr.x, s.ptr.y, s.near);
      gl.uniform1f(U.uT, s.time); gl.uniform1f(U.uSeed, s.seed % 1000); gl.uniform1f(U.uAmt, Math.max(0, Math.min(1, Math.hypot(s.tilt.x, s.tilt.y * 1.2) * 1.05 - .1)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(cv, 0, cv.height - H, W, H, 0, 0, W, H); return true;
    },
  });
}
