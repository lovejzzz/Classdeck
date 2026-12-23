// The place the summoning happens in: a broken stone dial afloat on a sea of cloud, giants of stone round it, a moon with
// a piece gone, and a dial of light in the sky. Everything is lit by the same few lights (moon, circle, lightning).
import { T, V, NOISE, FOV, lerp, RNG } from "./engine.js";
import { NOISETEX, sculpt, sm, smx, ell, cap, rbox } from "./kit.js";
export const Y = -2.9, RG = [1.25, 3.47, 4.57, 5.62]; // the floor; where one stone ring ends and the next begins
const MOON = V(0, .118, -.993).normalize(), F = (x) => x.toFixed(3);

// ——— Light, cloud and distance, the same for every stone ———
const HEAD = `uniform float uTime,uG,uFl,uWv,uWa,uSw,uDawn,uCalm;uniform vec3 uFP,uC1,uC2,uC3,uD,uMc,uHz;uniform vec2 uRes;uniform sampler2D uNz,uCl;${NOISE}
const vec3 MD=vec3(${F(MOON.x)},${F(MOON.y)},${F(MOON.z)}),MP=vec3(0.,34.,-96.);
float cH(vec2 x,float l){float r=length(x);float w=(r-uWv)/(3.+uWv*.12);x=rot(uSw/(1.+r*.035))*x;vec2 o=vec2(uTime*.0016,uTime*.0009);
 float h=(1.-textureLod(uNz,x*.0068+o,l).b)*.66+(1.-textureLod(uNz,x*.023-o*2.+.31,l+1.).b)*.30+(textureLod(uNz,x*.083+o*3.,l+2.).g-.5)*.12;
 return -13.+h*9.2-3.2*exp(-r*r*.010)+uWa*exp(-w*w)*2.4;}
vec3 rit(){return mix(uC1,uC3,.12);}`;
const SOLID = `${HEAD}
vec4 tri(vec3 p,vec3 n){vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;return texture2D(uNz,p.zy)*w.x+texture2D(uNz,p.xz)*w.y+texture2D(uNz,p.xy)*w.z;}
vec3 bumpy(vec3 n,vec3 P,float h,float k){vec3 a=dFdx(P),b=dFdy(P);vec3 r1=cross(b,n),r2=cross(n,a);float det=dot(a,r1);vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);return normalize(abs(det)*n-k*g+1e-9*n);}
vec3 lit(vec3 P,vec3 n,vec3 g,vec3 alb,float ao,float wet){vec3 v=normalize(cameraPosition-P);vec3 e=normalize(n*.35+g);float f=1.-max(0.,dot(e,v));
 vec3 ml=normalize(MP-P);vec3 c=alb*(uHz*.9+uD*.5)*(.55+.45*n.y)*ao;
 c+=alb*uMc*max(0.,dot(n,ml)*.8+.2)*ao*1.5+uMc*pow(f,3.)*smoothstep(-.35,.6,dot(e,ml))*.75*ao;
 vec3 h=normalize(v+MD);c+=uMc*pow(max(0.,dot(n,h)),mix(12.,60.,wet))*mix(.02,.55,wet)*ao;
 vec3 l=vec3(0.,${F(Y + 1.2)},0.)-P;float d=length(l);l/=max(d,1e-3);float w=max(0.,dot(n,l)*.82+.18);c+=(alb+.015)*mix(rit(),vec3(1.),.12)*uG*w*ao*20./(6.+d*1.1+d*d*.075);
 l=uFP-P;d=length(l);l/=d;c+=(alb+.03)*mix(uC3,vec3(1.),.6)*uFl*max(0.,dot(n,l)*.85+.15)*ao*230./(110.+d*d*.13);return c;}
vec3 air(vec3 c,vec3 P,float sea){float d=length(P-cameraPosition);float f=1.-exp(-pow(d*.0105,1.6));float r=length(P.xz);if(sea>.5){float k=P.y-cH(P.xz,1.);f=max(f,smoothstep(8.,-1.,k+(texture2D(uNz,P.xz*.05+P.y*.04+uTime*.004).r-.5)*9.));}
 return mix(c,texture2D(uCl,gl_FragCoord.xy/uRes).rgb,f);}`;

// ——— Signs: distances to the nearest line, so they stay sharp as near as the lens goes ———
const RUNE = `float sg(vec2 p,vec2 a,vec2 b){vec2 q=p-a,c=b-a;return length(q-c*clamp(dot(q,c)/dot(c,c),0.,1.));}
float rune(vec2 q,float id){if(max(abs(q.x),abs(q.y))>.8)return .4;float h=h11(id*7.13+1.7),x=h>.55?-.2:0.;float d=h>.9?.4:sg(q,vec2(x,-.45),vec2(x,.45));for(int i=0;i<3;i++){float f=float(i);float y=floor(h11(id*3.7+f*5.1)*4.)/3.*.84-.42;
 float s=x<-.1?1.:(h11(id+f*9.3)<.5?-1.:1.);float e=(floor(h11(id*1.9+f*2.3)*3.)-1.)*.28;d=min(d,sg(q,vec2(x,y),vec2(x+s*(x<-.1?.42:.28),clamp(y+e,-.45,.45))));}if(h11(id*11.3)<.3)d=min(d,abs(length(q-vec2(0.,.16))-.17));return d;}
float band(float r,float a,float R,float H,float N,float o){float k=a/6.2831853*N+.5;return rune(vec2((fract(k)-.5)*6.2831853*R/N,r-R)/H,mod(floor(k),N)+o)*H;}`;
const DIAL = `${RUNE}
float star(vec2 p,float n,float R,float k){float w=6.2831853/n,a=atan(p.y,p.x),b=mod(a,w)-w*.5,s=9.,r=length(p),A=R*cos(w*k*.5),E=R*sin(w*k*.5);for(int i=-2;i<=2;i++){float c=b+(float(i)+0.)*w;s=min(s,length(vec2(r*cos(c)-A,max(0.,abs(r*sin(c))-E))));}return s;}
float lines(vec2 p){float r=length(p),a=atan(p.y,p.x);float d=9.;
 if(r<${F(RG[0])}){d=min(abs(r-1.06)-.012,abs(r-.98));d=min(d,star(p,3.,.98,1.));d=min(d,star(-p,3.,.98,1.));d=min(d,abs(r-.30));}
 else if(r<${F(RG[1])}){d=min(abs(r-1.44)-.006,abs(r-3.34)-.018);d=min(d,abs(r-3.22));d=min(d,star(p,8.,3.22,3.)-.006);d=min(d,abs(r-2.28));float w=.7853982;float b=mod(a,w)-w*.5;vec2 c=vec2(r*cos(b),r*sin(b));float m=length(c-vec2(2.60,0.));d=mix(d,9.,step(m,.23));d=min(d,abs(m-.23));d=min(d,rune((c-vec2(2.60,0.)).yx/.26,floor(a/w)+60.)*.26);}
 else if(r<${F(RG[2])}){d=min(abs(r-3.60)-.004,abs(r-4.44)-.010);d=min(d,band(r,a,4.02,.44,44.,3.));}
 else if(r<${F(RG[3])}){d=min(abs(r-4.70)-.008,abs(r-5.46)-.02);d=min(d,abs(r-5.33));float w=6.2831853/7.;float b=mod(a+w*.5,w)-w*.5;vec2 c=vec2(r*cos(b),r*sin(b))-vec2(5.02,0.);float m=length(c);float t=band(r,a,5.02,.36,70.,130.);d=min(d,m<.40?9.:t);if(m<.36)d=9.;d=min(d,abs(m-.36)-.012);d=min(d,abs(m-.29));d=min(d,rune(c.yx/.34,floor((a+w*.5)/w)+90.)*.34);
  float T=6.2831853/168.;float tb=(mod(a,T)-T*.5)*r;d=min(d,length(vec2(tb,max(0.,abs(r-5.395)-.03))));}
 return d;}`;
