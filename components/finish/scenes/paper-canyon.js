// Paper canyon: a canyon of layered cut paper at sunset. Rest the hand on the sun and night falls; rest it on the moon and day breaks.
// The picture has two programs from one source: the day alone, and (N) the same with the hour in it, used from the first touch until day is whole again.
const HOME = [178, .345], RAD = 26, DROP = 150; // the disc: where it lives (of 340, of the height), how big, how far down it goes
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), ss = (a, b, x) => ((x = clamp((x - a) / (b - a))), x * x * (3 - 2 * x)), mix = (a, b, t) => a.map((q, i) => q + (b[i] - q) * t);
// —— what the card remembers: everything that moves is a weight on a spring, so it may be turned round at any moment ——
const LAY = 24, SKY = 24, FRAME = 25, CRANE = 26, CLOUD = 27, STARS = 28, TENT = 29, LAMP = 30, ROOST = 31, BATS = 32, DAWN = 33, MANY = 34;
const WAIT = [[], []], PACE = [[], []]; // [to day, to night]: seconds each one waits, and how quick it is
for (let i = 0; i < 8; i++) for (let j = 0; j < 3; j++) { const c = i * 3 + j; /* j: foot, middle, top */ WAIT[1][c] = .62 + i * .17 + j * .26; PACE[1][c] = 2.7; WAIT[0][c] = .95 + i * .15 + (2 - j) * .16; PACE[0][c] = 2.9; }
for (const [c, w1, p1, w0, p0] of [[SKY, .50, 1.62, .75, 2.1], [FRAME, 1.75, 2.8, 1.7, 2.8], [CRANE, 1.6, 2.8, 1.6, 2.9], [CLOUD, 1.2, 3, 1.7, 2.9], [STARS, 1.95, 1.7, 0, 3.4], [TENT, 1.3, 5, .9, 5], [LAMP, 2.3, 4.5, .3, 5], [ROOST, 0, 1.9, 2.1, 1.7], [BATS, 2.7, 1.9, 0, 2.6], [DAWN, 0, 5, 0, 5]]) { WAIT[1][c] = w1; PACE[1][c] = p1; WAIT[0][c] = w0; PACE[0][c] = p0; }
const fresh = () => ({ goal: 0, moon: 0, h: 0, hv: 0, hg: 0, give: 0, gv: 0, since: 99, far: 1, on: 0, off: 9, armed: true, went: 0, on2: false, took: false, busy: false, x: new Float64Array(MANY), v: new Float64Array(MANY), g: new Float64Array(MANY) });
const whole = (m) => { const n = m.goal; m.moon = n; m.h = m.hv = m.hg = m.give = m.gv = 0; m.v.fill(0); m.x.fill(n); m.g.fill(n); m.x[DAWN] = m.g[DAWN] = 1 - n; m.since = 99; m.busy = false; };
// where the disc is in this frame, in 340ths of the width
const disc = (tilt, t, w, h) => { const H = h * 340 / w; return [HOME[0] - 60 * (tilt.x * .45 + .07 * Math.sin(t * .31)), H * HOME[1] - 60 * (tilt.y * .45 + .07 * Math.cos(t * .23)), H]; };
const path = (h) => [-9 * Math.sin(h * 2.4), DROP * h]; // it goes down leaning a little
function step(m, i) {
  if (i.still) return; if (i.gap) { whole(m); m.on = m.off = 0; return; }
  const dt = i.dt, u = 340 / i.w, [cx, cy, H] = disc(i.tilt, i.t, i.w, i.h);
  // the hand: at the disc's place, or on the disc itself while it moves
  let at = 0; if (i.p) { const x = i.p.x * 340, y = i.p.y * H, a = Math.hypot(x - cx, y - cy), [bx, by] = path(m.h), r = RAD + 4 * u, ex = cx + bx - x, ey = cy + by - y, inn = m.h < .7 && Math.hypot(ex, ey) < r;
    // the disc on its way counts only if the hand went to it, not if it slid under a hand that rests or is leaving
    m.went = Math.hypot(i.vx, i.vy) * u > 40 && ex * i.vx + ey * i.vy > 0 ? .12 : Math.max(0, m.went - dt); if (!inn) m.took = false; else if (!m.on2 && m.went) m.took = true; m.on2 = inn; at = a < r || m.took ? 2 : a < r + 9 * u ? 1 : 0; } else m.on2 = m.took = false;
  if (!at) { m.off += dt; m.on = 0; if (m.off > (i.p ? .10 : .45)) m.armed = true; } else { m.off = 0; if (at > 1 && m.armed) m.on += dt; else if (at < 2) m.on = Math.max(0, m.on - dt); }
  if (m.on >= .2 && m.armed) { m.armed = false; m.on = 0; m.goal = 1 - m.goal; m.gv += 30; let f = 0; for (let c = 0; c < LAY; c++) f += Math.abs(m.x[c] - m.goal) / LAY; m.far = clamp(f * 1.1, .12, 1) * (m.busy && m.since < 4 ? .55 : 1); m.since = 0; m.busy = true; }
  if (!m.busy) return; m.since += dt; const n = m.goal;
  m.gv += (-230 * m.give - 19 * m.gv) * dt; m.give += m.gv * dt;
  // the one goes under before the other comes
  const down = m.moon !== n; if (down && m.h > (n ? .9 : .87)) { m.moon = n; if (!n) m.hg = .5; } const to = m.moon !== n ? (m.since > .16 * m.far ? 1.14 : m.hg) : 0; m.hg += (to - m.hg) * (1 - Math.exp(-dt / .26)); spring(m, dt, down ? (n ? 2.05 : 2.2) : 2.5); if (!n && !m.moon && m.hv > 0) m.hv *= Math.exp(-7 * ss(.66, .86, m.h) * dt); // (once out of sight, the sun turns at once)
  // dawn: the papers wait at cool rose and dusty peach until the rim of the sun is seen, and take the full orange from its height
  const sunup = m.moon ? 0 : 1 - ss(.36, .82, m.h);
  for (let c = 0; c < MANY; c++) { if (m.since >= WAIT[n][c] * m.far) m.g[c] = c === DAWN ? 1 - n : n || c > SKY ? n : Math.min(c === SKY ? .33 : .36, Math.max(0, m.x[c])) * (1 - sunup); const w = PACE[n][c], e = Math.exp(-w * dt), d = m.x[c] - m.g[c], j = (m.v[c] + w * d) * dt; m.x[c] = m.g[c] + (d + j) * e; m.v[c] = (m.v[c] - w * j) * e; }
  if (m.since > 3 && m.moon === n && Math.abs(m.h) < 2e-4 && Math.abs(m.hv) < 1e-3) { let q = 0; for (let c = 0; c < MANY; c++) q = Math.max(q, Math.abs(m.x[c] - m.g[c])); if (q < 6e-4) whole(m); }
}
function spring(m, dt, w) { const e = Math.exp(-w * dt), d = m.h - m.hg, j = (m.hv + w * d) * dt; m.h = m.hg + (d + j) * e; m.hv = (m.hv - w * j) * e; }
// —— the papers through the hours: day, ember, rose, violet, night; and back by another way: night, slate, cool rose, peach, day ——
const DAY = [[.93, .58, .35], [.915, .49, .31], [.865, .385, .27], [.74, .28, .24], [.52, .20, .25], [.17, .40, .44], [.09, .29, .36], [.055, .185, .26]];
const NIGHT = [[.245, .375, .47], [.165, .265, .385], [.185, .185, .355], [.215, .125, .28], [.165, .062, .165], [.034, .195, .235], [.030, .145, .218], [.022, .084, .150]];
const SKYD = [[1, .70, .36], [.93, .48, .28], [.965, .60, .34], [.965 - .055, .60 - .08, .34 - .01], [.965 - .11, .60 - .16, .34 - .02], [.80, .36, .31]], SKYN = [[.315, .425, .500], [.175, .270, .372], [.115, .205, .318], [.085, .145, .280], [.085, .095, .235], [.10, .065, .19]];
const lum = (c) => c[0] * .3 + c[1] * .59 + c[2] * .11, cat = (P, t) => { t = clamp(t) * 4; const i = Math.min(3, Math.floor(t)), f = t - i, a = P[Math.max(0, i - 1)], b = P[i], c = P[i + 1], d = P[Math.min(4, i + 2)]; return b.map((q, k) => Math.max(0, q + .5 * f * (c[k] - a[k] + f * (2 * a[k] - 5 * q + 4 * c[k] - d[k] + f * (3 * (q - c[k]) + d[k] - a[k]))))); };
const way = (d, n, cool) => { const l = lum(d), k = lum(n), mul = (c, q) => c.map((v) => v * q), by = (a, b) => a.map((v, i) => v * b[i]), m = (t) => l + (k - l) * t;
  if (cool) return [[d, by(mix(d, mul([1.18, .92, .98], l), .30), [.93, .90, .90]), mul([1.02, .87, 1.52], m(.42)), mul([.72, .92, 1.85], m(.76)), n], [d, mix(d, mul([.95, .96, 1.25], l), .30), mul([.86, .93, 1.55], m(.40)), mul([.70, .97, 1.72], m(.76)), n]]; // the teal papers never pass through brown
  return [[d, mix(by(d, [1.0, .74, .68]), mul([1.48, .72, .54], m(.22)), .4), mul([1.34, .68, .88], m(.52)), mul([.96, .79, 1.36], m(.80)), n], [d, mix(by(d, [1.0, .88, .92]), mul([1.30, .84, .84], m(.2)), .5), mul([1.20, .80, 1.02], m(.46)), mul([.90, .84, 1.36], m(.77)), n]]; };
