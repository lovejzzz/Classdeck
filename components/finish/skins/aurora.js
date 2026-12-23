// Curtains of pastel light: two sheets hung one behind the other over a paler glow. Each swings in close folds, brighter where it turns
// and more of it is in the line of sight; fine rays climb from its hem, mint to sky to violet to pink, with a breath of rose under it.
export default { rate: 80, frag: `
vec3 skin(vec2 uv, vec2 px){
  float A = uRes.x / uRes.y; vec2 p = vec2(uv.x * A, uv.y), T = uTilt; vec3 h = hash3(vec2(floor(uSeed * 3.3), 2.)), h2 = hash3(vec2(floor(uSeed * 3.3), 22.)); float dir = h.x < .5 ? -1. : 1.;
  float wash = gnoise(p * vec2(.7, .5) + h.yz * 40. + T * .15 + uT * .004).x;
  vec3 c = mix(lin(vec3(.715, .705, .955)), lin(vec3(.725, .835, .972)), smoothstep(.1, 1., uv.y + wash * .4)); c = mix(c, lin(vec3(.880, .735, .945)), sat(.50 + wash * .9 - uv.y * .5));
  float gl = smoothstep(.55, 1.15, uv.y + .16 * dir * (uv.x - .5) + wash * .15); c = mix(c, lin(vec3(.735, .945, .935)), gl * .75);             // light from below the picture
  for (int i = 0; i < 2; i++){ float z = float(i), t = uT * (.007 + .002 * z), x = p.x + T.x * (.05 + .11 * z), o = h2[i] * 70.;
    vec2 n = gnoise(vec2(x * (1.3 - .25 * z) + o, t + z * 5.)).xy;
    float ph = x * (8.2 - z * 1.8) + o + n.x * 4.2 + t * 1.4, sn = sin(ph), cs = cos(ph);                     // where along its folds
    float hem = (i == 0 ? .43 : .76) + (.036 + .022 * z) * sn + dir * (i == 1 ? -.26 : .20) * (uv.x - .5) + .15 * n.x + T.y * (.03 + .07 * z);
    float turn = .58 + .62 * exp(-pow((cs - .30) / .60, 2.)) + .25 * sn * sn; turn *= .62 + .55 * smoothstep(-.5, .5, gnoise(vec2(x * .9 + o + 30., t)).x);
    float ra = gnoise(vec2(ph * 1.5, t * 2. + z)).x, rb = gnoise(vec2(ph * 3.9 + 7., t * 3.)).x;
    float v = hem - uv.y + ra * .030 + rb * .016, up = max(v, 0.), sf = .020 + .010 * z;
    float d = smoothstep(-sf, sf * 2.4, v) * (exp(-up * 8.) * .70 + exp(-up * (2.0 - .45 * ra)) * .60) * (1. + .44 * ra + .46 * rb) * turn * (i == 1 ? 1. : .80);
    float k = up * 1.9; vec3 col = mix(hue(.445 + .02 * z, .955, .066), hue(.62, .895, .085), smoothstep(.03, .42, k)); col = mix(col, hue(.86, .84, .125), smoothstep(.30, .70, k)); col = mix(col, hue(.985, .885, .115), smoothstep(.62, 1.05, k));
    c = mix(c, lin(vec3(.955, .745, .925)), .30 * exp(-pow((v + .06) / .06, 2.)) * smoothstep(sf, -sf, v) * min(turn, 1.));   // the rose under the hem
    c = mix(c, col, sat(1. - exp(-d * 1.4)) * .90); }
  vec2 e = (uv - uPtr.xy) * vec2(A, 1.) / .42; c += (1. - c) * .25 * uPtr.z * exp(-dot(e, e));
  return c * .985; }` };
