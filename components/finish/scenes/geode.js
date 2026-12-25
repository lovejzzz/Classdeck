// Amethyst geode: a stone split open. Every crystal is a true six-sided solid (twelve planes, always at the same angles, no two crystals alike), and the fragment shader follows the eye's ray through it.
const D = 9, SWAY = 1.3, TAU = Math.PI * 2, LP = 13; // eye distance and travel; the drop falls every LP seconds
const RA = [1.13, 1.33], CEN = -1.1, SW = 1.22, DEEP = 1.75; // opening; the cave behind it is wider than its mouth
const opening = (t) => ((t = Math.atan2(Math.sin(t), Math.cos(t))), 1 + .055 * Math.sin(2 * t + 1.2) + .020 * Math.sin(3 * t + 2.9) + .022 * Math.sin(5 * t + 2) + .014 * Math.sin(8 * t + .7) + .17 * Math.exp(-((t - .76) ** 2) * 26) + .10 * Math.exp(-((t + 2.44) ** 2) * 30)) / Math.hypot(Math.cos(t) / RA[0], Math.sin(t) / RA[1]);
const GOLD = [.20, -.34, -2.28], TIP = [.29, .70, -1.92], HIT = [.29, -.10, -1.92]; // the one golden crystal; where water gathers, and where it lands
const WAKE = { rise: "6.5", fall: "1.25", far: "1.7", speed: "1.7", last: 2.8 }, DARK = 3.1; // the light a resting hand wakes: how it swells and dies in one place, how far and how fast it goes through rock; and when all is dark again
const COM = `
precision highp float; precision highp int; precision highp sampler2D; precision highp sampler2DShadow;
float hh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(hh(i), hh(i + vec2(1, 0)), f.x), mix(hh(i + vec2(0, 1)), hh(i + vec2(1, 1)), f.x), f.y); }
uniform vec3 eye, lampP; uniform vec2 tilt; uniform float tm, lampI, ring, hang, keyI; uniform mat4 keyM, lampM; uniform sampler2DShadow keyS, lampS; uniform sampler2D dep;
const vec3 KEY = normalize(vec3(-.40, .52, 1.)); const vec3 G = vec3(${GOLD.map((v) => v.toFixed(3))});
float pcf(sampler2DShadow m, vec3 q, float r){ float s = texture(m, q); s += texture(m, q + vec3(r, r * .4, 0)); s += texture(m, q + vec3(-r * .4, r, 0)); s += texture(m, q + vec3(-r, -r * .4, 0)); s += texture(m, q + vec3(r * .4, -r, 0)); return s * .2; }
float pool(vec2 q){ q -= vec2(-.18, .22); return .30 + 1.15 * exp(-dot(q, q) * .42); }
float keyLit(vec3 p){ vec3 q = (keyM * vec4(p, 1.)).xyz * .5 + .5; return pcf(keyS, q - vec3(0, 0, .0030), .0032) * keyI * pool(p.xy); }
float lampLit(vec3 p){ vec4 c = lampM * vec4(p, 1.); if (c.w < .06) return 1.; vec3 q = c.xyz / c.w * .5 + .5; vec2 e = abs(q.xy - .5); if (max(e.x, e.y) > .495) return 1.; return pcf(lampS, vec3(q.xy, q.z - .0012 / c.w), .0042); }
// how closed in a place is, from the picture of the cave's own depths
float open(vec3 p){ vec2 q = p.xy / vec2(4.4, 5.4) + .5; float a = 0.; for (int i = 0; i < 4; i++){ float l = 2.6 + float(i) * 1.15, z = textureLod(dep, q, l).r, w = .10 * exp2(float(i) * .8); a += clamp((z - p.z - w * .25) / w, 0., 1.6); } return exp(-a * .52); }
// light that comes through the thin back of the stone, and wanders behind it as the day does
vec2 glowAt(){ return vec2(-.35 + .10 * sin(tm * .171), .23 + .08 * sin(tm * .131 + .4)); }
vec3 heart(vec3 p){ vec2 q = p.xy - glowAt(); return vec3(.40, .125, .76) * .37 * exp(-dot(q, q) * 4.8) * smoothstep(-1.9, -2.75, p.z) * (1. + .10 * sin(tm * .41)); }
vec3 tone(vec3 c){ c = max(c, 0.); c = c * (1. + c * .10) / (1. + c * .62); return pow(c, vec3(1. / 2.2)); } vec3 bite(vec3 c){ float l = dot(max(c, 0.), vec3(.3, .5, .2)); return c * mix(.45, 1.35, smoothstep(.0, .30, l)); }
#ifdef WAKE
// —— a hand has come to rest: light wakes in the stone. wkS: root of the touched crystal (w: 1 a crystal, 0 the stone); wkH: the touched place in that crystal's own frame, w: how fast light runs down it;
// wkT: seconds since the latest wave set out, its strength, the ember that stays, when the wave is in the rock; wkC: the colour it brings; wkG: 1, and down to 0 once the hand has left
uniform vec4 wkS, wkH, wkT; uniform vec3 wkC; uniform vec4 wkB, wkP; uniform float wkG, wkN; // wkB: where the light stands behind the agate, its strength, its spread; wkN: 1 when the touched crystal is a very small one: then it is the whole tuft around it that answers, and the wall there, at once; wkP: the touched place in the cave, w: where the ember lies in the crystal
float wv(float x){ x = max(x, 0.); float a = 1. - exp(-x * ${WAKE.rise}); return a * a * exp(-x * ${WAKE.fall}) * smoothstep(${WAKE.last}, 1.3, x) * 2.; }
float wt1(float x){ x = max(x, 0.); float a = 1. - exp(-x * 4.); return a * a * exp(-x * 1.25) * smoothstep(${WAKE.last}, 1.3, x) * 2.6; } // under the hand itself it swells more slowly: a stone is heavy
float inRock(vec3 p){ return distance(p, wkS.xyz) * mix(1.6, 1., wkS.w); }
float tuft(vec3 p){ vec3 e = p - wkP.xyz; float d2 = dot(e, e); return wkN * wkT.y * exp(-d2 * 4.5) * wv(wkT.x - sqrt(d2) * .6) * 2.4; }
float reach(float d){ return wkT.y * mix(.55, 1., wkS.w) * exp(-d / ${WAKE.far}) * wv(wkT.x - wkT.w - d / ${WAKE.speed}); }
#endif
`;
const QN = `const vec3 N[12] = vec3[12](${[...Array(12)].map((_, i) => { const a = (i % 6) * TAU / 6, s = i < 6 ? .99955 : .8660; return `vec3(${(Math.cos(a) * s).toFixed(5)}, ${(Math.sin(a) * s).toFixed(5)}, ${i < 6 ? ".03" : ".5"})`; }).join(", ")});
vec3 rot(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); } vec3 inv(vec4 q, vec3 v){ return rot(vec4(-q.xyz, q.w), v); }`;
const CV = `#version 300 es
precision highp float; precision highp sampler2D; in vec3 pos; in vec2 id; uniform mat4 vp; uniform sampler2D data; out vec3 w; flat out vec4 a0, a1, d0, d1, d2, a5; flat out int face;
void main(){ int k = int(id.x + .5); a0 = texelFetch(data, ivec2(0, k), 0); a1 = texelFetch(data, ivec2(1, k), 0); d0 = texelFetch(data, ivec2(2, k), 0); d1 = texelFetch(data, ivec2(3, k), 0); d2 = texelFetch(data, ivec2(4, k), 0); a5 = texelFetch(data, ivec2(5, k), 0); face = int(id.y + .5); w = pos; gl_Position = vp * vec4(pos, 1.); }`;
const CF = (clear, wake) => `#version 300 es
${clear ? "#define CLEAR\n" : ""}${wake ? "#define WAKE\n" : ""}${COM}${QN}
in vec3 w; flat in vec4 a0, a1, d0, d1, d2, a5; flat in int face; out vec4 o; uniform float px; uniform mat4 vp; uniform sampler2D pic;
float n1(float x){ float i = floor(x), f = x - i; f = f * f * (3. - 2. * f); return mix(hh(vec2(i, 3.7)), hh(vec2(i + 1., 3.7)), f); }
// what a ray meets once it has left a crystal: the room through the mouth of the cave, the lamp, the lit roots of the others
vec3 around(vec3 d, vec3 p, float sh){
  float up = max(d.z, .02), k = max(-.2 - p.z, 0.) / up; vec2 q = (p.xy + d.xy * k) / vec2(${(RA[0] * 1.06).toFixed(3)}, ${(RA[1] * 1.06).toFixed(3)}); float v = smoothstep(1.25, .8, length(q)) * smoothstep(0., .12, d.z);
  float a = dot(d, normalize(vec3(-.46 + tilt.x * .5, .56 - tilt.y * .5, .72))), b = dot(d, normalize(vec3(.70 + tilt.x * .5, .10 - tilt.y * .5, .62)));
  vec3 c = v * keyI * (vec3(1., .96, .98) * 11. * smoothstep(.90, .975, a) * (.35 + .65 * smoothstep(.35, .65, ns(d.xy * 7. + 3.))) + vec3(.66, .72, 1.) * 3. * smoothstep(.92, .985, b) + vec3(.16, .15, .21) * (.35 + .55 * d.y));
  float z = exp(min(p.z + .3, 0.) * .55), f = pow(.5 + .5 * sin(dot(d, vec3(7., 5., 3.)) + a0.x * 5. + a5.z * 20.), 5.); c += (1. - v) * vec3(.40, .22, .62) * z * (.04 + 1.5 * f);
  if (d.z < .1){ vec3 h = p + d * min((p.z + 2.75) / max(-d.z, .12), 2.6); c += heart(vec3(h.xy, -2.7)) * smoothstep(.1, -.3, d.z) * (.10 + 2.6 * pow(ns(h.xy * 5.5), 3.)); }
  vec3 g = G + vec3(-.02, .05, -.32) - p; float gl = length(g); c += vec3(1., .43, .13) * 1.5 * pow(max(dot(d, g / gl), 0.), 9.) / (.35 + gl * gl * 1.1);
  vec3 l = lampP - p; float r = length(l); c += vec3(1., .86, .66) * lampI * sh * (13. * pow(max(dot(d, l / r), 0.), 110.) + .5 * pow(max(dot(d, l / r), 0.), 12.)) / (.35 + r * r);
  return c; }
// what a polished face shows of the room: a tall window with a bar across it, a second small one, the lamp; else near darkness
vec3 mirror(vec3 d, vec3 p, float sh){
  float up = max(d.z, .02), k = max(-.2 - p.z, 0.) / up; vec2 q = (p.xy + d.xy * k) / vec2(${(RA[0] * 1.06).toFixed(3)}, ${(RA[1] * 1.06).toFixed(3)}); float v = smoothstep(1.2, .9, length(q)) * smoothstep(0., .12, d.z);
  vec2 e = d.xy / (.35 + max(d.z, 0.)) - vec2(-.40 + tilt.x * .5, .50 - tilt.y * .5), f = d.xy / (.35 + max(d.z, 0.)) - vec2(.62 + tilt.x * .5, .05 - tilt.y * .5); e = mat2(.95, -.3, .3, .95) * e;
  float w1 = smoothstep(.21, .15, abs(e.x)) * smoothstep(.34, .25, abs(e.y)) * mix(.15, 1., smoothstep(.012, .03, abs(e.y - .03))), w2 = smoothstep(.10, .06, abs(f.x)) * smoothstep(.22, .15, abs(f.y));
  vec3 c = v * (vec3(1., .97, .98) * 14. * w1 + vec3(.66, .74, 1.) * 5. * w2 + vec3(.14, .13, .20) * (.4 + .6 * d.y)); vec3 l = lampP - p; float r = length(l), a = max(dot(d, l / r), 0.); return c + vec3(1., .86, .66) * lampI * sh * (22. * pow(a, 260.) + 1.2 * pow(a, 40.)) / (.35 + r * r); }
#ifdef CLEAR
// what stands behind a clear crystal, bent by it: the cave as it has just been drawn
vec3 behind(vec3 p, vec3 d, float lod){ float zb = textureLod(dep, p.xy / vec2(4.4, 5.4) + .5, 3.).r, k = clamp((p.z - zb) / max(-d.z, .15), .05, 2.2); vec4 c = vp * vec4(p + d * k, 1.); vec2 q = clamp(c.xy / c.w * .5 + .5, .02, .98); vec3 x = textureLod(pic, q, lod).rgb; x = pow(x, vec3(2.2)); return x / (1.02 - .62 * x); }
#endif
#ifdef WAKE
// the woken light at a place inside this crystal. In the touched one it starts under the finger, runs both ways along the axis, and an ember stays there; into all others it comes from the rock, by the root
int wK; bool wM, wO; float wA, wD, wL; vec3 wS, wG;
float wE(vec3 h){ if (wM){ float s = length(vec3((h.xy - wkH.xy) * .8, h.z - wkH.z)), e = h.z - wkP.w; return (a0.w > .5 ? 1.7 : 1.) * wkT.y * (1.20 + .9 * wkN) * wt1(wkT.x - s / wkH.w) * exp(-s * .55) + wkT.z * exp(-e * e / (.02 + .07 * a5.x * a5.x)); } 
#ifdef CLEAR
  return wA * wv(wkT.x - wD - max(h.z, 0.) / 2.6) * exp(-max(h.z, 0.) / wL);
#else
  return wA * exp(-max(h.z, 0.) / wL); // so small that it lights all at once
#endif
}
// it goes forward more than aside: a ray that looks toward where the light is finds it bright, and with every span of stone it loses its paler part

#ifdef CLEAR
vec3 wC(vec3 h, vec3 d){ vec3 l = wS - h; float r = length(l) + 1e-3, f = max(dot(d, l / r), 0.); return exp(-wG * (r + .30)) * 1.25 * (.30 + 1.5 * f * f * f) * wE(h); }
#else
float wC(vec3 h, vec3 d){ vec3 l = wS - h; float f = max(dot(d, l) * inversesqrt(dot(l, l) + 1e-6), 0.); return (.30 + 1.5 * f * f * f) * wE(h); }
#endif
#endif
void main(){
#ifdef CLEAR
  const int BN = 3, VN = 2, SN = 4; const float GR = .45, IX = 1.36;
#else
  const int BN = 3, VN = 1, SN = 2; const float GR = 1., IX = 1.544;
#endif
  float dd[12] = float[12](d0.x, d0.y, d0.z, d0.w, d1.x, d1.y, d1.z, d1.w, d2.x, d2.y, d2.z, d2.w); float L = a5.x, R = a5.y, sd = a5.z; bool gold = a0.w > .5;
  vec3 p = inv(a1, w - a0.xyz), V = normalize(eye - w), v = inv(a1, V), n = N[face];
  // the nearest edge on this face, and the face beyond it: edges are worn round, and here and there chipped
  float e1 = 9.; int j1 = 0; for (int i = 0; i < 12; i++){ if (i == face) continue; float c = dot(n, N[i]), e = (dd[i] - dot(N[i], p)) / sqrt(max(1. - c * c, .05)); if (e < e1){ e1 = e; j1 = i; } }
  float pw = px * (eye.z - w.z) / ${D}., fa = clamp(R / pw * .16 - .5, 0., 1.), far = GR < .5 ? 0. : smoothstep(-.9, -1.7, w.z), pj = min(pw * (1. + 1.3 * far), R * mix(1., .09, smoothstep(.009, .025, px))), al = dot(p, cross(n, N[j1])) / R + float(face + j1) * 3.3 + sd * 40.;
  float wear = n1(al * 3.1), chip = smoothstep(.70, .86, n1(al * 1.7 + 9.)) * smoothstep(.2, .7, n1(al * 9.)) * fa, bev = max(R * (.010 + .035 * wear * wear + .075 * chip), pw * 1.9), eg = 1. - smoothstep(bev * (GR < .5 ? .1 : .4), bev, e1);
  // growth: fine level lines across the prism, low terraces on the point
  vec3 m = n; float ln = 0.; if (face < 6){ float s = p.z / R, sl = float(face) * 7. + sd * 50., pt = smoothstep(.25, .75, ns(vec2(s * .8 + sl, dot(p, cross(n, vec3(0, 0, 1))) / R * .7))); s += .05 * ns(vec2(s * 1.5, sl) + p.xy / R * 2.); float w1 = fwidth(s); ln = (n1(s * 7. + sl) - .5) * smoothstep(.12, .05, w1) + .45 * (n1(s * 19. + sl) - .5) * smoothstep(.05, .018, w1) + .2 * (n1(s * 47. + sl) - .5) * smoothstep(.020, .008, w1); m.z += ln * (.03 + .10 * pt) * fa; m += (vec3(ns(vec2(s * .7, sl)), ns(vec2(s * .7, sl + 9.)), .5) - .5) * .05 * fa; } else { vec2 q = (p.xy / R) * 2.2 + sd * 40.; float te = ns(q * 1.4 + 3.); m += vec3(ns(q) - .5, ns(q + 9.) - .5, 0.) * .10 * fa + (N[j1] - n * dot(n, N[j1])) * .07 * smoothstep(.40, .46, te) * smoothstep(.54, .47, te) * fa; }
  vec3 chn = normalize(vec3(n1(al * 5.), n1(al * 5. + 7.), n1(al * 5. + 13.)) - .5), nb = normalize(mix(n, normalize(n + N[j1] + chn * (.35 + 1.1 * chip)), eg * .9)), nl = normalize(m + (nb - n)), nw = rot(a1, nl);
  float ks = keyLit(w + rot(a1, n) * .034), ls = lampLit(w + rot(a1, n) * .034), ao = open(w); float root = smoothstep(0., .45, p.z / L); ao *= mix(GR < .5 ? .45 : .35, 1., root);
  vec3 ld = lampP - w; float lr = length(ld); ld /= lr; float la = lampI / (.30 + lr * lr);
  float cs = max(dot(nw, V), 0.), fr = .045 + .955 * pow(1. - cs, 5.);
  // —— into the crystal ——
  vec3 rd = refract(-v, normalize(n + (m - n) * (gold ? .0 : face < 6 ? .10 : .22) + (nb - n) * .35), 1. / IX), ro = p, T = vec3(1.), body = vec3(0.); if (dot(rd, rd) < .1) rd = -n;
#ifdef WAKE
  vec3 wake = vec3(0.), gw = vec3(0.), wt; float ge = 0.; { wM = wkS.w > .5 && distance(a0.xyz, wkS.xyz) < 1e-4; float d = inRock(a0.xyz), k = fract(sd * 17.3), m = fract(sd * 29.7); wA = wkT.y * mix(.55, 1., wkS.w) * exp(-d / ${WAKE.far}) * (.58 + 1.95 * k * k); wD = wkT.w + d / ${WAKE.speed} + .16 * fract(sd * 41.1);
    wL = .10 + .38 * L; wS = wM ? vec3(wkH.xy * .4, mix(max(wkH.z - wkT.x * wkH.w, 0.), wkP.w, wkT.y < .99 ? 1. : smoothstep(.8, 2.2, wkT.x)) - .5 * R) : vec3(0., 0., -.8 * R); wK = int(a5.w + .5); wG = gold ? vec3(.1, .7, 2.5) : wK == 1 ? vec3(.45, 1.7, .95) : wK == 2 ? vec3(.62, .95, .42) : vec3(.55, 1.8, .25) * (wM ? 1. : .8);
    wt = gold ? vec3(1., .42, .06) * .7 : wK == 1 ? vec3(.62, .085, .40) : wK == 2 ? vec3(.56, .47, .62) : mix(vec3(.34, .13, 1.), vec3(.46, .15, .94), m);
#ifndef CLEAR
    { float fc = hh(vec2(float(face) * 7.3 + 1., sd * 91.)); wt *= exp(-wG * (.30 + .3 * L)) * (.22 + 1.45 * fc * fc) * (wM ? .85 : 1.15); } /* every face looks down another way into it: some see the lit root, some do not */ wA = wA * wv(wkT.x - wD - L * .15) + (wM ? 0. : tuft(a0.xyz) * (.45 + .8 * k)); wA = max(wA - .012, 0.);
#endif
    #ifdef CLEAR
    wO = wM || (wA > .003 && wkT.x > wD && wkT.x < wD + ${WAKE.last} + L / 2.6);
#else
    wO = wM || wA > .003;
#endif
  }
#endif
  float dk = GR < .5 ? mix(.70, 1.15, fract(sd * 5.3)) : mix(.45, 1.7, fract(sd * 5.3) * fract(sd * 5.3)); vec3 sig = gold ? vec3(.10, .62, 2.6) : vec3(mix(.86, 1.25, fract(sd * 11.)), 2.35, mix(.46, .34, fract(sd * 11.))) * dk;
  vec3 hw = heart(vec3(a0.xy, min(a0.z, -1.4)) ) * (gold ? .4 : 1.), lit = vec3(1., .95, .96) * (.10 + .95 * ks) + vec3(1., .84, .62) * la * ls * .9; // the light a cloud inside is seen by
  vec3 gd = vec3(glowAt(), -2.95) - (a0.xyz + rot(a1, vec3(0., 0., L * .6))); float side = dot(rot(a1, n), normalize(vec3(gd.xy + vec2(-.10, .16), gd.z * .22))); side = .03 + 2.6 * smoothstep(-.35, .95, side) * smoothstep(-.35, .95, side); // the face toward the glow is the lit one
  if (gold){ float t = 9., t2 = 9., tb = 9.; int k = 0, k2 = 0; for (int i = 0; i < 12; i++){ if (i == face) continue; float c = dot(N[i], rd); if (c > 1e-4){ float x = max((dd[i] - dot(N[i], ro)) / c, 0.); if (x < t){ t2 = t; k2 = k; t = x; k = i; } else if (x < t2){ t2 = x; k2 = i; } } } if (rd.z < -1e-4) tb = max(-ro.z / rd.z, 0.);
    vec3 nk = normalize(mix(N[k] + N[k2], N[k] * 2., smoothstep(0., .07 * R + pj * 2.5, t2 - t))); float wb = smoothstep(.12 * R + pj, -.12 * R - pj, tb - t), tt = min(t, tb); vec3 h = ro + rd * tt; float u = 9.; for (int i = 6; i < 12; i++) u = min(u, dd[i] - dot(N[i], ro + rd * tt * .5)); u /= R;
    T = exp(-sig * (1.0 + 1.1 * smoothstep(1.5, .1, u)) * tt / (R + .10)); vec3 ex = refract(rd, -nk, 1.544), r2 = reflect(rd, -nk); float F = clamp(.05 + pow(1. - min(abs(dot(ex, nk)), 1.), 4.), 0., 1.);
    vec3 en = dot(ex, ex) > .01 ? around(rot(a1, ex), a0.xyz + rot(a1, h), ls) : vec3(0.); en = en * 2.4 / (2. + en) * .8 + vec3(.05, .025, .008);
#ifdef CLEAR
    vec3 seen = dot(ex, ex) > .01 ? behind(a0.xyz + rot(a1, h), rot(a1, ex), 1.5) : vec3(0.);
#else
    vec3 seen = vec3(0.);
#endif
    if (GR < .5) en += vec3(1., .74, .42) * dot(seen, vec3(.4, .3, .3)) * 2.; float dn = smoothstep(.7, -.8, r2.z); vec3 lo = vec3(1., .60, .20) * mix(1.7, .45, smoothstep(.1, .95, h.z / L)) * (.45 + 1.1 * ns(h.xy / R * 1.7 + h.z / R * vec2(.6, -.5) + 9.)) * (.03 + .42 * dn * dn) * (.35 + .65 * ks + .5 * la * ls);
    vec3 ba = vec3(1., .62, .22) * (.10 + .75 * exp(-dot(h.xy / R - .25, h.xy / R - .25) * 1.3)) * (.35 + .65 * ks + .5 * la * ls);
    vec3 nq = rot(a1, nk); float in1 = .14 + 1.75 * pow(.5 + .5 * dot(nq, normalize(vec3(.75, -.55, -.2))), 2.); T *= .78 + .44 * ns(h.xy / R * 1.5 + h.z / R * .8 + 5.);
#ifdef WAKE
    { vec3 hm = ro + rd * tt * .5; wS.z -= .2; float ly = .25 + smoothstep(.35, .65, n1(u * 6. + sd * 30.)); gw = wt * (1. - exp(-tt / R * .7)) * wC(hm, rd) * ly * .30; ge = wE(h); }
#endif
    body = T * mix(mix(en, lo * exp(-sig * .22), F) * in1, ba, wb) * mix(vec3(1.5, 1.7, 1.6), vec3(2.5, 2.9, 2.3), smoothstep(.9, .15, p.z / L)) * (.55 + .7 * smoothstep(-.2, .95, dot(rot(a1, n), KEY))) + vec3(1., .50, .12) * .02 * smoothstep(0., 2., tt / R); T = vec3(0.);
#ifdef WAKE
    wake += gw + body * ge * vec3(1.05, .78, .60); // it lights the same inner faces that were there before, from inside
#endif
  }
  int was = face; if (!gold) for (int b = 0; b < BN; b++){
#if defined(WAKE) && !defined(CLEAR)
    if (b > 0 && !wM && wO){ float gq = ns(ro.xy / R * 2.2 + sd * 30.); wake += T * wt * wA * (.16 + .9 * gq * gq); wO = false; } // after one turn the light is the same from all sides: taken as a whole
#endif
 if (b == 2 && (fa < .15 || (GR > .5 && w.z < -1.9))) break; // too small on the screen for a third turn of the light
    float t = 9., t2 = 9.; int k = -1, k2 = -1; for (int i = 0; i < 12; i++){ if (i == was) continue; float c = dot(N[i], rd); if (c > 1e-4){ float x = max((dd[i] - dot(N[i], ro)) / c, 0.); if (x < t){ t2 = t; k2 = k; t = x; k = i; } else if (x < t2){ t2 = x; k2 = i; } } }
    bool base = false; if (rd.z < -1e-4){ float x = max(-ro.z / rd.z, 0.); if (x < t){ t2 = t; t = x; base = true; } else t2 = min(t2, x); } float sm = (b > 0 ? 1. - far * .6 * (1. - fa) : 1.) * (gold ? 1. : mix(.5 - .25 * far, 1., smoothstep(0., pj * (b == 0 ? 3. : 6.), t2 - t))); t = min(t, 3.); // where two inner faces meet the light is lost: a soft dark line
#ifdef WAKE
    // phantoms: the crystal's own earlier points, each once its surface and dusted over before it grew on. They are solids inside the solid, and only light from within shows them
    if (wM && b < (GR < .5 ? 2 : 1) && fa > (GR < .5 ? .05 : .3) && !gold) for (int j = 0; j < (GR < .5 ? 3 : 1); j++){ float cc = (GR < .5 ? .55 + 1.05 * float(j) : .8) + .7 * fract(sd * 13. + float(j) * .43), tn = -9., tf = 9.; vec3 na = N[6], nf = N[6]; for (int i = 6; i < 12; i++){ float c = dot(N[i], rd), x = (dd[i] - cc * R - dot(N[i], ro)) / (abs(c) < 1e-4 ? 1e-4 : c); if (c < 0.){ if (x > tn){ tn = x; na = N[i]; } } else if (x < tf){ tf = x; nf = N[i]; } }
      if (tn < tf) for (int e = 0; e < 2; e++){ float x = e == 0 ? tn : tf; if (x < 0. || x > t) continue; vec3 h = ro + rd * x, m1 = e == 0 ? na : nf; if (h.z < 0.) continue; vec2 q = vec2(dot(h, normalize(cross(m1, vec3(0., 0., 1.)))), dot(h, m1.yzx)) / R; float du = ns(q * 3. + sd * 60. + float(j) * 5.), dz = ns(q * 11. + sd * 20.); float s1 = smoothstep(.25, .8, du) * (.35 + .9 * dz * dz) / (.30 + abs(dot(m1, rd))); wake += T * wt * wC(h, rd) * s1 * (GR < .5 ? 1.25 : .45 * smoothstep(.3, .6, fa)) * (GR < .5 ? fa : 1.); } }
#ifdef CLEAR
    // needles of iron ore, fine as hairs, grown through it
    if (wM && b < 1 && !gold) for (int j = 0; j < 6; j++){ float f = float(j), a = f * 2.4 + sd * 40., r = .15 + .5 * fract(sd * 19. + f * .618); vec3 o = vec3(cos(a) * r * R, sin(a) * r * R, L * (.30 + .5 * fract(sd * 37. + f * .381))), dn = normalize(vec3(cos(a * 1.7 + 1.), sin(a * 1.7 + 1.), .9 + fract(sd * 3. + f * .7))), cr = cross(rd, dn); float cl = length(cr); vec3 oo = o - ro; float x = dot(cross(oo, dn), cr) / (cl * cl), y = dot(cross(oo, rd), cr) / (cl * cl), hl = R * (.5 + .7 * fract(sd * 7. + f * .3)); if (x < 0. || x > t || abs(y) > hl) continue; float wd = max(R * .010, pw * .7), g = smoothstep(wd * 1.6, wd * .3, abs(dot(oo, cr)) / cl) * smoothstep(hl, hl * .4, abs(y)) * min(R * .016 / wd, 1.); wake += T * mix(wt, vec3(1., .62, .45), .3) * wC(ro + rd * x, rd) * g * 2.2; }
#endif
#endif
    // healed cracks: thin sheets across the crystal, feathered at the edge, dusted with fine drops
    if (b < 2 && fa > .02 && !gold) for (int j = 0; j < VN; j++){ float r1 = fract(sd * 7. + float(j) * .381), r2 = fract(sd * 23. + float(j) * .618); vec3 fn = normalize(vec3(sin(r1 * 40.), cos(r1 * 40.), .5 + 1.6 * (r2 - .3))); float fd = L * (.22 + .24 * float(j) + .16 * r1) * fn.z, c = dot(fn, rd), x = abs(c) > .02 ? (fd - dot(fn, ro)) / c : -1.;
      if (x > 0. && x < t){ vec3 h = (ro + rd * x) / R; vec2 q = vec2(dot(h, normalize(cross(fn, vec3(.3, 1., .2)))), dot(h, normalize(cross(fn, vec3(1., -.2, .4))))) + sd * 30. + float(j) * 7.; q += .45 * vec2(ns(q * .9 + 3.), ns(q * .9 + 17.)); float f = ns(q * 1.1) * .72 + ns(q * 3.1 + 11.) * .28, ve = smoothstep(.55, .74, f) * fa * smoothstep(.30, .62, abs(c)) * (j == 0 ? 1. : step(.55, r2)) * (GR < .5 ? .55 : .4); ve *= .55 + .45 * smoothstep(.3, .8, ns(q * 7.)); vec3 fw = rot(a1, fn); fw *= sign(dot(fw, V)); float gl = pow(max(dot(fw, normalize(V + KEY)), 0.), 14.);
        vec3 rb = mix(vec3(1.), .5 + .7 * cos(6.283 * (f * 2.6 + vec3(0., .33, .67))), step(.86, r2) * .45); body += T * ve * lit * (vec3(.62, .44, .98) * .06 + rb * vec3(.86, .74, 1.) * gl * .42) * ao; 
#ifdef WAKE
        if (wO) wake += T * wt * 1.15 * wC(ro + rd * x, rd) * smoothstep(.40, .66, f) * (GR < .5 ? .25 + 1.3 * pow(ns(q * 9. + f * 6.), 2.) : .6) * smoothstep(.10, .45, abs(c)) * fa * (GR < .5 ? .55 : .35);
#endif
        T *= 1. - ve * .22; } }
    // colour lies in layers under the point, laid down one after another; the root is milky and nearly without colour
    float ds = min(t, 3.2 * R) / float(SN); for (int s = 0; s < SN; s++){ vec3 h = ro + rd * t * (float(s) + .5) / float(SN); float u = 9.; for (int i = 6; i < 12; i++) u = min(u, dd[i] - dot(N[i], h)); u /= R; float wisp = ns(h.xy / R * 1.7 + h.z / R * vec2(.5, -.7) + sd * 50.);
      float zn = smoothstep((GR < .5 ? 2.4 : 4.2) + 2. * wisp, .1, u), ph = .55 + .45 * smoothstep(.35, .65, n1(u * 5. + sd * 30.)); float den = (GR < .5 ? .11 : .16) + 1.5 * zn * ph; if (gold) den = .25 + .5 * ph;
      vec3 at = exp(-sig * den * ds / (R + .10) * 1.05); T *= at; float mk = smoothstep(2.6, 9., u + wisp * 2.) * (.06 + 1.5 * wisp * wisp * wisp) + .08 * wisp * wisp; if (gold) mk = .08 * wisp; mk = 1. - exp(-mk * ds / R * (GR < .5 ? .34 : .55)); body += T * mk * (gold ? vec3(1., .62, .2) : mix(vec3(.50, .28, .92), vec3(.84, .72, .98), smoothstep(2., 9., u))) * (lit * (GR < .5 ? .36 : .62) * ao + hw * (GR < .5 ? .10 : .10)); T *= 1. - mk * .8;
#ifdef WAKE
      if (wO){ float zo = pow(.5 + .5 * sin(u * 8. + wisp * 2.5 + sd * 30.), 3.); wake += T * wt * wC(h, rd) * (1. - exp(-(.02 + .22 * zo * smoothstep(5., 1., u) + .5 * wisp * wisp * wisp) * ds / R * (GR < .5 ? .9 : 1.3))) * (GR < .5 ? 1. : 1.25); }
#endif
    }
#ifdef CLEAR
    if (b == 0 && !gold){ vec3 sd3 = normalize(-V - rot(a1, n) * .30 - rot(a1, k < 0 ? n : N[k]) * -.16); body += T * behind(a0.xyz + rot(a1, ro + rd * t * .5), sd3, .8) * 2.1; T *= .72; }
#endif
    T *= sm;
    if (base){ vec2 q = (ro.xy + rd.xy / max(-rd.z, .2) * R * .3) / R; float gr = ns(q * 3.2 + sd * 70.), hot = exp(-dot(q - .2, q - .2) * 1.5) * (.25 + 1.5 * gr * gr);
      if (gold) body += T * (vec3(1., .55, .16) * 2.6 * hot * hot + vec3(1., .34, .06) * .12); else body += T * (vec3(.86, .76, 1.) * (.04 + 1.5 * hot) * (.06 + 1. * ks + .9 * la * ls) * (GR < .5 ? vec3(.62, .36, 1.) * .9 : vec3(1.)) + hw * (.10 + .25 * gr * gr) * side);
#ifdef WAKE
      if (wO){ float an = atan(q.y, q.x) * 3.2, rr = length(q); wake += T * wt * wC(vec3(ro.xy, 0.), rd) * (.12 + .9 * pow(n1(an + 40. + sd * 9.), 3.) * smoothstep(.1, .5, rr) + .35 * pow(n1(rr * 7. + sd * 5.), 3.)); } // the root: spokes and rings of the seed it grew from
#endif
      T *= 0.; break; }
    if (k < 0) break; ro += rd * t; vec3 Nk = k2 < 0 ? N[k] : normalize(mix(N[k] + N[k2], N[k] * 2., smoothstep(0., gold ? .10 * R + pj * 3. : pj * 3., t2 - t))); vec3 on = rot(a1, Nk);
    { float fz = .5 + .5 * dot(on, KEY); vec2 q = vec2(dot(ro, cross(N[k], vec3(0., 0., 1.)) + vec3(.3, .1, 0.)), ro.z) / R; float gr = ns(q * vec2(2.2, .9) + float(k) * 7. + sd * 30.); body += T * GR * (gold ? vec3(1., .55, .15) : GR < .5 ? vec3(.74, .44, 1.) * 1.5 : vec3(.80, .68, 1.)) * (.01 + .55 * fz * fz * fz * ks + .4 * la * ls * pow(.5 + .5 * dot(on, ld), 3.)) * (gold ? .22 : .05 + 1.5 * gr * gr * gr);
#ifdef WAKE
      if (wO) wake += T * wt * wC(ro, rd) * (.02 + .8 * gr * gr * gr);
#endif
    }
    vec3 nn = -normalize(Nk + (vec3(ns(ro.xz / R * 2. + sd * 9.), ns(ro.yz / R * 2. + 4.), n1(ro.z / R * 3. + float(k))) - .5) * (GR < .5 ? .03 : .05) * fa); vec3 ex = refract(rd, nn, IX);
    if (dot(ex, ex) > .01){ vec3 dw = rot(a1, ex), pe = a0.xyz + rot(a1, ro), en = around(dw, pe, ls); en = en * mix(1.5, 5., fa) / (mix(1.3, 3.6, fa) + en);
#ifdef CLEAR
      vec3 bh = behind(pe, dw, .8 + 1.0 * float(b)) * 2.4; if (gold) bh = vec3(1.6, .95, .45) * (dot(bh, vec3(.5, .3, .2)) * 1.3 + .24); en = mix(en, bh, smoothstep(.10, -.22, dw.z));
#endif
      vec3 dr = normalize(dw + rot(a1, nn) * .055), db = normalize(dw - rot(a1, nn) * .055), dl = normalize(lampP - pe); float q1 = 9. * lampI / (.35 + dot(lampP - pe, lampP - pe)) * ls; en.r += q1 * (pow(max(dot(dr, dl), 0.), 110.) - pow(max(dot(dw, dl), 0.), 110.)); en.b += q1 * (pow(max(dot(db, dl), 0.), 110.) - pow(max(dot(dw, dl), 0.), 110.)) * .7;
      float F = clamp(.05 + pow(1. - min(abs(dot(ex, nn)), 1.), 4.), 0., 1.); body += T * max(en, 0.) * (1. - F); T *= max(F, .08); }
    rd = normalize(reflect(rd, nn)); was = k; }
#ifdef WAKE
  if (wO && !gold){ float mx = max(wake.r, max(wake.g, wake.b)), cp = wM ? 1.1 : .58; wake /= sqrt(1. + mx * mx / (cp * cp)); // never brighter than its own lit faces
    if (wK > 0 && !wM){ float y = dot(body, vec3(.3, .4, .3)); body = mix(body, y * (wK == 1 ? vec3(1.62, .55, 1.12) : vec3(1.02, .95, 1.10)), min(2.2 * mx, .8) * wkG); } } // and what comes through it takes its colour
#endif
  body += T * vec3(.10, .05, .17) * .4;
  if (GR < .5 && !gold) body *= .62 + .75 * smoothstep(-.2, .95, dot(rot(a1, n), KEY)); else if (!gold) body += hw * (.06 + .64 * side) * (.72 + .5 * ns(p.xy / R * 1.6 + sd * 20.)) * mix(.25, 1., smoothstep(.05, .15, R)) * (face < 6 ? .40 : mix(.55, 1.25, smoothstep(.0, .55, (L - p.z) / R)));
  float cloud = gold ? .015 : mix(GR < .5 ? .022 : .10, .010, smoothstep(.05, .5, p.z / L));
  vec3 dif = vec3(1., .95, .93) * 1.35 * ks * (max(dot(nw, KEY), 0.) * .8 + .2) + vec3(1., .82, .58) * 2.1 * la * ls * (max(dot(nw, ld), 0.) * .8 + .2) + vec3(.10, .085, .17);
  { vec3 g = G + vec3(0., .06, .12) - w; float gl = dot(g, g); if (!gold) dif += vec3(1., .40, .09) * .50 / (.10 + gl) * max(dot(nw, g / sqrt(gl + 1e-4)), 0.) * (1. + 5. * hang); }
  vec3 c = body * (GR < .5 ? mix(.62, 1., ks) * mix(.22, 1., ao) : mix(.42, 1., ks) * mix(.12, 1., ao)) + dif * (gold ? vec3(.5, .28, .08) : vec3(.74, .62, .92)) * (cloud + .10 * chip * eg) * ao * .8;
  vec3 rf = reflect(-V, nw), er = mirror(rf, w, ls); er = er * mix(1.2, 7., fa) / (mix(1.6, 6., fa) + er); c += er * fr * mix(.35, 1., ks) * (GR < .5 ? mix(.3, 1., ao) : ao * ao) * (gold ? 2.2 : GR < .5 ? 1.5 : 1.0);
  // a worn edge is a narrow facet of its own: it takes the light where it happens to face it, and nowhere else
  vec3 hk = normalize(V + KEY), hl = normalize(V + ld); float ew = eg * (GR < .5 ? mix(.2, 1., fa) : fa) * (.05 + .95 * wear * wear) * clamp(bev / pw * .5, 0., 1.); c += ew * (gold ? vec3(1., .74, .38) : vec3(.76, .64, .98)) * (.02 * ao + ks * .40 * pow(max(dot(nw, hk), 0.), 22.) + ls * min(la, 1.) * .40 * pow(max(dot(nw, hl), 0.), 22.) + (GR < .5 ? .12 : .55) * hw) * mix(.35, 1., ao);
  if (GR < .5 && !gold) c += vec3(.34, .17, .70) * .075 * (.25 + .75 * smoothstep(-.3, .95, dot(rot(a1, n), KEY))) * smoothstep(-1.5, -.4, w.z) * mix(.4, 1., ao); // a body of its own colour, whatever light passes
  // the outline: where a face turns away behind an edge, that edge always keeps a thread of light, more along its upper side
  if (GR < .5){ vec3 no = rot(a1, N[j1]); float si = smoothstep(.10, -.12, dot(no, V)) * pow(smoothstep(max(R * .13, pw * 2.5), 0., e1), 2.); c += si * (gold ? vec3(1., .66, .26) : vec3(.40, .24, .86)) * (.07 + .22 * smoothstep(-.3, .9, no.y - no.x * .25)); }
#ifdef WAKE
  if (wO) c += wake * wkG * (1. - fr) + wt * wkG * wE(p) * eg * (gold ? .5 : .16) * mix(.4, 1., fa);
#endif
  if (gold) c = c * 1.75 + vec3(1., .36, .05) * .03 * pow(smoothstep(1., .1, p.z / L), 1.5) * (.3 + .7 * cs);
  { vec2 lq = w.xy - lampP.xy * vec2(1.05, 1.); c += body * vec3(1.9, 1.5, 1.35) * exp(-dot(lq, lq) * 2.6) * mix(.3, 1., ls) * mix(.35, 1., ao); } // where the lamp stands, it goes in
  float rr = distance(w, vec3(.29, -.10, -1.92)) - ring * .84; if (gold) c *= 1. + 1.5 * hang;
  if (ring > 0.){ float q = exp(-rr * rr * mix(60., 16., clamp(ring, 0., 1.))) * exp(-ring * .42) * smoothstep(4., 2.8, ring); float hs = fract(sd * 31. + float(face) * .37); c += (body * vec3(3.6, 3., 2.8) + vec3(1., .60, .42) * (.03 + .16 * eg + .42 * smoothstep(.55, .95, hs) * (.25 + 1.1 * ns(p.xy / R * 2.3 + p.z / R + sd * 30.)) * cs)) * q * mix(.4, 1., ao); }
  if (!gold) c *= (GR < .5 ? 1.38 + .50 * smoothstep(-1.3, -.2, w.z) : 1.04) * mix(1., 1.6, smoothstep(.009, .025, px)); // on a thumbnail, a little brighter
  c *= mix(vec3(.60, .54, .84), vec3(1.), exp(min(w.z + .5, 0.) * .50));
  o = vec4(tone(bite(c)), 1.); }`;
