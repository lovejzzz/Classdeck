// Nacre: thin clear sheets grown one over another. Milk within, pink, green and lilac beside the shine and turning with the angle, silk over it.
export default { still: true, frag: `
vec3 skin(vec2 uv, vec2 px){
  vec2 o = hash2(vec2(uSeed, 5.)) * 60., p = px / uRes.x; float s = hash(vec2(uSeed, 9.)) < .5 ? -1. : 1.;
  vec3 V = eye(uv), Nc = leanN(); mat2 m = rot((.50 + .3 * hash(vec2(uSeed, 14.))) * s); vec2 along = vec2(0., 1.) * m, q = m * p;
  vec3 a = gnoise(q * vec2(.85, 1.25) + o);
  vec3 b = gnoise(m * (p + (Nc.xy - V.xy) * .14) * vec2(1.3, 2.6) + a.x * .8 + o + 20.);   // a deeper sheet: it slides under the first
  vec3 e = gnoise(q * vec2(1.6, 6.) + a.x * 2. + o + 33.);
  // growth lines: the edges of the sheets, gathered in a few places, almost none elsewhere
  float g = (q.y * 1.5 + a.x * .42) * 13. + e.x * .30 + b.x * .5, w = fwidth(g), k = fract(g);
  float some = smoothstep(.05, .75, b.x * .8 + a.x * .5 + .22) * (1. - smoothstep(.2, .55, w));
  float edge = (smoothstep(0., .8, k) * (1. - smoothstep(1. - max(.22, w * 1.6), 1., k)) - .5) * some;
  vec2 n = (a.yz * m) * .070 + (b.yz * m) * .040 + (e.yz * m) * .010 + along * edge * .030;
  vec3 R = reflect(-V, normalize(Nc + vec3(n, 0.)));
  // the lamp drawn out across the sheets: one broad band is always somewhere on the card
  float f = (dot(R.xy, along * .95 + vec2(.32, -.10)) + .06) * 6.2 + q.y * 2.7 + a.x * .8 + o.y;
  float silk = exp(3.2 * (cos(f) - 1.)), side = sin(f);
  // orient: pink on one side of the shine, sea green on the other, lilac far from it
  float t = side + .75 * b.x + .35 * e.x + edge * .5;
  vec3 milk = vec3(.95, .885, .82);
  vec3 ori = mix(mix(milk, vec3(1.02, .60, .69), smoothstep(-.02, -.75, t)), vec3(.52, .93, .79), smoothstep(.02, .75, t));   // through milk, never through grey
  ori = mix(ori, vec3(.66, .70, 1.03), .85 * smoothstep(.25, 1.25, .6 * b.x - cos(f) + .2 * a.x));
  float beside = side * side * .62 + .20 + .34 * b.x;                       // colour lies beside the shine, milk everywhere else
  vec3 col = mix(milk, ori, clamp(beside * .80, .08, .74) * (1. - .55 * silk));
  col *= .885 + .20 * silk + .055 * edge + .020 * e.x;
  vec2 pd = px - uPtr.xy * uRes; col *= 1. + .07 * uPtr.z * exp(-dot(pd, pd) / (uRes.x * uRes.x * .12));
  return col;
}` };
