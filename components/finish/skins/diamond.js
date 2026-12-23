// Diamond: crushed stone settled in black lacquer. A scatter of clear cut stones over their own fine dust, all under a clear coat. A
// stone has a flat table and a ring of planes; as it turns, the light goes round them: one plane burns white, another a single pure colour.
export default { still: true, frag: `
// how much light plane 'th' of a stone sends you: 'ph' where the light stands round it, 'k' how much it is turned to you, 'z' its colour
vec3 plane(float th, float ph, float k, float z, float tint){
  float c = cos(th - ph), f = cos(th - ph - 2.3), w = pow(max(c, 0.), 5.), g = pow(max(f, 0.), 6.);
  return vec3(.030, .033, .042) + vec3(.15, .158, .185) * pow(.5 + .5 * cos(th * 2. + ph * 1.7), 2.) + w * k * vec3(1., 1.01, 1.04) + g * (1.25 - k) * tint * hue(z + th * .05, .78, .17); }
// one bed of stones: pitch 's' (page px), how full it is, how deep it lies
vec4 bed(vec2 px, float s, float fill, float deep, float k, vec2 h, float big){
  mat2 M = rot(k * 1.9 + uSeed); vec2 p = M * (px - uTilt * deep) / s + k * 41. + uSeed; p.x += hash(vec2(floor(p.y), k)) * 19.; vec2 id = floor(p), f = fract(p) - .5;
  fill -= dot(vec2(dFdx(fill), -dFdy(fill)) * uPx, f * M * s);                                   // how full it is at the stone's own place, so none is cut across
  vec3 r = hash3(id), q = hash3(id + 517.); if (q.x > fill) return vec4(0.);
  float R = mix(.24, .46, r.x * r.x) * (big > 0. ? 1. : .62), w = .7 / (s * uPx), l = R * mix(.72, 1., q.z); f -= (r.yz - .5) * (1. - 2. * R) * .96;
  vec2 g = f; g.x *= R / l; float d = -9., d2 = -9., t = 0., t2 = 0., a = q.y * TAU;             // six planes round it, no two stones alike
  for (float i = 0.; i < 6.; i++){ float j = hash(vec2(id.x * 7. + i, id.y + k)), th = a + (i + (j - .5) * .7) * 1.0472, e = dot(vec2(cos(th), sin(th)), g) - R * mix(.60, .80, fract(j * 7.3));
    if (e > d){ d2 = d; t2 = t; d = e; t = th; } else if (e > d2){ d2 = e; t2 = th; } }
  float cov = 1. - smoothstep(-w, w, d); vec2 n = (r.yz - .5) * 1.5 - h; float ph = r.y * TAU + dot(h, vec2(2.6, -2.2) * (.6 + q.z)), on = exp(-dot(n, n) * 3.4), z = r.x * 3.1 + ph * .10;
  vec3 c = plane(t, ph, on, z, 1.); c = mix(c, .5 * (c + plane(t2, ph, on, z, 1.)), 1. - smoothstep(0., w * 1.6, d - d2));
  float table = smoothstep(-R * .26 + w, -R * .26 - w, d);                                        // the flat top: a dim window, now and then a mirror
  c = mix(c, vec3(.030, .033, .044) + (.9 * exp(-dot(n, n) * 22.) + .16 * on) * vec3(1., 1.01, 1.05) + .055 * hue(z + .4 + dot(g, vec2(1.2)), .8, .15), table * big);
  vec2 o = f * M * s; float th = max(.45, .55 / uPx), gl = big * smoothstep(.40, .20, max(abs(p.x - floor(p.x) - .5), abs(p.y - floor(p.y) - .5))) * exp(-dot(n, n) * 15.);   // a stone in full light throws a short star
  return vec4(c * cov + gl * vec3(.95, .97, 1.) * (exp(-abs(o.y) / th) * exp(-abs(o.x) / 2.4) + exp(-abs(o.x) / th) * exp(-abs(o.y) / 2.4) + .10 * exp(-dot(o, o) * .05)), cov); }
vec3 skin(vec2 uv, vec2 px){
  float u = uRes.x / 300., asp = uRes.y / uRes.x; vec2 p = (uv - .5) * vec2(1., asp), lp = (uv - uPtr.xy) * vec2(1., asp);
  float s = uSeed * 1.31, flip = hash(vec2(uSeed, 6.)) < .5 ? -1. : 1., lit = uPtr.z * exp(-dot(lp, lp) * 9.), kind = floor(hash(vec2(uSeed, 12.)) * 2.999);
  float n1 = gnoise(uv * vec2(1.6, 1.9) + s).x, n2 = gnoise(uv * vec2(4.1, 4.6) - s).x, e, dens; p.x *= flip;
  // how they fell, one of three ways: a sweep round a corner, a loose slanting drift, a spill from the top corner
  if (kind < 1.) { vec2 q = p - vec2(.34, .16); e = length(q) - .66 - n1 * .13; dens = exp(-e * e * (e < 0. ? 130. : 26.)); }
  else if (kind < 2.) { e = p.y + .36 + p.x * .42 - n1 * .14; dens = exp(-e * e * 48.) * (.55 + .45 * smoothstep(-.6, .3, p.x + n1)); }
  else { e = length((p - vec2(.44, -.74)) * vec2(.82, 1.)) - n1 * .16; dens = smoothstep(.82, .10, e); dens *= dens; }
  dens *= 1. + .7 * n2; float top = smoothstep(-.02, -.21, p.y + (kind < 2. ? .19 : -.19) * p.x + n1 * .10 + n2 * .05); dens = sat(dens) * top;          // none of it reaches the words
  vec2 h = uTilt * 1.25 + p * vec2(flip, 1.) * .6 + lp * lit * .8; float D = sat(dens * 1.3); vec4 b;
  vec3 R0 = reflect(-eye(uv), leanN()); float win = lobe(R0, 7.);
  vec3 col = vec3(.0036, .0036, .0046) + vec3(.0045, .005, .0065) * dens + vec3(.0075, .0078, .0092) * win + .006 * lit;   // the lacquer: one soft window sliding over it
  b = bed(px, 4.3 * u, .82 * D, 7., 1., h, 0.); col = mix(col, b.rgb * .62, b.a * .85);
  b = bed(px, 7.5 * u, .50 * D, 4., 2., h, .3); col = mix(col, b.rgb * .9, b.a);
  b = bed(px, 13. * u, .42 * dens + .035 * top, 1.5, 3., h, .8); col = col * (1. - b.a) + b.rgb;
  b = bed(px, 24. * u, .34 * dens + .03 * top, -1., 4., h, 1.); col = col * (1. - b.a) + b.rgb;
  return col; }` };