const FLAT = "#version 300 es\nprecision highp float; in vec3 pos; uniform mat4 vp; out float z; void main(){ z = pos.z; gl_Position = vp * vec4(pos, 1.); }";
// —— The stone. h(p): its height; d: how far outside the mouth. Painted once.
const STONE = `
float mouth(vec2 p){ float t = atan(p.y, p.x); return length(p) - (1. + .055 * sin(2. * t + 1.2) + .020 * sin(3. * t + 2.9) + .022 * sin(5. * t + 2.) + .014 * sin(8. * t + .7) + .17 * exp(-(t - .76) * (t - .76) * 26.) + .10 * exp(-(t + 2.44) * (t + 2.44) * 30.)) / length(vec2(cos(t), sin(t)) / vec2(${RA})); }
float ridge(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * (1. - abs(2. * vn(p) - 1.)); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return v; }
float chip(vec2 p){ vec2 i = floor(p), f = fract(p); float a = 9., v = 0.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 o = vec2(x, y), h = h22(i + o), r = o + h - f; float d = dot(r, r); if (d < a){ a = d; vec2 s = h22(i + o + 7.) - .5; v = dot(-r, s) * 1.3 + h.x * .5; } } return v; } // broken planes
vec2 zone(vec2 p){ float d = mouth(p) + .05 * (vn(p * 3.1 + 5.) - .5) + .02 * (vn(p * 9.) - .5); return vec2(d, .30 + .30 * (vn(p * 1.5 + 11.) - .5) + .05 * (vn(p * 7.) - .5) - .10 * smoothstep(.62, .9, vn(p * 2.3 + 31.))); }
float height(vec2 p){ vec2 z = zone(p); float d = z.x, k = z.y, u = d / k; float ag = -.10 - .05 * smoothstep(.5, .0, u) + .006 * (vn(p * 2.) - .5) - .24 * smoothstep(.035, -.04, d);
  float r = smoothstep(.97, 1.07, u + .10 * (vn(p * 11.) - .5)), w = d - k; float rock = -.01 + .11 * smoothstep(0., .22, w) + .19 * (chip(p * 2.7 + .35 * vec2(vn(p * 5.), vn(p * 5. + 4.))) - .25) + .05 * chip(p * 9. + 1.2 * vn(p * 14.)) + .10 * (fbm(p * 2.2 + 8.) - .5) + .06 * (fbm(p * 7.) - .5) + .05 * (fbm(p * 24.) - .5) - .05 * smoothstep(.62, .8, vn(p * 13. + 2.)); return mix(ag, max(rock, -.10), r); }
`;
const RV = `#version 300 es
precision highp float; in vec2 at; uniform mat4 vp; uniform sampler2D hgt; out vec3 w; out float z; void main(){ float h = textureLod(hgt, at / vec2(4.4, 5.4) + .5, 1.).r; w = vec3(at, h); z = h; gl_Position = vp * vec4(w, 1.); }`;
const RF = `#version 300 es
${COM}
in vec3 w; out vec4 o; uniform sampler2D alb, nrm;
void main(){ vec2 q = w.xy / vec2(4.4, 5.4) + .5; vec4 a = texture(alb, q), b = texture(nrm, q); vec3 n = vec3(b.xy * 2. - 1., 0.); n.z = sqrt(max(1. - dot(n.xy, n.xy), .02)); n = normalize(n); vec3 V = normalize(eye - w), al = a.rgb * a.rgb; float gs = a.a;
  float ks = keyLit(w + n * .02), ls = lampLit(w + n * .03); vec3 ld = lampP - w; float lr = length(ld); ld /= lr; float la = lampI / (.30 + lr * lr); float ao = b.z;
  vec3 c = al * (vec3(1., .95, .88) * 1.75 * ks * max(dot(n, KEY), 0.) + vec3(1., .80, .55) * 1.5 * la * ls * max(dot(n, ld), 0.) + mix(vec3(.10, .085, .12), vec3(.17, .16, .20), n.y * .5 + .5)) * ao;
  float sp = pow(max(dot(n, normalize(V + normalize(KEY + vec3(tilt.x, -tilt.y, 0.) * .5))), 0.), mix(12., 90., gs)); c += vec3(1., .96, .90) * sp * mix(.015, .42, gs) * ks * ao; c += vec3(1., .85, .6) * pow(max(dot(n, normalize(V + ld)), 0.), mix(14., 110., gs)) * mix(.02, .5, gs) * la * ls * ao;
  { vec2 q = n.xy * 1.3 + w.xy * .52 + vec2(tilt.x, -tilt.y) * 1.25 - vec2(-.42, .52); q = mat2(.94, -.34, .34, .94) * q; float win = smoothstep(.26, .17, abs(q.x)) * smoothstep(.80, .55, abs(q.y)) * mix(.5, 1., smoothstep(.012, .04, abs(q.x + .02))), sky = smoothstep(1.3, .1, length(q)); float f = .5 + 1.6 * pow(1. - max(dot(n, V), 0.), 3.); c += vec3(.96, .97, 1.) * smoothstep(.3, .8, gs) * ao * f * (.42 * win * mix(.35, 1., ks) + .055 * sky); }
  c += al * gs * vec3(.45, .22, .75) * .30 * smoothstep(-.12, -.34, w.z); // violet that comes back out of the cave
#ifdef WAKE
  // the slab against a lamp: light comes up through it near the hand. The white bands pass it on as cream, the grey ones as honey, iron makes it red, rock stops it; and it lies deeper than the polish
  { vec2 r0 = normalize(wkB.xy), e = w.xy - wkB.xy; float nr = dot(e, r0), al2 = dot(e, vec2(-r0.y, r0.x)); nr += al2 * al2 * .38; float g = 0.;
    { float sg = .15 + .19 * wkB.w, r2 = (nr * nr * 1.5 + al2 * al2 * 1.1) / (sg * sg); g = 1.3 * exp(-1.2 * (sqrt(r2 + .10) - .10)) * smoothstep(9., 4., r2) * wkB.z; }
    if (g > .002){ vec2 qd = q - V.xy / V.z * .030 / vec2(4.4, 5.4); vec4 d = textureLod(alb, qd, .6); vec3 a2 = d.rgb * d.rgb; const vec3 Y = vec3(.3, .5, .2); float m = smoothstep(.3, .75, a.a) * smoothstep(.2, .7, d.a), y = dot(a2, Y), y1 = dot(al, Y); g *= m * wkG;
      float wm = smoothstep(.02, .12, a2.r - a2.b * 1.15), pass = smoothstep(.015, .26, y), line = clamp(y1 / (y + .02), .45, 1.5); // a thin pale band lets much through, a dense one little
      vec3 pale = mix(vec3(.42, .24, .12), vec3(1.45, 1.10, .72), smoothstep(.06, .50, y)), iron = mix(vec3(.42, .085, .020), vec3(1.75, .88, .34), pass * sqrt(pass));
      c = c * (1. - .42 * g) + g * mix(pale, iron, wm) * line * mix(.5, 1., ao); } }
#endif
  #ifdef GREY
  c = vec3(.5) * (ks * max(dot(n, KEY), 0.) + ls * la * max(dot(n, ld), 0.) + .25) * ao;
  #endif
  o = vec4(tone(c), 1.); }`;