const WAY = DAY.map((d, i) => way(d, NIGHT[i], i > 4)), WAYS = SKYD.map((d, i) => way(d, SKYN[i]));
for (const w of WAYS) for (const k of [2, 3]) { const l = lum(w[0][k]); w[0][k] = mix(w[0][k], [l, l, l], .13); }
const hue = (w, t, dawn) => (t <= 0 ? w[0][0] : t >= 1 ? w[0][4] : mix(cat(w[0], t), cat(w[1], t), clamp(dawn)));
function hour(m, s) {
  const x = m.x, dawn = x[DAWN], F = [], D = [], R = [], h = Math.max(0, m.h), sun = !m.moon; for (let i = 0; i < 8; i++) { for (let j = 0; j < 3; j++) F.push(...hue(WAY[i], x[i * 3 + j], dawn)); D.push(clamp(x[i * 3 + 1])); }
  const sk = clamp(x[SKY]); for (let i = 0; i < 6; i++) R.push(...hue(WAYS[i], sk, dawn)); R.push(sk, 0, 0);
  const b = path(h), [cx, cy] = disc(s.tilt, s.time, s.w, s.h), I = sun ? .95 * ss(0, .4, h) * (1 - ss(.58, .865, h)) : 1 - ss(.12, .82, h), q = 4 * sk * (1 - sk);
  return { uF: F, uR: R, uD: D, uB: [b[0], b[1], m.give, m.moon], uLt: [cx + b[0], cy + b[1], I, sun ? ss(.55, .865, h) : 0], uLC: sun ? [1, .34, .12] : mix([.80, .92, 1.0], [1, .72, .62], ss(.05, .7, h)), uG: [ss(0, .85, h) * (sun ? 1 - .35 * clamp(dawn) : 1), clamp(x[STARS]), clamp(x[TENT]), clamp(x[LAMP])], uFx: [x[FRAME], x[CRANE], x[CLOUD], clamp(x[ROOST])].map((v) => clamp(v)),
    uGo: [sun ? 1 - ss(0, .32, h) : 0, clamp(x[BATS]), .62 * q, sun ? 0 : ss(.0, .7, h) * .55 * clamp(dawn)], uHz: mix([1.0, .36, .20], [.98, .56, .60], clamp(dawn)) };
}
const PAPER = `float S,HH;vec2 T;
#ifdef NIGHT
uniform vec3 uF[24],uR[7],uLC,uHz;uniform float uD[8];uniform vec4 uB,uLt,uG,uFx,uGo; // N: the papers by layer (foot, middle, top) and of the sky; the light of the hour: place, strength, colour; the disc: way from home, press, moon?
vec3 E=vec3(1.08,.79,.39),Y=vec3(.055,.175,.245),FW=vec3(1.,.97,.9);const vec3 GO=vec3(1.08,.79,.39),SI=vec3(.74,.86,1.06);
#endif
float q2(float x){return x*x;}vec3 foil(vec2 uv,vec3 n,vec3 tint){vec2 q=reflect(vec3((uv-.5)*-.35,-1.),n).xy+uTilt*1.1+vec2(.06*sin(uTime*.27),0.);float b=.28+.30*smoothstep(-.7,.5,-q.y)+.95*exp(-q2((q.x*.8+q.y+.12)*3.6))+.45*exp(-q2((q.x*.7+q.y-.55)*6.)),g=min(b,1.6)/1.6;return tint*b+
#ifdef NIGHT
FW*g*g*g*g*g*.8
#else
vec3(1.,.97,.9)*g*g*g*g*g*.8
#endif
;}vec3 aj(float t){return pow(.502+.498*cos(TAU*(t+uTilt.x*1.5+uTilt.y*1.1+uTime*.012+vec3(0.,.33,.67))),vec3(1.35));}float A(float d){return aa(d*S);}
#ifdef NIGHT
#else
const vec3 E=vec3(1.08,.79,.39),Y=vec3(.055,.175,.245);
#endif
float ad(float x,float k){return sin(x*.021+k*2.1)*13.+sin(x*.047+k*4.7)*6.5+sin(x*.103+k*7.9)*2.1;}float ag(float x,float k){float n=k/7.;return HH*mix(.545,.755,n)+ad(x+40.,k+6.1)*mix(.30,.85,n);}float I(vec2 p,float k){float n=k/7.,c=170.+20.*sin(k*1.9+.6)*(1.-n*.45),o=mix(17.,124.,pow(n,.86))+(HH*.60-p.y)*mix(.20,.07,n),m=mix(.75,1.1,n);float d=-smin(-(c-o+ad(p.y,k)*m-p.x),-(p.x-c-o-ad(p.y+90.,k+3.3)*m),26.);d=-smin(-d,-(p.y-ag(p.x,k)),34.+20.*n);if(k>5.5)d=-smin(-d,-(26.+ad(p.x*1.2,k+1.7)*1.1-p.y+(7.-k)*30.),40.);return d;}float D(vec2 p,vec2 a,vec2 b,vec2 c){vec2 e=b-a,f=c-b,g=a-c,v=p-a,w=p-b,u=p-c;float s=sign(e.x*g.y-e.y*g.x);return max(max(s*(v.y*e.x-v.x*e.y)/length(e),s*(w.y*f.x-w.x*f.y)/length(f)),s*(u.y*g.x-u.x*g.y)/length(g));}float ap(vec2 p,float s,float a,float fl){p=rot(a)*p/s;float up=.55+.45*fl;return s*min(min(D(p,vec2(-.10,0.),vec2(.30,.02),vec2(-.42,-.95*up)),D(p,vec2(-.02,.03),vec2(.34,.05),vec2(.30,-.78*up-.1))),min(D(p,vec2(.62,-.10),vec2(-.16,.13),vec2(-.10,-.05)),D(p,vec2(-.10,.10),vec2(-.10,-.04),vec2(-.62,.16))));}float J(vec2 p){float d=smin(length(p)-15.,length(p-vec2(18.,4.))-11.,3.);d=smin(d,length(p+vec2(18.,-4.))-10.5,3.);d=smin(d,length(p-vec2(32.,7.))-7.5,3.);d=smin(d,length(p+vec2(31.,-7.))-7.,3.);return-smin(-d,11.-p.y,7.);}vec3 ak(float k){return k<.5?vec3(.93,.58,.35):k<1.5?vec3(.915,.49,.31):k<2.5?vec3(.865,.385,.27):k<3.5?vec3(.74,.28,.24):k<4.5?vec3(.52,.20,.25):k<5.5?vec3(.17,.40,.44):k<6.5?vec3(.09,.29,.36):vec3(.055,.185,.26);}void B(inout vec3 c,vec2 p,float s,vec2 a,vec2 b,vec2 t,vec3 F,float w){float d=D(p,a,b,t)*s;c*=1.-.38*smoothstep(3.,-1.,d-.4)*w;vec2 ax=t-a;float f=clamp(dot(p-a,ax)/dot(ax,ax),0.,1.);c=mix(c,F*(.82+.30*f),A(d));}
#ifdef NIGHT
const float TX=192.;
// the moon: three sheets of pearl paper one over another, the seas cut through the first and the second; small craters pressed in from the front
float ro(vec2 q,float x,float y,float r){return length(q-vec2(x,y))-r;}
float sea(vec2 q){q+=vec2(.55*sin(q.y*.41+1.),.55*sin(q.x*.38+2.)); // the knife's own hand
float d=min(smin(ro(q,-7.6,-10.6,7.7),ro(q,-15.2,-1.2,7.2),3.),smin(ro(q,-7.8,.6,6.2),ro(q,-5.6,8.2,5.3),3.5));d=smin(d,ro(q,-12.6,7.4,4.6),3.5);
float e=smin(ro(q,5.8,-9.8,5.8),ro(q,12.4,-1.8,6.2),3.);e=smin(e,ro(q,15.4,6.,4.1),3.);return min(min(d,e),ro(q,19.2,-11.2,2.7));}
float deep(vec2 q){q+=vec2(.6*sin(q.y*.45+2.),.6*sin(q.x*.4));return min(smin(ro(q,-8.4,-10.6,5.5),smin(ro(q,-15.6,-2.,5.),ro(q,-9.2,-.6,4.4),3.),4.),smin(ro(q,12.8,-1.8,4.2),ro(q,15.,4.8,2.3),4.));}
vec3 moon(vec2 q,vec2 l,float V,float g0,vec2 uv,float low){vec2 q1=q+T*1.5,q2=q+T*3.;float a=sea(q),b=deep(q1),r=length(q);
vec3 s1=vec3(1.,.972,.905)*(.955+.06*V+.05*dot(q,l)/26.),s2=vec3(.745,.785,.825)*(1.+.07*V),s3=vec3(.600,.675,.750)*(1.+.06*V);
vec2 g=vec2(sea(q+vec2(.5,0.)),sea(q+vec2(0.,.5)))-a;g/=max(length(g),1e-3);float f=dot(g,l);vec2 gb=vec2(deep(q1+vec2(.5,0.)),deep(q1+vec2(0.,.5)))-b;gb/=max(length(gb),1e-3);
for(int i=0;i<4;i++){float k=float(i);vec2 c=k<.5?vec2(3.6,16.):k<1.5?vec2(13.6,15.4):k<2.5?vec2(-9.6,18.2):vec2(1.4,-20.6);float R=k<.5?3.6:k<1.5?1.6:k<2.5?2.2:1.3;vec2 e=q-c;float d=length(e)-R;s1*=1.+.26*dot(e/(length(e)+.2),l)*(smoothstep(-1.5,0.,d)*smoothstep(1.4,0.,d)-1.05*smoothstep(1.,-.4,d)*smoothstep(-R,-.2,d));}
s2*=1.-vec3(.38,.33,.26)*smoothstep(-2.2,.5,sea(q1+l*2.1));s3*=1.-vec3(.30,.26,.20)*smoothstep(-2.0,.5,deep(q2+l*2.));
vec3 u=mix(s2,mix(s3,mix(vec3(.60,.66,.74),vec3(.97,.975,.97),clamp(.45+.8*dot(gb,l),0.,1.)),A(abs(b-.35)-.35)*.8),A(b));u=mix(u,mix(s1,mix(vec3(.80,.79,.80),vec3(1.,.995,.96),clamp(.5+.9*f,0.,1.)),A(a-.75)*.85),A(-a));
u*=1.-.10*smoothstep(12.,26.,r)*(.5-.5*dot(q,l)/26.);return u*mix(vec3(1.),vec3(1.,.80,.62),low);}
// a bat cut from one piece of paper, folded once along the back
float bat(vec2 p,float s,float a,float fl){p=rot(a)*p/s;p.x=abs(p.x);float u=mix(.62,-.12,fl);vec2 t=vec2(1.,-.34*u-.08),k=vec2(.50,-.52*u-.10);float w=min(D(p,vec2(.0,-.13),k,vec2(.05,.24)),D(p,k,t,vec2(.05,.22)));w=max(w,.23-length(p-vec2(.40,.36-.12*u)));w=max(w,.19-length(p-vec2(.76,.14-.28*u)));float b=length(p*vec2(1.7,.8)-vec2(0.,.02))-.17;return s*min(min(w,b),D(p,vec2(.0,-.16),vec2(.085,-.31),vec2(.12,-.13)));}
#endif
vec3 at(vec2 uv,vec2 g){return foil(uv,pressed(-g.x*.9,-g.y*.9),E)+.10;}vec3 skin(vec2 uv,vec2 px){S=uRes.x/340.;HH=uRes.y/S;vec2 p=px/S;T=uTilt*.45+.07*vec2(sin(uTime*.31),cos(uTime*.23));vec3 L=lamp(uv),sn=vec3(0,0,1);vec2 ld=L.xy*9.+vec2(-1.5,-5.);
#ifdef NIGHT
vec2 dl=uLt.xy-p;float dd=length(dl);dl/=dd+2.;float fall=uLt.z*(1.05*exp(-dd*.0115)+.14);
#endif
float g0=gloss(uv,sn,26.),Z=S*uPx;float V=vn(rot(.5)*p*vec2(.22,2.3))+vn(rot(-.9)*p*vec2(.25,2.0)+40.)-1.,gr=h21(floor(px*uPx))-.5;vec2 C=vec2(170.,HH*.5),h=C-abs(p-C);vec3 c=Y;bool ab=h.x<h.y;float al=ab?abs(p.y-C.y):abs(p.x-C.x),K=ab?h.x:h.y,P=ab?C.y:C.x,N=floor((P-12.)/11.+.5),O=(P-12.)/N,id=floor(al/O+.5),lx=al-id*O;if(id>N)lx=al-P+12.;vec2 cr=h-14.5;float cl=length(cr),ca=atan(cr.y,cr.x),ah=cl-14.;float edge=min(min(K-11.5,length(vec2(lx,K-11.2))-6.1),ah);float Q=min(min(min(length(vec2(lx,K-14.))-1.5,length(vec2(abs(lx)-2.15,K-10.6))-1.45),length(vec2(abs(lx)-O*.5,K-8.4))-1.6),length(vec2(abs(lx)-2.2,K-5.7))-.75);float au=max(abs(cl-7.2)-2.7,(abs(fract(ca*8./TAU+.5)-.5)*cl*TAU/8.)-.32*(cl-3.4));if(ah<0.)Q=min(au,cl-1.7);float U=max(edge,-Q),fm=A(U);vec2 bg=vec2(dFdx(U),dFdy(U));bg/=max(length(bg),1e-4);float aq=HH*.88-91.+7.*sin(p.x*.0165+.9)+2.5*sin(p.x*.041+2.),fy=p.y-aq;float av=(1.-fm)*step(0.,edge+1.);if(fy<1.&&av>0.){vec3 W=vec3(0.);float tr=1.,sh=1.;for(int i=7;i>=0;i--){float k=float(i),n=k/7.,z=mix(46.,5.,n);vec2 o=p+T*z;bool ar=abs(o.x-170.-20.*sin(k*1.9+.6)*(1.-n*.45))<mix(17.,124.,pow(n,.86))+(HH*.60-o.y)*mix(.20,.07,n)-62.&&o.y<HH*mix(.545,.755,n)-60.&&(i<6||o.y>98.+(7.-k)*30.);float d=ar?-99.:I(o,k),m=A(-d);if(m>0.){vec2 g=vec2(I(o+vec2(.7,0.),k),I(o+vec2(0.,.7),k))-d;float gl=max(length(g)/.7,.3),e=d/gl;g/=max(length(g),1e-4);m=A(-e);float sp=4.4+(7.-k)*.28,on=smoothstep(3.0,5.6,sp*Z)*smoothstep(3.5,9.,e),ph=d/sp+.25*vn(o*.03+k*9.),fl=sin(TAU*ph)*on,ai=exp(-e*mix(.085,.05,n));
#ifdef NIGHT
float nd=uD[i],hy=clamp((o.y-50.)/(HH*.62-50.),0.,1.);vec3 F=uF[i*3]*hy*hy+uF[i*3+1]*2.*hy*(1.-hy)+uF[i*3+2]*(1.-hy)*(1.-hy);
vec3 pc=F*(.90+.12*V*mix(1.,.3,on)+.30*ai*(1.-n*.5)+.05*gr)+vec3(.20,.10,.03)*ai*(1.-n)*(1.-nd);
float fc=dot(-g,dl);
if(uLt.z>.001){pc+=(F*.62+.015)*uLC*fall*(1.-.45*n);pc+=(F*.9+.03)*uLC*fall*max(-fl*dot(g,dl),0.)*.55;if(i>5)pc+=vec3(.026,.052,.074)*uLt.z*nd*(.5-.5*fl*dot(g,L.xy))*on;
if(i==3||i==5)for(int j=0;j<3;j++){float f=float(j),H=(i==3?27.:42.)*(1.-.24*abs(f-1.)),bx=(i==3?128.:232.)+f*(i==3?11.:16.);vec2 v=o-vec2(bx,ag(bx,k)+1.),sdr=normalize(vec2(bx,ag(bx,k))-T*z-uLt.xy);float al=v.y/max(sdr.y,.3),la=abs(v.x-sdr.x*al),L2=H*1.4,u=clamp(al/L2,0.,1.),bl=1.+al*.07;pc*=1.-.58*uLt.z*nd*smoothstep(bl,-bl,la-H*.15*smoothstep(.0,.35,u)*(1.15-u))*smoothstep(-1.,1.5,al)*q2(1.-u);}}
if(uG.w>.001&&i>0&&i<5){vec2 v=o-vec2(TX-3.,ag(TX,3.)-3.);v.y*=i==3?2.1:1.5;float q=dot(v,v),la=uG.w*(i==3?.92:i==4?.30:.42)*(.95+.05*sin(uTime*2.3))*exp(-q/(i==3?420.:300.));pc=mix(pc,vec3(.86,.42,.15)*dot(pc,vec3(.34))/max(dot(F,vec3(.34)),.02),la*.85);}
#else
vec3 F=ak(k),pc=F*(.90+.12*V*mix(1.,.3,on)+.30*ai*(1.-n*.5)+.05*gr)+vec3(.20,.10,.03)*ai*(1.-n);
#endif
if(i==7){float e2=e-19.-4.*sin(o.y*.035+o.x*.02);pc*=mix(1.,mix(1.34,.80,exp(-max(e2,0.)*.16)),A(-e2));pc*=1.-.30*exp(-q2(min(e2,0.)*.22))*(1.-A(-e2));pc=mix(pc,F*1.7+.03,A(abs(e2-.7)-.5)*clamp(.5-dot(g,L.xy)*1.2,.1,1.));}float hi=gloss(uv,pressed(g.x*fl*.6,g.y*fl*.6),26.)-g0;pc+=F*clamp(hi,-.2,.6)*.7+.05*max(hi,0.);float li=clamp(.5-.75*dot(g,L.xy),0.,1.);vec3 ed=mix(F*.5,mix(F*2.1,vec3(1.,.95,.84),.24),li*li);
#ifdef NIGHT
{float f2=clamp(.22+.80*fc,0.,1.);f2*=f2;vec3 en=mix(F*.42,F*1.9+vec3(.03,.05,.08),li*.6);en+=uLC*fall*f2*mix(.62,.40,n);
if(i==1||i==4||i==6){E=mix(GO,SI,nd);FW=mix(vec3(1.,.97,.9),vec3(.86,.94,1.),nd);ed=at(uv,g);en=ed*(.20+.35*li*li)+SI*fall*f2*1.35;}if(i>5)en+=vec3(.05,.08,.11)*uLt.z*(.4+li);ed=mix(ed,en,nd);if(i<3)ed+=vec3(1.,.42,.12)*uLt.z*(1.-uB.w)*exp(-dd*.030)*f2*1.5;}
#else
if(i==1||i==4||i==6)ed=at(uv,g);
#endif
pc=mix(pc,ed,A(e-1.15-1.1*n));W+=tr*m*sh*pc;tr*=1.-m;if(tr<.004)break;}
#ifdef NIGHT
if(d>-34.){float nd=uD[i],w=1.+.45*nd;sh*=1.-(.50+.07*nd)*smoothstep(-mix(4.,11.,n)*w,mix(2.5,5.,n),I(o+mix(ld,vec2(0.,-2.4)+dl*3.,nd)*mix(.55,1.15,n),k))*(1.-m);}
#else
if(d>-30.)sh*=1.-.50*smoothstep(-mix(4.,11.,n),mix(2.5,5.,n),I(o+ld*mix(.55,1.15,n),k))*(1.-m);
#endif
#ifdef NIGHT
if(i==3&&uG.z>.002){vec2 v=o-vec2(TX,ag(TX,3.)+3.5);v.y=v.y/max(uG.z,.03);if(abs(v.x)<24.&&v.y>-26.&&v.y<8.){float lp=uG.w*(.93+.05*sin(uTime*2.3)+.03*sin(uTime*5.1+1.)),fr=D(v,vec2(-12.,3.),vec2(5.,3.),vec2(-4.,-15.)),sd=min(D(v,vec2(-4.,-15.),vec2(5.,3.),vec2(16.,1.)),D(v,vec2(-4.,-15.),vec2(16.,1.),vec2(7.5,-13.)));
float a=A(min(fr,sd)*min(uG.z*1.5,1.));if(a>0.){vec3 pa=mix(vec3(.40,.24,.36),vec3(.34,.30,.44),step(fr,0.))*(1.+.06*V);float ar=length((v-vec2(-3.,.5))*vec2(1.,.72));vec3 wm=mix(vec3(1.,.47,.13),vec3(1.,.82,.44),exp(-ar*.17));
vec3 t=fr<sd?mix(pa,wm*(.52+.52*exp(-ar*.12)),lp*.93):mix(pa*.8,vec3(.93,.36,.12)*(.42+.55*exp(-ar*.075)),lp*.88);
float op=D(v,vec2(-7.6,4.),vec2(.0,4.),vec2(-4.,-9.5));t=mix(t,mix(pa*.35,vec3(1.,.90,.60),lp),A(op));t*=1.-.35*lp*A(length((v-vec2(-5.2,1.))*vec2(1.,.75))-1.7)*A(op);
t=mix(t,mix(pa*1.5,vec3(1.,.80,.50),lp),A(abs(op)-.35)*.5);t+=(SI*.30*uLt.z+vec3(.25,.12,.04)*lp)*A(abs(v.x+4.-(v.y+15.)*(v.x>-4.?.5:-.44))-.45)*step(v.y,3.);W+=tr*a*sh*t;tr*=1.-a;}}}
#endif
if(i==5||i==3){for(int j=0;j<3;j++){float f=float(j),H=(i==3?27.:42.)*(1.-.24*abs(f-1.));vec2 v=o;v.x-=(i==3?128.:232.)+f*(i==3?11.:16.);v.y-=ag(o.x-v.x,k)+5.;if(abs(v.x)>H*.4||v.y<-H-2.)continue;float lx0=.42-((i==3?139.:248.)/340.)+uTilt.x*1.5+.10*sin(uTime*.31);v/=H;vec3 t=vec3(D(v,vec2(0.,-1.),vec2(-.19,-.60),vec2(.19,-.60)),D(v,vec2(0.,-.80),vec2(-.26,-.32),vec2(.26,-.32)),D(v,vec2(0.,-.55),vec2(-.33,.05),vec2(.33,.05)))*H;float d=min(t.x,min(t.y,t.z)),a=A(d);if(a<=0.)continue;float ae=t.x<0.?0.:t.y<0.?1.:2.,aw=ae<.5?(v.y+1.)/.4:ae<1.5?(v.y+.8)/.48:(v.y+.55)/.6,un=min(ae<1.5?9.:t.y,ae<.5?9.:t.x);
#ifdef NIGHT
vec3 F=uF[i*3]*(1.185
#else
vec3 F=ak(k)*(1.185
#endif
+.265*(1.-2.*A(v.x*H))*(-.66+.34*clamp(lx0*1.3,-1.,1.)))*(.80+.35*aw)*(1.-.35*exp(-max(un,0.)*.5));
#ifdef NIGHT
float nd=uD[i],fm2=clamp(.5+1.1*v.x*clamp(dl.x*3.,-1.,1.),0.,1.);F+=uLC*(F+.05)*uLt.z*.55*fm2*nd;if(i==3)F+=(F+.05)*vec3(1.,.42,.06)*uG.w*.6*smoothstep(-.15,.3,v.x);
W+=tr*a*sh*(F+mix(vec3(.16,.13,.09),uLC*uLt.z*.55*fm2+.02,nd)*(1.-A(d+.8)));
#else
W+=tr*a*sh*(F+vec3(.16,.13,.09)*(1.-A(d+.8)));
#endif
tr*=1.-a;}}if(i==5)for(int j=0;j<3;j++){float f=float(j),t=fract(uTime*.012+f*.13+.36);vec2 b=vec2(mix(60.,300.,t),HH*(.47+f*.05)-52.*sin(t*PI)+3.*sin(uTime*.7+f));
#ifdef NIGHT
b+=clamp(uPtr.xy*vec2(340.,HH)-b,-90.,90.)*.22*uPtr.z;float ro=clamp(uFx.w*1.5-f*.22,0.,1.);ro*=ro;b+=vec2(b.x>178.?150.:-150.,26.-f*22.)*ro;
#else
b+=clamp(uPtr.xy*vec2(340.,HH)-b,-90.,90.)*.22*uPtr.z;
#endif
b=p+T*30.-b;if(dot(b,b)>400.)continue;float a=A(ap(b,15.-f*2.6,.12*cos(t*PI)-.05,sin(uTime*3.1+f*2.)));W+=tr*a*
#ifdef NIGHT
vec3(.09,.24,.31)*mix(1.,.45,uD[5]);tr*=1.-a;}
if(i==5&&uGo.y>.001)for(int j=0;j<2;j++){float f=float(j),t=uTime*(.40-f*.09)+f*2.4;vec2 b=vec2(178.+(66.-f*14.)*sin(t)+9.*sin(t*2.7+f),HH*(.375+f*.12)+26.*sin(t*1.7+f*1.3)+7.*sin(t*4.1))+vec2(f<.5?-1.:1.,.25)*170.*(1.-uGo.y);b=p+T*32.-b;if(dot(b,b)>500.)continue;float fl=.5+.5*sin(uTime*(8.5+f)+1.6*sin(uTime*1.3+f)),dx=cos(t),a=A(bat(b,13.5-f*4.,dx*.22,fl));
vec3 bc=vec3(.075,.055,.13)*(1.45+.45*clamp(dl.x*3.,-1.,1.)*sign(b.x))+uLC*uLt.z*.06;W+=tr*a*bc;tr*=1.-a;}}
#else
vec3(.09,.24,.31);tr*=1.-a;}}
#endif
if(tr>.004){vec2 s0=vec2(178.,HH*.345),
#ifdef NIGHT
q=p-s0+T*60.-uB.xy,q0=p-s0+T*60.;
#else
q=p-s0+T*60.;
#endif
float r=length(q),an=atan(q.y,q.x);
#ifdef NIGHT
r/=1.-.055*uB.z;float sk=uR[6].x;vec3 s=mix(uR[0],uR[1],smoothstep(24.,56.,length(q0)));
#else
vec3 s=mix(vec3(1.,.70,.36),vec3(.93,.48,.28),smoothstep(24.,56.,r));
#endif
for(int i=0;i<4;i++){float k=float(i);vec2 e=p-s0+T*(56.-k*5.);float a=atan(e.y,e.x),R=37.+k*23.+2.4*sin(a*(5.+k)+k*2.)+1.3*sin(a*(9.+k*2.)+k),d=length(e)-R;if(d<-9.){continue;}
#ifdef NIGHT
s*=1.-(.34+.10*sk)*smoothstep(-6.,3.,length(e+mix(ld*.6,dl*2.2+vec2(0.,-1.4),sk))-R)*(1.-A(-d));
#else
s*=1.-.34*smoothstep(-6.,3.,length(e+ld*.6)-R)*(1.-A(-d));
#endif
#ifdef NIGHT
vec3 pc=uR[2+i]*(1.
#else
vec3 pc=mix(vec3(.965,.60,.34),vec3(.80,.36,.31),k/3.)*(1.
#endif
+.05*V+.09*exp(-max(d,0.)*.10));
#ifdef NIGHT
float near=uLt.z*sk*exp(-max(dd-24.,0.)*.021),f3=clamp(.12+.88*dot(e/(length(e)+1.),-dl),0.,1.);pc+=(pc*.7+.02)*mix(uLC,vec3(.92,.95,1.),.5)*near*.55;
s=mix(s,mix(pc,mix(vec3(1.,.86,.62),mix(pc*1.35+.02,vec3(.88,.90,.93),clamp(f3*f3*near*1.25,0.,1.)),sk),smoothstep(mix(1.6,1.45,sk),.5,d)*mix(.6,.92,sk)),A(-d));}
s*=1.+.05*V*sk*A(length(q0)-60.);s+=(uHz-s*.35)*uGo.z*exp(-max(HH*.585-p.y-T.y*50.,0.)*.0165);
// stars: pin-holes in the sheets of the sky, with the light behind them
if(uG.y>.001){for(int j=0;j<2;j++){float G=j==0?12.5:27.;vec2 e=p-s0+T*(j==0?50.:46.)+vec2(300.+float(j)*7.,500.),c=floor(e/G),h2=h22(c+float(j)*31.);float hh=h21(c+17.+float(j)*9.);if(hh>(j==0?.40:.55))continue;vec2 v=(fract(e/G)-.5-(h2-.5)*.86)*G;float R=j==0?mix(.34,.68,h2.x*h2.x):mix(.78,1.18,h2.y),R1=max(R,.62/Z),on=min(1.,1.25*R/R1)*smoothstep(0.,.16,uG.y*1.16-hh/(j==0?.40:.55)),tw=hh<.2?.72+.28*sin(uTime*(.9+hh*7.)+hh*90.):1.,l=length(v)-R1;R=R1;
on*=smoothstep(41.,46.,length(p-s0-v+T*57.));if(j==0)on*=smoothstep(.38,.8,Z);vec3 st=mix(vec3(1.,.93,.76),vec3(.86,.94,1.),h2.x);s+=st*.17*exp(-max(l,0.)*(j==0?1.5:.85))*on*tw;s=mix(s,mix(s*.45,s*1.6+.10,clamp(.5-v.y/R*.5,0.,1.)),A(abs(l-.45)-.32)*on*.7);s=mix(s,st*1.05,A(l)*on*tw);}}
#else
s=mix(s,mix(pc,vec3(1.,.86,.62),smoothstep(1.6,.5,d)*.6),A(-d));}
#endif
float st=floor(an*24./TAU+.5),ay=abs(fract(an*24./TAU+.5)-.5)*r*TAU/24.,lg=mod(st,2.),hl=q2(.5+.5*cos(an*2.-uTilt.x*7.-uTilt.y*4.-uTime*.10-.6));
#ifdef NIGHT
s=mix(s,mix(mix(vec3(1.,.80,.48),aj(dot(uv,vec2(.7,1.2))+an*.5)*.6+vec3(.42,.27,.14),.45),vec3(.62,.74,.95),uB.w),uGo.x*A(ay
#else
s=mix(s,mix(vec3(1.,.80,.48),aj(dot(uv,vec2(.7,1.2))+an*.5)*.6+vec3(.42,.27,.14),.45),A(ay
#endif
-.55-r*.006)*smoothstep(26.,29.,r)*smoothstep(74.+60.*lg,60.+40.*lg,r)*(.35+.65*hl));float sd=r-26.;
#ifdef NIGHT
s+=mix(vec3(.62,.24,.06)*.26*(1.-.45*uG.x),vec3(.060,.075,.090)*uLt.z,uB.w)*(1.-uLt.w)*exp(-max(sd,0.)*mix(.075,.06,uB.w));s*=1.-mix(.16,.24,max(uB.w,min(uG.x*4.,1.)))*smoothstep(5.,-3.,length(q+ld*.45*(1.-.6*uB.z))-26.)*(1.-A(sd));
if(sd<1.&&uB.w>.5){vec3 u=moon(q,normalize(L.xy*.4+vec2(-.5,-.8)),V,g0,uv,uG.x);u=mix(u,uR[1]*.7+u*.45,uGo.w);u*=1.-.10*uB.z;u=mix(u,mix(vec3(1.,.99,.95),u,.25),A(-sd-.9)*.8);s=mix(s,u,A(sd));}else
#else
s+=vec3(.62,.24,.06)*.26*exp(-max(sd,0.)*.075);s*=1.-.16*smoothstep(5.,-3.,length(q+ld*.45)-26.)*(1.-A(sd));
#endif
if(sd<1.){vec3 u=mix(vec3(1.,.90,.60),vec3(1.,.74,.38),smoothstep(-26.,4.,q.y))*(1.+.04*V);
for(int j=0;j<4;j++){float f=float(j);
#ifdef NIGHT
vec2 e=p-s0+T*(57.-f*3.2)-uB.xy;e/=1.-.055*uB.z;
#else
vec2 e=p-s0+T*(57.-f*3.2);
#endif
float yy=-9.5+f*8.6+1.9*sin(e.x*(.13+f*.02)+f*2.3)+.8*sin(e.x*.31+f*4.1),bd=yy-e.y;
u*=1.-.30*smoothstep(4.5,-.5,bd-ld.y*.0)*(1.-A(bd));
vec3 bc=(f<.5?vec3(1.,.66,.30):f<1.5?vec3(.985,.50,.24):f<2.5?vec3(.90,.35,.22):vec3(.74,.23,.22))*(1.+.05*V+.10*exp(-max(-bd,0.)*.22));
u=mix(u,mix(bc,vec3(1.,.90,.66),smoothstep(-1.5,-.4,bd)*.55),A(bd));}
#ifdef NIGHT
u*=mix(vec3(1.),mix(vec3(1.,.49,.30),vec3(.98,.52,.46),smoothstep(-24.,10.,q.y)),uG.x)*(1.-.12*uB.z);u=mix(u,mix(vec3(1.,.82,.50),u,.35),A(-sd-.9)*.8*(1.-.65*uG.x));
#else
u=mix(u,mix(vec3(1.,.82,.50),u,.35),A(-sd-.9)*.8);
#endif
s=mix(s,u,A(sd));}
W+=tr*sh*s;}c=W;}
#ifdef NIGHT
{float f=uFx.x;E=mix(GO,vec3(.46,.53,.67),f);FW=mix(vec3(1.,.97,.9),vec3(1.25,1.32,1.4),f);Y=mix(Y,vec3(.028,.062,.135),f);}vec3 HL=mix(vec3(1.),vec3(.90,.93,1.),uFx.x);
#endif
#ifdef NIGHT
vec3 am=mix(vec3(.968,.930,.858),vec3(.874,.854,.836),uFx.x)*(1.+.035*V+.03*gr)+vec3(.045,-.018,.008)*uFx.x*(1.-uFx.x);
#else
vec3 am=vec3(.968,.930,.858)*(1.+.035*V+.03*gr);
#endif
if(edge>-1.){vec3 ft=am*(1.01+.03*smoothstep(60.,0.,fy));
#ifdef NIGHT
ft*=1.-.17*uFx.x*smoothstep(34.,-2.,fy);ft=mix(ft,vec3(1.,.985,.95)*HL,A(fy-1.3)*.8);ft=mix(ft,foil(uv,pressed(0.,.12),mix(vec3(1.0,.74,.36),SI*.8,uFx.x))+.08
#else
ft=mix(ft,vec3(1.,.985,.95),A(fy-1.3)*.8);ft=mix(ft,foil(uv,pressed(0.,.12),vec3(1.0,.74,.36))+.08
#endif
,A(abs(fy-5.)-.6)*smoothstep(24.,27.,h.x));c*=1.-.45*smoothstep(-9.,1.,fy)*step(fy,0.);c=mix(c,ft,A(-fy));}vec2 sp=p+ld*.55,X=C-abs(sp-C);bool s2=X.x<X.y;float sl=s2?abs(sp.y-C.y):abs(sp.x-C.x),sd=length(vec2(sl-floor(sl/O+.5)*O,max((s2?X.x:X.y)-11.2,0.)))-6.1;sd=min(sd,length(X-14.5)-14.);c*=1.-mix(.52,.30,A(-fy))*smoothstep(5.,-3.,sd)*step(0.,edge);if(edge<1.){vec2 w=p-C;float az=pow(max(dot(normalize(w/C),normalize(L.xy+vec2(1e-3))),0.),14.);
#ifdef NIGHT
vec3 gl=mix(vec3(1.,.86,.56),vec3(.55,.68,.95),uFx.x)*az*.9;
#else
vec3 gl=vec3(1.,.86,.56)*az*.9;
#endif
if(Q<1.){vec3 un=mix(Y*.7,foil(uv,pressed(0.,.3),E)*.9+gl*.5,A(abs(K-8.4)-2.3)*step(0.,ah));un*=.62+.38*smoothstep(-.6,-2.2,Q+dot(bg,L.xy)*.9);if(edge<0.)c=un;}
#ifdef NIGHT
vec3 pp=am*mix(vec3(1.),vec3(.93,.935,.955),uFx.x)*(1.+.05*V*uFx.x)*(.98
#else
vec3 pp=am*(.98
#endif
+.05*L.x*(uv.x-.5)+.03*(1.-uv.y));float li=clamp(.5+.75*dot(bg,L.xy),0.,1.);pp=mix(pp,
#ifdef NIGHT
mix(mix(vec3(.70,.61,.50),vec3(.36,.40,.55),uFx.x),vec3(1.,.985,.95)*HL,li)
#else
mix(vec3(.70,.61,.50),vec3(1.,.985,.95),li)
#endif
,A(-U-.95)*.85);pp=mix(pp,foil(uv,pressed(bg.x*.8,bg.y*.8),E)+gl+.06,A(-edge-1.15));float ao=-rbox(p-C,C,14.);vec2 rg=normalize(w/C+1e-4);pp=mix(pp,foil(uv,pressed(rg.x*.5,rg.y*.5),E)+gl+.05,A(abs(ao-2.6)-.65));pp*=1.-.22*A(abs(ao-3.7)-.4);c=mix(c,pp,fm);}{vec2 m=p-vec2(170.,HH-11.5);float l=length(m);if(l<15.){c*=1.-.35*smoothstep(13.,9.,length(m+ld*.3));c=mix(c,Y,A(l-10.));c=mix(c,foil(uv,pressed(sign(m.x)*.7,sign(m.y)*.7),
#ifdef NIGHT
mix(vec3(1.,.80,.46),SI*.9,uFx.x))+mix(vec3(.16,.12,.06),vec3(.09,.12,.17),uFx.x)
#else
vec3(1.,.80,.46))+vec3(.16,.12,.06)
#endif
,max(A((abs(m.x)+abs(m.y)-4.5)*.707),A(abs(l-7.2)-.4)));}}
#ifdef NIGHT
{float f=uFx.z;E=mix(GO,SI,f);FW=mix(vec3(1.,.97,.9),vec3(.88,.94,1.),f);}
#endif
vec2 cp=p-vec2(43.,HH*.505)+T*-9.-vec2(1.5*sin(uTime*.21),0.);if(abs(cp.x)<54.&&abs(cp.y)<34.){float d=J(cp);c*=1.-.42*smoothstep(4.,-4.,J(cp+ld*.5))*A(-d);if(d<1.){vec2 g=normalize(vec2(J(cp+vec2(.6,0.)),J(cp+vec2(0.,.6)))-d+1e-5);vec3 cc=vec3(.985,.945,.89)*(1.+.03*V)-vec3(.05,.09,.11)*smoothstep(-14.,14.,cp.y);float f=sin(TAU*d/3.8)*smoothstep(2.5,5.,-d)*smoothstep(10.,7.,-d)*smoothstep(2.2,3.4,3.8*Z);cc+=.5*clamp(gloss(uv,pressed(g.x*f*.5,g.y*f*.5),26.)-g0,-.2,.4);
#ifdef NIGHT
float nf=uFx.z,cm=clamp(.35+.75*dot(g,dl),0.,1.);cc+=vec3(.22,-.10,.06)*nf*(1.-nf);float ms=smoothstep(-46.,40.,cp.x-cp.y*.7);cc*=1.+nf*f*(.05+.10*uLt.z)*dot(g,dl);cc*=1.-.26*nf*A(abs(d+2.2)-.45);cc=mix(cc,cc*(mix(vec3(.37,.38,.54),vec3(.61,.68,.80),ms)+vec3(.13,.14,.14)*uLt.z*(.25+.75*ms)*(.7+.6*exp(d*.22)*cm)),nf);
c=mix(c,mix(cc,mix(foil(uv,pressed(g.x*.9,g.y*.9),E)+.06,mix(cc*.80,vec3(.97,.99,1.02),clamp((.04+cm*cm*1.25)*(.25+.75*uLt.z),0.,1.)),nf),A(-d-mix(1.1,1.35,nf))),A(d));
#else
c=mix(c,mix(cc,foil(uv,pressed(g.x*.9,g.y*.9),E)+.06,A(-d-1.1)),A(d));
#endif
}}vec2 to=uPtr.xy*vec2(340.,HH)-vec2(292.,90.);float ac=clamp(atan(to.y,-to.x)*.3,-.35,.4)*uPtr.z,as=-.10+.07*sin(uTime*.33+1.4)-ac*.55+uTilt.y*.15,fl=.5+.5*sin(uTime*1.3+.8);vec2 q=p-vec2(288.,97.)-vec2(4.*sin(uTime*.33),4.*sin(uTime*.47+1.))-T*vec2(8.,14.);if(dot(q,q)<9500.){float s=66.;mat2 M=rot(as);vec2 b=M*q/s,bs=M*(q+ld*.95)/s;float u=mix(1.12,.84,fl);vec2 a0=vec2(-.26,.06),a1=vec2(.26,.06),W1=vec2(.62,-1.12*u),W2=vec2(-.30,-1.05*u),Tt=vec2(.77,-.27),Hd=vec2(-.80,-.30+ac*.8),Bk=Hd+vec2(-.21,.17+ac*.2),Bt=vec2(.02,.36),G=vec2(.02,.02);float ds=min(min(D(bs,a0,a1,W1),D(bs,a0,a1,W2)),min(min(D(bs,vec2(.10,.22),vec2(.16,.02),Tt),D(bs,vec2(-.10,.22),vec2(-.16,.02),Hd)),D(bs,a0-vec2(.06,0.),a1+vec2(.06,0.),Bt)))*s;c*=1.-.46*smoothstep(2.6,-2.6,ds);
#ifdef NIGHT
float nc=uFx.y,mg=clamp(.5+.62*dot(q/s,dl),0.,1.);vec3 R0=mix(vec3(.93,.25,.16),vec3(.60,.095,.135)+vec3(.20,.10,.13)*mg*mg*uLt.z,nc)*(1.+.05*V);E=mix(GO,SI,nc);FW=mix(vec3(1.,.97,.9),vec3(.88,.94,1.),nc);
#else
vec3 R0=vec3(.93,.25,.16)*(1.+.05*V);
#endif
B(c,b,s,G,a1,W2,R0*.60,0.);B(c,b,s,a0,G+.01,W2,R0*.86,0.);B(c,b,s,vec2(.05,.28),vec2(.14,.10),Tt,R0*.60,0.);B(c,b,s,vec2(.14,.11),vec2(.14,-.02),Tt,R0*1.02,0.);B(c,b,s,vec2(-.05,.28),vec2(-.14,.10),Hd,R0*.70,0.);B(c,b,s,vec2(-.14,.11),vec2(-.15,-.02),Hd,R0*1.10,0.);B(c,b,s,Hd+vec2(.10,.09),Hd,Bk,R0*.82,0.);B(c,b,s,a0-vec2(.07,0.),vec2(.03,.0),Bt,R0*.92,.6);B(c,b,s,vec2(.02,.0),a1+vec2(.07,0.),Bt,R0*.58,0.);B(c,b,s,a0,G,W1,
#ifdef NIGHT
mix(R0,mix(vec3(1.,.52,.36),vec3(.74,.30,.38),nc),.55)
#else
mix(R0,vec3(1.,.52,.36),.55)
#endif
,.9);float d2=D(b,G-vec2(.004,0.),a1,W1)*s;vec2 ax=W1-G,nn=normalize(vec2(-ax.y,ax.x));float af=dot(b-G,ax)/dot(ax,ax),cs=dot(b-G,nn)*s;vec3 wc=R0*(.66+.22*af);float tE=dot(b-a1,normalize(vec2(W1.y-a1.y,a1.x-W1.x)))*s,wd=abs(cs)+abs(tE)+.01,wf=abs(cs)/wd*4.,wl=floor(wf+.5);wc=mix(wc,foil(uv,pressed(nn.x*.3,nn.y*.3),E),clamp(.5-(abs(wf-wl)*wd*.25-.38)*Z,0.,1.)*step(.5,wl)*step(wl,3.5)*smoothstep(4.,9.,wd));c=mix(c,wc,A(d2));c=mix(c,
#ifdef NIGHT
mix(vec3(1.,.80,.62),aj(af*.7)*.5+vec3(.55,.48,.42),smoothstep(.05,.30,length(uTilt)))*mix(vec3(1.),vec3(.62,.72,.95),nc)
#else
mix(vec3(1.,.80,.62),aj(af*.7)*.5+vec3(.55,.48,.42),smoothstep(.05,.30,length(uTilt)))
#endif
,A(d2)*A(abs(tE)-1.4));c=mix(c,foil(uv,pressed(nn.x*.4,nn.y*.4),E)+.12,A(abs(cs)-.55)*step(0.,af)*step(af,1.)*A(min(d2,D(b,a0,G,W1)*s)));}c+=(h21(px*uPx+5.)-.5)/160.;return c;}`;
export default {
  id: "paper-canyon", name: "Paper canyon", tint: "#d9694a", dark: false,
  base: "radial-gradient(circle at 50% 40%, #fff3cf 0 13%, #f6c98a 14% 27%, #e8845a 28% 42%, #a8404a 43% 57%, #1f4658 58% 74%, #f5ecdb 75%)",
  face: { words: "foot", align: "center", icon: "none" },
  type: {"titleSize":1.85,"kindSize":0.66,"title":{"fontFamily":"Londrina Solid","fontWeight":400,"color":"#1d3340","lineHeight":1.04,"letterSpacing":".01em"},"kind":{"fontFamily":"Londrina Solid","fontWeight":400,"letterSpacing":".2em","color":"#8a3828","textTransform":"uppercase"},"icon":{"color":"#1d3340"}},
  mind: { make: fresh, step },
  did: ({ mem: m }) => !m || m.moon !== m.goal || m.h > .6 ? null : m.goal ? "night" : m.busy ? "day" : null,
  due: ({ mem: m }) => !m ? null : m.busy ? (m.goal ? 2.7 : 2.35) - m.since : m.armed && m.on > 0 ? .2 - m.on + 2.7 : null, // (Only on the sun: nothing else here waits for a hand.)
  make(gl, K) {
    const TAIL = "\nvoid main(){ outC = vec4(clamp(skin(vUv, vUv * uRes), 0., 1.), 1.); }", NIGHT_SRC = "#define NIGHT\n" + PAPER + TAIL, day = K.frag(PAPER + TAIL, "paper-canyon"); let dusk = null, later = null, drawn = 0;
    // the second program is made aside, a moment after the card first shows, so that nothing halts when the sun is touched
    const ahead = (now) => {
      if (!later) { const par = gl.getExtension("KHR_parallel_shader_compile"); if (!par) { dusk = K.frag(NIGHT_SRC, "paper-canyon-night"); return; } const p = gl.createProgram(); for (const [k, x] of [[gl.VERTEX_SHADER, "#version 300 es\nin vec2 a; out vec2 vUv; void main(){ vUv = vec2(a.x * .5 + .5, .5 - a.y * .5); gl_Position = vec4(a, 0., 1.); }"], [gl.FRAGMENT_SHADER, K.HEAD + NIGHT_SRC]]) { const q = gl.createShader(k); gl.shaderSource(q, x); gl.compileShader(q); gl.attachShader(p, q); } gl.bindAttribLocation(p, 0, "a"); gl.linkProgram(p); later = { p, par }; return; }
      if (!now && !gl.getProgramParameter(later.p, later.par.COMPLETION_STATUS_KHR)) return; if (!gl.getProgramParameter(later.p, gl.LINK_STATUS)) { dusk = K.frag(NIGHT_SRC, "paper-canyon-night"); return; }
      const p = later.p, u = {}; for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) { const a = gl.getActiveUniform(p, i); u[a.name.replace("[0]", "")] = { l: gl.getUniformLocation(p, a.name), t: a.type, n: a.size }; } dusk = { p, u };
      K.screen(); gl.viewport(0, 0, 1, 1); K.use(dusk, {}); K.full(); // one dot, painted over at once: the card's driver finishes its own share of the work
    };
    return { draw(s) {
      const m = s.mem, on = m && (m.busy || m.goal);
      if (!dusk && later && m && m.on > 0) ahead(true); if (!dusk && on) dusk = K.frag(NIGHT_SRC, "paper-canyon-night"); else if (!dusk && s.time && !s.still && (later || s.near > .01 || ++drawn > 20)) ahead();
      K.screen(); if (on) K.use(dusk, { ...K.std(s), ...hour(m, s) }); else K.use(day, K.std(s)); K.full();
    } };
  },
};
