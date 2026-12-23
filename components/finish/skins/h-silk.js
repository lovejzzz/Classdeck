// Silk: one length of satin hung in long folds. The cloth's height and slope are worked out together, so light slides along the folds.
export default { still: true, frag: `
vec3 skin(vec2 uv, vec2 px){
  float asp = uRes.y / uRes.x; vec2 p = (uv - .5) * vec2(1., asp); float s = uSeed * 1.37, sd = hash(vec2(uSeed, 5.));
  // the folds hang from a gather beyond one corner: 'a' runs across them, bent slowly by noise
  vec2 o = vec2(.95 + .5 * sd, -1.6), q = p - o; float r2 = dot(q, q), a = atan(q.y, q.x); vec2 da = vec2(-q.y, q.x) / r2;
  vec3 n1 = gnoise(p * vec2(1.05, .85) + s), n2 = gnoise(p * vec2(1.7, 1.3) - s * 1.9);
  float f = a * 17. + n1.x * 1.9 + n2.x * .35 + s; vec2 df = da * 17. + n1.yz * vec2(1.05, .85) * 1.9 + n2.yz * vec2(1.7, 1.3) * .35;
  float low = smoothstep(-.1, .40, p.y);                                                      // broad and shallow where the words are
  float A = .105 * (1. - .60 * low) * (1. + .45 * n2.x), B = .030 * (1. - .9 * low) * sat(.6 + 1.2 * n1.x);
  float s1 = sin(f), c1 = cos(f), k1 = sqrt(s1 * s1 + .05 + .2 * low);                         // round crests, tight valleys
  float g = 1.62 * f + n2.x * 2.; vec2 dg = 1.62 * df + n2.yz * vec2(1.7, 1.3) * 2.; float s2 = sin(g), k2 = sqrt(s2 * s2 + .06);
  vec2 dh = A * s1 * c1 / k1 * df + B * s2 * cos(g) / k2 * dg;
  float deep = exp(-s1 * s1 * 9.) * (1. - .75 * low) + .4 * exp(-s2 * s2 * 12.) * B / .03;
  vec2 lp = (uv - uPtr.xy) * vec2(1., asp); float lit = uPtr.z * exp(-dot(lp, lp) * 7.);
  vec3 L = leanN(), N = normalize(vec3(-dh, 1.) + vec3(L.xy * 1.45, 0.)), V = eye(uv);
  float a1 = sat(dot(N, normalize(L1 + V))), a2 = sat(dot(N, normalize(L2 + V)));
  float across = dot(N.xy, vec2(.79, -.61)), a3 = sat(N.z * .955 + .30 * sqrt(across * across + .004));        // two soft windows on the other diagonal, for when it leans away from the key and the fill
  float wide = min(1., pow(a1, 10.) + .55 * pow(a2, 14.) + .62 * pow(a3, 26.) * (1. - pow(a1, 10.))), tight = pow(a1, 90.), back = pow(a2, 40.), dif = .5 + .5 * dot(N, L1);
  float sl = dot(dh, normalize(df)), edge = smoothstep(.22, .85, abs(sl)) * (1. - .5 * low) * (.12 + .88 * smoothstep(.10, .55, pow(a1, 11.)));   // where the cloth turns away, its threads split the light
  vec3 ir = hue(.79 + .15 * sin(sl * 2.4 + n1.x * 1.6 + n2.x + uTilt.x * 2.6 - uTilt.y * 2.2 + sd * 6.), .95, .050);
  vec3 body = mix(vec3(.872, .868, .905), ir, edge);
  return (body * (.36 + .26 * dif + .40 * wide) + mix(vec3(1.), ir, .4) * back * .13 + vec3(1., .99, .97) * tight * .20) * (1. - vec3(.32, .345, .285) * deep) + lit * .10 * dif; }` };