const DV = `#version 300 es
precision highp float; in vec3 pos; uniform mat4 vp; uniform vec4 at[7]; uniform float pull; out vec2 q; flat out float r; void main(){ vec4 a = at[int(pos.z + .5)]; q = pos.xy; r = a.w; vec2 e = pos.xy; if (pos.z < .5) e *= vec2(1. - .22 * pull, 1. + (e.y > 0. ? 1.1 : .15) * pull); gl_Position = vp * vec4(a.xyz + vec3(e, 0.) * a.w * 1.25, 1.); }`;
const DF = `#version 300 es
precision highp float; in vec2 q; flat in float r; uniform float pull; uniform vec2 tilt; out vec4 o; void main(){ vec2 e = q * 1.25; float t = clamp(e.y, 0., 1.25) * pull; e.x /= max(1. - t * .72, .1); float d = length(e), w = max(fwidth(d), .02), a = smoothstep(1. + w * .5, 1. - w * .5, d); if (a <= 0. || r <= 0.) discard; vec3 n = vec3(e, sqrt(max(1. - d * d, 0.)));
  // a drop shows the cave upside down: the bright mouth sits low in it, its rim is dark
  vec3 c = mix(vec3(.10, .05, .17), vec3(.03, .015, .06), smoothstep(.3, 1., d)); c += vec3(.74, .62, .95) * smoothstep(-.15, -.75, e.y) * smoothstep(1., .72, d) * .85; c += vec3(1., .62, .25) * smoothstep(.55, .0, length(e - vec2(.10, .42))) * .35;
  c += vec3(1.) * smoothstep(.24, .10, length(e - vec2(-.36 + tilt.x * .3, .38 - tilt.y * .3))) * 1.1; o = vec4(pow(c, vec3(1. / 1.9)) * a, a); }`;
