// Ink: dark ink blooming slowly in milky water, on a soft grain. `raw`: its colours are written as they show.
export default { raw: true, frag: `
float ih(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float inz(vec2 p){ vec2 i = floor(p), f = fract(p), u = f * f * (3. - 2. * f); return mix(mix(ih(i), ih(i + vec2(1., 0.)), u.x), mix(ih(i + vec2(0., 1.)), ih(i + vec2(1.)), u.x), u.y); }
float ifb(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 5; i++){ v += a * inz(p); p = p * 2.03 + vec2(1.7, 9.2); a *= .5; } return v; }
vec3 skin(vec2 uv, vec2 px){
  const vec3 MILK = vec3(236., 232., 224.) / 255., INK = vec3(20., 24., 42.) / 255., BLUE = vec3(58., 90., 160.) / 255.;
  vec2 p = px * .007, q = vec2(ifb(p + vec2(0., uT * .05)), ifb(p + vec2(5.2, 1.3) - uT * .04));
  float ink = smoothstep(.38, .8, ifb(p * .9 + 3. * q - vec2(0., uT * .015))), edge = smoothstep(.3, .45, ink) * (1. - smoothstep(.45, .7, ink));
  vec3 c = mix(MILK * (.96 + .06 * ifb(px * .02)), INK, ink * .92) + BLUE * edge * .18;
  c *= 1. - .38 * pow(length((uv - .5) * vec2(1.1, .9)) * 1.25, 2.2); c += (ih(px + fract(uT * 7.) * 91.) - .5) * .045;
  return pow(max(c, 0.), vec3(1. / 1.05)); }` };
