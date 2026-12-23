// Liquid metal: one body of blended capsules, first written into a small 3-D table of distances, so that each pixel's ray
// finds the surface in a few reads and only the last touch is worked out exactly (sharp edges, exact normals).
import { T, V, NOISE } from "./engine.js";
export const FL = -2.55, MAXC = 34, GX = 72, GY = 60, GZ = 44, TX = 8, TY = 6;

/** Curves through keys, smooth and without overshoot. */
export function curve(keys) {
  const n = keys.length, m = new Array(n).fill(0); for (let i = 1; i < n - 1; i++) { const a = (keys[i][1] - keys[i - 1][1]) / (keys[i][0] - keys[i - 1][0]), b = (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]); m[i] = a * b <= 0 ? 0 : 2 * a * b / (a + b); }
  return (t) => { if (t <= keys[0][0]) return keys[0][1]; if (t >= keys[n - 1][0]) return keys[n - 1][1]; let i = 0; while (t > keys[i + 1][0]) i++; const [a, p] = keys[i], [b, q] = keys[i + 1], h = b - a, x = (t - a) / h, x2 = x * x, x3 = x2 * x; return (2 * x3 - 3 * x2 + 1) * p + (x3 - 2 * x2 + x) * h * m[i] + (3 * x2 - 2 * x3) * q + (x3 - x2) * h * m[i + 1]; };
}
/** Rows of [time, {channel: value}] → at(t, name). */
export function score(rows) { const k = {}; for (const [t, o] of rows) for (const c in o) (k[c] ||= []).push([t, o[c]]); for (const c in k) k[c] = curve(k[c]); return (t, c) => k[c](t); }

/** The set a mirror sees: a big gridded soft box, a tall strip, one warm lamp, and a lot of black. */
export const PAINT = `vec3 warm(){vec3 a=uC1/max(uC1.r,max(uC1.g,uC1.b));return mix(vec3(1.,.72,.44),a,.45);}
float bx(vec2 q,vec2 c,vec2 s,float e){vec2 a=abs(q-c)-s;return smoothstep(e,-e,max(a.x,a.y));}
vec4 paint(vec3 d){vec3 c=vec3(.010,.011,.013)+vec3(.05,.053,.06)*smoothstep(.1,1.,d.y);
 if(d.y>.02){vec2 q=d.xz/d.y;float k=bx(q,vec2(-.55,.35),vec2(.62,.36),.03);vec2 g=abs(fract((q-vec2(-.55,.35))*vec2(3.23,4.17)+.5)-.5);float grid=smoothstep(.0,.035,min(g.x,g.y));c+=vec3(.95,.98,1.04)*4.4*k*(.42+.58*grid)*(.20+.80*smoothstep(.75,-.45,q.x+.55+.5*(q.y-.35)));
  k=bx(q,vec2(1.75,-.9),vec2(.16,1.1),.03);c+=vec3(.9,.96,1.05)*2.6*k;}
 if(d.x>.02){vec2 q=d.zy/d.x;c+=vec3(.93,.97,1.04)*4.2*bx(q,vec2(.35,.75),vec2(.13,.95),.025)*(.5+.5*smoothstep(-.2,1.2,q.y));c+=vec3(.9,.95,1.)*.7*bx(q,vec2(-.75,.55),vec2(.05,.6),.02);}
 if(d.x<-.02){vec2 q=d.zy/-d.x;c+=warm()*3.1*bx(q,vec2(-.55,.42),vec2(.30,.24),.05);c+=vec3(.9,.95,1.)*.55*bx(q,vec2(.9,.55),vec2(.25,.75),.04);}
 if(d.z<-.02){vec2 q=d.xy/-d.z;c+=vec3(.9,.95,1.)*.75*bx(q,vec2(.1,1.35),vec2(1.9,.20),.16);}
 if(d.z>.02){vec2 q=d.xy/d.z;c+=vec3(.92,.96,1.)*.20*bx(q,vec2(.0,1.0),vec2(1.7,.35),.12);vec2 g=abs(fract((q-vec2(-.62,.42))*vec2(2.9,1.7)+.5)-.5);c+=vec3(.86,.93,1.)*(.55*(.4+.6*smoothstep(.02,.06,min(g.x,g.y)))*bx(q,vec2(-.62,.42),vec2(.34,.58),.02)*(.35+.65*smoothstep(-.2,1.,q.y))+.10*exp(-dot(q-vec2(.5,.2),q-vec2(.5,.2))*3.));}

 if(d.y<0.)c*=smoothstep(-.35,.0,d.y);return vec4(c,1.);}`;