const WF = `#version 300 es
${COM}
in vec3 w; in vec3 nn; out vec4 o; void main(){ vec3 n = normalize(nn); vec3 V = normalize(eye - w); float g = ns(w.xy * 22. + w.z * 17.); n = normalize(n + (vec3(g, ns(w.yz * 25.), ns(w.xz * 21.)) - .5) * .9); float ks = keyLit(w + n * .02), ls = lampLit(w + n * .02); vec3 ld = lampP - w; float lr = length(ld); ld /= lr; float la = lampI / (.3 + lr * lr);
  float gl = distance(w, G + vec3(-.02, .05, -.32)); vec3 c = vec3(.10, .055, .14) * (.5 + g) * (ks * max(dot(n, KEY), 0.) + la * ls * max(dot(n, ld), 0.) * 1.6 + .05) * open(w) + vec3(1., .28, .05) * .10 * exp(-gl * gl * 12.) * (.15 + g * g * 1.4) + heart(w) * vec3(.42, .20, .5) * (.05 + g * g * .5);
#ifdef WAKE
  { float e = reach(inRock(w)); c += mix(vec3(.30, .11, .62), wkC, .25) * (e + 1.6 * tuft(w)) * wkG * (.05 + .22 * g * g); }
#endif
  o = vec4(tone(c), 1.); }`;
