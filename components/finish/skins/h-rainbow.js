// Holographic board: bright silver, brushed, ruled so finely that it splits the light into broad clean bands.
export default { still: true, frag: `
float hair(vec2 p, float s){ float i = floor(p.y), f = fract(p.y); f = f*f*(3.-2.*f); // brushed hairs: each starts and stops
  float x0 = p.x + 9. * hash(vec2(i, s)), x1 = p.x + 9. * hash(vec2(i + 1., s)), u = fract(x0), v = fract(x1); u = u*u*(3.-2.*u); v = v*v*(3.-2.*v);
  return 2. * mix(mix(hash(vec2(floor(x0), i)), hash(vec2(floor(x0) + 1., i)), u), mix(hash(vec2(floor(x1), i + 1.)), hash(vec2(floor(x1) + 1., i + 1.)), v), f) - 1.; }
vec3 skin(vec2 uv, vec2 px){
  vec4 r = vec4(hash2(vec2(uSeed, 3.)), hash2(vec2(uSeed, 8.))); vec2 p = px / uRes.x;
  vec3 V = eye(uv), Nc = leanN();
  vec3 a = gnoise(p * vec2(.8, .9) + r.xy * 60.), b = gnoise(p * 1.7 + r.zw * 40.);
  vec2 cn = vec2(mix(-.45, 1.45, step(.5, r.z)), -.40 + .5 * r.w), d = p - cn;  // the ruling turns round a point off the card
  float hf = hair(px * vec2(.022, .85), 1.) * .6 * smoothstep(.95, 1.5, uPx) + hair(px * vec2(.016, .34), 2.) * mix(.62, .40, smoothstep(.95, 1.5, uPx)) * smoothstep(.45, .8, uPx); // too fine for the screen: gone
  vec3 N = normalize(Nc + vec3(a.yz * .03, 0.)), R = reflect(-V, N);
  float x = length(d) * .92 + a.x * .26 + b.x * .05 + dot(R.xy, normalize(d + a.yz * .12)) * 1.7 + hf * .010 + r.x;
  float ord = smoothstep(.28, .96, .5 + .5 * cos(x * PI + r.y * 6.)), sat_ = 1. - ord;  // where two orders part, the bare silver shows
  float word = smoothstep(.34, .54, uv.y) * (1. - .5 * smoothstep(.70, .95, uv.y));       // paler where the words lie
  vec3 c = hue(x, .845 + .02 * word, (.128 - .034 * word) * sat_ * (2. - sat_));
  vec3 col = mix(vec3(.90, .915, .945), c, .10 + .88 * sat_);
  float streak = dot(R.xy - vec2(-.05, -.12), vec2(.25, 1.)), gl = exp(-streak * streak / .022); // the brushing pulls the lamp into a wide bar
  col *= .87 + .18 * gl + (.055 + .06 * gl) * hf;
  vec2 pd = px - uPtr.xy * uRes; col *= 1. + .09 * uPtr.z * exp(-dot(pd, pd) / (uRes.x * uRes.x * .10));
  return col;
}` };
