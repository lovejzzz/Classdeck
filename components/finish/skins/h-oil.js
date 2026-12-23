// Petrol on black water: thickness is a slow swirl, nothing between the pools; the colours are the film's own.
export default { still: true, frag: `
vec3 skin(vec2 uv, vec2 px){
  vec2 o = hash2(vec2(uSeed, 3.)) * 60., p = px / uRes.x;
  vec3 V = eye(uv), Nc = leanN();
  // the flow: carried round twice by eddies, so bands stretch and curl and never cross
  vec2 q = p * vec2(1.25, 1.05) + o;
  vec3 a = gnoise(q); q += .30 * vec2(-a.z, a.y);
  vec3 b = gnoise(q * 1.9 + 17.); q += .10 * vec2(-b.z, b.y);
  vec3 c = gnoise(q * 1.15 + 5.), e = gnoise(q * 2.7 + 40.);
  // the shore runs slantwise, one way or the other: far down one side of the card, high up on the other, the middle clear for the words
  vec2 h = hash2(vec2(uSeed, 21.)); float s = h.x < .5 ? -1. : 1., side = (uv.x * 2. - 1.) * s, out_ = smoothstep(.45, 1.05, side);
  float shore = .335 + .10 * side + .30 * out_ * (.6 + .5 * h.y) + .05 * a.x;
  float dy = shore - uv.y, f = c.x * .95 + .17 * e.x + .10 + 1.6 * dy - .78 * sqrt(dy * dy + .004);
  f -= .75 * smoothstep(.40, .54, uv.y) * (1. - smoothstep(.45, .95, abs(side)));
  vec2 h2 = hash2(vec2(uSeed, 27.));                                       // and often one island, off the edge
  float isle = length((uv - vec2(.5 - s * (.50 + .06 * h.y), .60 + .42 * h2.x)) * vec2(1., .55 + .4 * h2.y) + .10 * vec2(a.x, b.x)); f = max(f, (.20 * step(.3, h.y) - isle) * 2.2 + .10 * c.x);
  // the water's own swell, and the sky in it: bright far away (up), deep black near by
  vec3 R = reflect(-V, normalize(Nc + vec3(a.yz * .022 + b.yz * .014, 0.)));
  float th = max(f, 0.), d = 760. * th / (th + .42) * (1. + .42 * th) * (1. + .22 * b.x + .10 * a.x);
  d *= 1. - .75 * dot(R.xy, vec2(.8, -.35) + a.yz * .30);                    // seen slanting, the film looks thinner: the bands walk
  vec3 film = mix(thinFilm(d, 1.), vec3(.30, .26, .32), smoothstep(40., 150., fwidth(d)));
  float far = smoothstep(1.0, -.1, uv.y);
  float sky = .11 + .36 * far * far + 1.1 * lobe(R, 12.);
  sky *= 1.12 / (1. + .6 * sky);
  vec2 pd = px - uPtr.xy * uRes; sky += .16 * uPtr.z * exp(-dot(pd, pd) / (uRes.x * uRes.x * .10));
  float ol = max(film.g - film.b, 0.) * smoothstep(.22, -.05, film.r - film.g); film.b += .42 * ol; film.r *= 1. - .85 * sat(ol * 1.6); // olive turns to teal
  film *= mix(vec3(1.05, .74, .50), vec3(1.), smoothstep(90., 260., d));          // the thin rim is bronze, not grey
  float l = lum(film); film = max(mix(vec3(l), film, 1.18), 0.);
  film *= mix(1., .42, smoothstep(.45, .9, l)) * vec3(1.06, .86, 1.08);      // the pale and the acid orders held down: bronze, violet, teal
  // one long reflection of the evening sky lies across the open water, bent by the swell
  float g = R.y * .9 + R.x * .35 * s + (uv.y - .64) * .55 + (uv.x - .5) * .30 * s + a.x * .055 + b.x * .022, swell = exp(-g * g * 60.) + .35 * exp(-(g - .27) * (g - .27) * 160.);
  return swell * vec3(.0065, .0115, .0225) * (1. - .8 * smoothstep(.0, .12, th)) + vec3(.0016, .0020, .0034) + vec3(.0066, .0088, .0150) * min(sky, .34 + .25 * sky) + film * sky * .90 * smoothstep(.045, .22, th) + vec3(.65, .82, 1.) * .034 * far * lobe(normalize(R + vec3(e.yz * .06, 0.)), 14.);
}` };