/** r: distance to a line, g: to a joint between stones, b: which stone, a: to a crack. All in 0.35 units. */
function dial(S) {
  return S.bake("dial3", 2048, 2048, `${DIAL}
  vec4 paint(vec2 uv){vec2 p=(uv-.5)*17.;float r=length(p),a=atan(p.y,p.x)+3.1415927;float R0=0.,R1=${F(RG[0])},N=6.;float id=1.;if(r>R1){R0=R1;R1=${F(RG[1])};N=16.;id=2.;if(r>2.28){R0=2.28;id=2.5;}else R1=2.28;}if(r>${F(RG[1])}){R0=R1;R1=${F(RG[2])};N=22.;id=3.;}if(r>${F(RG[2])}){R0=R1;R1=${F(RG[3])};N=30.;id=4.;}
  if(r>${F(RG[3])}){float k=floor((r-${F(RG[3])})/.98);R0=${F(RG[3])}+k*.98;R1=R0+.98;N=34.+k*5.;id=5.+k;}
  float q=a/6.2831853*N+id*.37;float e=abs(fract(q)-.5);float w=6.2831853/N*r;float wob=(vn(p*3.)-.5)*.05;float j=min((.5-e)*w,min(r-R0,R1-r)+(id>4.5?wob:0.))+wob*.4;float st=h21(vec2(floor(mod(q,N)),id*3.1));
  vec2 g=vec2(a*2.6,log(max(r,.2))*3.4);g+=(vec2(vn(p*1.7),vn(p*1.7+9.))-.5)*1.1;vec2 i0=floor(g);float d1=9.,d2=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=i0+vec2(x,y);vec2 s=o+.1+.8*h33(vec3(mod(o.x,16.),o.y,4.)).xy;float d=length(g-s);if(d<d1){d2=d1;d1=d;}else d2=min(d2,d);}
  return vec4(clamp(lines(p)/.35,0.,1.),clamp(j/.35,0.,1.),st,clamp((d2-d1)*r*.22/.35,0.,1.));}`, {}, false);
}

// ——— Shapes ———
const fold = (a, y) => Math.abs(Math.cos(a * 6.5 + Math.sin(y * .55 + a * 2) * .9)) - .5;
function giant(kind) { return (x0, y, z) => {
  const x = Math.abs(x0), a = Math.atan2(x0, z + .001), yy = Math.max(-1, Math.min(7.2, y)), k = yy / 7.2, R = lerp(2.55, 1.25, Math.pow(Math.max(0, k), .8)) + .46 * fold(a, y) * (1 - Math.max(0, k) * .72);
  let d = Math.max((Math.hypot(x, z * 1.22) - R) * .82, y - 7.3);
  d = sm(d, ell(x, y - 6.95, z + .05, 2.05, .92, 1.12), .7); // shoulders
  d = sm(d, ell(x, y - 7.65, z, 1.12, .62, .95), .4);
  if (kind === 0) { // hooded, both hands on a sword
    d = sm(d, ell(x, y - 8.75, z + .12, .98, 1.36, 1.12), .28); d = sm(d, ell(x, y - 9.75, z + .5, .46, .74, .6), .5);
    d = smx(d, -ell(x, y - 8.52, z - 1.0, .60, .92, .82), .10); d = Math.min(d, ell(x, y - 8.45, z - .10, .5, .8, .42));
    d = sm(d, cap(x, y, z, [1.72, 6.75, .05], [2.05, 5.3, .75], .62, .72), .3); { const w = .05 * Math.sin(y * 9 + x * 5); d = sm(d, cap(x, y, z, [2.05, 5.3, .75], [.62, 5.10, 1.75], .72, .44) + w, .2); d = sm(d, cap(x, y, z, [1.9, 4.75, .95], [1.0, 4.05, 1.55], .5, .20) + w, .25); }
    d = Math.min(d, ell(x - .24, y - 5.02, z - 2.0, .30, .33, .32)); d = Math.min(d, rbox(x, y - 1.9, z - 2.02, .36 - Math.max(0, 1.2 - y) * .05, 2.75, .10, .04)); d = Math.min(d, rbox(x, y - 4.62, z - 2.02, 1.12, .15, .17, .05)); d = Math.min(d, cap(x, y, z, [0, 4.7, 2.02], [0, 5.75, 2.02], .13)); d = Math.min(d, ell(x, y - 5.95, z - 2.02, .26, .26, .2));
  } else { // crowned, a star of light between the hands
    d = sm(d, ell(x, y - 8.62, z - .06, .66, .98, .76), .22); d = sm(d, cap(x, y, z, [0, 8.92, .70], [0, 8.46, .84], .07, .12), .10); d = sm(d, cap(x, y, z, [.05, 8.96, .78], [.46, 9.0, .60], .11), .06); d = smx(d, -ell(x - .25, y - 8.74, z - .86, .19, .12, .2), .06); d = sm(d, ell(x, y - 8.12, z - .72, .22, .055, .10), .04); d = sm(d, ell(x, y - 8.0, z - .70, .17, .06, .10), .03);
    d = sm(d, ell(x, y - 8.2, z + .35, .98, 1.75, .62), .25); // the veil down the back
    for (let i = 0; i < 4; i++) { const q = i * .36, l = 2.45 - i * .28; d = Math.min(d, cap(x, y, z, [Math.sin(q) * .6, 8.9 + Math.cos(q) * .65, -.05], [Math.sin(q) * l, 8.9 + Math.cos(q) * l, -.25], .17, .07)); }
    d = Math.min(d, Math.hypot(Math.hypot(x, y - 8.9) - 1.42, z + .14) - .13);
    d = sm(d, cap(x, y, z, [1.65, 6.75, .05], [2.0, 5.2, .9], .58, .68), .3); { const w = .05 * Math.sin(y * 9 + x * 5); d = sm(d, cap(x, y, z, [2.0, 5.2, .9], [.95, 5.5, 2.0], .62, .30) + w, .2); d = sm(d, cap(x, y, z, [1.95, 4.7, 1.0], [1.25, 3.7, 1.6], .5, .14) + w, .25); } d = sm(d, ell(x - .72, y - 5.55, z - 2.22, .30, .16, .36), .12);
  }
  return d; }; }
const rockF = (sx, sy, sz, s) => (x, y, z) => { const n = Math.sin(x * 2.3 + s) * Math.sin(y * 1.9 + s * 2) * Math.sin(z * 2.6 + s * 3) * .20 + Math.sin(x * 5.1 + y * 3 + s) * Math.sin(z * 4.7 - y * 2) * .09; const t = Math.max(0, -y) / sy, w = Math.pow(Math.max(.02, 1 - t), .75); return Math.max((Math.hypot(x / sx, z / sz) - w * (1 + n * .7) * (1 + .12 * Math.sin(y * 7 + x))) * Math.min(sx, sz) * .6, y - .12 - n * .3); };
const colF = (x, y, z) => { const r = Math.hypot(x, z), a = Math.atan2(z, x); let d = Math.max(r - (.56 - y * .018 - .035 * Math.abs(Math.cos(a * 8))), Math.max(-y, y - 4.2 - Math.sin(x * 4 + 1) * .30 - z * .7 - Math.sin(z * 9 + x * 5) * .12)); d = Math.min(d, rbox(x, y - .16, z, .80, .17, .80, .04)); d = sm(d, Math.hypot(r - .60, y - .44) - .12, .05); return Math.max(d, -(Math.hypot(x - .62, y - 2.2, z - .25) - .30)); };
const white = () => new T.Color(1, 1, 1);

