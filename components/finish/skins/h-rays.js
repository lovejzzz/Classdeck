// Rays: a sunburst stamped in silver foil. Each ray is one ruled facet with its own lie, so they take the light in turn; only those
// whose rules happen to split it towards you carry colour. Where the words sit the die is cut shallow.
export default { still: true, frag: `
// one facet: silver, a white glare and (elsewhere) a band of split light that both run along it as the card leans
vec3 facet(float id, float mid, vec2 p, float r, vec2 lean, float s, float far){
  vec3 h = hash3(vec2(id, s)); float t = mid + (h.x - .5) * 1.2; vec2 g = vec2(cos(t), sin(t));   // across its rules
  float x = dot(lean, g), at = r / 300., b = (at - .34 - (h.y - .5) * 1.65 + x * 1.5) / .25, on = exp(-b * b);
  float gl = (at * .55 - .16 + (h.z - .5) * 1.0 - x * 1.25) / .24, glare = exp(-gl * gl), w = 1. / (2.6 * uPx * uRes.x / 300.);
  float rule = sin(TAU * dot(p, g) / 2.6) * (1. - smoothstep(.22, .42, w)), tone = mix(.725, .655, far) + (.10 * (h.x - .5) - .10 * at * (1. - glare) + .25 * glare) * far;
  vec3 c = hue(.75 + .23 * sin(mid + b * .5 + (h.z - .5) * 1.2 + lean.x * 1.7 - lean.y * 1.4 + hash(vec2(s, 8.)) * 6.), .90, .088);
  return mix(vec3(tone * .995, tone, tone * 1.03), c * (1. + .10 * on), on * .82 * far) * (1. + (.035 + .06 * max(on, glare)) * rule * far); }
vec3 skin(vec2 uv, vec2 px){
  float u = uRes.x / 300., asp = uRes.y / uRes.x; vec2 p = (px - uRes * vec2(.5, .36)) / u; float r = length(p) + 1e-3, a = atan(p.y, p.x), w = 1. / (uPx * u);
  vec2 lp = (uv - uPtr.xy) * vec2(1., asp); float lit = uPtr.z * exp(-dot(lp, lp) * 7.); vec2 lean = uTilt + lp * lit * .5;
  float s = floor(uSeed), turn = hash(vec2(s, 9.)), N = 14. + 2. * floor(hash(vec2(s, 4.)) * 2.99);
  float v = (a / TAU + turn) * N, k = floor(v), f = v - k;                                    // sectors, each cut wide / hair / middle / narrow
  vec4 cut = vec4(0., .42, .50, .82); float i = f < cut.y ? 0. : f < cut.z ? 1. : f < cut.w ? 2. : 3.;
  float e0 = i < 1. ? 0. : i < 2. ? cut.y : i < 3. ? cut.z : cut.w, e1 = i < 1. ? cut.y : i < 2. ? cut.z : i < 3. ? cut.w : 1.;
  k = mod(k, N); float id = k * 4. + i, M = N * 4., arc = r * TAU / N, d0 = (f - e0) * arc, d1 = (e1 - f) * arc;
  float side = d0 < d1 ? -1. : 1., d = min(d0, d1), far = 1. - .74 * smoothstep(28., 118., p.y), mid = (k + .5 * (e0 + e1)) * TAU / N - turn * TAU;
  vec3 c = facet(id, mid, p, r, lean, s, far), o = facet(mod(id + side + M, M), mid + side * .1, p, r, lean, s, far);
  c = mix(c, o, .5 * (1. - smoothstep(0., w, d)));
  float groove = (1. - smoothstep(w * .5, w * .5 + .9, d)) * smoothstep(26., 80., r); c *= 1. - groove * (side < 0. ? .13 : -.09) * far;   // the die's edge: a dark side, a bright side
  // the centre: the rays run out into fine rings turned on a lathe, which throw two opposite fans of light that wheel round as it leans
  vec2 er = p / r, to = normalize(vec2(-.60, -.80) + lean * 2.4); float fan = dot(er, to), q = fan * fan; q = q * q * (1. - .4 * step(fan, 0.));
  float ring = sin(TAU * r / 2.4) * (1. - smoothstep(.22, .42, w / 2.4)), disc = smoothstep(30., 11., r);
  vec3 m = vec3(.60, .604, .622) + (.33 * q + .10 * smoothstep(9., 0., r)) + (.03 + .06 * q) * ring;
  c = mix(c, vec3(.71, .714, .735), .55 * smoothstep(70., 22., r)); c = mix(c, m, disc);
  return c + lit * .05; }` };
