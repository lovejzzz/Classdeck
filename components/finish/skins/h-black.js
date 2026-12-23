// Black: plain black board, lit softly by two lamps, with a few fine sparks that catch as it turns. `raw`: its colours are written as they show.
export default { still: true, raw: true, frag: `
float bh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 bh2(vec2 p){ float n = bh(p); return vec2(n, bh(p + n + 17.1)); }
float bn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y); }
vec3 skin(vec2 uv, vec2 px){
  float asp = uRes.x / uRes.y; vec2 T = uTilt * 1.8, au = uv * vec2(asp, 1.); float a = T.x * .2618, b = T.y * .2618;
  vec3 N = normalize(vec3(sin(a), sin(b), cos(a) * cos(b))); vec2 dd = (uv - uPtr.xy) * vec2(asp, 1.);
  N = normalize(N + vec3(dd * .35 * uPtr.z * exp(-dot(dd, dd) * 9.) * 1.6, 0.));                    // a soft dent under the pointer
  vec3 R = reflect(-normalize(vec3(-(uv - .5) * uRes, 1500.)), N);
  vec3 c = vec3(.03) + vec3(.05) * bn(uv * 300.) + vec3(.1) * (exp((dot(R, L1) - 1.) * 8.) + .55 * exp((dot(R, L2) - 1.) * 5.6));
  c += exp(-pow((dot(uv - .5, vec2(.8, 1.)) + T.x * .9 + T.y * .7) * 3.2, 2.)) * .05;               // the glare that slides across it
  vec2 g = au * 95., i = floor(g), f = fract(g), id = vec2(0.); float d1 = 8.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), q = o + bh2(i + o) * .8 + .1; float d = length(q - f); if (d < d1) { d1 = d; id = i + o; } }
  float fl = smoothstep(.16, 0., d1) * pow(max(0., 1. - length(R.xy * 2.4 - (bh2(id) - .5) * 1.6)), 10.);
  return c + (.7 + .5 * (.5 + .5 * cos(TAU * (bh(id) + vec3(0., .33, .67))))) * fl * .09; }` };