const FRAME = `uniform sampler2D alb; uniform float cy, ky; uniform highp sampler2DShadow keyS, lampS; uniform mat4 keyM, lampM; uniform vec3 lampP; uniform float lampI;
float pcf(highp sampler2DShadow m, vec3 q, float r){ return (texture(m, q) + texture(m, q + vec3(r, r * .4, 0)) + texture(m, q + vec3(-r * .4, r, 0)) + texture(m, q + vec3(-r, -r * .4, 0)) + texture(m, q + vec3(r * .4, -r, 0))) * .2; }
float hx(vec2 p, float r){ p = abs(p); return max(p.x * .866 + p.y * .5, p.y) - r; }
void main(){ float S = uRes.x / 340., H = uRes.y / S; vec2 uv = vUv, P = vUv * vec2(340., H), mid = vec2(170., H * .5); vec3 L = lamp(uv), GOLD = vec3(.93, .66, .34); float ap = 1. / (S * uPx);
  vec2 sp = vec2((P.x - 170.) / 100., ((H * .5 - P.y) / 100. - cy) / ky);
  float ks, ls; { vec3 w = vec3(sp, .24); vec3 q = (keyM * vec4(w, 1.)).xyz * .5 + .5; ks = pcf(keyS, q - vec3(0, 0, .003), .004); vec4 c = lampM * vec4(w, 1.); q = c.xyz / max(c.w, .1) * .5 + .5; ls = max(abs(q.x - .5), abs(q.y - .5)) > .49 || c.w < .1 ? 1. : pcf(lampS, q - vec3(0, 0, .002), .005); } vec3 lv = lampP - vec3(sp, .05); float la = lampI / (.3 + dot(lv, lv)) * ls; float lit = mix(.30, 1., ks) + la * .35;
  vec3 c = vec3(0.); float a = 0.;
  // the foot: the same stone, sawn and polished until it is nearly black
  float X = P.x - 170., ta = H * .88 - 90. + 7. * (vn(vec2(X * .022, 3.)) - .5) * 2. + 3. * (vn(vec2(X * .08, 8.)) - .5) + 1.2 * (vn(vec2(X * .33, 1.)) - .5), dt = ta - P.y;
  if (dt < 14.){ float in0 = max(-dt, 0.), k = in0 + 5. * (vn(vec2(X * .02, in0 * .02)) - .5) * smoothstep(0., 20., in0); float bd = .5 + .5 * sin(k * .55 + 2. * vn(vec2(k * .11, 2.))), fade = exp(-in0 * .028); vec3 f = mix(vec3(.018, .012, .026), vec3(.085, .055, .115), bd * bd * fade); f += vec3(.20, .16, .26) * smoothstep(.86, 1., sin(k * .19 + .6)) * .22 * fade;
    float sh = exp(-pow((uv.x * 1.2 + uv.y * .7 - 1.15 - uTilt.x * 1.3 - uTilt.y * .8) * 3.6, 2.)); f += vec3(.050, .040, .068) * sh; f += vec3(.07, .048, .032) * la * .5 * exp(-in0 * .04); f *= mix(.55, 1., ks);
    float A = smoothstep(ap * .7, -ap * .7, dt); a = A; c = f * A; float sd = smoothstep(9., 0., dt) * (1. - A) * .55; a = max(a, sd);
    // gold leaf run along the cut
    float gw = 1.5 + .9 * (vn(vec2(X * .06, 4.)) - .3), gd = abs(-dt - 1.4) - gw; if (gd < 1.){ vec3 m = metal(uv, pressed((vn(P * .22) - .5) * .6, (-dt - 1.4) * -.45 + (vn(P * .18 + 9.) - .5) * .5), vec3(.82, .56, .28)) * lit; m = m / (1. + .4 * m); float g = smoothstep(ap * .7, -ap * .7, gd); c = mix(c, m, g); a = max(a, g); } }
  // the setting: a slab of the geode's own dark agate, sawn and polished, its edge dipped in gold as cutters do; on the inside a crust of small amethyst has grown
  vec2 fp = P - mid; float dep = -rbox(fp, mid, 14.); vec2 q = abs(fp) - mid + 14.; vec2 on = q.x > 0. && q.y > 0. ? normalize(q) : q.x > q.y ? vec2(1, 0) : vec2(0, 1); on *= sign(fp);
  if (dep < 34.){ float grow = smoothstep(ta + 6., ta - 40., P.y), cr = 11.6 + grow * (.8 + 9. * pow(vn(P * .030 + 3.), 2.5) + 7. * smoothstep(60., 0., length(fp - vec2(-mid.x, -mid.y) - 14.)) * vn(P * .11)) + 1.8 * (vn(P * .33) - .5);
    float sh = smoothstep(10., 0., dep - cr - 3. * dot(on, normalize(L.xy))) * .66 * step(-1., dep - cr); c *= 1. - sh; a = a + (1. - a) * sh;
    // bands
    float A = smoothstep(ap * .7, -ap * .7, dep - 9.8); if (A > 0.){ float b = dep + 1.5 * (vn(P * .045 + 7.) - .5) + .5 * (vn(P * .16) - .5), f = b * .62 + 1.1 * vn(vec2(b * .5, 2.)), i = floor(f), h = h11(i + 6.); vec3 m = mix(vec3(.030, .020, .042), vec3(.115, .085, .16), h); m = mix(m, vec3(.30, .15, .075), smoothstep(1.1, .0, abs(b - 7.9)) * .75); float th = smoothstep(.45 + ap, .30, abs(b - 6.3)), t2 = smoothstep(.34 + ap, .2, abs(b - 4.5)); m = mix(m, vec3(.62, .56, .72), th * .85 * (.45 + .8 * vn(P * .05 + 20.))); m = mix(m, vec3(.40, .34, .52), t2 * .8 * vn(P * .06 + 40.));
      float ed = (dep - 6.2) / 3.6; vec3 n = pressed(on.x * -ed * .55, on.y * -ed * .55); m *= .75 + .35 * dot(n, L); float x = dot(uv - .5, vec2(.75, .62)) + dot(n.xy, vec2(.9, -.9)) * .35 - uTilt.x * .75 - uTilt.y * .6; m += vec3(.80, .78, .92) * (.26 * smoothstep(.16, .05, abs(x + .22)) + .10 * smoothstep(.05, .02, abs(x - .20))) * smoothstep(1.15, .3, abs(ed)); m *= mix(.7, 1., ks); c = mix(c, m, A); a = max(a, A); }
    // crust: broken points, each with three faces to the light
    { float r = max(9.2 - dep, dep - cr), K1 = smoothstep(ap * .8, -ap * .8, r); if (K1 > 0.){ vec2 g = P * .205 + .5 * (vec2(vn(P * .09), vn(P * .09 + 7.)) - .5), gi = floor(g), gf = fract(g), bo, id; float d1 = 9., d2 = 9.; for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++){ vec2 o = vec2(x, y), hh2 = h22(gi + o) * .8 + .1, e = o + hh2 - gf; float d = dot(e, e); if (d < d1){ d2 = d1; d1 = d; bo = e; id = gi + o; } else d2 = min(d2, d); }
        float r0 = h21(id) * 6.283, an = atan(bo.y, bo.x) + r0, sg = floor(an / 1.0472), th = (sg + .5) * 1.0472 - r0; vec2 tp = (h22(id + 5.) - .5) * .8; vec3 n = normalize(vec3(-cos(th) * .85 + tp.x, sin(th) * .85 + tp.y, .8)); float gap = sqrt(d2) - sqrt(d1), gp = smoothstep(.02, .30, gap), hl = max(dot(n, L), 0.), cr2 = smoothstep(.0, .10, abs(fract(an / 1.0472 + .5) - .5) * sqrt(d1) * 2.);
        vec3 am = mix(vec3(.10, .030, .25), vec3(.42, .24, .74), h21(id + 3. + sg) * .7 + .3 * h21(id + 1.)); am = mix(vec3(.46, .38, .60), am, smoothstep(.0, .45, gap + .15)); vec3 m = am * (.10 + .95 * hl * hl); m += vec3(.86, .78, 1.) * pow(max(dot(normalize(L + vec3(0, 0, 1)), n), 0.), 40.) * .55; m += vec3(.30, .20, .46) * (1. - cr2) * hl * .5; m *= mix(.16, 1., gp) * mix(.35, 1., smoothstep(9.2, 12., dep)) * lit; c = mix(c, m, K1); a = max(a, K1); } }
    // gold on the sawn edge, a little lumpy, old
    { float gw = 3.3 + .8 * (vn(P * .06 + 5.) - .5) + .3 * (vn(P * .25) - .5), r = dep - gw, G1 = smoothstep(ap * .7, -ap * .7, r); float y = dep / gw * 2. - 1.; vec2 lump = vec2(vn(P * .22) - .5, vn(P * .22 + 30.) - .5) * .40; vec3 n = pressed(-on.x * y * .8 + lump.x, -on.y * y * .8 + lump.y), m = metal(uv * .8 + .1, n, vec3(.80, .54, .27)); m = m / (1. + .55 * m) * .92 + vec3(.05, .03, .012); c *= 1. - smoothstep(1.6, 0., r) * .6 * step(0., r); c = mix(c, m, G1); a = max(a, G1); }
  }
  { vec2 m = P - vec2(170., H - 11.); float l = length(m); if (l < 11.){ vec2 n = abs(m.x) + abs(m.y) < .1 ? vec2(0) : sign(m) * .7; vec3 g = metal(uv, pressed(n.x, n.y), vec3(1., .80, .46)); float k = smoothstep(ap * .7, -ap * .7, l - 9.); c = mix(c, vec3(.040, .024, .058), k); a = max(a, k); c = mix(c, g * .9 + .05, smoothstep(ap * .7, -ap * .7, abs(l - 7.2) - .4)); c = mix(c, g + .12 + .35 * holo(uv, vec3(n, 1.), .1), smoothstep(ap * .7, -ap * .7, (abs(m.x) + abs(m.y) - 4.5) * .707)); } }
  outC = vec4(c, a); }`;

