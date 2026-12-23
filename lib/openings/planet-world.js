// 造星, the world: one planet, painted once onto a cube at load and lit by one sun. The same GLSL colours the hot ball of paper and, seen from
// orbit, the ground under you, so the one can turn into the other without a seam. Also the air, the sun and the stars.
import { T, V, NOISE } from "./engine.js";
import { NOISETEX } from "./kit.js";
/** A smooth run through [t, value] marks: no kink in place, speed or push anywhere, at rest at both ends. */
export const run = (K) => {
  const n = K.length, x = K.map((k) => k[0]), y = K.map((k) => k[1]), a = [], b = [], c = [], d = [], m = [];
  for (let i = 0; i < n; i++) { const l = i ? x[i] - x[i - 1] : 0, r = i < n - 1 ? x[i + 1] - x[i] : 0; a[i] = l; c[i] = r; b[i] = 2 * (l + r); d[i] = 6 * ((r ? (y[i + 1] - y[i]) / r : 0) - (l ? (y[i] - y[i - 1]) / l : 0)); }
  for (let i = 1; i < n; i++) { const w = a[i] / b[i - 1]; b[i] -= w * c[i - 1]; d[i] -= w * d[i - 1]; } m[n - 1] = d[n - 1] / b[n - 1]; for (let i = n - 2; i >= 0; i--) m[i] = (d[i] - c[i] * m[i + 1]) / b[i];
  return (t) => { if (t <= x[0]) return y[0]; if (t >= x[n - 1]) return y[n - 1]; let i = 0; while (t > x[i + 1]) i++; const h = x[i + 1] - x[i], p = x[i + 1] - t, q = t - x[i]; return (m[i] * p * p * p + m[i + 1] * q * q * q) / (6 * h) + (y[i] / h - m[i] * h / 6) * p + (y[i + 1] / h - m[i + 1] * h / 6) * q; };
};
const N3 = `float hh(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float v3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(mix(hh(i),hh(i+vec3(1,0,0)),f.x),mix(hh(i+vec3(0,1,0)),hh(i+vec3(1,1,0)),f.x),f.y),mix(mix(hh(i+vec3(0,0,1)),hh(i+vec3(1,0,1)),f.x),mix(hh(i+vec3(0,1,1)),hh(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fb(vec3 p,int n){float a=.5,s=0.,w=0.;for(int i=0;i<n;i++){s+=a*v3(p);w+=a;p=mat3(0.,1.6,1.2,-1.6,.72,-.96,-1.2,-.96,1.28)*p+3.1;a*=.52;}return s/w;}`;
// r: height (sea at .5), g: cloud, b: how built-up, a: cracks in the young crust and damp in the old one.
const GLOBE = `vec4 paint(vec3 d){vec3 w=vec3(v3(d*1.7+3.),v3(d*1.7+17.),v3(d*1.7+41.))-.5;float c=fb(d*1.55+w*1.1+uSd,7);float rg=1.-abs(2.*fb(d*4.1+w*2.+9.,5)-1.);float land=smoothstep(.47,.60,c);float h=.5+(c-.515)*2.3+land*(pow(rg,5.)*.36-.05);
 vec3 q=d;float eye=0.;for(int i=0;i<7;i++){vec3 k=normalize(h33(vec3(float(i)*3.7+uSd,5.,9.))*2.-1.);float r=acos(clamp(dot(q,k),-1.,1.)),z=.16+.12*h33(vec3(float(i)+4.)).x,a=exp(-r*r/(z*z))*(i<4?3.4:-2.6);float s=sin(a),o=cos(a);q=q*o+cross(k,q)*s+k*dot(k,q)*(1.-o);eye+=exp(-r*r/(z*z*.42))*.10-exp(-r*r/(z*z*.006))*.16;}
 vec3 e=vec3(v3(q*3.1+7.),v3(q*3.1+27.),v3(q*3.1+57.))-.5;float a=fb(q*vec3(2.0,3.4,2.0)+e*.9+uSd*2.,7),s=fb(q*vec3(7.,13.,7.)+e*2.6,5),m=smoothstep(.40,.66,fb(q*2.4+31.,3));float cu=1.-abs(2.*fb(d*26.+e*3.,3)-1.);float cl=a*.66+s*.34+eye*.8+(m-.5)*.10+(cu-.6)*.10*(1.-m);
 float ct=smoothstep(.42,.60,fb(d*7.+61.,4))*smoothstep(.495,.52,h)*smoothstep(.95,.70,h);float ck=1.-abs(2.*fb(d*5.2+w*2.4+77.,5)-1.);return vec4(h,cl,ct,ck);}`;
