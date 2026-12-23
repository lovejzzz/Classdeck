// Liquid metal, anodised: a few big poured folds that mirror a sky, a horizon and a floor; the colour turns with the slope, as it does on titanium.
export default { still: true, frag: `
vec3 skin(vec2 uv, vec2 px){
  vec2 o = hash2(vec2(uSeed, 3.)) * 60., p = px / uRes.x; vec4 r = vec4(hash2(vec2(uSeed, 6.)), hash2(vec2(uSeed, 12.)));
  vec3 V = eye(uv), Nc = leanN();
  // the pour: one slow field, folded once by another
  vec2 q = p * .80 + o; vec3 a = gnoise(q), b = gnoise(q + 31.7);
  mat2 J = mat2(1. + .55 * a.y, .55 * b.y, .55 * a.z, 1. + .55 * b.z);      // d(warped)/d(q)
  vec2 w = q + .55 * vec2(a.x, b.x); vec3 c = gnoise(w * .95 + 9.);
  vec2 dir = vec2(.42, .46) * vec2(r.x < .5 ? -1. : 1., 1.);
  float ph = c.x * .95 + dot(w, dir); vec2 gp = (c.yz * .90 + dir) * J; float m = length(gp);
  float th = ph * 2.6 * TAU + r.y * 6., calm = smoothstep(.32, .54, uv.y);
  float s1 = cos(th + .55 * sin(th));                                       // round backs, tighter valleys
  vec2 sl = gp / (.55 + m) * s1 * mix(.60, .25, calm);
  vec3 R = reflect(-V, normalize(Nc + vec3(-sl + a.zy * .03, 0.)));
  // what it mirrors, from the floor up: deep floor, hard horizon, bright low sky, darker high sky, a long lamp
  float h = dot(R.xy, vec2(-.30, -.954)) + .10 * calm, e = max(fwidth(h), .012);
  float L = mix(.52, .76, smoothstep(-.28, -.80, h));
  L = mix(L, .92, smoothstep(-.28 - e, -.26 + e, h)); L -= .20 * smoothstep(-.20, .34, h);
  L += .17 * smoothstep(.40 - e, .46 + e, h) * (1. - smoothstep(.52, .74, h)) - .13 * smoothstep(.60, 1., h);
  L = mix(L, .85 + .42 * (L - .85), calm);
  // the colour: one leading hue, its neighbours on the slopes, a far one where the metal is thickest
  float k = b.x * .8 + c.x * .35, x = (r.z < .34 ? -.01 : r.z < .67 ? .10 : -.14) + .15 * k + 1.5 * k * k * k + .17 * dot(R.xy, vec2(.8, -.5));
  x -= max(x - .19, 0.) * .85;                                                    // gold, never lime
  vec3 col = hue(x, L, .17 * (1. - .50 * smoothstep(.80, .95, L)) * (1. - .12 * calm));
  col += .05 * uPtr.z * exp(-dot(px - uPtr.xy * uRes, px - uPtr.xy * uRes) / (uRes.x * uRes.x * .10));
  return col;
}` };