export default {
  id: "geode", name: "Amethyst geode", tint: "#7a4fb5", dark: true,
  base: "radial-gradient(circle at 56% 60%, #ffcf78 0 8%, transparent 15%), radial-gradient(circle, transparent 44%, #e9e0ee 48% 52%, #8f8fa8 55%, #b98a63 60%, #3a322f 64%), radial-gradient(circle at 46% 48%, rgba(214,120,255,.55) 0 8%, rgba(60,20,120,.45) 26%, transparent 46%), conic-gradient(from 12deg at 52% 52%, #3a1a66, #b48cf0 6%, #5a2c9c 11%, #2a1050 20%, #8b5cd6 27%, #e2ccff 31%, #4a2288 36%, #241044 48%, #9a6ce2 55%, #3c1a70 62%, #c8a6f6 70%, #4c248a 76%, #2a1050 87%, #7c4cc8 94%, #3a1a66)",
  face: { words: "foot", align: "center", icon: "none" },
  type: {"titleSize":1.32,"kindSize":0.52,"title":{"fontFamily":"Cinzel","fontWeight":700,"color":"#f4ecfb","lineHeight":1.14,"letterSpacing":".01em"},"kind":{"fontFamily":"Cinzel","fontWeight":600,"letterSpacing":".26em","color":"#d8b277","textTransform":"uppercase"},"icon":{"color":"#c9a7f5"}},
  did: (s) => s.rest && s.rest.left == null && s.time - s.rest.at > 1.1 ? "glow" : null, due: (s, y) => y === null ? null : 1.1 - y,
  rest: { after: .6, back: DARK, area: [.07, .05, .93, .665] },
  make(gl, K) {
    // every shader is started at once and asked for only when it is needed, so that the driver can build them side by side
    const VS = "#version 300 es\nin vec2 a; out vec2 vUv; void main(){ vUv = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }", begun = [], prog = (v, f, name) => { const p = gl.createProgram(), sh = [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]].map(([t, x]) => { const q = gl.createShader(t); gl.shaderSource(q, x); gl.compileShader(q); gl.attachShader(p, q); return q; }), o = { p, u: {}, sh, name }; gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p); begun.push(o); return o; }, frag = (f, name) => prog(VS, K.HEAD + f, name),
      ready = (o) => { if (!o.sh) return o; if (!gl.getProgramParameter(o.p, gl.LINK_STATUS)) throw Error("card scene " + o.name + ": " + o.sh.map((q) => gl.getShaderInfoLog(q)).join("") + gl.getProgramInfoLog(o.p)); o.sh = null; for (let i = 0, n = gl.getProgramParameter(o.p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(o.p, i); o.u[a.name.replace("[0]", "")] = { l: gl.getUniformLocation(o.p, a.name), t: a.type, n: a.size }; } return o; };
    const none = "#version 300 es\nprecision highp float; in float z; out vec4 o; void main(){ o = vec4(z, 0., 0., 1.); }";
    const P = { gem: prog(CV, CF(false), "geode crystal"), big: prog(CV, CF(true), "geode great crystal"), dep: prog(FLAT, none, "geode depth"), rockD: prog(RV, none, "geode stone depth"), rock: prog(RV, RF, "geode stone"), wall: prog("#version 300 es\nprecision highp float; in vec3 pos, nor; uniform mat4 vp; out vec3 w, nn; void main(){ w = pos; nn = nor; gl_Position = vp * vec4(pos, 1.); }", WF, "geode wall"), drop: prog(DV, DF, "geode drop"), frame: frag(FRAME, "geode frame"), end: frag("uniform sampler2D pic; void main(){ outC = vec4(texture(pic, vec2(vUv.x, 1. - vUv.y)).rgb + (h21(vUv * uRes * uPx) - .5) / 255., 1.); }", "geode out") };
    const P2 = "vec2 p = (vec2(vUv.x, 1. - vUv.y) - .5) * vec2(4.4, 5.4);";
    // the same stone with a hand on it: made beside the rest, wanted only when a hand has come to rest
    const woken = (f) => f.replace("#version 300 es\n", "#version 300 es\n#define WAKE\n"), WV = "#version 300 es\nprecision highp float; in vec3 pos, nor; uniform mat4 vp; out vec3 w, nn; void main(){ w = pos; nn = nor; gl_Position = vp * vec4(pos, 1.); }";
    const PH = frag(STONE + `void main(){ ${P2} outC = vec4(height(p), 0., 0., 1.); }`, "geode height"), PN = frag(`uniform sampler2D hg; float H(vec2 q, float l){ return textureLod(hg, q, l).r; } void main(){ vec2 q = vec2(vUv.x, 1. - vUv.y), e = 1. / uRes; float x = H(q + vec2(e.x, 0), 0.) - H(q - vec2(e.x, 0), 0.), y = H(q + vec2(0, e.y), 0.) - H(q - vec2(0, e.y), 0.); vec3 n = normalize(vec3(-x / .008, -y / .008, 1.)); float h = H(q, 0.), a = 0.; for (int i = 0; i < 4; i++){ float l = 2. + float(i), s = .010 * exp2(float(i)); a += clamp((H(q, l) - h) / s, -.3, 1.5); } outC = vec4(n.xy * .5 + .5, clamp(exp(-a * .38), 0., 1.), 1.); }`, "geode normals"), PA = frag(STONE + `void main(){ ${P2} vec2 z = zone(p); float u = z.x / z.y, w = z.x - z.y; float b = u + .13 * (fbm(p * 2.2 + 4.) - .5) + .03 * (fbm(p * 8.) - .5); vec3 c;
      // agate is laid down from the rock inward: iron first, then grey chalcedony, then clear quartz. Some bands are hair-thin, some broad; in places they bend sharply or pinch out
      { float an = atan(p.y, p.x), zz = abs(fract(an * 2.2 + .3 * vn(p * 2.)) - .5) * 2.; b += .10 * (zz - .5) * smoothstep(.45, .75, vn(p * 1.3 + 40.)) * smoothstep(0., .25, b); float f = b * 19. + 3.4 * vn(vec2(b * 5., 3.)) + 1.6 * vn(vec2(b * 11., 8.)), i = floor(f), t = fract(f), fw = fwidth(f), e = clamp(fw * 1.3, .14, .5); float h = mix(h11(i + 3.), h11(i + 4.), smoothstep(1. - e, 1., t));
        float warm = smoothstep(.46, .66, b + .34 * (vn(p * 1.1 + 17.) - .5)); vec3 cool = mix(vec3(.36, .38, .48), vec3(.80, .78, .81), smoothstep(.25, 1., h)), ru = mix(vec3(.30, .15, .11), mix(vec3(.60, .40, .27), vec3(.84, .77, .69), smoothstep(.55, .95, h)), smoothstep(.05, .6, h)); c = mix(cool, ru, warm);
        float line = smoothstep(.22, .08, abs(t - .35 - .3 * h11(i + 9.))) * smoothstep(0., .12, t) * smoothstep(1., .88, t); c = mix(c, warm > .5 ? vec3(.96, .90, .82) : vec3(.95, .94, .97), line * step(.6, h11(i + 21.)) * .6 * smoothstep(.24, .12, fw)); float l2 = .5 + .5 * sin(f * 11.); c *= 1. - .10 * l2 * 4. * t * (1. - t) * step(.4, h11(i + 5.)) * smoothstep(.16, .08, fw);
        float cl = smoothstep(.20, .02, b); c = mix(c, vec3(.46, .38, .62) * (.8 + .5 * ridge(vec2(an * 22., b * 3.))), cl * .85); c *= .90 + .20 * vn(p * 3.3); c = mix(c, vec3(.30, .15, .10), smoothstep(.022, .0, abs(vn(p * 3.1 + 30.) - .5)) * .55 * smoothstep(.25, .6, vn(p * 2. + 60.))); c *= mix(.30, 1., smoothstep(-.02, .13, b)); }
      float r1 = vn(p * 2.3 + 1.), r2 = ridge(p * 12.); float g1 = fbm(p * 26.), g2 = vn(p * 70.); vec3 k = mix(vec3(.31, .295, .32), vec3(.44, .40, .385), smoothstep(.3, .7, fbm(p * 2.1 + 1.))); k = mix(k, vec3(.47, .33, .24), smoothstep(.50, .78, fbm(p * 3.0 + 20.) + .15 * (g1 - .5)) * .8); k *= .62 + .70 * g1; k *= .86 + .28 * g2; k = mix(k, vec3(.74, .70, .70), smoothstep(.86, .97, vn(p * 43.)) * .55); k = mix(vec3(.24, .15, .11), k, smoothstep(0., .07, w));
      float r = smoothstep(.99, 1.02, u + .10 * (vn(p * 11.) - .5)); outC = vec4(mix(c * .86, k * .72, r), mix(.85, .05, r)); }`, "geode colour");
    let sd = 20; const rnd = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; }, sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], norm = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); }, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    // —— the cave
    const wall = (t, a) => { const r = opening(t) * SW * Math.cos(a) * (1 + .06 * Math.sin(3 * t + a * 4) + .05 * Math.sin(7 * t - a * 5)); return [Math.cos(t) * r, Math.sin(t) * r, CEN - DEEP * Math.sin(a) + .10 * Math.sin(4 * t + a * 7) * Math.cos(a)]; };
    const inward = (t, a) => { const e = .02, n = norm(cross(sub(wall(t + e, a), wall(t - e, a)), sub(wall(t, a + e), wall(t, a - e)))), c = sub([0, 0, CEN], wall(t, a)); return dot(n, c) < 0 ? n.map((v) => -v) : n; };
    const wp = [], wn = [], wi = [], WA = 72, WB = 26; for (let j = 0; j <= WB; j++) for (let i = 0; i <= WA; i++) { const t = i / WA * TAU, a = -.42 + (Math.PI / 2 + .418) * j / WB; wp.push(...wall(t, a)); wn.push(...inward(t, a)); if (i < WA && j < WB) { const b = j * (WA + 1) + i; wi.push(b, b + 1, b + WA + 2, b, b + WA + 2, b + WA + 1); } }
    const cave = K.mesh({ pos: [3, new Float32Array(wp)], nor: [3, new Float32Array(wn)] }, wi);
    // —— the crystals: where, which way, how thick, how long
    const NL = [...Array(12)].map((_, i) => { const a = (i % 6) * TAU / 6, s = i < 6 ? .99955 : .8660; return [Math.cos(a) * s, Math.sin(a) * s, i < 6 ? .03 : .5]; }), list = [];
    const add = (p, dir, R, L, kind = 0) => { list.push({ p, d: norm(dir), R, L, kind, big: kind > 0 || list.length < 13 }); };
    // the great ones, set by hand: root, direction, girth, length
    for (const [t, a, x, y, z, R] of [[.70, 1.08, 1.20, 1.10, .50, .20], [-2.1, .95, -1.16, -.80, .42, .20], [-1.78, .12, -.10, -.80, .02, .15], [-2.62, .15, -1.02, -.22, .12, .13], [.22, .10, 1.06, .44, .24, .13], [1.22, .02, .42, .84, .06, .14], [-.38, .22, .66, -.34, -.36, .20], [2.82, .20, -.56, .36, -.50, .19], [1.92, .12, -.24, .72, -.42, .15], [-1.10, .22, .50, -.72, -.34, .17], [-2.9, .75, -.52, -.14, -.95, .13], [.50, .78, .46, .26, -1.05, .13], [1.45, .5, ...TIP, .12]]) { const p = wall(t, a), q = sub([x, y, z], p); add(p.map((v, i) => v - norm(q)[i] * .10), q, R, Math.hypot(...q) + .10); }
    for (const [i, v] of [0, 0, 1, 0, 0, 0, 1, 2, 0, 0, 1, 2, 0].entries()) list[i].tone = v; // the colour of the light in each: violet, wine, smoky lilac
    // a family of smaller ones grips the root of each great crystal and climbs a little way up it
    for (const k of [0, 1]) { const g = list[k], x = norm(cross(g.d, [0, 1, .2])), y = cross(g.d, x); for (let i = 0; i < 26; i++) { const a = i * 2.399, f = Math.sqrt((i + .5) / 26), R = .045 + .075 * rnd() * (1.2 - f), e = g.R * .75 + f * .30, up = .1 + .35 * (1 - f) * rnd(); add(g.p.map((v, j) => v + (x[j] * Math.cos(a) + y[j] * Math.sin(a)) * e + g.d[j] * up), g.d.map((v, j) => v + (x[j] * Math.cos(a) + y[j] * Math.sin(a)) * (.12 + .5 * f * rnd())), R, .35 + (1 - f) * (.45 + .75 * rnd())); } }
    add([GOLD[0], GOLD[1] - .28, GOLD[2] - .42], [.10, .55, .85], .165, .92, 1); add([GOLD[0] - .16, GOLD[1] - .22, GOLD[2] - .42], [-.35, -.10, 1], .085, .55, 1); add([GOLD[0] + .20, GOLD[1] - .16, GOLD[2] - .42], [.55, -.05, 1], .07, .52, 1);
    const spot = (t, a, R, L, lean, up) => { const p = wall(t, a), n = inward(t, a), d = norm([n[0] + (rnd() - .5) * lean, n[1] + (rnd() - .5) * lean, n[2] + (rnd() - .5) * lean + up]); add(p.map((v, i) => v - n[i] * R * .5), d, R, L); };
    const grid = new Map(), ok = (p, r) => { const c = p.map((v) => Math.floor(v / .3)); for (let x = -1; x < 2; x++) for (let y = -1; y < 2; y++) for (let z = -1; z < 2; z++) for (const q of grid.get((c[0] + x) * 1e4 + (c[1] + y) * 100 + c[2] + z) || []) if (Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < (r + q[3]) * .66) return false; return true; }, put = (p, r) => { const c = p.map((v) => Math.floor(v / .3)), k = c[0] * 1e4 + c[1] * 100 + c[2]; (grid.get(k) || grid.set(k, []).get(k)).push([...p, r]); };
    list.forEach((c) => put(c.p, Math.min(c.R, .2)));
    const BACK = .66, sow = (n, r0, r1, l0, l1, lean, lo = -.40, hi = .999, room = 1) => { for (let k = 0; k < n; k++) { const t = rnd() * TAU, a = Math.asin(lo + (hi - lo) * rnd()), R = r0 + (r1 - r0) * rnd() * rnd(), p = wall(t, a); if (Math.hypot(p[0] - GOLD[0], p[1] - GOLD[1], p[2] - GOLD[2] + .4) < (room > 1 && (p[1] < GOLD[1] + .10 || p[0] > GOLD[0] + .10) ? .46 : .22) || !ok(p, R * room)) continue; put(p, R); spot(t, a, R, R * (l0 + (l1 - l0) * rnd()), a < -.25 ? lean * .5 : lean, room > 1 ? 1.1 : .16); list[list.length - 1].back = a > BACK; } };
    sow(420, .10, .17, 2.3, 3.6, .85, .45); sow(170, .10, .18, 2.8, 4.6, .8); sow(1300, .060, .110, 2.4, 4.4, .9); sow(5200, .034, .065, 2.4, 4.2, .9); sow(1500, .04, .07, 2.4, 4, 1.1, .82); for (let k = 0; k < 1150; k++) { const t = rnd() * TAU, v = rnd(), r = opening(t) - .035 + (.10 + .07 * Math.sin(t * 5 + 1) * Math.sin(t * 13)) * v, R = (.014 + .034 * rnd() * rnd()) * (1.25 - .6 * v), c = Math.cos(t), s = Math.sin(t); add([c * r, s * r, -.42 + .05 * rnd() + .06 * v], [-c * .8 + (rnd() - .5) * 1.1, -s * .8 + (rnd() - .5) * 1.1, 1], R, R * (3 + 2.4 * rnd())); } sow(2600, .026, .055, 2.4, 4.4, .7, -.42, -.22); const order = (a, b) => a.big - b.big || b.R - a.R; list.sort(order).forEach((c) => { c.seed = sd; for (let i = 0; i < 17; i++) rnd(); }); { const near = list.filter((c) => !c.back); list.length = 0; list.push(...near); grid.clear(); list.forEach((c) => put(c.p, Math.min(c.R, .2))); sd = 77; const n0 = list.length; sow(60, .20, .25, 2.0, 2.8, .7, .64, .999, 1.55); sow(500, .11, .18, 2.2, 3.6, .8, .62, .999, 1.5); sow(1400, .045, .085, 2.4, 3.6, 1.0, .60, .999, 1.3); for (let i = n0; i < list.length; i++) { list[i].seed = (i * 2654435761) >>> 0; list[i].even = true; } }
    list.sort(order); let cut = -1;
    const MX = list.length * 12 * 9, pos = new Float32Array(MX * 3), ids = new Float32Array(MX * 2), idx = new Uint32Array(MX * 3), bufA = new Float64Array(72), bufB = new Float64Array(72), FOOT = [0, 0, -1]; let np = 0, ni = 0, nt = 0;
    const FACE = NL.map((n) => { const u = norm(cross(Math.abs(n[2]) < .7 ? [0, 0, 1] : [1, 0, 0], n)), v = cross(n, u); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([a, b]) => u.map((q, i) => (q * a + v[i] * b) * 4)); }), data = new Float32Array(list.length * 24);
    list.forEach((c, k) => { if (c.big && cut < 0) cut = nt; sd = c.seed; const { p, d, R, L } = c, s = rnd(), z = d, h = Math.abs(z[1]) < .9 ? [0, 1, 0] : [1, 0, 0], x0 = norm(cross(h, z)), y0 = cross(z, x0), w = rnd() * TAU, X = x0.map((v, i) => v * Math.cos(w) + y0[i] * Math.sin(w)), Y = cross(z, X);
      const m = [X, Y, z], tr = X[0] + Y[1] + z[2]; let q; if (tr > 0) { const f = Math.sqrt(tr + 1) * 2; q = [(Y[2] - z[1]) / f, (z[0] - X[2]) / f, (X[1] - Y[0]) / f, f / 4]; } else if (X[0] > Y[1] && X[0] > z[2]) { const f = Math.sqrt(1 + X[0] - Y[1] - z[2]) * 2; q = [f / 4, (Y[0] + X[1]) / f, (z[0] + X[2]) / f, (Y[2] - z[1]) / f]; } else if (Y[1] > z[2]) { const f = Math.sqrt(1 + Y[1] - X[0] - z[2]) * 2; q = [(Y[0] + X[1]) / f, f / 4, (z[1] + Y[2]) / f, (z[0] - X[2]) / f]; } else { const f = Math.sqrt(1 + z[2] - X[0] - Y[1]) * 2; q = [(z[0] + X[2]) / f, (z[1] + Y[2]) / f, f / 4, (X[1] - Y[0]) / f]; }
      const ap = [(rnd() - .5) * .35 * R, (rnd() - .5) * .35 * R, L], par = rnd() < .5 ? 0 : 1, off = NL.map((n, i) => i < 6 ? R * (c.even ? .90 + .14 * rnd() : .76 + .32 * rnd()) + .02 * L : dot(n, ap) + ((i + par) % 2 ? 0 : R * (c.even ? .02 + .09 * rnd() : .06 + .30 * rnd() * rnd())));
      const hs = (s * 29.7) % 1; data.set([...p, c.kind, ...q, ...off, L, R, s, c.tone ?? (R < .09 || hs < .56 ? 0 : hs < .77 ? 1 : 2)], k * 24); c.X = X; c.Y = Y; c.off = off;
      for (let f = 0; f < 12; f++) { const o0 = off[f], B = FACE[f]; let A = bufA, C = bufB, n = 4; for (let i = 0; i < 12; i++) A[i] = NL[f][i % 3] * o0 + B[i];
        for (let g = 0; g < 13 && n; g++) { if (g === f) continue; const N = g < 12 ? NL[g] : FOOT, o = g < 12 ? off[g] : 0, nx = N[0], ny = N[1], nz = N[2]; let m = 0, j = (n - 1) * 3, da = o - nx * A[j] - ny * A[j + 1] - nz * A[j + 2]; for (let i = 0; i < n * 3; i += 3) { const db = o - nx * A[i] - ny * A[i + 1] - nz * A[i + 2]; if (da * db < 0) { const t = da / (da - db); C[m++] = A[j] + (A[i] - A[j]) * t; C[m++] = A[j + 1] + (A[i + 1] - A[j + 1]) * t; C[m++] = A[j + 2] + (A[i + 2] - A[j + 2]) * t; } if (db >= 0) { C[m++] = A[i]; C[m++] = A[i + 1]; C[m++] = A[i + 2]; } j = i; da = db; } const T = A; A = C; C = T; n = m / 3; }
        if (n < 3) continue; const b = np / 3; for (let i = 0; i < n * 3; i += 3) { const u = A[i], v = A[i + 1], w = A[i + 2]; pos[np++] = p[0] + X[0] * u + Y[0] * v + z[0] * w; pos[np++] = p[1] + X[1] * u + Y[1] * v + z[1] * w; pos[np++] = p[2] + X[2] * u + Y[2] * v + z[2] * w; ids[ni++] = k; ids[ni++] = f; } for (let i = 2; i < n; i++) { idx[nt++] = b; idx[nt++] = b + i - 1; idx[nt++] = b + i; } } });
    const gem = { pos: [3, pos.slice(0, np)], id: [2, ids.slice(0, ni)] }, gems = K.mesh(gem, idx.slice(0, cut)), great = K.mesh(gem, idx.slice(cut, nt));
    const dt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dt); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, 6, list.length); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 6, list.length, gl.RGBA, gl.FLOAT, data); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    const beads = K.mesh({ pos: [3, new Float32Array([0, 1, 2, 3, 4, 5, 6].flatMap((i) => [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]].flatMap(([x, y]) => [x, y, i])))] });
    // —— the stone: rings that follow the mouth, from inside the lip out past the card's edge
    const ra = [], ri = [], RS = 260, DS = [-.05, -.035, -.02, 0, .03, .06, .1, .14, .18, .22, .26, .29, .32, .35, .38, .41, .44, .48, .52, .56, .6, .65, .7, .76, .82, .9, 1, 1.1, 1.25, 1.4, 1.7, 2.2, 3]; DS.forEach((d, j) => { for (let i = 0; i <= RS; i++) { const t = i / RS * TAU, r = opening(t) + d; ra.push(Math.cos(t) * r, Math.sin(t) * r); if (i < RS && j < DS.length - 1) { const b = j * (RS + 1) + i; ri.push(b, b + 1, b + RS + 2, b, b + RS + 2, b + RS + 1); } } });
    const rock = K.mesh({ at: [2, new Float32Array(ra)] }, ri);
    const hgt = K.paint(ready(PH), 1100, 1350, {}, { float: true, mips: true });
    const nrm = K.paint(ready(PN), 1100, 1350, { hg: hgt }, { mips: true });
    const alb = K.paint(ready(PA), 1100, 1350, {}, { mips: true });
    const an = gl.getExtension("EXT_texture_filter_anisotropic"); if (an) for (const t of [nrm, alb]) { gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 4); }
    begun.forEach(ready); const PW = { gem: prog(CV, CF(false, true), "geode crystal, lit"), big: prog(CV, CF(true, true), "geode great crystal, lit"), rock: prog(RV, woken(RF), "geode stone, lit"), wall: prog(WV, woken(WF), "geode wall, lit") };
    const cmp = (t) => { gl.bindTexture(gl.TEXTURE_2D, t.depth); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.LINEAR); return t; };
    const solids = (vp) => { K.use(P.dep, { vp }); gems.draw(P.dep); great.draw(P.dep); cave.draw(P.dep); K.use(P.rockD, { vp, hgt }); rock.draw(P.rockD); };
    // the room's light never moves: its shadows are cast once
    const look = (f) => { const z = norm(f), x = norm(cross([0, 1, 0], z)), y = cross(z, x); return [x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, 0, 0, 0, 1]; };
    const keyM = K.mul([1 / 2.7, 0, 0, 0, 0, 1 / 2.9, 0, 0, 0, 0, -1 / 4.5, 0, 0, 0, 0, 1], look([-.40, .52, 1])), key = cmp(K.target(1400, 1400, { depth: "read" })); key.bind(); gl.enable(gl.DEPTH_TEST); solids(keyM); key.done();
    const dep = K.target(512, 628, { depth: true, float: true, mips: true }); dep.bind([-2.8, 0, 0, 1]); { const vp = [1 / 2.2, 0, 0, 0, 0, 1 / 2.7, 0, 0, 0, 0, -.2, 0, 0, 0, 0, 1]; K.use(P.dep, { vp }); gems.draw(P.dep); great.draw(P.dep); cave.draw(P.dep); } dep.done(); gl.disable(gl.DEPTH_TEST);
    const lampT = cmp(K.target(640, 640, { depth: "read" })), sizes = new Map(), pic = (s) => { const ss = s.W < 300 ? 2 : 1, k = s.W + "x" + s.H; let o = sizes.get(k); if (!o) { if (sizes.size > 3) { const [q, v] = sizes.entries().next().value; v.free(); sizes.delete(q); } o = K.target(s.W * ss, s.H * ss, { depth: true, samples: 4, mips: true }); o.ss = ss; sizes.set(k, o); } return o; };
    // —— what lies under a hand at rest: the ray from the eye, at the lean such a hand gives the card, against every solid and the stone in front of them
    let held = null; const under = (r, H, cy, ky) => {
      const key = [r.x, r.y, H].join(); if (held && held.key === key) return held; const ey = -(r.y - .5) * 1.1 * SWAY, o = [(r.x - .5) * 1.1 * SWAY, (ey - cy) / ky, D], q = [(r.x - .5) * 3.4, ((.5 - r.y) * H - cy) / ky, 0], v = norm(sub(q, o)), far = Math.hypot(...sub(q, o));
      let best = 99, hit = null, near = 1e9, by = null; for (const c of list) { const e = sub(c.p, o), m = e.map((x, i) => x + c.d[i] * c.L * .5), k = dot(m, v), d2 = dot(m, m) - k * k, b = c.L * .5 + c.R * 1.4; if (d2 > b * b) continue;
        const a = e.map((x) => -x), O = [dot(a, c.X), dot(a, c.Y), dot(a, c.d)], V = [dot(v, c.X), dot(v, c.Y), dot(v, c.d)]; let t0 = 0, t1 = 99; for (let i = 0; i < 13 && t0 < t1; i++) { const N = i < 12 ? NL[i] : FOOT, s = dot(N, V), x = ((i < 12 ? c.off[i] : 0) - dot(N, O)) / s; if (s < 0) t0 = Math.max(t0, x); else t1 = Math.min(t1, x); } if (t0 < t1 && t0 < best) { best = t0; hit = c; } }
      const t = Math.atan2(q[1], q[0]), edge = Math.hypot(q[0], q[1]) - opening(t); if (edge > 0 && (!hit || best > far - .05)) { const d = Math.min(.25, Math.max(.07, edge)), k = opening(t) + d; return (held = { key, rock: true, tiny: 0, B: [Math.cos(t) * k, Math.sin(t) * k], S: [Math.cos(t) * k, Math.sin(t) * k, -.2, 0], H: [0, 0, 0], P: [0, 0, 0, 0], k: Math.max(.6, Math.exp(-(edge - d) * .9)) }); }
      if (!hit) { const e = o.map((x, i) => x + v[i] * (far + 1.6)); for (const c of list) { const d = Math.hypot(...sub(c.p, e)); if (d < near) { near = d; by = c; } } hit = by; best = far + 1.6; }
      const at = o.map((x, i) => x + v[i] * best), a = sub(at, hit.p), z = Math.max(0, Math.min(hit.L, dot(a, hit.d))); const tiny = 1 - Math.min(1, Math.max(0, (hit.R - .05) / .05)), e = Math.atan2(hit.p[1], hit.p[0]), rim = Math.max(0, 1 - Math.abs(Math.hypot(hit.p[0], hit.p[1]) - opening(e)) / .2) * Math.min(1, Math.max(0, (hit.p[2] + .9) / .3)), k = opening(e) + .07;
      const deep = hit.big ? 0 : Math.min(1, Math.max(0, (-1.3 - at[2]) / .4)); return (held = { key, tiny: Math.max(tiny, deep), P: [...at, Math.min(z, hit.L * .36)], k: .6 * tiny * rim, B: [Math.cos(e) * k, Math.sin(e) * k], S: [...hit.p, 1], H: [dot(a, hit.X), dot(a, hit.Y), z], gold: hit.kind > 0, c: hit }); };
    const waking = (s, H, cy, ky) => {
      const r = s.rest, a = s.time - r.at, g = r.left === null || r.left === undefined ? 0 : Math.max(0, (s.time - r.left) / (DARK - .1)); if (!s.time || a <= 0 || g >= 1) return null; const u = under(r, H, cy, ky), stay = 1 - Math.exp(-a * 1.7), slab = 1 - Math.exp(-a * 5);
      // the first wave; then, while the hand stays, a softer one now and then
      let t0 = 0, y = 1; for (let j = 1; ; j++) { const x = j * 6.6 + .15 * Math.sin(j * 2.1); if (x > a || (g && s.time - g * (DARK - .1) - r.at < x)) break; t0 = x; y = .5 + .06 * Math.sin(j * 1.7); }
      const x = a - t0, v = Math.max(u.gold ? 2 : 1.1, u.H[2] / .75), go = u.rock ? .15 : u.H[2] / v; if (!u.end) { u.end = 0; for (const c of list) u.end = Math.max(u.end, Math.hypot(...sub(c.p, u.S)) * (u.rock ? 1.6 : 1) / +WAKE.speed + c.L / 2.6); u.end += .17 + WAKE.last; } return { end: go + u.end, wkP: u.P, wkS: u.S, wkH: [...u.H, v], wkT: [x, y, u.rock ? 0 : (u.gold ? .96 : .72) * stay * stay, go], wkN: u.tiny, wkB: [...u.B, slab * slab * u.k * (1 + .35 * Math.exp(-a * .9) + (t0 ? 1.3 * x * x * Math.exp(-x * 2.2) : 0)), slab], wkC: u.gold ? [1, .5, .12] : [.5, .2, .9], small: !!u.c && !u.c.big, wkG: (1 - g) * (1 - g) * (1 + 2 * g) }; };
    return { draw(s) {
      const H = 3.4 * s.h / s.w, top = H / 2, bot = H / 2 - (H * .88 - .9), cy = (top + bot) / 2, ky = (top - bot) / 3.29, cam = K.window(s, 3.4, H, D, SWAY), vp = K.mul(cam.vp, [1, 0, 0, 0, 0, ky, 0, 0, 0, 0, 1, 0, 0, cy, 0, 1]), eye = [cam.eye[0], (cam.eye[1] - cy) / ky, D], t = s.time;
      // a warm light passes slowly before the mouth, now to one side, now deeper in: it is the card's own, and nothing outside moves it
const tl = t + 2.8, lp = [-.02 + .66 * Math.sin(tl * .26 - .5) + .24 * Math.sin(tl * .61 + .4), .16 + .52 * Math.sin(tl * .197 + .9) + .14 * Math.sin(tl * .53), .46 + .20 * Math.sin(tl * .31 + 1.)], lampI = 3. + .45 * Math.sin(tl * .37);
      // the drop: it swells on the tip, lets go, strikes the golden crystal; the blow runs out through the cave
      const ph = (t + 5.6) % LP, FALL = 8.4, g = 4.6, tf = Math.sqrt(2 * (TIP[1] - HIT[1] - .05) / g), ring = ph > FALL + tf ? ph - FALL - tf : 0, at = new Float32Array(28); let pull = 1;
      if (ph < FALL) { const k = Math.min(1, ph / FALL), r = .068 * Math.pow(k, .45); at.set([TIP[0], TIP[1] - r * 1.05 - .02 * k, TIP[2] + .03, r]); pull = .35 + .65 * k; } else if (!ring) { const u = ph - FALL; at.set([TIP[0], TIP[1] - .091 - .5 * g * u * u, TIP[2] + .03, .068]); pull = Math.max(0, 1 - u * 5) + .25 * u; }
      else { if (ring < .5) for (let i = 1; i < 7; i++) { const a = i * 1.05 + .4, v = .34 + .16 * ((i * 7) % 3); at.set([HIT[0] + Math.cos(a) * v * ring * .8, HIT[1] + (.85 + .22 * ((i * 5) % 4)) * ring - .5 * g * ring * ring, HIT[2] + .05 + Math.sin(a) * v * ring * .6, .028 * (1 - ring / .5)], i * 4); } }
      const f = .42, zn = .06, zf = 5, lampM = K.mul([f, 0, 0, 0, 0, f, 0, 0, 0, 0, -(zf + zn) / (zf - zn), -1, 0, 0, -2 * zf * zn / (zf - zn), 0], [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -lp[0], -lp[1], -lp[2], 1]);
      gl.enable(gl.DEPTH_TEST); lampT.bind(); solids(lampM); lampT.done();
      const u = { vp, eye, lampP: lp, lampI, tm: t, tilt: [s.tilt.x, s.tilt.y], keyM, lampM, keyS: key.depth, lampS: lampT.depth, dep, ring, hang: ring > 0 ? Math.exp(-ring * 1.1) * Math.max(0, 1 - ring / 4) : 0, keyI: .94 + .07 * Math.sin(t * .13), px: 3.4 / s.W }, o = pic(s), wake = s.rest && waking(s, H, cy, ky), Q = { ...P }; if (wake) { Object.assign(u, wake); for (const k in PW) ready(PW[k]); const [x, , , t0] = wake.wkT, out = (wake.wkN > 0 || x > t0) && x < wake.end; if (wake.wkB[2] > 0) Q.rock = PW.rock; if (wake.wkS[3] && !wake.small) Q.big = PW.big; if (out) Q.gem = PW.gem, Q.big = PW.big, Q.wall = PW.wall; else if (wake.small) Q.gem = PW.gem; }
      o.bind([0, 0, 0, 1]); K.use(Q.rock, { ...u, alb, nrm, hgt }); rock.draw(Q.rock);
      gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); K.use(P.frame, { ...K.std(s), uPx: s.d * o.ss, alb, cy, ky, keyM, lampM, lampP: lp, lampI, keyS: key.depth, lampS: lampT.depth }); K.full(); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
      gl.colorMask(false, false, false, false); K.use(P.dep, { vp }); gems.draw(P.dep); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL);
      K.use(Q.gem, { ...u, data: dt }); gems.draw(Q.gem); K.use(Q.wall, u); cave.draw(Q.wall); gl.depthFunc(gl.LESS); o.done(); o.bind(null);
      gl.colorMask(false, false, false, false); K.use(P.dep, { vp }); great.draw(P.dep); gl.colorMask(true, true, true, true); gl.depthFunc(gl.LEQUAL); K.use(Q.big, { ...u, data: dt, pic: o }); great.draw(Q.big); gl.depthFunc(gl.LESS);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); K.use(P.drop, { vp, at, pull, tilt: u.tilt }); beads.draw(P.drop); gl.depthMask(true); gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST); o.done(); K.screen(); K.use(P.end, { ...K.std(s), pic: o }); K.full(); gl.blendFunc(gl.ONE, gl.ZERO);
    } };
  },
};
