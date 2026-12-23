// A Lightning Ridge black opal: a broken, slanting seam of fire under a polished dome, with dark potch about it and dim flashes deeper down.
export default { still: true, frag: `
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
// the light one patch sends back: 'id' its own number, 'q' where in the stone (card widths), 'v' the way it is looked at
vec3 patchFire(vec2 id, vec2 q, vec2 v, float zone, float fine, float roll){
  vec3 r = hash3(id + uSeed * 3.7); vec2 s = fract(r.zx * 57.3);
  float a = r.x * TAU; vec2 d = vec2(cos(a), sin(a));                    // which way its tiny planes run
  float off = dot(d, v) * 1.15 + (s.y - .5) * 2.8 + roll;                        // how far it is from facing you
  float on = exp(-off * off * (1.1 + 2.2 * off * off));
  if (on < .012) return vec3(0.);
  on -= .012;
  vec2 g = vec2(dot(q, d), dot(q, vec2(-d.y, d.x)));
  float wide = vn(g * vec2(58., 4.) + s * 90.), thin = fine > .01 ? vn(g * vec2(185., 9.) + s.yx * 70.) - .5 : 0.;
  float stripe = .42 + .72 * wide * wide + thin * .62 * fine;            // sheets of silica spheres, seen as striations
  float h = clamp(zone + (r.y - .5) * .62 + off * .20 + (wide - .5) * .09, 0., 1.); // 0 red ... 1 violet: the colour runs with the angle, as in a grating
  return hue(mix(.07, .84, h), .79 - .15 * smoothstep(.55, 1., h) - .13 * smoothstep(.25, 0., h), .19) * on * max(stripe, .05) * (.5 + .9 * r.z);
}
// the three nearest patches (large ones reach further) and how far away they are, so their edges can melt
vec3 near3(vec2 p, out vec2 i1, out vec2 i2, out vec2 i3){ vec2 n = floor(p), f = p - n; vec3 d = vec3(9.); i1 = i2 = i3 = n;
  for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++){ vec2 g = vec2(i,j), k = hash2(n+g+uSeed*1.3), w = g + .5 + (k-.5)*.92 - f; float e = length(w) - .42 * fract(k.x * 71.3 + k.y * 37.);
    if (e < d.x){ d = vec3(e, d.xy); i3 = i2; i2 = i1; i1 = n+g; } else if (e < d.y){ d = vec3(d.x, e, d.y); i3 = i2; i2 = n+g; } else if (e < d.z){ d.z = e; i3 = n+g; } }
  return d; }
vec3 skin(vec2 uv, vec2 px){
  vec2 q = px / uRes.x, c = uv - .5, so = vec2(uSeed * 1.71, uSeed * .93), i1, i2, i3;
  vec2 v = uTilt * 1.5 + c * vec2(.55, .7) - uPtr.z * (uv - uPtr.xy) * .25;
  vec3 w = gnoise(q * 2.6 + so);
  float fine = smoothstep(1.3, 2.6, uRes.x * uPx / 185.);
  vec2 q1 = q - uTilt * .022, q2 = q - uTilt * .06;                        // two depths of it
  vec3 z = gnoise(q1 * 1.5 + so * 1.9 + 4.);
  // the seam: a slanting bar, thick and thin, with islands off it
  float sl = (fract(uSeed * .317) < .5 ? -1. : 1.) * (.30 + .16 * fract(uSeed * .731)), mid = .235 + sl * c.x + w.x * .10;
  float t = uv.y - mid, th = .150 + .085 * z.x + .05 * sin(q1.x * 5. + uSeed), out_ = abs(t) - th * (t > 0. ? 1.15 : 1.);
  float isle = smoothstep(.10, .42, w.x * .6 - z.x * .75 + .10) * smoothstep(.50, .40, uv.y);
  float seam = max(1. - smoothstep(-.09, .07, out_), isle * .8), low = exp(-max(out_, 0.) * 4.2);
  seam *= 1. - .65 * smoothstep(.45, .53, uv.y) * smoothstep(.47, .28, abs(c.x));
  float zone = .47 + .40 * z.x + c.x * (fract(uSeed * .619) < .5 ? -.50 : .50) + dot(uTilt, vec2(.32, -.26));
  float cloud = .5 + .5 * sin(z.y * 1.3 + q2.x * 5. + w.y) * cos(z.z * 1.2 - q2.y * 4. + w.z * .8); // milky haze in the depth
  // deep down: large dim flashes, out of focus
  vec3 e2 = near3(q2 * 3.4 + 31. - w.yz * .10, i1, i2, i3);
  vec3 deep = patchFire(i1 + 50., q2, v * .8 + .1, zone + .12, 0., 0.) * smoothstep(0., .4, e2.y - e2.x);
  vec3 col = mix(vec3(.0026,.0042,.0072), vec3(.008,.017,.032), (.2 + .6 * low) * cloud + .12);
  col += deep * (.040 + .20 * low * smoothstep(.62, .44, uv.y - .30 * abs(c.x))) * (.35 + .65 * cloud) * vec3(.7,.85,1.);
  // the bar of fire itself
  if (seam > .004) {
    vec3 e = near3(q1 * 5.6 + w.yz * .24 + sin(q1.yx * 15. + z.yz * 1.6 + so) * .25 + sin(q1.yx * 37. + w.zy * 1.2) * .055, i1, i2, i3);
    float roll = (w.y - z.z) * .22;                                       // the planes bend a little, so the flash rolls across
    vec2 k = max(1. - (e.yz - e.x) / .30, 0.); k *= k;
    vec3 a = patchFire(i1, q1, v, zone, fine, roll);
    if (k.x > 0.) a += k.x * patchFire(i2, q1, v, zone, fine, roll);
    if (k.y > 0.) a += k.y * patchFire(i3, q1, v, zone, fine, roll);
    a *= (1. - .28 * k.x) / (1. + k.x + k.y);
    col += a * seam * (.62 + .5 * cloud);
  }
  // the polish: a dome with a soft window in it
  vec3 E = eye(uv), N = normalize(vec3(c * vec2(.62, .72) + uTilt * .45, 1.)), R = reflect(-E, N);
  vec2 b = (R.xy - vec2(-.42, -.62)) * mat2(.90, -.44, .44, .90); b.y += b.x * b.x * .9;   // one broad soft light, bent by the dome
  col += vec3(.80,.90,1.) * (.016 * exp(-dot(b * b, vec2(5., 20.))) + .004 * exp((dot(R, L2) - 1.) * 9.) + .006 * exp((dot(R, L1) - 1.) * 5.));
  return col;
}` };
