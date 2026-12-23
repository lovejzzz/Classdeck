// A risograph print: warm uncoated paper, three soy inks through real screens at their own angles, a hair out of register.
export default { still: true, frag: `
float G; // the grain of this pixel
// one ink: how much of it lies here for a tone 0-1, its screen turned by 'a'
float ink(vec2 p, float a, float P, float tone){ vec2 q = rot(a) * p * TAU / P, s = sin(q); float f = .5 + .25 * (cos(q.x) + cos(q.y));
  float w = .25 * TAU / P / uPx * length(s) * .8 + .03; return smoothstep(-w, w, f - 1. + tone * 1.12 - .06 + G * .05) * smoothstep(.0, .06, tone); }
float peak(float x){ return .85 * cos(x * TAU) + .25 * cos(x * 2. * TAU + 1.); }                          // a ridge with a round top
float edge(float d){ return sat(.5 - d * uPx); }
vec3 skin(vec2 uv, vec2 px){
  vec3 g = hash3(floor(px * uPx)); G = g.x - .5; vec2 T = uTilt; float W = uRes.x; vec3 h = hash3(vec2(floor(uSeed * 3.7), 9.)), h2 = hash3(vec2(floor(uSeed * 3.7), 31.));
  vec3 m = gnoise(px / 90. + h.xy * 50.); float P = max(4.6, 6.4 / uPx);
  vec2 pk = px + vec2(1.2, -.8) + T * vec2(5., 4.), bl = px - vec2(1., .9) - T * vec2(4., 5.), ye = px + vec2(-1.4, 1.5) + T * vec2(-2., 3.);
  vec2 k = pk / W, b = bl / W, e = ye / W; float A = uRes.y / W;
  // the sun
  vec2 sc = vec2(.5 + (h.x - .5) * .26, .285 * A + (h.y - .5) * .05); float R = .285 + h.z * .045;
  float ds = (length(k - sc) - R) * W, de = (length(e - sc) - R) * W;
  float sd = h2.x < .5 ? -1. : 1., rg = step(.5, h2.y);                                 // two suns and two lands
  vec2 lp = sc + vec2(sd * .34, h2.z < .35 ? -.42 : .50) * R; float cd = length(k - lp) / R;                  // pink lies on the side turned away, the middle stays yellow
  float pink = edge(ds) * (.07 + .80 * smoothstep(.62, 1.62, cd));
  float yel = edge(de) * .96;
  yel = max(yel, (1. - edge(de)) * .26 * smoothstep(.75, 0., e.y / A));
  // hills, one behind another: pink, then blue over it
  float f = h.x * TAU, f2 = h.y * TAU; vec2 am = vec2(.055, .03);
  float y1 = A * .765 + am.x * .8 * sin(k.x * 4.1 + f) + am.y * sin(k.x * 7.3 + f2);
  float y2 = A * .835 + mix(.06 * sin(b.x * 3.6 + f2 + 1.) + .02 * sin(b.x * 8.1 + f), .055 * peak(b.x * .9 + h.y) + .022 * peak(b.x * 2.3 + h.x), rg);
  float y3 = A * .935 + .04 * sin(b.x * 3.1 + f + 3.);
  float fx = sd < 0. ? k.x : 1. - k.x, y0 = A * (.545 + .03 * h2.z) + .29 * smoothstep(-.12, .46, fx) + .012 * sin(k.x * 9. + f);           // a far slope, pale, coming in at one side
  pink = max(pink, edge((y0 - k.y) * W) * mix(.22, .05, smoothstep(y0, y0 + .30, k.y)));
  float hp = edge((y1 - k.y) * W); pink = mix(pink, mix(.42, .10, smoothstep(y1, y1 + .22, k.y)), hp);
  float hb = edge((y2 - b.y) * W); float blue = hb * mix(.66, .16, smoothstep(y2, y2 + .2, b.y));
  float h3 = edge((y3 - b.y) * W); blue = mix(blue, .97, h3);
  float hy = edge((y2 - e.y) * W); yel *= 1. - hy; pink = mix(pink, .22, edge((y2 - k.y - .004) * W)); pink *= 1. - edge((y3 - k.y - .004) * W);
  float ip = ink(pk, 1.309, P, pink), iy = ink(ye, 0.12, P, yel), ib = ink(bl, .785, P, blue);
  // the drum lays it unevenly and the paper's tooth keeps some back
  float lay = .93 + .06 * m.x - .16 * g.y * g.y; 
  vec3 paper = lin(vec3(1., .976, .930)) * (1. - .045 * g.z - .012 * m.y);
  vec3 c = paper * mix(vec3(1.), lin(vec3(1., .84, .20)), iy * lay) * mix(vec3(1.), lin(vec3(1., .38, .62)), ip * lay) * mix(vec3(1.), lin(vec3(.19, .47, .90)), ib * lay);
  // matt light: a slow slope of it over the sheet, a dull shine where ink lies thick
  vec3 V = eye(uv), Q = reflect(-V, leanN()); float sh = exp((dot(Q, L1) - 1.) * 5.);
  c *= .93 + .16 * sh; c += vec3(.9, .95, 1.) * (ip + ib + iy) * sh * .025;
  vec2 pd = (uv - uPtr.xy) * uRes / 90.; c *= 1. + .07 * uPtr.z * exp(-dot(pd, pd));
  return c * .985; }` };