/** Paint it. One cube, six sides. */
export function globe(S, seed = 0) {
  const rt = S.own(new T.WebGLCubeRenderTarget(768, { type: T.HalfFloatType, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, depthBuffer: false })); rt.texture.anisotropy = 4;
  const m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uF: { value: V() }, uU: { value: V() }, uR: { value: V() }, uSd: { value: seed } }, vertexShader: "varying vec2 q;void main(){q=position.xy;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: `#define pow(a,b) pow(max(a,1e-6),b)\nuniform vec3 uF,uU,uR;uniform float uSd;varying vec2 q;${NOISE}${N3}${GLOBE}void main(){gl_FragColor=paint(normalize(uF+uR*q.x+uU*q.y));}` });
  const s = [[[1, 0, 0], [0, 0, -1], [0, -1, 0]], [[-1, 0, 0], [0, 0, 1], [0, -1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, -1]], [[0, 0, 1], [1, 0, 0], [0, -1, 0]], [[0, 0, -1], [-1, 0, 0], [0, -1, 0]]];
  S.qm.material = m; const mip = rt.texture; mip.generateMipmaps = false; s.forEach(([f, r, u], i) => { m.uniforms.uF.value.set(...f); m.uniforms.uR.value.set(...r); m.uniforms.uU.value.set(...u); if (i === 5) mip.generateMipmaps = true; S.r.setRenderTarget(rt, i); S.r.render(S.qs, S.qc); }); S.r.setRenderTarget(null); m.dispose(); return rt.texture;
}
export const worldU = (S, seed) => { const P = S.pal, sea = new T.Color("#062a44").lerp(P[2], .10).multiplyScalar(.62); return { uGl: { value: globe(S, seed) }, uNz: { value: NOISETEX() }, uRt: { value: new T.Matrix3() }, uSun: { value: V(0, 0, 1) }, uE1: { value: V(1, 0, 0) }, uE2: { value: V(0, 1, 0) }, uLa: { value: P[1].clone().lerp(new T.Color("#7a6446"), .56) }, uLb: { value: P[2].clone().lerp(new T.Color("#4c5a38"), .58) }, uSe: { value: sea }, uHot: { value: 0 }, uSea: { value: 0 }, uCl: { value: 0 }, uNear: { value: 0 }, uAir: { value: 0 } }; };
export const WORLD = `uniform samplerCube uGl;uniform sampler2D uNz;uniform mat3 uRt;uniform vec3 uSun,uE1,uE2,uLa,uLb,uSe;uniform float uHot,uSea,uCl,uNear,uAir;
vec3 sunAt(float s){return exp(-vec3(.020,.055,.135)/(max(s,0.)+.055))*smoothstep(-.075,.05,s)*1.5;}
vec3 skyAt(float s){return mix(vec3(.62,.24,.10),vec3(1.30,1.36,1.42),smoothstep(-.02,.30,s))*smoothstep(-.13,.08,s)+vec3(.012,.034,.090)*smoothstep(-.28,-.02,s);}
vec3 ember(float k){return vec3(.46,.040,.003)*smoothstep(.08,.42,k)+vec3(.50,.150,.010)*smoothstep(.36,.80,k)+vec3(.34,.300,.070)*smoothstep(.80,1.35,k);}
const vec3 RAY=vec3(.026,.064,.150);
/** The ground (and the cloud over it) at direction d from the middle, with normal n, seen from v. */
vec3 world(vec3 d,vec3 n,vec3 v){vec3 l=uRt*d;float s=dot(n,uSun),mu=max(dot(n,v),0.);vec3 td=uSun-n*s;float tl=length(td);td/=max(tl,1e-3);vec3 lt=uRt*td;vec4 g=texture(uGl,l),g2=texture(uGl,l+lt*.0075);
 vec2 p=vec2(dot(l,uE1),dot(l,uE2)),pt=vec2(dot(lt,uE1),dot(lt,uE2));vec3 a=vec3(.5),b=a,a2=a,b2=a;if(uNear>.001){a=texture2D(uNz,p*5.3).rgb;b=texture2D(uNz,p*27.+.3).rgb;a2=texture2D(uNz,(p+pt*.0045)*5.3).rgb;b2=texture2D(uNz,(p+pt*.0012)*27.+.3).rgb;}
 float up=smoothstep(.49,.60,g.r),h=g.r+uNear*((a.r-.5)*.045+(b.b-.55)*.016),h2=g2.r+uNear*((a2.r-.5)*.045+(b2.b-.55)*.016);float lv=mix(.02,.5,uSea),wet=smoothstep(lv+.006,lv-.006,h)*step(.001,uSea);float dp=clamp((lv-h)*5.,0.,1.);
 float hi=smoothstep(.54,.90,h);vec3 gr=mix(uLb*.42,uLa*.62,smoothstep(.36,.62,g.a+(a.b-.5)*.25*uNear));gr=mix(gr,uLa*.9+.10,hi*.65);gr*=.75+.5*mix(.5,b.r,uNear);gr=mix(vec3(.050,.042,.038)*(1.+2.*g.a),gr,uSea*uSea);vec3 c=mix(gr,mix(uSe*2.1+vec3(.0,.035,.045),uSe,smoothstep(0.,.55,dp)),wet);
 vec3 sl=sunAt(s);float lit=max(s,0.);float rel=clamp(1.+(1.-wet)*(h-h2)*mix(13.,24.,uNear),.25,1.9);
 float k=g.g+uNear*((a.b-.55)*.13+(b.b-.55)*.085+(b.r-.5)*.05),k2=g2.g+uNear*((a2.b-.55)*.13+(b2.b-.55)*.085);float th=mix(1.,.478,uCl),cl=smoothstep(th,th+.17,k),cs=smoothstep(th,th+.2,k2);cl*=cl*(3.-2.*cl)*.35+.65;
 c*=(sl*lit*rel+vec3(.004,.005,.008))*(1.-.62*cs*(1.-cl*.6));vec3 hv=normalize(uSun+v);float nh=max(dot(n,hv),0.),gl=pow(nh,26.)*.10+pow(nh,150.)*.45*(.35+1.3*b.b*a.g);c+=sl*gl*wet*(1.-cs*.7)*step(0.,s)*1.1;
 vec3 cc=vec3(.93,.94,.96)*(sl*(lit*.92+.05)*clamp(1.+(k-k2)*mix(1.4,2.6,uNear),.42,1.45)+vec3(.0065,.0085,.0135));c=mix(c,cc,cl*.96);
 float nt=smoothstep(.02,-.07,s);if(nt>.001&&uSea>.5){float vn1=texture2D(uNz,p*9.+.17).b,vn2=texture2D(uNz,p*44.).b,gn=texture2D(uNz,p*120.).r;float web=pow(smoothstep(.60,.98,vn1),2.)*.55+pow(smoothstep(.62,1.,vn2),3.)*.8;float ct=smoothstep(.10,.9,g.b)*(web*.7+pow(smoothstep(.50,.86,texture2D(uNz,p*17.).r),3.)*1.4)*smoothstep(.32,.72,gn);c+=vec3(1.,.60,.27)*ct*2.2*nt*(1.-wet)*(1.-.75*cl)*smoothstep(.5,1.,uSea);}
 if(uHot>.001){float cr=pow(smoothstep(.62,1.,g.a),1.4);float t=uHot*(.16+.30*smoothstep(.62,.34,g.r)+1.0*cr)-.32*smoothstep(.40,.70,g.r)*(1.-.7*min(uHot,1.));c+=ember(t)*(1.-.75*cl);}
 float tv=1./(mu+.055);vec3 ex=exp(-RAY*(.30*tv+.70*smoothstep(3.,16.,tv)*tv)*uAir);return c*ex+(1.-ex)*skyAt(s+.04);}`;
