// Northern lights in foil: a ribbon of rays that sweeps slantwise up the night and fades out, others fainter behind it, a few stars.
export default { rate: 100, frag: `
float rays(float x, float s, float w){ float i = floor(x), f = x - i;  // along the hem only; 'w' slowly turns each ray up and down
  return 2.4 * mix(sin(hash(vec2(i, s)) * TAU + w) * f, sin(hash(vec2(i + 1., s)) * TAU + w) * (f - 1.), f*f*(3.-2.*f)); }
vec3 skin(vec2 uv, vec2 px){
  vec2 o = hash2(vec2(uSeed, 3.)) * 60., p = px / uRes.x; vec3 R = reflect(-eye(uv), leanN());
  float t = uT * .035, y = p.y; vec4 h4 = vec4(hash2(vec2(uSeed, 31.)), hash2(vec2(uSeed, 37.)));
  float dir = h4.x < .5 ? -1. : 1.;                                          // which way the ribbon climbs
  vec3 col = mix(vec3(.0045, .008, .024), vec3(.0022, .0032, .009), smoothstep(.1, 1.1, y));
  // stars
  vec2 sp = (px + uTilt * 5.) / 17., id = floor(sp); vec3 h = hash3(id + o);
  float sd = length((fract(sp) - .2 - .6 * h.xy) * 17.), sr = max(.55, .62 / uPx);
  float star = h.z > .72 ? exp(-sd * sd / (sr * sr)) * (.12 + 1.4 * pow((h.z - .72) / .28, 6.)) : 0.;
  col += star * vec3(.55, .62, .8) * .8 * (1. - smoothstep(.55, 1.2, y));
  vec3 au = vec3(0.);
  for (int i = 0; i < 3; i++) { float k = float(i);
    vec2 par = uTilt * (.09 - .035 * k);
    float yy = y + par.y, x = (p.x - .5 + par.x) * (1. + .22 * (yy - .5)) * (1.2 + .3 * k) + o.x + k * 13.7; // rays lean together high up
    vec3 f = gnoise(vec2(x * 1.7 + t * .5, o.y + k * 5. + t)); vec3 f2 = gnoise(vec2(x * 4.3, o.y + 9. + k * 3. - t * 1.3));
    float s = x + .16 * f.x + .05 * f2.x, fold = 1. / (.35 + abs(1. + .272 * f.y + .215 * f2.y));             // where the cloth turns edge on it glows
    float along = (p.x - .5 + par.x) * dir * (k == 1. && h4.w < .35 ? -.6 : 1. - .15 * k);              // -.5 its low, near end; .5 where it goes up and away
    float base = .49 - .17 * k - (.50 + .22 * h4.y) * along + (k == 0. ? .070 : .13) * f.x + .022 * f2.x, far = smoothstep(-.35, .55, along + .16 * f.x + .1 * k); base = .68 - log(1. + exp((.68 - base) * 14.)) / 14.;
    float here = 1. - .92 * smoothstep(-.02, .46, along + .22 * f2.x * (1. - .4 * k) - .16 * h4.z + .06);   // it thins out along its length
    here *= .30 + 1.05 * exp(-pow((along + .20 - .25 * h4.w + .12 * f.x) / .20, 2.));             // one bright fold leads
    if (k > 0.) { float on = smoothstep(.12, .42, fract(h4.z * 7. + k * .41)); if (on < .01) continue; here *= on * .75; }                    // one, two or three of them
    au += vec3(.010, .075, .045) * (1. - .9 * smoothstep(-.5, .55, along)) * exp(-pow((yy - base - .03) / .22, 2.)) * (k == 0. ? .26 : .1);   // the air under it
    if (yy > base + .16) continue;                                                                               // below the hem: no rays to work out
    float ray = rays(s * 11., k, yy * 1.6 + t * 3.5) * .6 + rays(s * 31., k + 9., yy * 2. - t * 5.) * .4;
    float u = (base + .016 * ray - yy) / ((.37 + .13 * ray) * mix(1., .40, far));                                                     // height above the hem
    float hem = smoothstep(-.17, .14, u), lit = hem * exp(-max(u, 0.) * 2.3) * (1. - smoothstep(.75, 1.7, u)) * (.10 + .60 * exp(1.7 * ray)) ;
    lit = max(lit, 0.) * fold * here * 1.9 * (1. - .24 * k);
    float turn = u * .9 + R.x * .7 - R.y * .4;
    vec3 c = mix(vec3(.05, .85, .40), vec3(.08, .55, .80), smoothstep(.0, .45, turn));
    c = mix(c, vec3(.42, .17, .95), smoothstep(.25, .85, turn)); c = mix(c, vec3(1.05, .09, .30), smoothstep(.70, 1.25, turn));
    au += c * lit;
  }
  vec2 pd = px - uPtr.xy * uRes; au *= 1. + .35 * uPtr.z * exp(-dot(pd, pd) / (uRes.x * uRes.x * .12));
  col += (1. - exp(-au * 1.35)) * .88;
  return col;
}` };
