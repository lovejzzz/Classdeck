// Glitter: a silver sheet dusted with cut film. Fine flakes below, larger hexagons above, each at its own height and lean.
export default { still: true, frag: `
// one bed of hexagonal flakes: pitch 's' (page px), how full it is, how far it stands off the sheet, the colour here ('hu'), how much of it; rgb and cover
vec4 bed(vec2 px, float s, float fill, float deep, float k, vec2 h0, float hu, float fire){
  mat2 M = rot(k * 1.7 + uSeed); vec2 p = M * (px + uTilt * deep) / s + k * 37. + uSeed; vec2 id = floor(p), f = fract(p) - .5;
  fill -= dot(vec2(dFdx(fill), -dFdy(fill)) * uPx, f * M * s);                                  // how full it is at the flake's own place, so none is cut across
  vec3 r = hash3(id), q = hash3(id + 311.); float R = mix(.24, .49, r.x * r.x); f -= (r.yz - .5) * (1. - 2. * R);
  float t = q.x * 1.047; vec2 fr = rot(t) * f, g = abs(fr); float d = max(g.x, dot(g, vec2(.5, .866))) - R * .86, w = .6 / (s * uPx);
  float cov = (1. - smoothstep(-w, w, d)) * step(q.y, fill);
  vec2 n = (vec2(q.y / max(fill, .01), q.z) - .5) * 1.9, e = n - h0 + fr * .5;                 // how far it is from throwing the light at you
  float m = dot(e, e), spark = exp(-m * 24.), body = exp(-m * 1.7);
  float fold = fr.x * .8 + fr.y * .6; fold = fold / (R * 1.4) + .5 * smoothstep(-w, w, fold);      // cut film: a slight curl, and a crease that turns half of it
  vec3 c = hue(hu + (r.y - .5) * .30 + (e.x + e.y) * .22, .85, .125);
  vec3 col = mix(vec3(.48, .484, .502) + .40 * body + .15 * (fold - .25) * step(-.5, deep), c * (.62 + .50 * body + .12 * (fold - .25)), fire * smoothstep(.75, .35, r.z) * smoothstep(.06, .34, body));
  vec2 b = abs(p - id - .5); float glow = step(1.5, deep) * step(q.y, fill) * spark * .55 * exp(-max(d, 0.) * s / 1.1) * smoothstep(.5, .36, max(b.x, b.y));   // the brightest bleed a little
  cov = max(cov, glow);
  return vec4(col + spark * (c * .7 + .75), cov); }
vec3 skin(vec2 uv, vec2 px){
  float u = uRes.x / 300., asp = uRes.y / uRes.x; vec2 c = (uv - .5) * vec2(1., asp), lp = (uv - uPtr.xy) * vec2(1., asp);
  float lit = uPtr.z * exp(-dot(lp, lp) * 9.); vec2 h = uTilt * .95 + c * .5 + lp * lit * .8;
  float n = gnoise(uv * vec2(1.3, 1.7) + uSeed * 3.7).x, m = gnoise(uv * vec2(2.6, 3.1) - uSeed).x;
  float drift = smoothstep(.92, .02, uv.y + n * .34 + m * .12);             // poured from the top, thinning out below
  float fine = drift * mix(.22, 1., smoothstep(.80, .46, uv.y)); drift *= smoothstep(.57, .30, uv.y + (hash(vec2(uSeed, 6.)) < .5 ? -1. : 1.) * c.x * .24 + n * .16 + .02);
  float hu = c.x * .75 + c.y * .55 + n * .45 + uTilt.x * .9 - uTilt.y * .7 + hash(vec2(uSeed, 3.));
  float sheen = exp(-pow((c.x * .8 + c.y * .6 + .1 + uTilt.x * .9 + uTilt.y * .9 + n * .12) / .34, 2.));
  vec3 col = vec3(.565, .57, .59) + .17 * sheen; col = mix(col, vec3(.45, .455, .478) + .14 * sheen, drift * .8);
  float calm = mix(.26, 1., fine * .3 + drift * .7); vec4 b;
  b = bed(px, 1.9 * u, .60, -2., 1., h, hu, .5); col = mix(col, b.rgb, b.a * .7 * calm);
  b = bed(px, 2.5 * u, .55, -1., 5., h, hu, .5); col = mix(col, b.rgb, b.a * .8 * calm);
  b = bed(px, 3.6 * u, .85 * drift, 0., 2., h, hu, .6); col = mix(col, b.rgb, b.a * mix(.6, 1., drift));
  b = bed(px, 5.4 * u, .80 * drift, 2., 3., h, hu, .75); col = mix(col, b.rgb, b.a);
  b = bed(px, 8.5 * u, .34 * drift * drift, 4., 4., h, hu, .9); col = mix(col, b.rgb, b.a);
  return col * (.96 + .10 * sheen) + lit * .06; }` };
