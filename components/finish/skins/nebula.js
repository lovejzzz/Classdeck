// One luminous cloud on one side, lilac and rose with light inside it, over a pastel periwinkle sky; haze behind and before it, a few soft stars.
export default { rate: 66, frag: `
vec3 skin(vec2 uv, vec2 px){
  float A = uRes.x / uRes.y; vec2 T = uTilt; float s0 = floor(uSeed * 3.3); vec3 h = hash3(vec2(s0, 6.)), h2 = hash3(vec2(s0, 16.)); float t = uT * .012, sg = h.x < .5 ? -1. : 1.;
  vec2 p = vec2((uv.x - .5) * A * sg, uv.y - .5), L = normalize(vec2(-.55 * sg, -.8) - T * vec2(sg, 1.) * 1.2); vec2 Ts = T * vec2(sg, 1.);   // the cloud is on the right of its own frame
  // sky, and the far haze in it
  float hz = gnoise(p * vec2(1.0, 1.3) + h.yz * 40. + Ts * .04 + t * .4).x;
  vec3 c = mix(lin(vec3(.735, .755, .970)), lin(vec3(.845, .770, .965)), smoothstep(-.35, .55, hz + p.x * .35)); c = mix(c, lin(vec3(.955, .80, .915)), smoothstep(.05, .75, hz + p.x * .25 - p.y * .5) * .7);
  // the cloud: rounded heaps, large to small
  vec2 o = vec2(.47 + .10 * h.y, .06 + .16 * (h.z - .5)); vec2 q = p - o + Ts * .055; vec2 e = rot(-.35 - .35 * h2.x) * q; e.x *= e.x < 0. ? .92 : 1.25; float env = 1. - length(e * vec2(1.25, 2.05));
  vec2 r = q * 2.1 + h2.xy * 60. + vec2(t, -t * .5); r += .22 * gnoise(r * .7 + 9.).yz * .5; float a = .5, b = 0.; vec2 g = vec2(0.); mat2 m = mat2(1.6, 1.2, -1.2, 1.6), mi = mat2(1.);
  for (int i = 0; i < 4; i++){ vec3 n = gnoise(r); float v = sqrt(n.x * n.x + .012); b += a * (1. - v * 1.9); g -= a * (n.x / v * 1.9) * (n.yz * mi) * (i == 0 ? 1. : i == 1 ? .42 : .13); r = m * r + 7.7 + Ts * .05; mi = m * mi; a *= .47; }
  b = .9 - b; g = -g;                                                                       // heaps with creases between them
  float d = env * 1.35 + (b - .52) * .95, dn = smoothstep(-.02, .42, d), core = smoothstep(.25, 1.25, d); 
  float lit = dot(g, -L) ; lit = -lit / (1. + abs(lit));
  vec3 cl = mix(lin(vec3(.785, .685, .965)), lin(vec3(1., .750, .880)), smoothstep(.0, .6, d + hz * .25)); cl = mix(cl, lin(vec3(1., .905, .945)), core * .85);
  cl *= 1. + .16 * max(lit, 0.); cl = mix(cl, lin(vec3(.80, .665, .945)), sat(-lit) * (.75 - .35 * core));
  c = mix(c, cl, dn * .93); c += (1. - c) * vec3(1., .80, .90) * .22 * exp(-dot(q, q) * 3.2);     // its light on the haze round it
  // stars, most of them in the open part
  for (int i = 0; i < 7; i++){ vec3 k = hash3(vec2(s0 + 70., float(i))); float big = i < 2 ? 1. : 0.; vec2 at = vec2((-.5 + (float(i) + .2 + .6 * k.x) / 7. * .92) , (i % 2 == 0 ? -.44 + .30 * k.y : .14 + .30 * k.y));
    if (i == 1) at = vec2(-.36 + .06 * k.x, .02 + .1 * k.y); vec2 sp = (vec2((uv.x - .5) * sg, uv.y - .5) - at) * uRes + Ts * (1. + 3. * k.z); float l = length(sp), rr = max(.6 + .5 * big + .35 * k.z, .7 / uPx), tw = .86 + .14 * sin(uT * (.35 + .3 * k.z) + k.x * 40.);
    c += (1. - c) * (exp(-l * l / (rr * rr)) * .95 + exp(-l / (1.8 + 3.2 * big)) * (.18 + .34 * big)) * tw * (1. - dn * .7); }
  // a thin veil in front of everything
  float vl = gnoise(p * vec2(.9, 1.7) + h2.yz * 50. + Ts * .22 - t * .8).x; c = mix(c, lin(vec3(.90, .83, .985)), smoothstep(.0, .75, vl) * .42);
  vec2 f = (uv - uPtr.xy) * vec2(A, 1.) / .42; c += (1. - c) * .2 * uPtr.z * exp(-dot(f, f));
  return c * .97; }` };