export function place(S) {
  const nz = NOISETEX(), R = RNG(77), P = S.pal, wide = S.asp > 1.3, L = (a, b, k) => a.clone().lerp(b, k);
  // One set of lights, shared by every material here.
  const lum = (c) => c.r * .3 + c.g * .6 + c.b * .1, hz = L(P[0], P[2], .42); { const g = lum(hz); hz.lerp(new T.Color(g, g, g).lerp(P[3], .25 * g), .38); hz.multiplyScalar(.062 / Math.max(.02, lum(hz))); } const deep = P[0].clone().multiplyScalar(.022 / Math.max(.004, lum(P[0])));
  const u = { uG: { value: 0 }, uFl: { value: 0 }, uFP: { value: V(0, 20, -10) }, uWv: { value: 0 }, uWa: { value: 0 }, uSw: { value: 0 }, uDawn: { value: 0 }, uCalm: { value: 0 }, uC1: { value: P[1] }, uC2: { value: P[2] }, uC3: { value: P[3] }, uD: { value: deep }, uMc: { value: L(P[3], new T.Color("#fff"), .45) }, uHz: { value: hz }, uRes: { value: new T.Vector2(1, 1) }, uNz: { value: nz }, uCl: { value: null } };
  const all = [], stone = (geo, o, order = -700) => { const m = S.add(geo, S.shader({ ...o, uniforms: { ...u, ...(o.uniforms || {}) } }), order); all.push(m); m.u = m.material.uniforms; return m; };

  // ——— Sea of cloud and storm, followed at a third of the size ———
  const rt = S.own(new T.WebGLRenderTarget(8, 8, { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false })); u.uCl.value = rt.texture;
  const cu = { ...u, uTime: { value: 0 }, uCam: { value: V() }, uM: { value: new T.Matrix4() }, uEye: { value: 0 }, uCl: { value: null } };
  const cloud = S.own(new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: cu, vertexShader: "uniform mat4 uM;uniform vec3 uCam;varying vec3 vD;void main(){vec4 w=uM*vec4(position.xy,1.,1.);vD=w.xyz/w.w-uCam;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: `#define pow(a,b) pow(max(a,1e-6),b)
    ${HEAD}uniform vec3 uCam;uniform float uEye;varying vec3 vD;
    void main(){vec3 d=normalize(vD);float el=d.y;vec2 mo=vec2(d.x,d.y-MD.y)/max(.2,-d.z);float mr=length(mo),toward=exp(-mr*mr*2.2);
     vec3 fl=mix(uC3,vec3(1.),.6)*uFl;vec3 fd=normalize(uFP-uCam);float fw=exp(-(1.-max(0.,dot(d,fd)))*9.);
     // the air, and the storm that wheels round the moon
     vec3 sky=mix(uHz*.85,uD*.55,smoothstep(-.02,.42,el))+uMc*.055*exp(-mr*3.2)*(1.+uEye);sky+=uMc*uHz*4.5*exp(-abs(el)*14.)*toward;
     // curtains of light, when the storm has let go
     float ax=atan(d.x,-d.z);if(el>-.01){vec3 au=vec3(0.);for(int i=0;i<3;i++){float f=float(i);float y0=.075+.055*f+.10*(texture2D(uNz,vec2(ax*.13+f*.31,uTime*.006+f*.2)).r-.5)*2.+.02*sin(ax*5.+f*2.+uTime*.3);float h=el-y0;float st=texture2D(uNz,vec2(ax*(1.1+.3*f)+f*.4+(texture2D(uNz,vec2(ax*.4,uTime*.01+f)).r-.5)*.3,uTime*.012+f*.13)).g;
       float b=smoothstep(-.012,.012,h)*exp(-max(0.,h)*(9.-2.*f))*(.25+1.5*st*st)*smoothstep(.25,.7,texture2D(uNz,vec2(ax*.23-uTime*.004,f*.37)).r+.15);au+=mix(mix(uC1,uC3,.2),uC2,smoothstep(.0,.16,h)*.9+.15*f)*b;}sky+=au*(.05*uEye+.34*uCalm);}
     float a=atan(mo.y,mo.x),lr=log(mr+.03);float sp=a+lr*.62-uSw*.75;vec2 q=vec2(cos(sp),sin(sp))*(mr*1.05+.22);vec2 w=vec2(texture2D(uNz,q*.42+uTime*.004).r,texture2D(uNz,q*.42+.5).r)-.5;
     float n=texture2D(uNz,q*.55+w*.28).r*.62+texture2D(uNz,q*1.35+w*.5+.2).r*.27+texture2D(uNz,q*3.3+w).g*.14;float open=mix(.10,.44,uEye)+uCalm*.34;float cv=smoothstep(.40,.72,n+smoothstep(open-.10,open+.75,mr)*.36-uCalm*.10)*smoothstep(-.03,.06,el);
     float n2=texture2D(uNz,q*(.55*(1.-.05/(mr+.12)))+w*.28).r;float ed=clamp((n-n2*.62-.2)*2.2+.3,0.,1.);
     vec3 cc=mix(uHz*.34+uD*.30,uHz*1.7,pow(n,2.4))*(.45+.5*toward)+uMc*(.035+.55*exp(-mr*4.4))*(1.-cv*.72)*ed+fl*(.05+1.2*fw)*pow(n,2.6)+rit()*uG*.045*n*exp(-abs(el-.1)*3.);
     vec3 c=mix(sky,cc,cv*.94);float cover=max(cv*.96,exp(-max(0.,el-.012)*26.));
     // the sea
     if(el<-.004){float t0=(-4.6-uCam.y)/el,t1=min(420.,(-13.5-uCam.y)/el);float tr=1.;vec3 s=vec3(0.);if(t0<400.){float dt=(t1-t0)/38.;float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));float t=t0+dt*j*.45;
       for(int i=0;i<39;i++){vec3 p=uCam+d*t;float l=clamp(log2(t*.02),0.,4.);float h=cH(p.xz,l);float k=h-p.y;if(k>0.){vec2 g=normalize(p.xz-vec2(0.,1e-3));float hs=cH(p.xz+MD.xz*2.4,l);float hc=cH(p.xz-g*2.,l);
          float lt=clamp((h-hs)*.55+.35,0.,1.);float dp=clamp((p.y+13.)/7.,0.,1.);float rr=length(p.xz);
          vec3 q=(uHz*1.15+uD*.4)*(.25+1.1*dp*dp)+uMc*(.06+.95*toward)*lt*lt*(.25+dp)*exp(-t*.004);
          q+=rit()*uG*clamp((h-hc)*.42+.40,0.,1.)*(.2+dp)*22./(28.+rr*rr*.09);q+=rit()*uWa*exp(-pow((rr-uWv)/4.,2.))*.55*dp;
          float fr=length(p.xz-uFP.xz);q+=fl*(.03+1.1*exp(-fr*fr*.0016))*(.2+dp)*lt*1.5;
          float al=1.-exp(-min(k,1.6)*.9*max(.75,dt*.35));s+=tr*al*q;tr*=1.-al;if(tr<.02)break;}t+=dt;}
       if(t1<419.){s+=tr*uHz*.25;tr=0.;}float hzf=1.-exp(-t0*.0052);vec3 hc2=uHz*1.0+uMc*uHz*2.2*toward;s=mix(s,hc2*(1.-tr),hzf*.85);}c=c*tr+s;cover=1.-tr*(1.-cover);}
     c=mix(c,vec3(.9131,.9131,.8963)*(.8+.3*toward),uDawn);gl_FragColor=vec4(c,cover);}` }));
  const M = new T.Matrix4(); S.pre = (t) => { const w = Math.round(S.W / 3), h = Math.round(S.H / 3); if (rt.width !== w || rt.height !== h) rt.setSize(w, h); u.uRes.value.set(S.W, S.H); if (!sky.visible) return; cu.uTime.value = t; cu.uCam.value.copy(S.cam.position); cu.uM.value.copy(M.copy(S.cam.projectionMatrixInverse).premultiply(S.cam.matrixWorld)); sky.aim(); S.qm.material = cloud; S.r.setRenderTarget(rt); S.r.render(S.qs, S.qc); };

  // ——— Stars and the broken moon, at full size, behind the cloud ———
  const moonTex = S.bake("moon2", 1024, 512, `float n3(vec3 p){return (vn(p.xy+p.z*1.7)+vn(p.yz*1.03+p.x*1.3+9.)+vn(p.zx*.97+p.y*1.9+4.))/3.;}float f5(vec3 p){float a=.5,s=0.;for(int i=0;i<6;i++){s+=a*n3(p);p=p*2.1+3.7;a*=.5;}return s;}
    vec4 paint(vec3 d){float h=(f5(d*2.6)-.5)*.6;for(int o=0;o<4;o++){float s=2.6*pow(1.9,float(o));vec3 q=d*s+float(o)*7.,i=floor(q);for(int z=-1;z<=1;z++)for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 c=i+vec3(x,y,z);vec3 r=h33(c+3.);if(r.x>.42)continue;float R=.22+.30*r.y,e=length(q-c-.2-.6*r.zxy)/R;h+=(e<1.?(e*e-1.)*.55+.18*smoothstep(.7,1.,e):.18*exp(-(e-1.)*4.))/pow(1.75,float(o))*.55;}}
    float al=.62+.55*(f5(d*1.7+20.)-.5)*2.+h*.25;return vec4(h,al*mix(1.,.55,smoothstep(.50,.62,f5(d*1.3+8.))),f5(d*9.),1.);}`);
  const sky = S.sky(`uniform sampler2D uCl,uMo,uNz;uniform vec2 uRes;uniform float uEye,uCalm,uDawn,uSpin;uniform vec3 uMc,uHz;
    vec4 mt(vec3 n){return texture2D(uMo,vec2(atan(n.x,n.z)/6.2831853+.5,asin(clamp(n.y,-1.,1.))/3.1415927+.5));}
    vec3 look(vec3 d){vec4 cl=texture2D(uCl,gl_FragCoord.xy/uRes);vec3 c=vec3(0.);float k=0.;
     for(int l=0;l<2;l++){float s=70.+float(l)*62.;vec3 q=d*s,i=floor(q);vec3 r=h33(i+float(l)*7.);float b=length(fract(q)-.2-.6*r);c+=step(.93,h33(i+3.).x)*smoothstep(.12,.0,b)*(.12+2.2*pow(r.x,4.))*mix(vec3(1.),uC3,r.y)*(.8+.2*sin(uTime*(2.+3.*r.z)+r.x*40.));}
     float R=.205;vec2 p=vec2(d.x,d.y-${F(MOON.y)}-.012)/max(.2,-d.z)/R;float r2=dot(p,p);
     if(r2<1.9){float r=sqrt(r2);vec3 n=vec3(p,sqrt(max(0.,1.-r2)));vec3 B=vec3(.70,.50,.42);vec3 o=vec3(p,2.);float bb=o.z-B.z,cc=dot(p-B.xy,p-B.xy)+bb*bb-.30;float jag=(texture2D(uNz,p*.55+.2).r-.5)*.30+(texture2D(uNz,p*1.7).g-.5)*.12;float D=bb*bb-cc+jag;
      float in0=smoothstep(1.,1.-fwidth(r)*1.6,r);float inner=0.;if(D>0.){float z1=B.z+sqrt(D),z2=B.z-sqrt(D);if(z1>n.z){inner=smoothstep(0.,.02,D);n=mix(n,normalize(B-vec3(p,z2)+vec3(1e-4)),inner);}}
      float cs=cos(uSpin),sn=sin(uSpin);vec3 m=vec3(n.x*cs+n.z*sn,n.y,n.z*cs-n.x*sn);float e=.006;vec4 t=mt(m);vec3 g=vec3(mt(m+vec3(e,0.,0.)).r-t.r,mt(m+vec3(0.,e,0.)).r-t.r,0.)/e;vec3 nn=normalize(n-g*.075);float lam=max(0.,dot(nn,normalize(vec3(-.62,.42,.62))));
      vec3 mc=uMc*(.05+1.02*pow(lam,.8))*(.35+.75*t.g);mc=mix(mc,uMc*(.03+.30*lam)*(.5+t.b)+uC1*.10*t.b,inner*.85);mc+=inner*mix(uC1,uC3,.3)*.22*pow(texture2D(uNz,m.xy*.9+.1).b,4.)*3.;k=in0;c=mix(c,mc,in0);
      // what broke off hangs beside it
      vec2 q=(p-B.xy)*4.6;q=rot(.5)*q;vec2 i=floor(q);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 o=i+vec2(x,y);vec3 h=h33(vec3(o,2.));float dd=length(o+.5);float sz=.08+.42*h.z*h.z*exp(-dd*.12);vec2 f=q-o-.5-.5*(h.xy-.5);float on=step(dd,5.6)*step(.82,dot(normalize(o+.5+1e-3),normalize(vec2(.95,.35)))+.45*h.x);float an=h.x*6.28+uTime*.05*(h.y-.5);f=rot(an)*f;float pd=max(abs(f.x)*.9+abs(f.y)*.5,abs(f.y)*1.1-f.x*.3)-sz;float a=smoothstep(.03,-.03,pd+(texture2D(uNz,f*.6+h.xy).g-.5)*.16)*on*(1.-in0*(1.-inner));vec2 lf=rot(-an)*vec2(f.x,f.y);c=mix(c,uMc*(.10+.75*smoothstep(-.25,.3,-lf.x+lf.y)*(.5+texture2D(uNz,f*.9+h.yx).g*.7)),a);k=max(k,a);}
     }
     c*=1.-uDawn;return cl.rgb*mix(1.,cl.a,k)+c*(1.-cl.a);}`, { ...u, uMo: { value: moonTex }, uEye: cu.uEye, uSpin: { value: 0 } }, -900); all.push(sky); sky.u.uC1 = u.uC1;

  // ——— The floor: stone rings that can turn against each other, with the signs cut into them ———
  const N = 220, edge = [], rr = RNG(5); { let v = 7.4; for (let i = 0; i < N; i++) { if (i % 5 === 0 || rr() < .12) v = 6.95 + 1.25 * rr(); edge.push(v + .10 * rr()); } }
  const tp = [0, 0, 0], ti = []; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; tp.push(Math.cos(a) * edge[i], 0, Math.sin(a) * edge[i]); ti.push(0, 1 + (i + 1) % N, 1 + i); }
  { const rows = [[1.0, -.05], [1.015, -.45], [.955, -.62], [.93, -1.35], [.82, -2.1], [.62, -3.3], [.30, -4.9], [.05, -5.6]]; let b0 = 1; rows.forEach(([k, y], j) => { const b = tp.length / 3; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, e = edge[j < 2 ? i : (i / 3 | 0) * 3] * k + (j > 1 ? (rr() - .5) * .55 : 0), yy = y + (j > 1 ? (rr() - .5) * .5 : 0); tp.push(Math.cos(a) * e, yy, Math.sin(a) * e); } for (let i = 0; i < N; i++) { const p = b0 + i, q = b0 + (i + 1) % N, c = b + i, d = b + (i + 1) % N; ti.push(p, q, c, c, q, d); } b0 = b; }); }
  const tg = new T.BufferGeometry(); tg.setAttribute("position", new T.BufferAttribute(new Float32Array(tp), 3)); tg.setIndex(ti);
  const dt = dial(S); dt.anisotropy = 8;
  const FLOORF = `uniform sampler2D uDi;uniform vec4 uRot,uFill;uniform float uCrk,uCrG,uPool,uHot;
    vec3 top(vec3 P,vec2 p,out vec3 n,out float ao,out float wet,out vec3 em,vec3 seed){float r=length(p);vec2 q=p;float ro=0.,fi=0.;
     if(seed.z<.5){if(r<${F(RG[0])}){ro=uRot.x;fi=uFill.x;}else if(r<${F(RG[1])}){ro=uRot.y;fi=uFill.y;}else if(r<${F(RG[2])}){ro=uRot.z;fi=uFill.z;}else if(r<${F(RG[3])}){ro=uRot.w;fi=uFill.w;}q=rot(ro)*p;}
     vec2 dx=dFdx(p),dy=dFdy(p);vec4 s=textureGrad(uDi,q/17.+.5,dx/17.,dy/17.);float px=max(length(dx),length(dy));float L=s.r*.35,J=s.g*.35,K=s.a*.35;
     float a=texture2D(uNz,q*.31+s.b*3.).r,b=texture2D(uNz,q*1.7+s.b).g,c=texture2D(uNz,q*.13).b;float jo=smoothstep(.055,.012,J);float cr=smoothstep(.030+px,.004,K)*smoothstep(uCrk,uCrk-1.6,r)*step(seed.z,.5)*smoothstep(.25,.6,texture2D(uNz,p*.21+.4).r+.25*exp(-r*.4));float gr=smoothstep(.040+px,.012,L)*step(seed.z,.5);
     float h=(a-.5)*.10+(b-.5)*.045-jo*.10-gr*.05-cr*.10+(s.b-.5)*.05;n=bumpy(vec3(0.,1.,0.),P,h,.9);ao=(1.-.75*jo)*(1.-.45*gr)*(1.-.8*cr);wet=smoothstep(.45,.75,c+.35*(1.-a)-.15*jo)*.8;
     vec3 al=mix(vec3(.105),uHz*1.5,.35)*(.35+.95*a)*(.62+.7*s.b)*(.8+.4*b);
     float ang=mod(atan(p.y,p.x)+1.5708+r*.12,6.2831853)/6.2831853;float hd=fi*1.06-ang;float on=smoothstep(0.,.02,hd)*step(.001,fi);float tip=exp(-max(0.,hd)*16.)*on*(1.-smoothstep(.96,1.,fi));
     float lw=.5+.5*smoothstep(1.,6.,r);float core=smoothstep(.012+px*.9,.002,L-.006),near=exp(-L*22.)*.30+exp(-L*8.)*.07;vec3 rc=rit();float fl=.86+.14*sin(uTime*5.+r*3.+ang*30.);
     em=(mix(rc,uC3,.35+.4*tip)*core*(1.15+1.3*uHot+3.*tip)+rc*near*(.75+.35*uHot+1.5*tip)*(.5+.7*a))*on*fl*step(seed.z,.5);
     em+=(mix(rc,uC3,.5)*2.6)*cr*uCrG*exp(-r*.24);
     float pl=smoothstep(1.10,.55,r)*uPool*step(seed.z,.5);vec2 z=rot(uTime*1.4+r*2.)*p;float pn=texture2D(uNz,z*.33).r;em+=(mix(rc,uC3,.55)*(.55+1.6*pn*pn))*pl*1.7;return al;}`;
  const fu = { uDi: { value: dt }, uRot: { value: new T.Vector4() }, uFill: { value: new T.Vector4() }, uCrk: { value: 0 }, uCrG: { value: 0 }, uPool: { value: 0 }, uHot: { value: 0 } };
  // ——— Slabs that broke off the rim and never fell; two of them carry pillars close to the lens ———
  const sp = [], sc = [], si = [], pil = []; const slab = (cx, cy, cz, r, th, s0) => { const m = 7 + (R() * 3 | 0), b = sp.length / 3, pts = []; for (let i = 0; i < m; i++) { const a = (i + .55 * (R() - .5)) / m * Math.PI * 2, q = r * (.72 + .5 * R()); pts.push([Math.cos(a) * q, Math.sin(a) * q]); }
    const id = s0 ?? R(), pu = (x, y, z) => { sp.push(x, y, z); sc.push(cx, cy, cz, id); }; pu(0, 0, 0); pts.forEach(([x, z]) => pu(x, 0, z)); pts.forEach(([x, z]) => pu(x * 1.02, -.02, z * 1.02)); pts.forEach(([x, z]) => pu(x * (.8 + .15 * R()), -th * (.6 + .5 * R()), z * (.8 + .15 * R()))); pu((R() - .5) * r * .5, -th * (1.7 + R()), (R() - .5) * r * .5);
    for (let i = 0; i < m; i++) { const j = (i + 1) % m; si.push(b, b + 1 + j, b + 1 + i, b + 1 + m + i, b + 1 + m + j, b + 1 + 2 * m + i, b + 1 + 2 * m + i, b + 1 + m + j, b + 1 + 2 * m + j, b + 1 + 2 * m + i, b + 1 + 2 * m + j, b + 1 + 3 * m); } return id; };
  [[-9.6, -.35, -1.2, 1.5], [-11.6, .4, .6, 1.0], [-9.4, -.9, 2.6, 1.1], [-8.4, .1, -5.4, 1.2], [9.5, -.5, -.6, 1.4], [11.5, .3, -2.2, 1.25], [9.9, -1.0, 2.9, 1.0], [8.3, .25, -5.8, 1.1], [-13.6, -.4, -3.6, 1.5], [13.9, .7, -5.0, 1.5], [-5.2, -.7, -8.6, 1.0], [5.6, -.4, -8.9, 1.2], [-10.6, -1.5, 5.1, .7]].forEach(([x, y, z, r]) => { slab(x, Y + y, z, r, .5 + .5 * R()); });
  if (wide) for (const [x, z, y] of [[-9.7, 4.3, -1.5], [10.3, 3.7, -.8]]) { const id = slab(x, Y + y, z, 1.5, .8); pil.push([x, Y + y, z, 1.25, id, 1]); }
  // loose stones lying about on the floor: they hop at the blow and rise with the power
  for (let i = 0; i < 46; i++) { const a = R() * Math.PI * 2, q = 3.6 + 3.5 * Math.sqrt(R()), x = Math.cos(a) * q, z = Math.sin(a) * q; slab(x, Y, Math.abs(x) < 6.4 ? -Math.max(1.9, Math.abs(z)) : z, .07 + .24 * R() ** 2.5, .10 + .16 * R(), 1 + R()); }
  const sgm = new T.BufferGeometry(); sgm.setAttribute("position", new T.BufferAttribute(new Float32Array(sp), 3)); sgm.setAttribute("ctr", new T.BufferAttribute(new Float32Array(sc), 4)); sgm.setIndex(si);
  // How a loose stone hangs: it breathes, it is thrown by the blow, it rises with the power.
  const HANG = `uniform float uUp,uHit;vec3 hang(vec3 c,float s,out float ti){if(s>1.){s-=1.;float f=fract(s*7.),h=max(0.,uHit-length(c.xz)*.025),v=1.6+2.6*f;float up=smoothstep(.45*f,.45*f+.55,uUp);ti=(uHit*(.25+.7*f)+up*3.)*up*(s-.5)*3.+smoothstep(0.,.1,h)*(1.-up)*(f-.5)*.5;
    return vec3(c.x*.06*up,.05+max(0.,v*h-7.*h*h)+up*(.7+4.3*f*f+.12*sin(uTime*1.1+s*40.)),0.);}ti=.05*sin(uTime*.7+s*20.)+.10*(s-.5)+.16*sin(uHit*9.+s*6.)*exp(-uHit*2.4)*step(.001,uHit);return vec3(.10*uUp*c.x/6.,.10*sin(uTime*.9+s*30.)+uUp*(.35+.9*s)-.45*sin(min(3.1416,uHit*5.))*exp(-uHit*2.),0.);}`;
  const hu = { uUp: { value: 0 }, uHit: { value: 0 } };
  const FLAT = { uniforms: { ...fu, ...hu }, vertexShader: `attribute vec4 ctr;varying vec3 vW,vL;varying vec4 vC;${NOISE}uniform float uTime;${HANG}void main(){vC=ctr;vL=position;if(ctr.w<0.){vW=position+ctr.xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);return;}float ti;vec3 o=hang(ctr.xyz,ctr.w,ti);vec3 p=position;p.xy=rot(ti)*p.xy;p.yz=rot(ti*.6)*p.yz;vW=ctr.xyz+o+p;gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`, fragmentShader: `varying vec3 vW,vL;varying vec4 vC;${SOLID}${FLOORF}
    void main(){vec3 n,g0=vec3(0.,1.,0.),em=vec3(0.),al;float ao,wet=0.;bool fl=vC.w<0.;if(vL.y>-.012&&vC.w<=1.){al=top(vW,fl?vW.xz:rot(vC.w*6.)*vL.xz+vec2(6.75,0.),n,ao,wet,em,vec3(fl?0.:1.));if(!fl)wet*=.5;}else{vec3 g=normalize(cross(dFdx(vW),dFdy(vW)));if(dot(g,cameraPosition-vW)<0.)g=-g;g0=g;vec4 t=tri(fl?vW*.23:vL*.31+vC.w,g);n=bumpy(g,vW,t.r*.38+t.g*.1,.8);al=mix(vec3(.145),uHz*2.,.35)*(.4+.9*t.r);ao=fl?.35+.65*smoothstep(-5.,0.,vL.y):.45+.55*smoothstep(-1.4,0.,vL.y);}
    gl_FragColor=vec4(air(lit(vW,n,g0,al,ao,wet)+em,vW,0.),1.);}` }; tg.setAttribute("ctr", new T.BufferAttribute(new Float32Array(tp.length / 3 * 4).map((_, i) => [0, Y, 0, -1][i % 4]), 4)); stone(tg, FLAT, -650); stone(sgm, FLAT, -640);

  // ——— Instanced solids: pillars, islands, giants ———
  const late = [], many = (geo, list, extra = {}) => { const g = new T.InstancedBufferGeometry(); const fill = (geo) => { g.index = geo.index; for (const k of ["position", "normal", "color"]) g.setAttribute(k, geo.attributes[k]); S.own(geo); }; if (geo.call) late.push(() => fill(geo())); else fill(geo); g.setAttribute("iA", new T.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => q.slice(0, 4))), 4)); g.setAttribute("iB", new T.InstancedBufferAttribute(new Float32Array(list.flatMap((q) => q.slice(4, 8))), 4)); g.instanceCount = list.length;
    return stone(g, { uniforms: { ...hu, ...(extra.u || {}) }, vertexShader: `attribute vec4 iA,iB;varying vec3 vW,vL,vN;varying float vAo;varying vec4 vI;${NOISE}uniform float uTime;${HANG}${extra.vp || ""}void main(){vL=position;vN=normal;vAo=color.r;vI=iB;vec3 p=position,n=normal;${extra.vm || ""}float c=cos(iB.x),s=sin(iB.x);mat3 R=mat3(c,0.,-s,0.,1.,0.,s,0.,c);vN=R*n;vW=iA.xyz+R*p*iA.w;${extra.vw || ""}gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}`.replace("attribute vec4 iA", "attribute vec3 color;attribute vec4 iA"), fragmentShader: `varying vec3 vW,vL,vN;varying float vAo;varying vec4 vI;${SOLID}${extra.fp || ""}
      void main(){vec3 g=normalize(vN),em=vec3(0.);${extra.fm}}` }, extra.order ?? -720); };
  // pillars
  for (let i = 0; i < 9; i++) { const a = (i + .5) / 9 * Math.PI * 2 + .12; if (Math.sin(a) > .35 || Math.abs(Math.cos(a)) < .34) continue; pil.push([Math.cos(a) * 6.55, Y, Math.sin(a) * 6.55, .72 + .34 * R(), R() * 6, 0]); }
  const col = sculpt("sm-col", colF, [-1, -.1, -1], [1, 5.0, 1], .055, white); col.computeBoundingSphere();
  many(col, pil.map(([x, y, z, s, id, loose]) => [x, y, z, s, loose ? id * 6 : id, id, loose, id]), { order: -645, u: { uFill: fu.uFill, uHot: fu.uHot }, vw: "if(iB.z>.5){float ti;vW+=hang(iA.xyz,iB.y,ti);}", fp: RUNE + "uniform vec4 uFill;uniform float uHot;", fm: `vec4 t=tri(vL*.42+vI.y,normalize(vL*vec3(1.,.01,1.)+.001)),t2=tri(vL*1.9,g);vec3 n=bumpy(g,vW,t.r*.22+t2.g*.05,.9);vec3 al=mix(vec3(.22),uHz*2.2,.3)*(.4+.9*t.r)*(.8+.4*t2.g);
      float a=atan(vL.z,vL.x);float k=vL.y/.42;float q=(fract(a/6.2831853*3.+.5+vI.y)-.5)*3.4;if(vL.y>.75&&vL.y<3.6&&length(vL.xz)<.60){float d=rune(vec2(q,fract(k)-.5)/.62,floor(k)+floor(vI.y*50.))*.26;float on=smoothstep(0.,.12,uFill.w*1.3-.25-vL.y*.07);em=rit()*(smoothstep(.022,.004,d)*1.5+max(0.,exp(-d*24.)-.09)*.38)*on*(.8+uHot);n=normalize(n);al*=1.-.5*smoothstep(.03,.01,d);}
      gl_FragColor=vec4(air(lit(vW,n,g,al,vAo,.25)+em,vW,0.),1.);` });
  // islands
  const islF = (x, y, z) => { const w = Math.sin(x * 1.3 + 2) * .3 + Math.sin(z * 1.7) * .2, r = Math.hypot(x / 2.9, z / 1.9), t = cl0(-(y - w * .3) / 2.3); let d = Math.max((r - Math.pow(Math.max(.01, 1 - t), .55) * (1 + .16 * Math.sin(x * 3.1 + y * 2) + .12 * Math.sin(z * 4 + y * 3.3 + x))) * 1.2, y - .16 - w * .4); for (const [a, h] of [[-.95, 1.9], [.15, 1.85], [1.25, .95]]) d = Math.min(d, rbox(x - a, y - h / 2, z, .17, h / 2, .17, .03)); d = Math.min(d, rbox(x + .4, y - 1.95, z, .82, .14, .22, .04)); return d; }, cl0 = (q) => Math.min(1, Math.max(0, q)), isl = sculpt("sm-isl", islF, [-3.6, -2.7, -2.5], [3.6, 2.3, 2.5], .14, white), az = (d, a, y) => [Math.sin(a) * d, y, -Math.cos(a) * d];
  const nar = Math.min(1, S.asp / 2.2), IS = [[92, -.44, 23, 3.0], [100, .40, 15, 2.7], [120, -.17, 11, 2.2]].map(([d, a, y, s]) => [...az(d, a * Math.max(.45, nar), y), s]);
  many(isl, IS.map(([x, y, z, s], i) => [x, y, z, s, [.35, -.5, .2][i], i * .17, 0, 0]), { vw: "vW.y+=.35*sin(uTime*.5+iB.y*20.);", fm: `vec4 t=tri(vL*.21+vI.y,g),t2=tri(vL*.9,g);vec3 n=bumpy(g,vW,t.r*.9+t2.g*.25,.9);vec3 al=mix(vec3(.15),uHz*2.,.35)*(.4+.9*t.r)*(.75+.5*t2.g);gl_FragColor=vec4(air(lit(vW,n,g,al,vAo,0.),vW,1.),1.);` });
  // light that pours off them into the cloud
  const fg = new T.InstancedBufferGeometry(); fg.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); fg.setIndex([0, 1, 2, 2, 1, 3]); fg.setAttribute("iA", new T.InstancedBufferAttribute(new Float32Array(IS.flatMap(([x, y, z, s], i) => [x + (i % 2 ? 1.1 : -1.3) * s, y + .05, z + 1.5 * s, s * .55])), 4)); fg.instanceCount = IS.length;
  const falls = stone(fg, { transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uOn: { value: 0 } }, vertexShader: "attribute vec4 iA;varying vec2 q;varying float vS;varying vec3 vW;uniform float uTime;void main(){vS=iA.x;q=position.xy;float l=iA.y+8.;vW=vec3(iA.x+position.x*iA.w*(1.+.9*(1.-position.y)),iA.y-(1.-position.y)*l+.35*sin(uTime*.5),iA.z);gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);}", fragmentShader: `varying vec2 q;varying float vS;varying vec3 vW;uniform float uOn;${HEAD}void main(){float y=1.-q.y;float n=texture2D(uNz,vec2(q.x*.35+vS,pow(y,.6)*.55-uTime*.16)).r*.6+texture2D(uNz,vec2(q.x*1.1+vS*2.,pow(y,.6)*1.1-uTime*.30)).g*.5;float a=smoothstep(1.,.2,abs(q.x))*smoothstep(.30,.85,n)*smoothstep(0.,.012,y)*smoothstep(1.,.35,y);a*=smoothstep(-1.,3.,vW.y-cH(vW.xz,1.));gl_FragColor=vec4((mix(uC1,uC3,.55)*(.05+.40*uOn)+uMc*.10)*a*(1.-uDawn),1.);}` }, -600);
  // giants
  const RUNES = `vec3 lN(vec3 n){float c=cos(vI.x),s=sin(vI.x);return vec3(n.x*c-n.z*s,n.y,n.x*s+n.z*c);}uniform float uW[8];uniform float uKd;`, GF = `if(vI.z>.5){vec2 bn=vI.z<1.5?vec2(.64,.77):vec2(-.85,.53);float br=dot(vL.xy-(vI.z<1.5?vec2(.55,9.75):vec2(-1.55,7.65)),bn)+(texture2D(uNz,vL.xz*.13+vL.y*.05).r-.5)*1.5+(texture2D(uNz,vL.xy*.5+vL.z*.3).g-.5)*.35;if(br>0.)discard;}if(!gl_FrontFacing)g=-g;float wk=uW[int(vI.y+.5)];float jy=vL.y/.46,row=floor(jy);float an=atan(vL.x,vL.z)*3.2+row*.5+h11(row+vI.w)*.4;float j=min(.5-abs(fract(jy)-.5),(.5-abs(fract(an)-.5))*1.4)+(texture2D(uNz,vL.xy*.35+vL.z*.2).g-.5)*.10+smoothstep(.45,.75,texture2D(uNz,vL.xy*.07+vI.w).r)*.12;vec4 t=tri(vL*.11+vI.w,g),t2=tri(vL*.52+vI.w,g);float jo=smoothstep(.040,.0,j)*step(vL.z,1.75)*.6;float ck=texture2D(uNz,vL.xy*.045+vL.z*.03+vI.w*.7).b;jo=max(jo,smoothstep(.90,.97,ck)*.9);
      vec3 n=bumpy(g,vW,t.r*1.6+t2.g*.45-jo*.12,.8);float streak=texture2D(uNz,vec2(atan(vL.x,vL.z)*.9,vL.y*.035+vI.w)).r;vec3 al=mix(vec3(.24),uHz*2.4,.28)*(.35+.8*t.r)*(.7+.6*t2.g)*(.45+1.*streak)*(1.-.5*jo);
      if(uKd>.5){float od=length(vL-vec3(0.,6.15,2.25));vec3 ol=normalize(vec3(0.,6.15,2.55)-vL);em+=al*mix(rit(),vec3(1.),.1)*wk*11.*max(0.,dot(lN(n),ol)*.85+.15)*vAo/(1.+od*od*.9);vec2 e=vec2(abs(vL.x)-.245,vL.y-8.75);float ey=exp(-dot(e*vec2(1.,2.6),e*vec2(1.,2.6))*130.)*step(.3,vL.z);em+=mix(rit(),uC3,.5)*ey*wk*3.6;vec2 b=vec2(abs(vL.x),vL.y);if(b.x<.34&&b.y<5.&&vL.z>0.){float k=(5.-b.y)/.62;float d=rune(vec2(vL.x,(fract(k)-.5)*.62)/.52,floor(k)+20.)*.52;em+=rit()*(smoothstep(.05,.01,d)*1.7+max(0.,exp(-d*12.)-.09)*.38)*smoothstep(0.,.5,wk*9.-k);}}else{vec2 e=vec2(abs(vL.x)-.215,vL.y-8.62-abs(vL.x)*.10);float cave=smoothstep(.75,.35,length((vL.xy-vec2(0.,8.5))*vec2(1.5,1.)))*step(.0,vL.z);float ey=exp(-dot(e*vec2(1.,2.2),e*vec2(1.,2.2))*150.)*cave;em+=mix(rit(),uC3,.5)*ey*wk*6.+rit()*cave*wk*.05;{vec3 o=vec3(0.,clamp(vL.y,.5,4.4),2.7)-vL;float od=length(o);em+=al*mix(rit(),vec3(1.),.1)*wk*3.2*max(0.,dot(lN(n),o/od)*.85+.15)*vAo/(.6+od*od*.8);}if(vL.z>1.86&&vL.y<4.45&&abs(vL.x)<.36){float k=(4.45-vL.y)/.56;float d=rune(vec2(vL.x,(fract(k)-.5)*.56)/.46,floor(k)+40.)*.46;em+=rit()*(smoothstep(.05,.01,d)*1.9+max(0.,exp(-d*11.)-.14)*.45)*smoothstep(0.,.5,wk*9.-k);}}
      gl_FragColor=vec4(air(lit(vW,n,g,al,vAo,0.)+em,vW,1.),1.);`;
  const wk = { value: new Float32Array(8) }, bow = { value: 0 }, BOW = `p.xy=rot((iB.w-.5)*.11)*p.xy;n.xy=rot((iB.w-.5)*.11)*n.xy;{float k=smoothstep(7.35,8.3,position.y)*step(-9.,position.z);float a=-uBow*k*(.8+.4*iB.w);vec3 o=vec3(0.,7.7,-.1);p-=o;p.yz=rot(a)*p.yz;p+=o;n.yz=rot(a)*n.yz;}`;
  const G = [[80, -.285, 3.05, 0], [84, .30, 3.0, 1], [50, -.545, 2.72, 1], [47, .56, 2.74, 0], [35, -.80, 2.62, 0], [34, .81, 2.42, 1]].map(([d, a, s, k], i) => { const q = a * (S.asp < 2.2 ? Math.max(.40, S.asp / 2.75) : 1), p = az(d, q, [-13.4, -14.6, -13.2, -12.4, -11.6, -10.8][i]); return { k, v: [...p, S.asp < 1.9 && (i >> 1) === 1 ? 1e-4 : s, -q * .92, i, [0, 0, 1, 2, 0, 0][i], R()] }; });
  const box = [[-3.3, .2, -2.9], [3.3, 11.8, 3.1]];
  for (const k of [0, 1]) many(() => sculpt("sm-g" + k, giant(k), ...box, .135, white), G.filter((g) => g.k === k).map((g) => g.v), { order: -730, u: { uW: wk, uBow: bow, uKd: { value: k } }, vp: "uniform float uBow;", vm: BOW, fp: RUNES + RUNE, fm: GF });
  // the star between the hands
  const og = new T.InstancedBufferGeometry(); og.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); og.setIndex([0, 1, 2, 2, 1, 3]); const orb = G.filter((g) => g.k); og.setAttribute("iA", new T.InstancedBufferAttribute(new Float32Array(orb.flatMap(({ v }) => { const c = Math.cos(v[4]), s = Math.sin(v[4]); return [v[0] + s * 2.25 * v[3], v[1] + 6.15 * v[3], v[2] + c * 2.25 * v[3], v[3]]; })), 4)); og.setAttribute("iB", new T.InstancedBufferAttribute(new Float32Array(orb.map((g) => g.v[5])), 1)); og.instanceCount = orb.length;
  stone(og, { transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uW: wk }, vertexShader: "attribute vec4 iA;attribute float iB;uniform float uW[8];varying vec2 q;varying float w;void main(){q=position.xy;w=uW[int(iB+.5)];vec4 m=viewMatrix*vec4(iA.xyz,1.);m.xy+=q*iA.w*1.7;m.z+=1.;gl_Position=projectionMatrix*m;}", fragmentShader: `varying vec2 q;varying float w;${HEAD}void main(){float r=length(q);float a=exp(-r*r*70.)*3.+exp(-r*6.)*.7*(1.-smoothstep(.7,1.,r));float ry=exp(-abs(q.x)*30.)*exp(-abs(q.y)*4.)+exp(-abs(q.y)*30.)*exp(-abs(q.x)*4.);gl_FragColor=vec4(mix(rit(),uC3,exp(-r*9.))*(a+ry*.5*(1.-smoothstep(.6,1.,r)))*w*(1.-uDawn)*(.9+.1*sin(uTime*7.+iw())),1.);}`.replace("iw()", "w*9.") }, -590);

  // ——— The dial in the sky: four rings of light about the moon ———
  const rg = new T.InstancedBufferGeometry(), RN = 160, rp = [], ri = []; for (let i = 0; i <= RN; i++) { rp.push(i / RN, 0, 0, i / RN, 1, 0); if (i < RN) { const k = i * 2; ri.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } } rg.setAttribute("position", new T.BufferAttribute(new Float32Array(rp), 3)); rg.setIndex(ri); rg.setAttribute("id", new T.InstancedBufferAttribute(new Float32Array([0, 1, 2, 3]), 1)); rg.instanceCount = 4;
  const rings = stone(rg, { transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uOn: { value: 0 }, uTn: { value: 0 } }, vertexShader: `attribute float id;uniform float uTn;varying vec2 q;varying float vI,vR;varying vec3 vP;${NOISE}void main(){vI=id;q=position.xy;float R=id<.5?31.:id<1.5?36.:id<2.5?43.:49.,w=id<.5?2.6:id<1.5?3.8:id<2.5?1.8:4.6;vR=(R+w*.5)/w;float a=q.x*6.2831853,r=R+w*q.y;vec3 p=vec3(cos(a)*r,sin(a)*r,0.);
      float s=mod(id,2.)<.5?1.:-1.;p.yz=rot(1.17+s*(.06+.07*id)+.07*sin(uTn*.7+id*2.))*p.yz;p.xy=rot(s*(.09+.085*id)+.05*sin(uTn*.5+id))*p.xy;vP=p;p+=vec3(0.,${F(120 * MOON.y / -MOON.z + 3)},-120.);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`, fragmentShader: `uniform float uOn,uTn;varying vec2 q;varying float vI,vR;varying vec3 vP;${HEAD}${RUNE}void main(){float dr=clamp(uOn*1.75-vI*.25,0.,1.);float a=fract(q.x*(mod(vI,2.)<.5?1.:-1.)+vI*.21);float on=smoothstep(0.,.02,dr*1.03-a)*step(.001,dr);float tip=exp(-max(0.,dr*1.03-a)*22.)*(1.-smoothstep(.95,1.,dr))*on;
      float N=floor(6.2831853*vR/.92);float k=(q.x+uTn*.013*(mod(vI,2.)<.5?1.:-1.))*N;float aw=fwidth(q.y);float d=min(q.y,1.-q.y);float ln=smoothstep(.02+aw,.0,d)+.6*smoothstep(.012+aw,0.,abs(d-.10));float g=vI>1.5&&vI<2.5?step(.5,fract(k*2.))*step(.3,q.y)*step(q.y,.7)*.7:smoothstep(.055+aw*.7,.01,rune(vec2(fract(k)-.5,q.y-.5)/.66,mod(floor(k),N)+vI*77.)*.66);
      float cl=texture2D(uCl,gl_FragCoord.xy/uRes).a;gl_FragColor=vec4(mix(rit(),uC3,.35)*(ln*.75+g*.7+tip*2.2)*on*(1.-(1.-smoothstep(24.0,24.5,length(vP.xy-vec2(0.,-1.5))))*step(vP.z,0.))*(1.-cl*.72)*(1.-uDawn)*smoothstep(0.,.05,uOn),1.);}` }, -860); rings.renderOrder = -860; rings.material.depthTest = false;

  // Everything is drawn once at load, small, so nothing is made ready in the middle of the show. The giants are cut while the shaders compile.
  const warm = () => { const w = new T.WebGLRenderTarget(16, 16, { type: T.HalfFloatType, samples: 4 }), v = []; S.fx.traverse((o) => { v.push([o, o.visible]); o.visible = true; }); S.cam.position.set(0, 2, 14); S.cam.updateMatrixWorld(); S.qm.material = cloud; S.r.compile(S.qs, S.qc); S.r.setRenderTarget(w); S.r.compile(S.scene, S.cam); S.r.getContext().flush(); late.forEach((f) => f()); S.pre(0); S.r.setRenderTarget(w); S.r.render(S.scene, S.cam); S.r.setRenderTarget(null); v.forEach(([o, k]) => { o.visible = k; }); w.dispose(); };
  return { warm, u, cu, sky, floor: fu, hang: hu, wake: wk.value, bow, falls, rings, show(v) { all.forEach((m) => { m.visible = v; }); }, spin: sky.u.uSpin };
}

// ——— Lightning: a few strikes, each with one shape that it keeps ———
/** list: [{ a, b, w, seed, forks }]. Returns a mesh; `.k[i]` = how bright strike i is. */
export function bolts(S, list) {
  const P = [], D = [], A = [], I = [], up = V();
  const path = (a, b, rough, r, n) => { let p = [a, b]; let k = a.distanceTo(b) * rough; while (p.length < n) { const q = [p[0]]; for (let i = 1; i < p.length; i++) { const m = p[i - 1].clone().lerp(p[i], .4 + .2 * r()), d = p[i].clone().sub(p[i - 1]).normalize(); up.set(r() - .5, r() - .5, (r() - .5) * .5); up.addScaledVector(d, -up.dot(d)).normalize(); m.addScaledVector(up, k * (.4 + .9 * r())); q.push(m, p[i]); } p = q; k *= .52; } return p; };
  const strip = (p, w, id, s0, s1, dim, tap) => { p.forEach((v, i) => { const t = p[Math.min(p.length - 1, i + 1)].clone().sub(p[Math.max(0, i - 1)]).normalize(), u = i / (p.length - 1), b = P.length / 3; for (const s of [-1, 1]) { P.push(v.x, v.y, v.z); D.push(t.x, t.y, t.z, s); A.push(lerp(s0, s1, u), w * (dim < 1 ? 1 - u * .85 : tap ? .35 + 1.5 * u * (1 - u) : 1), id, dim * (dim < 1 ? 1 - u * .7 : 1)); } if (i) I.push(b - 2, b - 1, b, b, b - 1, b + 1); }); };
  list.forEach((q, id) => { const r = RNG(q.seed), m = path(q.a, q.b, q.rough ?? .10, r, 120); strip(m, q.w, id, 0, 1, 1, q.tap); const len = q.a.distanceTo(q.b), dir = q.b.clone().sub(q.a).normalize();
    for (let i = 0; i < (q.forks ?? 6); i++) { const k = .10 + .72 * (i + r() * .7) / (q.forks ?? 6), o = m[Math.floor(k * (m.length - 1))], l = len * (.12 + .26 * r()) * (1 - k * .5), e = o.clone().addScaledVector(dir, l * .8).add(V((r() - .5) * l * 1.5, 0, (r() - .5) * l * .5)); const br = path(o, e, .12, r, 34); strip(br, q.w * .5, id, k, Math.min(1, k + .25), .55); if (r() < .7) { const o2 = br[12 + (r() * 8 | 0)], e2 = o2.clone().addScaledVector(dir, l * .35).add(V((r() - .5) * l * .9, 0, 0)); strip(path(o2, e2, .13, r, 18), q.w * .3, id, k + .1, Math.min(1, k + .3), .35); } } });
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("dir", new T.BufferAttribute(new Float32Array(D), 4)); g.setAttribute("inf", new T.BufferAttribute(new Float32Array(A), 4)); g.setIndex(I);
  const k = new Float32Array(8), h = new Float32Array(8), m = S.add(g, S.shader({ depthWrite: false, blending: T.AdditiveBlending, uniforms: { uB: { value: k }, uH: { value: h }, uC1: { value: S.pal[1] }, uC3: { value: S.pal[3] } }, vertexShader: `attribute vec4 dir,inf;uniform float uB[8],uH[8];varying float vX,vK,vA,vU;void main(){int i=int(inf.z+.5);vec4 m=viewMatrix*vec4(position,1.);vec3 t=(viewMatrix*vec4(dir.xyz,0.)).xyz;vec2 n=normalize(vec2(-t.y,t.x)+1e-5);m.xy+=n*dir.w*inf.y;vX=dir.w;vA=inf.w;vK=uB[i];vU=uH[i]-inf.x;gl_Position=vK>.002?projectionMatrix*m:vec4(9.);}`, fragmentShader: "uniform vec3 uC1,uC3;varying float vX,vK,vA,vU;void main(){if(vU<0.)discard;float d=abs(vX);float e=fwidth(vX);float w=(.03+.055*min(1.,vK))*sqrt(vA)+e*.4;float co=smoothstep(w+e,w-e*.6,d);vec3 c=mix(uC3,vec3(1.),.75)*co*5.*vA+mix(uC3,uC1,.4)*(exp(-d*13.)*1.1+exp(-d*4.5)*.16)*(1.-d)*vA;gl_FragColor=vec4(c*vK,1.);}" }), 12);
  m.k = k; m.h = h; return m;
}
