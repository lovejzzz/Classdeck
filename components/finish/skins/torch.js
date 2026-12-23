// A torch passing over a gilt engraving in the dark: a globe in its meridian ring, among engraved stars. The pointer (or the lean) carries the light.
export default { still: true, frag: `
const uint LAND[120] = uint[120](503316480u,510u,0u,4009754624u,1050623u,0u,0u,2047u,16129u,479068224u,1022u,33554428u,1946157040u,4092592252u,4294967295u,1644167152u,4292608028u,4294967295u,411041760u,4292739072u,536870911u,4194295808u,4290805760u,69206015u,4227842048u,4294885377u,2097151u,2147467264u,4294934530u,2097151u,2147450880u,3741286400u,1048575u,536838144u,3757629440u,2359295u,268402688u,4286627840u,2293759u,134152192u,4261920768u,589823u,134086656u,4294959104u,65535u,3670016u,3221221376u,65535u,70778880u,4294963200u,32760u,32505856u,2147479552u,3704u,25165824u,536868864u,72720u,1644167168u,536866816u,71696u,4160749568u,536862721u,1024u,4160749568u,268173315u,18432u,4160749568u,133955591u,57344u,4160749568u,133693471u,3688448u,4160749568u,133693567u,14688256u,4160749568u,133693503u,0u,4026531840u,402128959u,4980736u,3758096384u,335020063u,8323072u,3758096384u,300941343u,16744448u,3758096384u,32505863u,33538048u,3758096384u,15728647u,33538048u,3758096384u,6291459u,15761408u,4026531840u,1u,1086324736u,1879048192u,0u,1073741824u,805306368u,0u,536870912u,805306368u,0u,0u,536870912u,0u,0u,0u,0u,0u,0u,0u,0u,0u,0u,0u);                                     // the world, a cell every 3.75 degrees, from 84.375 N
float land(ivec2 c){ if (c.y < 0 || c.y > 39) return 0.; c.x = (c.x + 192) % 96; return float((LAND[c.y * 3 + c.x / 32] >> uint(c.x % 32)) & 1u); }
// how much land there is about here (.5 is the coast) and its slope, smooth between the cells
vec3 coast(vec2 p){ vec2 i = floor(p), f = p - i; ivec2 c = ivec2(i);
  vec3 wx = vec3(.5*(1.-f.x)*(1.-f.x), .5 + f.x*(1.-f.x), .5*f.x*f.x), wy = vec3(.5*(1.-f.y)*(1.-f.y), .5 + f.y*(1.-f.y), .5*f.y*f.y);
  vec3 dx = vec3(f.x-1., 1.-2.*f.x, f.x), dy = vec3(f.y-1., 1.-2.*f.y, f.y), s = vec3(0.);
  for (int j = 0; j < 3; j++){ vec3 r = vec3(land(c + ivec2(-1, j-1)), land(c + ivec2(0, j-1)), land(c + ivec2(1, j-1))); float a = dot(r, wx); s += vec3(a * wy[j], dot(r, dx) * wy[j], a * dy[j]); }
  return s; }
float ink(float d, float w){ return sat((w - d) * uPx + .5); }            // a line 'w' page pixels to each side, 'd' away from it
float seg(vec2 p, vec2 a, vec2 b){ vec2 d = b - a; return length(p - a - d * sat(dot(p - a, d) / dot(d, d))); }
vec3 skin(vec2 uv, vec2 px){
  vec2 q = px / uRes.x; float A = uRes.y / uRes.x, W = uRes.x;
  // the torch
  vec2 T = mix(vec2(.44, .215) + uTilt * vec2(.42, .40), uPtr.xy, uPtr.z) * vec2(1., A); vec2 to = T - q; float td = length(to);
  float beam = exp(-pow(td / .235, 2.)) + .10 * exp(-td * 4.2);
  beam += .10 * exp(-pow((td - .265) / .034, 2.)) * (.7 + .3 * sin(atan(to.y, to.x) * 3. + 1.)); // the ring every torch has
  vec3 lamp = mix(vec3(1.,.70,.40), vec3(1.,.86,.66), exp(-td * td * 26.));
  vec3 L = normalize(vec3(to, .34));
  vec2 C = vec2(.5, .342); float R = .270;
  float gilt = 0., leaf = 0.; vec2 rel = vec2(0.);                         // gold lines, gold fill, and the slope of the relief
  vec2 p = (q - C) / R; float r = length(p), ring = r * R;
  float aa = uPx;
  if (r < 1.) {
    float z = sqrt(1. - r * r), sp = fract(uSeed * .137 + .5), lon0 = sp < .25 ? 14. : sp < .5 ? -82. : sp < .75 ? 88. : -28.;
    float ct = cos(.40), st = sin(.40), cx = cos(.36), sx = -sin(.36);
    mat3 M = mat3(ct, -st * cx, -st * sx,  st, ct * cx, ct * sx,  0., -sx, cx); // the axis leans over, and a little towards you
    vec3 P0 = vec3(p.x, -p.y, z), S = M * P0, X = M * vec3(1., 0., -p.x / z), Y = M * vec3(0., -1., -p.y / z);
    float h2 = S.x * S.x + S.z * S.z, lat = asin(clamp(S.y, -1., 1.)), lon = atan(S.x, S.z);
    vec2 gLon = vec2(S.z * X.x - S.x * X.z, S.z * Y.x - S.x * Y.z) / h2, gLat = vec2(X.y, Y.y) / sqrt(max(h2, 1e-4));
    float pr = R * W, st15 = PI / 12.;                                      // page pixels in a radius
    vec2 k = vec2(lon + radians(lon0), lat) / st15, dl = abs(k - floor(k + .5)) * st15 * pr / max(vec2(length(gLon), length(gLat)), 1e-3);
    vec2 gap = st15 * pr / max(vec2(length(gLon), length(gLat)), 1e-3), show = smoothstep(3., 8., gap);
    show.x *= smoothstep(1.41, 1.30, abs(lat));
    // the land, its coast roughened a little
    vec2 m = vec2((degrees(lon) + lon0 + 180.) / 3.75, (84.375 - degrees(lat)) / 3.75);
    vec3 ro = gnoise(m * 1.25) + .5 * gnoise(m * 2.9 + 9.);
    vec3 F = coast(m + ro.yz * .13 * P0.z); F.x += ro.x * .10 * cos(lat); vec2 mg = degrees(1.) / 3.75 * (F.y * gLon - F.z * gLat);
    float gl = max(length(mg), .35), dc = (F.x - .5) / gl * pr;            // page pixels from the coast, + on land
    float limb = smoothstep(0., .30, z), on = sat(dc * aa + .5), turn = smoothstep(.10, .50, z) * smoothstep(1.42, 1.18, lat); // the leaf thins as it turns away
    leaf = on * mix(.12, 1., turn);
    gilt = max(gilt, ink(abs(dc), .5) * mix(.25, 1., turn));
    float sea = (1. - on);
    // the engraver's water lines beside the coast
    gilt = max(gilt, sea * smoothstep(.06, .16, F.x) * max(.75 * ink(abs(dc + 2.3), .16), .0 * ink(abs(dc + 4.4), .16)));
    gilt = max(gilt, sea * max(ink(dl.x, .30) * show.x, ink(dl.y, .30 + .25 * step(abs(k.y), .5)) * show.y) * .8 * limb);
    leaf *= 1. - .55 * max(ink(dl.x, .3) * show.x, ink(dl.y, .3) * show.y); // cut through the leaf on land
    rel = -mg / gl * exp(-dc * dc / 5.) * .9 * vec2(1., 1.) + ro.yz * .022 * on;
    rel += p * .40;                                                         // and it swells like a globe
  }
  gilt = max(gilt, ink(abs(ring - R) * W, .8));
  // the meridian ring, with its degrees
  float r1 = R + .020, r2 = R + .044, an = atan(p.y, p.x), tk = an / TAU * 120., big = step(abs(fract(tk / 5. + .5) - .5), .1);
  float band = ink(max(r1 - ring, ring - r2) * W, 0.);
  gilt = max(gilt, max(ink(abs(ring - r1) * W, .45), ink(abs(ring - r2) * W, .7)));
  gilt = max(gilt, band * ink(abs(tk - floor(tk + .5)) / 120. * TAU * ring * W, .32) * step(mix(r2 - .011, r1, big), ring));
  if (band > 0.) rel += p / r * (ring - .5 * (r1 + r2)) * 34.;
  leaf = max(leaf, band * .46);
  // the sky about it: a few stars, some joined into figures; its own for every card
  if (ring > r2 + .012) {
    vec2 g = q * vec2(5., 5.) + vec2(0., .2), i = floor(g); float dl = 9., star = 0.; vec2 so = vec2(floor(uSeed), 3.);
    vec2 o0 = i + .2 + .6 * hash2(i + so);
    for (int n = 0; n < 4; n++){ vec2 e = n == 0 ? vec2(1,0) : n == 1 ? vec2(0,1) : n == 2 ? vec2(-1,0) : vec2(0,-1), a = i + e;
      float lk = hash((n < 2 ? i : a) * 2. + e.yx * e.yx + so * 7.);
      if (lk < .55) { vec2 b = a + .2 + .6 * hash2(a + so); float len = length(b - o0), t = dot(g - o0, b - o0) / len; dl = min(dl, seg(g, o0, b) + 9. * step(t, .13) ); } }
    vec2 d = (g - o0) * W / 5.; float s = 2.6 + 3.2 * pow(hash(i + so + 40.), 2.), ds = length(d); d = abs(d);
    float ray = max(max(d.x, d.y) + 5. * min(d.x, d.y) - s * 1.5, 0.);      // four thin points
    star = max(ink(ds, s * .30), sat(.5 - ray * aa * .35));
    float keep = smoothstep(r2 + .012, r2 + .035, ring) * mix(.22, 1., smoothstep(.80, .60, q.y));
    gilt = max(gilt, max(star, .5 * ink(dl * W / 5., .28)) * keep);
  }
  // gold leaf: fine wrinkles that catch the light one after another
  vec3 w1 = gnoise(q * 34. + 7.), w2 = gnoise(q * 150. + w1.yz * .3); float fine = smoothstep(1.6, 4.5, W * uPx / 150.);
  vec3 N = normalize(vec3(rel * .55 + w1.yz * (.027 + .030 * (1. - fine)) + w2.yz * .034 * fine, 1.)), V = normalize(vec3((vec2(.5, .5 * A) - q) * .35 - uTilt * .25, 1.));
  vec3 H = normalize(L + V); float nh = max(dot(N, H), 0.);
  float spec = .26 * exp((nh - 1.) * 18.) + (.95 + .55 * fine) * exp((nh - 1.) * 130.), dif = max(dot(N, L), 0.);
  vec3 gold = vec3(1.,.69,.30);
  float foot = 1. - .72 * smoothstep(.46, .58, uv.y), grain = 1. + .22 * w2.x * fine, bare = ring < r2 ? 1. : .5;
  vec3 au = gold * lamp * (beam * foot * (.26 * dif * dif + 1.45 * spec)) + gold * vec3(.019, .018, .021);
  // the ground: night-blue leather, seen only in the light
  vec3 col = vec3(.0042,.0052,.0145) * (1.15 - .45 * uv.y) + vec3(.066,.041,.020) * (.45 * beam + .95 * beam * beam) * foot * bare * grain;
  col = mix(col, au * (.82 + .18 * w1.x), max(gilt, leaf * .80));
  // dust hanging in the beam, nearer than the card
  col += lamp * .008 * beam * foot * bare;
  vec2 dp = (q - uTilt * .10) * 7.; vec2 di = floor(dp); vec3 dh = hash3(di + 77. + floor(uSeed)); vec2 dd = (dp - di - .2 - .6 * dh.xy) * W / 7.;
  col += lamp * beam * foot * step(dh.z, .5) * .13 * smoothstep(1.7, .3, length(dd) / (.7 + dh.z));
  return col;
}` };