/** Shared by everything shiny: the set by direction, the floor under it, and the metal's answer to both. Needs uEnv, uDay, uWarm, uPool. */
export const LOOK = `uniform sampler2D uEnv;uniform float uDay;uniform vec3 uWarm,uTone;uniform vec4 uPool;
vec3 dayset(vec3 d){float y=d.y;vec3 c=mix(vec3(.50,.50,.49),vec3(1.05,1.05,1.03),smoothstep(-.1,.6,y));c=mix(c,vec3(.10,.10,.11),smoothstep(.13,.05,abs(y-.05+.05*d.x))*.85);c=mix(c,mix(vec3(.42,.42,.415),vec3(.90,.90,.885),smoothstep(-.1,-.75,y)),smoothstep(-.02,-.2,y));c+=.6*smoothstep(.80,.88,dot(d,vec3(-.45,.72,.53)));c*=1.-.72*smoothstep(.16,.10,abs(d.x-.62))*smoothstep(-.2,.2,y);return c;}
vec3 wall(vec3 d){float a=d.x*.9;return uTone*(.05+1.25*exp(-max(d.y,0.)*4.2)*exp(-a*a*3.2)*smoothstep(.3,-.7,d.z));}
vec3 env(vec3 d,float l){vec3 c=textureLod(uEnv,vec2(atan(d.x,-d.z)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5),l).rgb+wall(d);return uDay>.001?mix(c,dayset(d),uDay):c;}
float pool(vec3 p){vec2 q=(p.xz-uPool.xy)/vec2(1.5,1.);return exp(-dot(q,q)/(uPool.z*uPool.z))*uPool.w;}
vec3 ground(vec3 p,vec3 d,float l){if(uDay>.98)return dayset(d);float f=.10+.9*pow(1.-abs(d.y),4.);vec3 e=vec3(d.x,abs(d.y),d.z);vec3 c=uTone*.30+vec3(.62,.66,.72)*.24*pool(p);c=mix(c,dayset(d),uDay);return c+env(e,l+2.)*f*(1.-uDay)*.55;}
vec3 around(vec3 p,vec3 d,float l){if(d.y>-.001)return env(d,l);float t=((${FL.toFixed(2)})-p.y)/d.y;vec3 q=p+d*max(t,0.);return mix(ground(q,d,l),env(vec3(d.x,.03,d.z),l),smoothstep(6.,60.,t)*(1.-uDay));}
vec3 F(float c){return mix(vec3(.80,.81,.83),vec3(1.),pow(1.-c,5.));}`;

const CAPS = `uniform vec4 uA[${MAXC}],uB[${MAXC}];uniform float uKs[${MAXC}];uniform int uN;uniform vec4 uW,uR;uniform float uTm;
vec4 wob(vec3 p){vec4 r=vec4(0.);if(uW.x>.0005){vec3 a=vec3(1.9,1.1,-.8),b=vec3(-1.3,2.3,1.2),c=vec3(2.6,-1.6,1.9);float x=dot(p,a)-uTm*7.,y=dot(p,b)-uTm*5.3,z=dot(p,c)+uTm*8.1;r=vec4(a*cos(x)*.5+b*cos(y)*.35+c*cos(z)*.10,sin(x)*.5+sin(y)*.35+sin(z)*.10)*uW.x;}
 if(uR.w>.0){vec3 q=p-uR.xyz;float l=length(q)+1e-4,x=l-uW.y,e=exp(-x*x*2.2)*uR.w;r+=vec4(q/l*(cos(x*7.)*7.-sin(x*7.)*4.4*x)*e,sin(x*7.)*e);}return r;}
float body(vec3 p){float d=1e3;for(int i=0;i<uN;i++){vec3 pa=p-uA[i].xyz,ba=uB[i].xyz-uA[i].xyz;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-5),0.,1.);float e=length(pa-ba*h)-mix(uA[i].w,uB[i].w,h),k=uKs[i],m=max(k-abs(d-e),0.)/k;d=min(d,e)-m*m*m*k*.16667;}return d+wob(p).w;}`;
const BODYG = `vec4 bodyG(vec3 p){float d=1e3;vec3 g=vec3(0.,1.,0.);for(int i=0;i<uN;i++){vec3 pa=p-uA[i].xyz,ba=uB[i].xyz-uA[i].xyz;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-5),0.,1.);vec3 v=pa-ba*h;float l=length(v)+1e-5,e=l-mix(uA[i].w,uB[i].w,h),k=uKs[i],m=max(k-abs(d-e),0.)/k;g=d<e?mix(g,v/l,m*m*.5):mix(v/l,g,m*m*.5);d=min(d,e)-m*m*m*k*.16667;}vec4 w=wob(p);return vec4(g+w.xyz,d+w.w);}
vec4 fl(vec4 a,float k){float b=(${FL.toFixed(2)})+.004-p0y,m=max(k-abs(a.w-b),0.)/k;vec3 u=vec3(0.,-1.,0.);return vec4(a.w>b?mix(a.xyz,u,m*m*.5):mix(u,a.xyz,m*m*.5),max(a.w,b)+m*m*m*k*.16667);}`.replace("p0y", "uPy");

