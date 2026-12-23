// Daylight through a glass prism on pearly paper: a white beam comes in from the side, bends in the glass and leaves opened into its colours.
export default { rate: 66, frag: `
// the fan: from 'o', between two angles (rgb its colour, a how much of it)
vec4 fan(vec2 p, vec2 o, float a0, float wd, float str){ vec2 d = p - o; float r = length(d), x = (atan(d.y, d.x) - a0) / wd, soft = .035 + .010 / max(r * wd, .02);
  float in_ = smoothstep(-soft, soft, x) * (1. - smoothstep(1. - soft * 1.6, 1. + soft * 1.6, x)), ca = exp(-pow((x - .03) / .035, 2.)) + .7 * exp(-pow((x - .97) / .04, 2.)) + .30 * exp(-pow((x - .36) / .022, 2.));
  float s = 1. - sat(x), hu = 1. - s * sqrt(s); vec3 col = hue(mix(-.015, .87, hu), .86, .130);
  return vec4(mix(col, vec3(1.), sat(.30 * ca + .55 * exp(-r * 9.))), in_ * str * (.30 + .72 * exp(-r * .95))); }
float tri(vec2 p, float r){ const float k = 1.7320508; p.x = abs(p.x) - r; p.y += r / k; if (p.x + k * p.y > 0.) p = vec2(p.x - k * p.y, -k * p.x - p.y) * .5; p.x -= clamp(p.x, -2. * r, 0.); return -length(p) * sign(p.y); }
float ln(float d, float w){ return exp(-d * d / (w * w)); }
vec3 skin(vec2 uv, vec2 px){
  float A = uRes.x / uRes.y; vec3 h = hash3(vec2(floor(uSeed * 3.3), 12.)), h2 = hash3(vec2(floor(uSeed * 3.3), 32.)); float t = uT * .12, mir = h2.x < .5 ? 1. : -1.;
  vec2 p = vec2((mir > 0. ? uv.x : 1. - uv.x) * A, uv.y), T = uTilt * vec2(mir, 1.);                      // in some it comes from the right
  float g = gnoise(p * vec2(1.3, .9) + h.xy * 30. + vec2(t * .10, T.x * .5)).x, sw = sin(t) * .5 + sin(t * .61 + 2.) * .5;
  vec3 c = hue(.80 + g * .42 + T.x * .30 + T.y * .2 + uv.x * .2, .930, .030);
  // the prism stands a little left of the icon; its far end shows behind it, and slides as the card leans
  vec2 pc = vec2(.245 + .02 * h.y, .47 + .06 * (h.x - .5)); float r = .262; mat2 M = rot(-.10 + .26 * h.y + T.x * .05); vec2 q = M * (p - pc); q.y = -q.y;
  vec2 far = vec2(.034, .026) + T * vec2(-.055, .055); float dt = tri(q, r) - .014, db = tri(q - far, r * .97) - .014, un = min(dt, db);
  vec2 i1 = pc + vec2(-.40 * r, -(.30 + .10 * h2.y) * r) * M, i2 = pc + vec2(.46 * r, -.36 * r) * M;               // where the light goes in and where it comes out
  float a = .10 + .16 * h.z + .03 * sw + T.x * .22 + T.y * .14, wd = .50 + .025 * sin(t * .7 + 1.) - T.x * .08, bx = max(p.x - i2.x, 0.); vec2 pb = p - vec2(0., .07 * bx * bx);
  float aa = .8 / (uPx * uRes.y), out_ = smoothstep(-aa, aa, un);
  // its shadow on the paper, light let through in the middle of it
  vec2 sq = q + vec2(-.030, .045); float sh = tri(sq, r) - .02; c *= 1. - vec3(.115, .10, .045) * smoothstep(.07, -.06, sh) * (1. - .55 * smoothstep(-.02, -.14, sh));
  vec4 f2 = fan(pb, i2, a + wd * 1.25, .34, .20), f1 = fan(pb, i2, a, wd, 1.); c = mix(c, f2.rgb, f2.a); c = mix(c, f1.rgb, f1.a);
  // the beam coming in
  vec2 dir = normalize(vec2(1., -.30 - .16 * h2.z - T.y * .1)), bd = p - i1; float bn = dot(bd, vec2(-dir.y, dir.x)), in1 = smoothstep(.02, -.02, dot(bd, dir));
  float bw = .017; vec3 oc = mix(c, c * vec3(.90, .89, .945), (ln(abs(bn) - bw * 2.1, bw * .9)) * in1 * .8); oc = mix(oc, vec3(1., .985, .95), smoothstep(bw * 1.45, bw * .8, abs(bn)) * in1 * .97);
  c = mix(c, oc, out_);
  if (un < aa){                                                                                          // within the glass
    vec2 bdy = p + q * vec2(.10, -.10); float g2 = gnoise((bdy + T * .10) * 3.2 + h.yz * 20.).x;
    float th = sat(-un / .15); vec3 gc = mix(lin(vec3(.735, .790, .945)), lin(vec3(.965, .955, .990)), sat(.30 + .75 * smoothstep(0., .8, th) + g2 * .40 + q.x * .8 + T.x * .6)); gc = mix(gc, hue(.80 + g2 * .5 - T.x * .5 + q.y, .93, .045), .45);
    float side = smoothstep(-aa, aa, dt); gc = mix(gc, gc * vec3(.90, .925, .985), side * .8);                                      // the long face going back
    gc *= 1. - .16 * ln(db + .004, .006) * (1. - side); gc += (1. - gc) * .30 * ln(db + .013, .005) * (1. - side);                    // the far end's edges, seen through
    float gx = sat(dot(p - i1, i2 - i1) / dot(i2 - i1, i2 - i1)); vec2 mp = mix(i1, i2, gx); float bi = dot(p - mp, normalize(vec2(-(i2 - i1).y, (i2 - i1).x))), wi = .018 + .016 * gx;
    vec3 sp = hue(sat(bi / wi * .5 + .5) * .84, .90, .095); gc = mix(gc, mix(vec3(1.), sp, smoothstep(.15, 1., gx) * .85), smoothstep(wi * 1.3, wi * .6, abs(bi)) * .85 * (1. - side));
    vec2 rq = q - vec2(.05 - T.x * .2, -r * .36 + T.y * .06); float cau = ln(rq.y - rq.x * .34 - rq.x * rq.x * 1.3, .004 + .05 * abs(rq.x + .06)) * smoothstep(r * .55, 0., abs(rq.x)); gc += (1. - gc) * cau * .6;       // a caustic along the foot
    float ed = ln(dt + .004, .0045), lit = sat(.45 + g2 * .6 - q.x * 1.3 + q.y * .8 - T.x * .8 - T.y * .5); gc = mix(gc, gc * vec3(.78, .84, .95), .55 * ln(dt + .012, .007)); gc += (1. - gc) * ed * (.25 + .55 * lit);
    gc *= 1. - .13 * smoothstep(-.006, 0., un); c = mix(gc, c, out_); }
  vec2 e = (uv - uPtr.xy) * vec2(A, 1.) / .42; c += (1. - c) * .3 * uPtr.z * exp(-dot(e, e));
  return c * .985; }` };
