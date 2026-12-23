// A long exposure of the night: the Milky Way over a dark ridge, stars by a real brightness law, now and then a meteor.
export default { rate: 80, frag: `
vec3 starCol(float t){ return mix(mix(vec3(1.,.66,.40), vec3(1.,.93,.84), smoothstep(0., .4, t)), vec3(.66,.80,1.), smoothstep(.45, 1., t)); }
// one sheet of stars, 'n' cells across the card; few are bright, most hardly there
vec3 stars(vec2 q, float n, float dens, float gain, float key, float halo){
  vec2 p = q * n, i = floor(p), f = p - i; vec3 r = hash3(i + key + floor(uSeed) * 13.); if (r.z > dens) return vec3(0.);
  float m = r.z / dens, unit = uRes.x * uPx / n;                          // device pixels in a cell
  float flux = gain * min(.020 / pow(m + .006, 1.05), 1.15);
  flux = min(flux, 3.) * (.45 + .55 * smoothstep(2., 5.5, unit));
  float s = max(.60, (.40 + .20 * sqrt(flux)) * uPx * .60);               // how wide on the sensor (device px)
  vec2 o = (f - (.5 + (r.xy - .5) * .48)) * unit; float d2 = dot(o, o);
  float h = fract(r.x * 91.7), tw = 1. + .38 * step(.72, h) * sin(uT * (.7 + 1.3 * h) + h * 99.);
  float edge = 1. - smoothstep(.02, .062, d2 / (unit * unit));
  return starCol(fract(r.y * 57.1)) * tw * flux * (exp(-d2 / (2. * s * s)) * min(1., .5 * uPx * uPx / (s * s) + .25) + .030 * halo * flux * exp(-sqrt(d2) / (1.5 * uPx))) * edge;
}
vec3 skin(vec2 uv, vec2 px){
  vec2 q = px / uRes.x; float A = uRes.y / uRes.x, y = uv.y; vec2 so = vec2(fract(uSeed * .173), fract(uSeed * .419)) * 90.;
  float flip = mod(floor(uSeed), 2.) < 1. ? -1. : 1.;
  vec2 g = q - uTilt * .016;                                              // the far sky; nearer things slide more
  // the band: 'a' along it, 'b' across
  vec2 b0 = (g - vec2(.5, .235 * A)) * vec2(flip, 1.); float th = .50 + .12 * sin(uSeed * 1.7);
  vec2 ab = vec2(b0.x * cos(th) + b0.y * sin(th), -b0.x * sin(th) + b0.y * cos(th));
  vec3 n1 = gnoise(ab * vec2(2.2, 3.4) + so), n2 = gnoise(ab * vec2(5.2, 7.) + n1.yz * .12 + so + 17.), n3 = gnoise(ab * vec2(8., 21.) + n2.yz * .15 + so + 40.), n4 = gnoise(ab * vec2(21., 47.) + n3.yz * .12 + n2.zy * .14 + so);
  float fil = .34 - 1.15 * abs(n3.x), fil2 = .30 - abs(n4.x);                  // threads, drawn out along the band
  float b = ab.y + n1.x * .05, core = exp(-pow((ab.x + .08) / .29, 2.));
  float w = .115 + .075 * core, band = exp(-b * b / (w * w)), wide = exp(-b * b / (w * w * 5.));
  float cloud = sat(.58 + .42 * n2.x + .22 * n3.x + .15 * n4.x);
  // dust: dark lanes down the middle of it, with torn edges and branches
  float lane = (b + .012 + n1.x * .034 + n2.x * .030) / (.046 + .020 * core), torn = n2.x * .62 + fil * .62 + fil2 * .30 - n1.x * .2 - .05; lane *= lane > 0. ? 1.5 : .85; // sharp on one side, trailing off on the other
  float dust = 2.3 * smoothstep(.02, 1.15, (.66 + .30 * n1.y * .4) * exp(-lane * lane) + torn * 1.35) + .8 * smoothstep(.1, .8, torn);
  dust *= smoothstep(-.02, .6, band + .35 * wide);
  vec3 trans = exp(-dust * vec3(.93, 1.0, 1.08));
  vec3 warm = mix(vec3(.34,.42,.70), vec3(1.,.80,.56), core * smoothstep(.1, 1., band));
  vec3 col = mix(vec3(.0026,.0040,.0125), vec3(.0050,.0100,.0290), smoothstep(0., .9, y));
  col += (warm * band * (.25 + 1.25 * cloud * cloud) * (.11 + .50 * core) + vec3(.16,.22,.42) * wide * .05) * trans;
  col += vec3(.75,.16,.24) * .05 * band * smoothstep(.45, .95, n2.x + .35 * n3.x) * trans;            // a rose nebula here and there
  // airglow, and the last of a town far off
  float up = (.955 - y) * A;
  col += vec3(.014,.050,.058) * exp(-max(up, 0.) * 4.4) * (1. + .25 * n1.x) + vec3(.12,.070,.040) * exp(-max(up, 0.) * 14.) * (.7 + .3 * sin(q.x * 3. + uSeed));
  // stars; calmer across the middle where the title is
  float calm = 1. - .72 * smoothstep(.34, .42, y) * smoothstep(.70, .60, y), air = 1. - .97 * smoothstep(.74, .94, y);
  float ab2 = dot(trans, vec3(.333));
  col += stars(g, 104., (.16 + .84 * band * cloud) * mix(.35, 1., ab2), .9 * mix(.45, 1., calm), 3., 0.) * air * mix(vec3(1.), trans, .8);
  col += stars(q - uTilt * .046 + 7., 34., .34 + .2 * band, 1.3 * calm, 500., 0.) * air;
  col += stars(q - uTilt * .088 + 3., 8., .42, 6. * calm, 900., 1.) * air;
  // a meteor: one in every half minute or so, at an hour of its own
  float cyc = floor(uT / 31.); vec3 mr = hash3(vec2(cyc, floor(uSeed) + 5.)); float mt = uT - cyc * 31. - 6. - mr.x * 9.;
  if (mt > 0. && mt < 1.3) {
    vec2 m0 = vec2(.13 + .22 * mr.y, .09 + .16 * mr.z), md = normalize(vec2(1., .34 + .3 * mr.y)); if (mr.z > .5) { m0.x = 1. - m0.x; md.x = -md.x; }
    float head = .50 * (1. - pow(1. - min(mt / .85, 1.), 1.5)), s = dot(q - m0, md), d = abs(dot(q - m0, vec2(-md.y, md.x))) * uRes.x * uPx;
    float tail = head - s, wd = max(.55, .38 * uPx) * (.6 + .4 * exp(-tail * 6.));
    float lit = tail > 0. ? exp(-tail * 7.) * smoothstep(0., .22, s) * smoothstep(-.001, .012, tail + .002) : exp(-tail * tail * 3e4);
    col += vec3(.80,.95,1.) * lit * exp(-d * d / (2. * wd * wd)) * .60 * smoothstep(0., .16, mt) * smoothstep(1.3, .65, mt);
  }
  // the print has a gloss: it shows only as the card leans
  vec3 R = reflect(-eye(uv), normalize(leanN() + vec3((uv - .5) * .22, 0.)));
  col += vec3(.62,.78,1.) * .075 * uAmt * exp((dot(R, L1) - 1.) * 30.);
  // the ridge
  if (y < .84) return col;
  float rx = q.x + so.x, h1 = gnoise(vec2(rx * 1.6 + uTilt.x * .01, 3.)).x, h2 = gnoise(vec2(rx * 7., 9.)).x, h3 = gnoise(vec2(rx * 31., 1.)).x;
  float top = .950 * A - h1 * .045 - h2 * .009 - h3 * .0035, back = .925 * A + h1 * .02 - gnoise(vec2(rx * 2.7 - uTilt.x * .01, 21.)).x * .035 - h2 * .004;
  float e = .7 / (uRes.x * uPx);
  col = mix(col, vec3(.0060,.0115,.0200) + min(col, .1) * .10, smoothstep(-e, e, q.y - back));
  return mix(col, vec3(.0016,.0024,.0052) * (1. + .5 * smoothstep(1., .94, y)), smoothstep(-e, e, q.y - top));
}` };