export function metal(S, look) {
  const A = Array.from({ length: MAXC }, () => new T.Vector4()), B = Array.from({ length: MAXC }, () => new T.Vector4()), K = new Float32Array(MAXC).fill(.1);
  const body = { uA: { value: A }, uB: { value: B }, uKs: { value: K }, uN: { value: 0 }, uW: { value: new T.Vector4() }, uR: { value: new T.Vector4() }, uTm: { value: 0 }, uLo: { value: V() }, uHi: { value: V(1, 1, 1) } };
  const rt = S.own(new T.WebGLRenderTarget(GX * TX, GY * TY, { format: T.RGFormat, type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false }));
  const bm = S.own(new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: body, vertexShader: "void main(){gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: `uniform vec3 uLo,uHi;${CAPS}
    void main(){vec2 c=floor(gl_FragCoord.xy),g=vec2(${GX}.,${GY}.),k=floor(c/g);float z=k.x+k.y*${TX}.;vec3 q=vec3((c-k*g)/(g-1.),z/${GZ - 1}.),h=vec3(0.,0.,1./${GZ - 1}.);vec3 s=uHi-uLo;gl_FragColor=vec4(body(uLo+q*s),body(uLo+(q+h)*s),0.,1.);}` }));
  const sc = new T.Scene(), qm = new T.Mesh(S.own(new T.PlaneGeometry(2, 2)), bm); qm.frustumCulled = false; sc.add(qm); const oc = new T.Camera();
  const EX = 7, EA = Array.from({ length: EX }, () => new T.Vector4()), EB = Array.from({ length: EX }, () => new T.Vector4());
  const u = { ...look, ...body, uG: { value: rt.texture }, uCam: { value: V() }, uM: { value: new T.Matrix4() }, uVP: { value: new T.Matrix4() }, uRect: { value: new T.Vector4(-1, -1, 1, 1) }, uPix: { value: .001 }, uLite: { value: 0 }, uFk: { value: .2 }, uDf: { value: FL },
    uD0: { value: new T.Vector4(0, 0, 0, 0) }, uD1: { value: new T.Vector4(0, 1, 0, 1) }, uD2: { value: new T.Vector4() }, uDB: { value: new T.Vector4() }, uKd: { value: .02 }, uEA: { value: EA }, uEB: { value: EB }, uEn: { value: 0 }, uEk: { value: .1 }, uGl: { value: new T.Vector4() }, uGp: { value: new T.Vector4() } };
  const GRID = `uniform sampler2D uG;uniform vec3 uLo,uHi;float grid(vec3 p){vec3 q=clamp((p-uLo)/(uHi-uLo),0.,1.);float z=q.z*${GZ - 1}.,k=floor(min(z,${GZ - 2}.));vec2 c=vec2(mod(k,${TX}.),floor(k/${TX}.));vec2 r=texture2D(uG,(c*vec2(${GX}.,${GY}.)+q.xy*vec2(${GX - 1}.,${GY - 1}.)+.5)/vec2(${GX * TX}.,${GY * TY}.)).rg;return mix(r.x,r.y,z-k);}
    vec2 box(vec3 o,vec3 d){vec3 a=(uLo-o)/d,b=(uHi-o)/d,m=min(a,b),x=max(a,b);return vec2(max(m.x,max(m.y,m.z)),min(x.x,min(x.y,x.z)));}`;
  const DROP = `uniform vec4 uD0,uD1,uD2,uDB,uEA[${EX}],uEB[${EX}];uniform int uEn;uniform float uEk,uDf;
    float sn(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*h*k*.16667;}
    float drop(vec3 p){if(uD0.w<.001)return 1e3;vec3 q=p-uD0.xyz;float a=dot(q,uD1.xyz),s=uD1.w,w=sqrt(s);vec3 v=(q-uD1.xyz*a)*w;float d=(sqrt(dot(v,v)+a*a/(s*s))-uD0.w)*min(s,1./w);if(uD2.w>.001)d=sn(d,length(p-uD2.xyz)-uD2.w,uD0.w*.8);
     for(int i=0;i<uEn;i++){vec3 pa=p-uEA[i].xyz,ba=uEB[i].xyz-uEA[i].xyz;float h=clamp(dot(pa,ba)/max(dot(ba,ba),1e-5),0.,1.);d=sn(d,length(pa-ba*h)-mix(uEA[i].w,uEB[i].w,h),uEk);}
     return -sn(-d,p.y-uDf-.004,uD0.w*.38);}`;
  const m = S.add(new T.PlaneGeometry(2, 2), S.shader({ uniforms: u, vertexShader: "uniform vec4 uRect;uniform mat4 uM;uniform vec3 uCam;varying vec3 vD;void main(){vec2 q=mix(uRect.xy,uRect.zw,position.xy*.5+.5);vec4 w=uM*vec4(q,1.,1.);vD=w.xyz/w.w-uCam;gl_Position=vec4(q,0.,1.);}",
    fragmentShader: `uniform vec3 uCam;uniform mat4 uVP;uniform float uPix,uLite,uKd,uFk;uniform vec4 uGl,uGp;varying vec3 vD;float uPy;${LOOK}${GRID}${CAPS}${BODYG}${DROP}
    float bod(vec3 p){float d=body(p),b=(${FL.toFixed(2)})+.004-p.y,h=max(uFk-abs(d-b),0.)/uFk;return max(d,b)+h*h*h*uFk*.16667;}
    vec2 ball(vec3 o,vec3 d){vec3 q=o-uDB.xyz;float b=dot(q,d),c=dot(q,q)-uDB.w*uDB.w,h=b*b-c;return h<0.?vec2(1e5,-1.):vec2(max(0.,-b-sqrt(h)),-b+sqrt(h));}
    void main(){vec3 d=normalize(vD),o=uCam;vec2 b=box(o,d),e=ball(o,d);if(b.x>=b.y||b.y<0.||uN==0)b=vec2(1e5,-1.);b.x=max(b.x,0.);if(uD0.w<.001)e=vec2(1e5,-1.);if(b.y<0.&&e.y<0.)discard;
      float t=min(b.x,e.x),mn=1e3,mt=t,h=1.,far=max(b.y,e.y),tf=d.y<0.?((${FL.toFixed(2)})-o.y)/d.y:1e5;if(o.y>(${FL.toFixed(2)})&&uDf>-5.)far=min(far,tf+.02);bool hit=false;
      for(int i=0;i<70;i++){vec3 p=o+d*t;float g=1e3,x=1e3;bool k=true;if(t<b.x){g=b.x-t+.01;k=false;}else if(t<b.y){g=grid(p);if(g<.16)g=bod(p);}if(t<e.x){x=e.x-t+.01;k=false;}else if(t<e.y)x=drop(p);h=k?sn(g,x,uKd):min(g,x);if(h/t<mn){mn=h/t;mt=t;}if(h<uPix*t*.12){hit=true;break;}t+=h*.94;if(t>far)break;}
      float cov=hit?1.:smoothstep(uPix*.9,0.,mn);if(cov<.01)discard;if(!hit)t=mt;vec3 p=o+d*t;uPy=p.y;
      vec4 g=vec4(0.,1.,0.,1e3);if(t>=b.x&&t<=b.y)g=fl(bodyG(p),uFk);float x=t<=e.y+.01?drop(p):1e3,wd=0.;vec3 n=normalize(g.xyz);if(x<g.w+uKd){vec2 k=vec2(.0025,-.0025);vec3 nd=normalize(k.xyy*drop(p+k.xyy)+k.yyx*drop(p+k.yyx)+k.yxy*drop(p+k.yxy)+k.xxx*drop(p+k.xxx));float q=max(uKd-abs(x-g.w),0.)/uKd;q*=q*.5;wd=x<g.w?1.-q:q;n=normalize(mix(n,nd,wd));}
      float c0=dot(n,-d);if(c0<0.){n=normalize(n-d*(-c0*1.02));c0=max(0.,dot(n,-d));}vec3 r=reflect(d,n);float l=clamp(log2(max(length(fwidth(r)),1e-4)*170.),0.,5.);
      vec3 c;bool in2=false;vec3 q=p+n*.03;float s=.05,mz=1.;
      if(uLite<.5){vec2 bb=box(q,r),ee=ball(q,r);bool useB=bb.x<bb.y&&bb.y>0.&&uN>0,useD=ee.y>0.&&wd<.5&&uD0.w>.001;if(useB||useD){float lim=max(useB?bb.y:0.,useD?ee.y:0.);if(!useB)s=max(s,ee.x);if(!useD)s=max(s,bb.x);for(int i=0;i<18;i++){vec3 y=q+r*s;if(y.y<(${FL.toFixed(2)})||s>lim)break;float a=useB&&s>=bb.x&&s<=bb.y?grid(y):useB&&s<bb.x?bb.x-s+.03:1e3;float f=useD&&s>=ee.x&&s<=ee.y?drop(y):useD&&s<ee.x?ee.x-s+.03:1e3;float z=min(a,f);mz=min(mz,z/(s+.05));if(z<.012+s*.012){in2=true;vec2 k=vec2(.05,-.05);vec3 n2;if(f<a){k*=.1;n2=k.xyy*drop(y+k.xyy)+k.yyx*drop(y+k.yyx)+k.yxy*drop(y+k.yxy)+k.xxx*drop(y+k.xxx);}else n2=k.xyy*grid(y+k.xyy)+k.yyx*grid(y+k.yyx)+k.yxy*grid(y+k.yxy)+k.xxx*grid(y+k.xxx);n2=normalize(n2);vec3 r2=reflect(r,n2);if(dot(r2,n2)<0.)r2=n2;float gz=max(0.,dot(n2,-r));c=mix(env(r,l+.6),around(y,r2,l+1.6)*F(gz)*(f<a?uWarm:vec3(1.)),smoothstep(.02,.42,gz));if(uGp.w>0.){vec3 v=uGp.xyz-y;c+=uWarm*uGp.w*max(0.,dot(n2,normalize(v))*.6+.4)/(1.+dot(v,v)*1.6);}break;}s+=max(z,.02);}}}
      if(!in2){c=around(p,r,l)*mix(.6,1.,smoothstep(.0,.12,mz));if(r.y<0.&&uN>0){vec3 y=p+r*max(0.,((${FL.toFixed(2)})-p.y)/r.y);if(all(greaterThan(y,uLo-.01))&&all(lessThan(y,uHi)))c*=mix(.25,1.,smoothstep(.0,1.1,grid(y)));}}
      c*=F(c0)*mix(vec3(1.),uWarm,wd*(.75-.42*uDay));
      if(uGp.w>0.){vec3 v=uGp.xyz-p;float z=dot(v,v);c+=uWarm*uGp.w*wd*.2*(.3+.7*c0);c+=uWarm*uGp.w*(1.-wd)*pow(max(0.,dot(n,v)/sqrt(z)*.62+.38),2.)/(1.+z*1.3);}
      if(uGl.x>0.){float z=length((p-uGp.xyz)*vec3(.3,1.,.3))-uGl.y;c+=uWarm*uGl.x*(exp(-z*z*10.)+.12*exp(-z*z*1.5))*(.22+.78*pow(1.-c0,1.3));}
      vec4 v=uVP*vec4(p,1.);gl_FragDepth=clamp(v.z/v.w*.5+.5,0.,1.);gl_FragColor=vec4(c,cov);}` }), 15);
  const VP = new T.Matrix4(), c8 = V(), box = new T.Box3(), b2 = new T.Box3();
  const project = (cam) => { // the part of the picture the metal can be in
    let a = 1, b = 1, c = -1, d = -1, off = false; const add = (B3) => { for (let i = 0; i < 8; i++) { c8.set(i & 1 ? B3.max.x : B3.min.x, i & 2 ? B3.max.y : B3.min.y, i & 4 ? B3.max.z : B3.min.z).applyMatrix4(cam.matrixWorldInverse); if (c8.z > -.2) { off = true; return; } const e = cam.projectionMatrix.elements, x = (e[0] * c8.x + e[8] * c8.z) / -c8.z, y = (e[5] * c8.y + e[9] * c8.z) / -c8.z; a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } };
    if (body.uN.value) add(box); if (u.uD0.value.w > .001) add(b2); if (off) { a = b = -1; c = d = 1; } u.uRect.value.set(Math.max(-1, a - .01), Math.max(-1, b - .01), Math.min(1, c + .01), Math.min(1, d + .01)); };
  m.onBeforeRender = (r, s, cam) => { u.uCam.value.setFromMatrixPosition(cam.matrixWorld); rays(u.uM.value, cam); u.uVP.value.copy(VP.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const main = cam === S.cam; u.uLite.value = main ? 0 : 1; u.uPix.value = 2 / (S.cam.projectionMatrix.elements[5] * S.H) * (main ? 1 : 2); project(cam); m.material.uniformsNeedUpdate = true; };
  let n = 0;
  return { m, u, rt, begin() { n = 0; u.uEn.value = 0; }, cap(a, ra, b, rb, k) { if (n >= MAXC) return; A[n].set(a.x, a.y, a.z, Math.max(ra, .01)); B[n].set(b.x, b.y, b.z, Math.max(rb, .01)); K[n] = Math.max(k * 1.4, .01); n++; },
    extra(a, ra, b, rb) { const i = u.uEn.value; if (i >= EX) return; EA[i].set(a.x, a.y, a.z, ra); EB[i].set(b.x, b.y, b.z, rb); u.uEn.value = i + 1; },
    end(t) { body.uN.value = n; body.uTm.value = t; box.makeEmpty(); let g = .12 + body.uW.value.x * 1.1 + body.uR.value.w; for (let i = 0; i < n; i++) for (const c of [A[i], B[i]]) { const r = c.w + g + K[i] * .3; box.expandByPoint(c8.set(c.x - r, c.y - r, c.z - r)); box.expandByPoint(c8.set(c.x + r, c.y + r, c.z + r)); } box.min.y = Math.max(box.min.y, FL - .08); box.max.y = Math.max(box.max.y, FL + .1); if (n) { u.uLo.value.copy(box.min); u.uHi.value.copy(box.max); }
      const D = u.uD0.value, H = u.uD2.value, s = u.uD1.value.w; b2.makeEmpty(); u.uDB.value.w = 0; const ad = (x, y, z, r) => { b2.expandByPoint(c8.set(x - r, y - r, z - r)); b2.expandByPoint(c8.set(x + r, y + r, z + r)); }; if (D.w > .001) { ad(D.x, D.y, D.z, D.w * Math.max(s, 1 / Math.sqrt(s)) * 1.12); if (H.w > .001) ad(H.x, H.y, H.z, H.w * 1.15); for (let i = 0; i < u.uEn.value; i++) { ad(EA[i].x, EA[i].y, EA[i].z, EA[i].w + .05); ad(EB[i].x, EB[i].y, EB[i].z, EB[i].w + .05); } b2.getCenter(c8); u.uDB.value.set(c8.x, c8.y, c8.z, b2.getSize(V()).length() * .5 + u.uKd.value * .5); } m.visible = n > 0 || D.w > .001; if (n && u.uKd.value > .05) { box.union(b2); box.min.y = Math.max(box.min.y - .1, FL - .08); box.max.addScalar(.1); box.min.x -= .1; box.min.z -= .1; u.uLo.value.copy(box.min); u.uHi.value.copy(box.max); } },
    bake() { if (!body.uN.value) return; const r = S.r; r.setRenderTarget(rt); r.render(sc, oc); r.setRenderTarget(null); }, GRID };
}
/** A camera's rays as one matrix (a tilted near plane, as a mirror's camera has, does not disturb it). */
export function rays(m, cam) { const w = cam.matrixWorld.elements, p = cam.projectionMatrix.elements, a = 1 / p[0], b = 1 / p[5], c = p[8] / p[0], d = p[9] / p[5]; const f = (i) => [w[i] * a, w[4 + i] * b, w[i] * c + w[4 + i] * d - w[8 + i], w[12 + i]]; return m.set(...f(0), ...f(1), ...f(2), 0, 0, 0, 1); }
export { NOISE };
