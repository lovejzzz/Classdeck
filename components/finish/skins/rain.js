// Rain on a window at dusk: a street far out of focus, breath on the pane, and drops that hold the whole scene upside down. No simulation: every run is worked out from the clock.
export default { rate: 33, frag: `
// the street outside at 'p' (card widths); 'f' how sharp (0 as the eye sees it past the glass, 1 inside a drop)
vec3 street(vec2 p, float f){
  float y = p.y / 1.4, sd = floor(uSeed), side = fract(uSeed * .381) < .5 ? -1. : 1., s = mix(.11, .02, f);
  vec2 vp = vec2(.5 - side * (.16 + .12 * fract(uSeed * .77)), .445);                   // where the street runs away to
  vec3 c = mix(vec3(.105,.180,.300), vec3(.235,.300,.360), smoothstep(-.05, .38, y));   // the last light in the sky
  float far = (p.x - vp.x) * side, roof = .335 - .20 * smoothstep(.0, .75, far) - .16 * smoothstep(.0, .5, -far) + .018 * sin(p.x * 13. + uSeed);
  c = mix(c, vec3(.030,.055,.098), smoothstep(roof - s, roof + s * 1.3, y) * .88);      // houses down both sides
  c = mix(c, vec3(.052,.078,.115), smoothstep(.45, .56, y));                            // the wet road, with the sky in it
  c = mix(c, vec3(.026,.043,.071), smoothstep(.62, 1.02, y));
  float rip = (.55 * sin(p.y * 61. + 2.6 * sin(p.x * 7. + uSeed) + 1.9 * sin(p.y * 17.)) + .45 * sin(p.y * 143. - 3.1 * sin(p.x * 11.) + 2.3 * sin(p.y * 29. + uSeed))), lx = p.x + .006 * rip * (.4 + p.y);
  for (int i = 0; i < 10; i++){
    vec3 h = hash3(vec2(float(i), sd + 11.)), k = hash3(vec2(float(i) + 40., sd)); vec2 o; float R, g; vec3 t;
    if (i < 5) {                                                                        // the street lamps, one behind the other
      float d = 1. / (1. + .62 * float(i) + .3 * h.x);
      o = vp + vec2(side * .62 * d, -.30 * d - .01); R = .022 + .040 * d; t = vec3(1.,.43,.10); g = .26 + .95 * d * k.y * k.y + .22 * h.z;
    } else {                                                                            // windows, a shop, a car or two
      o = vp + vec2((h.x - .5) * .62 - side * .10, i < 8 ? -.03 - .20 * h.y : .02 + .02 * h.y); R = .013 + .026 * h.z; g = .10 + .60 * k.y * k.y;
      t = i == 9 ? vec3(1.,.13,.07) : k.x < .45 ? vec3(.50,.78,1.) : k.x < .8 ? vec3(1.,.66,.30) : vec3(.86,.93,1.);
    }
    o -= p; R = mix(R, R * .5, f); float r = length(o), e = R * mix(.34, .3, f);
    float disc = smoothstep(R + e, R - e, r) * (.84 + .20 * smoothstep(R * .2, R * .95, r));
    c *= 1. - disc * .82 * (1. - f) * (1. - t) * min(1., .35 + g);                      // (a pale sky would wash it out)
    c += t * g * (disc * mix(.78, 1.8, f) + .085 * exp(-r * r / (R * R * 7.)));         // the lamp, and its light in the mist
    if (i < 3 || i == 8) { float wd = R * 1.15 + .05 * max(p.y - .7, 0.); c += t * g * .17 * exp(-pow((lx - o.x - p.x) / wd, 2.)) * smoothstep(.62, .76, p.y) * exp(-max(p.y - .70, 0.) * 4.6) * (.80 + .20 * rip); }
  }
  return c;
}
// the runners: one to a lane; each gathers, lets go, sticks, goes on, and its track mists over again behind it. Only the outer two go all the way down
struct Lane { float dx, dy, R, w, gone, tr, id, i, go; };
Lane lane(vec2 q, float sd){ Lane L; const float lanes = 6.; vec2 g = vec2(q.x * lanes, q.y); L.i = floor(g.x); vec3 h = hash3(vec2(L.i, sd + 3.));
  float c = uT / (24. + 22. * h.x) + h.y, u = fract(c); L.id = floor(c); vec3 k = hash3(vec2(L.i + 9. * L.id, sd + 8.));
  float s = min(u / .62, 1.) * 7., st = min(floor(s), 6.), mid = step(.5, L.i) * step(L.i, 4.5); L.go = s - st;
  float y = mix(-.12, mix(1.14, .30 + .15 * k.x, mid) * uRes.y / uRes.x, (st + smoothstep(.50 + .3 * k.y, 1., L.go)) / 7.);   // stop and go
  L.R = max((.017 + .015 * k.z * k.z) * (1. - mid * smoothstep(.70, .97, u)), 1e-4);     // the ones that stay dry away
  float path = .5 + (k.x - .5) * .36 + .10 * sin(q.y * 9. + k.y * 9.) + .045 * sin(q.y * 23. + k.z * 9.);
  if (mid < .5) path += L.i < .5 ? -.12 : .12;
  L.dx = (g.x - L.i - path) / lanes; L.dy = q.y - y; L.gone = 1. - smoothstep(.62, .98, u);
  L.w = max(L.R, .012) * (.74 + .10 * sin(q.y * 60. + k.x * 9.));
  L.tr = smoothstep(L.w, L.w * .55, abs(L.dx)) * smoothstep(.004, -.012, L.dy) * exp(L.dy * 1.1) * L.gone;
  return L; }
vec3 skin(vec2 uv, vec2 px){
  vec2 q = px / uRes.x; float A = uRes.y / uRes.x, dev = uRes.x * uPx, sd = floor(uSeed);
  vec2 n = vec2(0.); float in_ = 0., size = 0., clear = 0.;               // where in a drop (-1..1), how much in one, how big it is; how clean the pane is
  { Lane L = lane(q, sd); float dx = L.dx, dy = L.dy, R = L.R, w = L.w; clear = L.tr;
    // beads left behind in the track
    float by = q.y * 34., bi = floor(by); vec3 b = hash3(vec2(bi, L.i + 17. * L.id)); float br = .0105 * b.x * b.x * smoothstep(.0, -.10, dy) * L.gone;
    vec2 bd = vec2(dx - (b.y - .5) * w * .7, (by - bi - .5) / 34.);
    if (br > .0012) { float r = length(bd * vec2(1., .85)) / br; in_ = sat((1. - r) * br * dev + .5); n = bd / br; size = br; }
    // the drop itself, drawn out above while it moves
    float mv = smoothstep(.5, .9, L.go) * .5; vec2 d = vec2(dx, dy < 0. ? dy * (.72 - .22 * mv) : dy * 1.04) / R; float r = length(d);
    float a = sat((1. - r) * R * dev + .5); if (a > 0.) { n = mix(n, d, a); size = mix(size, R, a); in_ = max(in_, a); }
  }
  // drops sitting on the glass: a few large, in knots with clear glass between; wiped where a runner has been
  for (int l = 0; l < 3; l++){ float N = l == 0 ? 6.3 : l == 1 ? 16. : 47., fl = float(l); vec2 g = (l == 2 ? rot(.61) * q : q) * N + fl * 7.3; g.x += hash(vec2(floor(g.y), 3. + fl)); vec2 i = floor(g), f = g - i - .5; vec3 h = hash3(i + sd * 5. + fl * 60.), h2 = hash3(i + 300. + sd);
    vec2 m = l == 2 ? q : q - f / N;                                       // the middle of this cell
    float knot = .5 + .5 * sin(m.x * 8.5 + sd + 1.7 * sin(m.y * 5. + sd * 2.)) * sin(m.y * 7.5 + sd * 1.3 + m.x * 3.);
    float word = smoothstep(.475, .535, m.y / A) * smoothstep(.97, .92, m.y / A) * smoothstep(.49, .33, abs(m.x - .5)); // kept off the words
    float many = l == 0 ? .30 * knot * step(word, .02) : l == 1 ? .80 * knot * knot * (1. - .94 * word) : .30 + .55 * knot;
    if (h.z > many) continue;
    float R = l == 0 ? .11 + .13 * h2.x * h2.x : l == 1 ? .07 + .27 * h2.x * h2.x * h2.x : (.07 + .20 * h2.x * h2.x * h2.x) * (1. - .75 * word);
    vec2 at = (h.xy - .5) * (.94 - 2.6 * R), d = f - at;
    if (dot(d, d) > R * R * 2.8) continue;
    float cl = clear; if (l < 2) { Lane L = lane(q - d / N, sd); cl = smoothstep(L.w + R / N, L.w * .5, abs(L.dx)) * smoothstep(.01, -.02, L.dy) * exp(L.dy * 1.1) * L.gone; } // a runner takes the drops it meets
    R *= 1. - smoothstep(.05, .45, cl);
    if (l == 2) d = d * rot(.61); d.x *= 1. + (h2.y - .5) * .4 + d.y / max(R, .02) * (h2.z - .5) * .34; d.y *= .92;
    if (l == 0) { float an = atan(d.y, d.x); d *= 1. + .13 * sin(an * 2. + h2.y * 9.) + .06 * sin(an * 3. + h2.z * 9.); } // large ones lose their roundness
    float a = R < .03 ? 0. : sat((1. - length(d) / R) * R / N * dev + .5); if (a > in_) { n = d / R; size = R / N; in_ = a; } }
  vec2 far = -uTilt * .085;                                                // the street is far behind the pane
  vec3 c = street(q + far, 0.);
  // breath on the glass: a pale even haze that the runs have cleared
  c = mix(c * 1.02, vec3(.115,.158,.215), .20 * (1. - .9 * clear) * (1. - .55 * smoothstep(.40, .85, uv.y)));
  if (in_ > 0.) {
    float r2 = min(dot(n, n), 1.), z = sqrt(1. - r2);
    vec2 look = vec2(q.x, .54) + far * .5 - n * vec2(.34, .46) * (.55 + .45 * r2);          // the whole street, upside down
    vec3 in3 = street(look, 1.) * (1.12 - .80 * r2 * r2) + .02;
    vec3 N3 = vec3(n, z); vec3 Lh = normalize(L1 + vec3(-uTilt * .7, 0.));
    float hi = smoothstep(.93, .985, dot(N3, normalize(Lh + vec3(0., 0., .35)))) * smoothstep(.0035, .008, size);
    in3 += vec3(.80,.90,1.) * hi * .55;
    c = mix(c, in3, in_ * smoothstep(.5, 1.7, size * dev) * .95);
  }
  return c * (1. - .22 * dot(uv - .5, uv - .5));
}` };