/** Space: the planet by ray (so its edge is sharp at any size), its air, the sun, a few stars. uCtr = the planet's middle, uBr = its radius. */
export function space(S, u) {
  const o = { uCtr: { value: V(0, 0, -99) }, uBr: { value: 1 }, uBall: { value: 0 }, uH: { value: .01 }, uVeil: { value: 0 }, uSunA: { value: 0 }, uVis: { value: 0 }, uSt: { value: new T.Matrix3() }, uStar: { value: 1 }, uSee: { value: V(0, 0, 1) }, uPx1: { value: .001 }, ...u };
  const sky = S.sky(`${WORLD}uniform vec3 uCtr,uSee;uniform float uBr,uBall,uH,uSunA,uVis,uStar,uPx1,uVeil;uniform mat3 uSt;
   vec3 stars(vec3 d){vec3 c=vec3(0);for(int l=0;l<2;l++){float s=l==0?95.:210.;vec3 q=d*s,i=floor(q);vec3 r=h33(i+float(l)*7.);float m=step(l==0?.972:.955,h33(i+3.).x);float w=max(.055,uPx1*s*.75);float b=length(fract(q)-.3-.4*r);c+=m*smoothstep(w*1.7,0.,b)*(.10+(l==0?2.4:.5)*pow(r.x,l==0?6.:3.))*(.055*.055*1.6/(w*w)+.0)*mix(vec3(1.),mix(vec3(1.,.74,.52),vec3(.64,.78,1.),step(.5,r.y)),.6);}return c;}
   vec3 look(vec3 d){vec3 o=(uCam-uCtr)/uBr;float b=dot(o,d);vec3 q=o-d*b;float m=length(q);vec3 qn=q/max(m,1e-4);float fr=max(dot(d,uSun),0.);vec3 c=vec3(0.);
    float cov=0.;if(b<0.){float w=max(fwidth(m),1e-5);cov=smoothstep(1.+w*.6,1.-w*.6,m);}
    if(cov<1.){vec3 sd=uSt*d;if(uStar>.003){c+=stars(sd)*uStar;}
     float al=max(m-1.,0.)/uH,s=dot(qn,uSun),front=b<0.?1.:smoothstep(.0,-.2,-b-.0)*0.;float tau=18.*exp(-al)*front*uAir;vec3 ex=exp(-RAY*tau);vec3 disc=vec3(1.,.93,.80)*smoothstep(uPx1*1.2,-uPx1*1.2,acos(clamp(dot(d,uSee),-1.,1.))-.0062)*26.*uSunA;
     c=(c+disc)*mix(vec3(1.),ex*ex,step(.001,front))+(1.-ex)*skyAt(s+.04)*(1.+2.6*pow(fr,24.)*smoothstep(-.3,.05,s));}
    if(cov>0.&&uBall>0.){float h=sqrt(max(0.,1.-m*m));vec3 n=normalize(qn*min(m,1.)-d*h);c=mix(c,world(n,n,-d),cov*uBall);}
    // What a lens makes of the sun: a tight halo and faint, uneven rays, no streak across the frame.
    if(uVis>.001){float an=acos(clamp(dot(d,uSee),-1.,1.));vec3 sx=normalize(cross(uSee,vec3(0.,1.,0.))),sy=cross(sx,uSee);float g=atan(dot(d,sy),dot(d,sx));float ray=pow(max(0.,cos(g*4.+.5)),60.)*.55+pow(max(0.,cos(g*9.+2.1)),24.)*.16;c+=mix(vec3(1.,.62,.32),vec3(1.,.93,.82),uSunA)*uVis*(.00055/(an*an+.00035)+.07*exp(-an*10.)+.009*exp(-an*2.6)+ray*exp(-an*15.)*.55);}
    return mix(c,vec3(.913,.913,.896),uVeil);}`, o, -690); return sky;
}
