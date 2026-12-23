// 水银 — a small film in liquid metal: one drop gets out of the pack, the rest of the metal comes after it as a wave, corners it,
// and turns out to be a hand. Wave, hand, bud and stem are one body: the crest's claws are the fingers from the start.
import { PRINT, T, E, seg, lerp, bump, cl, put, V, Q, CZ } from "./engine.js";
import { FL, NOISE, PAINT, LOOK, curve, score, metal, rays } from "./mercury-parts.js";

const R = .46, HX = 4.4; // the drop's size; where the hand rises with it
const TM = { bead: .85, snap: 1.5, hit: 1.93, wake: 2.6, film: 1.75, melt: 3.25, run: 4.0, over: 5.45, turn: 6.05, lay: 7.0, leap: 7.32, palm: 7.68, close: 7.8, up: 8.7, open: 8.75, land: 9.72, out: 10.2, end: 11.2 };
// ——— The drop's walk: [leaves, lands, x, z, height] ———
const HOPS = [[2.02, 2.36, 2.55, .5, .8], [2.44, 2.62, 2.75, .6, .2], [2.98, 3.2, 3.55, 1.5, .5], [3.64, 3.78, 3.7, 1.45, .14], [4.02, 4.28, 5.3, 1.35, .75], [4.36, 4.62, 7.2, 1.1, .85], [4.7, 4.96, 9.1, .9, .8], [5.04, 5.28, 10.7, .8, .6], [5.35, 5.47, 11.3, .8, .12]];
const spot = (t) => { let x = 2.2, z = .3, a = null; for (const h of HOPS) { if (t < h[0]) break; if (t < h[1]) { a = h; const k = (t - h[0]) / (h[1] - h[0]); return { x: lerp(x, h[2], k), z: lerp(z, h[3], k), y: 4 * h[4] * k * (1 - k), v: V((h[2] - x) / (h[1] - h[0]), 4 * h[4] * (1 - 2 * k) / (h[1] - h[0]), (h[3] - z) / (h[1] - h[0])), k }; } x = h[2]; z = h[3]; } return { x, z, y: 0, v: V(), k: -1 }; };
const ring = (t, t0, a, d = 5, w = 23) => (t < t0 ? 0 : a * Math.exp(-(t - t0) * d) * Math.sin((t - t0) * w));

// ——— The metal's body, by time. b*: foot, w*: wrist, c*: how the arm bends, y*/z*: where fingers and palm point ———
const BODY = score([
  [3.25, { bx: .1, mw: .5, mr: .05, wx: .1, wy: .3, cx: 0, cy: .2, rb: .05, rw: .05, yx: .4, yy: 1, yz: 0, zx: 1, zy: -.4, zz: .3, H: .12, sp: 1, rs: 1.2, cup: .1, c1: .3, c2: .3, c3: .3, ab: 0, th: .5, kk: .5, wob: .02, bk: 0, tp: .3, bud: 0 }],
  [3.75, { bx: .15, mw: 1.45, mr: .75, wx: .1, wy: .45, rb: .5, rw: .4, H: .3, kk: .7, wob: .05, bk: .25 }],
  [4.2, { bx: .8, mw: 1.7, mr: .9, wx: .3, wy: 2.1, cx: -.4, cy: 1.2, rb: 1.3, rw: 1.1, yx: .3, yy: 1, zx: 1, zy: -.3, zz: .45, H: .85, sp: 1.3, rs: 1.7, c1: .35, c2: .4, c3: .4, kk: 1.0, wob: .07, bk: .8, tp: .4 }],
  [4.75, { bx: 3.1, mw: 1.9, mr: .9, wx: .6, wy: 3.7, cx: -.9, cy: 1.9, rb: 1.35, rw: 1.2, yx: .5, yy: 1, zx: 1, zy: -.5, zz: .5, H: 1.2, sp: 1.55, rs: 1.55, cup: .1, c1: .5, c2: .55, c3: .6, th: .4, kk: .62, wob: .06, bk: 1, tp: .66 }],
  [5.4, { bx: 5.6, mw: 1.9, mr: .85, wx: .9, wy: 4.5, cx: -.9, cy: 2.4, rb: 1.3, rw: 1.15, yx: .55, yy: 1, zx: 1, zy: -.5, zz: .5, H: 1.3, sp: 1.55, rs: 1.45, c1: .7, c2: .66, c3: .62, kk: .5, wob: .045, bk: 1, tp: .62 }],
  [6.0, { bx: 5.9, mw: 1.8, mr: .8, wx: 1.55, wy: 4.0, cx: -.7, cy: 2.4, rb: 1.3, rw: 1.05, yx: .86, yy: 1, yz: 0, zx: 1, zy: -.8, zz: .45, H: 1.3, sp: 1.5, rs: 1.3, cup: .1, c1: .86, c2: .72, c3: .66, ab: .05, th: .4, kk: .42, wob: .03, bk: .95, tp: .62 }],
  [6.6, { bx: 4.9, mw: 1.0, mr: .5, wx: .35, wy: 2.6, cx: -.3, cy: 1.7, rb: 1.0, rw: .62, yx: .1, yy: 1, yz: .1, zx: .35, zy: 0, zz: 1, H: 1.08, sp: .98, rs: 1.03, cup: .12, c1: .1, c2: .16, c3: .12, ab: .12, th: .1, kk: .17, wob: .01, bk: 0, tp: 0 }],
  [7.05, { bx: 2.8, mw: .9, mr: .42, wx: 2.2, wy: 1.3, cx: .45, cy: 1.85, rb: .9, rw: .58, yx: 1, yy: -.2, yz: .12, zx: .02, zy: 1, zz: .68, H: 1.08, sp: .98, rs: 1, cup: .2, c1: .10, c2: .17, c3: .16, ab: .11, th: .15, kk: .12, wob: .006 }],
  [7.4, { bx: 2.8, wx: 2.2, wy: 1.3, yy: -.2, c1: .10, c2: .17, c3: .16 }],
  [7.8, { bx: 3.0, mw: .9, mr: .42, wx: 2.2, wy: 1.2, cx: .45, cy: 1.75, rb: .9, rw: .58, yx: 1, yy: -.02, yz: .12, zx: .02, zy: 1, zz: .68, H: 1.08, sp: .98, cup: .26, c1: .3, c2: .36, c3: .3, ab: .10, th: .2, kk: .12, bud: 0 }],
  [8.2, { bx: 3.9, mw: .85, mr: .4, wx: .8, wy: 1.2, cx: .1, cy: .9, rb: .75, rw: .5, yx: .5, yy: .9, yz: .05, zx: -.35, zy: .5, zz: .7, H: 1.02, cup: .5, c1: .42, c2: .5, c3: .42, ab: .02, th: .5, kk: .16, bud: .25 }],
  [8.62, { bx: HX, mw: .7, mr: .34, wx: 0, wy: .95, cx: 0, cy: .5, rb: .6, rw: .36, yx: 0, yy: 1, yz: .05, zx: 0, zy: 0, zz: 1, H: .95, kk: .3, bud: 1, wob: .008 }],
  [8.95, { wy: 1.55, cy: .75 }], [9.2, { wy: 2.3, cy: 1.05 }],
  [9.68, { bx: HX, mw: .4, mr: .28, wy: 2.7, cy: 1.25, rb: .42, rw: .20, kk: .3, bud: 1, wob: .012 }],
  [10.06, { bx: HX, mw: .12, mr: .30, wy: .22, cy: .1, rb: .30, rw: .2, kk: .3, wob: .02 }], [10.24, { mw: .02, mr: .2, wy: .16, cy: .08, rb: .2, rw: .15, wob: 0 }],
]);
const OUT = V(HX, FL + R, 2.5); // where the drop comes down again
const LEN = [[2.02, 1.12, .70, .56, 1], [2.12, 1.26, .80, .60, 1.03], [2.02, 1.16, .76, .58, .98], [1.80, .90, .54, .50, .86]], K1 = [.36, .335, .30, .25];
const CAM = score([
  [.55, { px: 0, py: 0, pz: CZ, tx: 0, ty: 0, tz: 0, w: 2.6 }],
  [1.35, { px: 1.0, py: -.35, pz: 11.2, tx: .9, ty: -.15, tz: 0, w: 2.6 }],
  [2.2, { px: 2.5, py: -1.0, pz: 9.4, tx: 1.95, ty: -1.05, tz: 0, w: 3.0 }],
  [3.1, { px: 3.8, py: -1.3, pz: 9.3, tx: 2.35, ty: -1.0, tz: .4, w: 3.2 }],
  [3.8, { px: 4.3, py: -1.55, pz: 9.6, tx: 2.6, ty: -.75, tz: .4, w: 3.4 }],
  [4.6, { px: 6.4, py: -1.95, pz: 15.2, tx: 4.8, ty: 1.2, tz: 0, w: 4.8 }],
  [5.4, { px: 10.4, py: -2.0, pz: 18.2, tx: 8.4, ty: 1.9, tz: 0, w: 5.6 }],
  [6.0, { px: 10.9, py: -1.95, pz: 16.8, tx: 8.9, ty: 1.55, tz: 0, w: 5.2 }],
  [6.6, { px: 9.6, py: -.9, pz: 16.4, tx: 8.0, ty: .95, tz: 0, w: 5.0 }],
  [7.2, { px: 9.2, py: 1.0, pz: 11.2, tx: 8.3, ty: -1.0, tz: 0, w: 4.4 }],
  [7.8, { px: 8.8, py: 1.3, pz: 10.6, tx: 7.8, ty: -.9, tz: 0, w: 4.2 }],
  [8.7, { px: HX, py: .5, pz: 13.2, tx: HX, ty: .35, tz: 0, w: 3.4 }],
  [9.6, { px: HX - .2, py: .3, pz: 15, tx: HX - .2, ty: .2, tz: 0, w: 3.9 }],
  [10.55, { px: 0, py: 0, pz: CZ, tx: 0, ty: 0, tz: 0, w: .1 }],
]);

const CARD_V = /* glsl */`uniform float uBend,uCurl,uPB,uPC;varying vec2 vUv;varying vec3 vN,vP;
void main(){vUv=uv;float x=position.x,b=uBend+uPB+1e-4,a=x*b,w=(1.-cos(a))/b;x=sin(a)/b;vec3 n=vec3(-sin(a),0.,cos(a));float c=uPC+1e-4,y=position.y+.7,e=y*c;vec3 p=vec3(x,sin(e)/c-.7-sin(e)*w,(1.-cos(e))/c+cos(e)*w);n=vec3(n.x,-sin(e)*n.z,cos(e)*n.z);
 vN=normalize(mat3(modelMatrix)*n);vec4 m=modelMatrix*vec4(p,1.);vP=m.xyz;gl_Position=projectionMatrix*viewMatrix*m;}`;
const CARD_F = /* glsl */`uniform sampler2D uFront,uBack;uniform float uLit,uGloss,uAlpha,uTime,uMet,uSeed,uLum,uEdge;uniform vec3 uAmb;varying vec2 vUv;varying vec3 vN,vP;${NOISE}${LOOK}
${PRINT}void main(){vec2 q=(vUv-.5)*vec2(1.,1.4),b=abs(q)-vec2(.5,.7)+.062;float d=length(max(b,0.))+min(max(b.x,b.y),0.)-.062,w=fwidth(d),a=1.-smoothstep(-w,w*.4,d);if(a*uAlpha<.01)discard;
 vec3 n=normalize(vN),v=normalize(cameraPosition-vP),c;bool front=gl_FrontFacing;c=front?print(vUv):texture2D(uBack,vec2(1.-vUv.x,vUv.y)).rgb;if(!front)n=-n;
 vec3 L=normalize(vec3(-.4,.6,.8));c*=mix(1.,clamp(.35+.75*dot(n,L),.12,1.25),uLit)*uAmb;c*=1.-uEdge*(.20*exp(d*26.)+.10*exp(d*150.));c+=(pow(max(dot(reflect(-L,n),v),0.),30.)*.7)*uGloss;
 float f=uMet*1.56-.17-vUv.y+(vn(vec2(vUv.x*2.6+uSeed*7.,uTime*.5))-.5)*.30*smoothstep(1.02,.8,uMet);
 if(uMet>.001&&f>-.05){float h=1.-pow(1.-clamp(f/.10,0.,1.),2.);vec3 dx=dFdx(vP),dy=dFdy(vP),r1=cross(dy,n),r2=cross(n,dx);float det=dot(dx,r1);h+=.10*vn(vUv*vec2(4.,5.)+vec2(uSeed*3.,uTime*1.3));vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2);vec3 m=normalize(abs(det)*n-g*.075);if(dot(m,v)<0.)m=normalize(m-v*dot(m,v)*1.02);
  vec3 r=reflect(-v,m);float l=clamp(log2(max(length(fwidth(r)),1e-4)*170.),0.,5.);vec3 k=around(vP,r,l)*F(max(0.,dot(m,v)));k/=1.+k*.95;k*=mix(1.2,.8,smoothstep(.35,.0,length(q-vec2(0.,-.7))));k+=uWarm*uLum*(front?1.:.25)*exp(-dot(q-vec2(0.,-.7),q-vec2(0.,-.7))*2.2);c*=1.-.45*smoothstep(-.05,.0,f);c=mix(c,k,smoothstep(.0,.012,f));}
 gl_FragColor=vec4(c,a*uAlpha);}`;

export default {
  id: "mercury", name: "水银", en: "Mercury", dur: TM.end / 1.08, warp: (t) => t * 1.08, peak: 5.45, cover: "opal-gem", ownPack: true, warm: true, line: "一滴水银从卡包角上挤出来，刚学会蹦，剩下的水银就化成巨浪追了上来。浪头压到头顶，却弯成一只大手，把它托起来，再像花一样张开，花瓣就是你的卡片。",
  build(S) {
    const hexv = (c) => c.clone(), g0 = S.pal[0], lum = (g0.r + g0.g + g0.b) / 3, tone = hexv(g0).lerp(new T.Color(lum, lum, lum), .78); { const k = .035 / Math.max(.004, (tone.r + tone.g + tone.b) / 3); tone.multiplyScalar(k); }
    const w0 = S.pal[1], wm = Math.max(w0.r, w0.g, w0.b), warm = new T.Color(1, .80, .56).lerp(new T.Color(w0.r / wm, w0.g / wm, w0.b / wm), .45);
    const look = { uEnv: { value: S.bake("mercury-set", 1024, 512, PAINT) }, uDay: { value: 0 }, uWarm: { value: warm }, uTone: { value: tone }, uPool: { value: new T.Vector4(0, 0, 5, 1) } };
    const M = metal(S, look), mu = M.u;

    // The set: a wall that rounds into a dark polished floor; both go as the day comes.
    const mir = S.mirrorAt(FL); const su = { ...look, ...mir, uG: mu.uG, uLo: mu.uLo, uHi: mu.uHi, uN: mu.uN, uDB: mu.uDB, uCam: { value: V() }, uM: { value: new T.Matrix4() }, uK: { value: 0 }, uAsp: { value: S.asp }, uSun: { value: V(-.62, .78, .10).normalize() }, uSh: { value: 1 }, uMain: { value: 1 }, uPk: { value: new T.Vector4(0, 0, 1, 0) } };
    const set = S.add(new T.PlaneGeometry(2, 2), S.shader({ depthTest: false, depthWrite: false, uniforms: su, vertexShader: "uniform mat4 uM;uniform vec3 uCam;varying vec3 vD;varying vec2 vS;void main(){vS=position.xy*.5+.5;vec4 w=uM*vec4(position.xy,1.,1.);vD=w.xyz/w.w-uCam;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader: `uniform vec3 uCam,uSun;uniform float uK,uAsp,uSh,uMain;uniform int uN;uniform vec4 uDB,uPk;uniform sampler2D uMir;uniform mat4 uMirM;varying vec3 vD;varying vec2 vS;${NOISE}${LOOK}${M.GRID}
      void main(){vec3 d=normalize(vD);float k=smoothstep(0.,1.,uK*2.35-length((vS-.5)*vec2(uAsp,1.))*1.3*min(1.,1.6/uAsp)),nt=1.-k;vec3 c=wall(d);float sh=0.;
       if(d.y<0.&&uCam.y>(${FL.toFixed(2)})){float t=((${FL.toFixed(2)})-uCam.y)/d.y;vec3 p=uCam+d*t;float li=1.;
        if(uN>0){vec2 b=box(p,uSun);if(b.x<b.y&&b.y>0.){float s=max(b.x,.05);for(int i=0;i<14;i++){if(s>b.y)break;float g=grid(p+uSun*s);li=min(li,.5+.5*g/(.03+s*.16));if(li<.02)break;s+=clamp(g,.10,1.2);}li=smoothstep(0.,1.,clamp(li,0.,1.));}}
        {vec3 q=p-uDB.xyz;float h=max(uDB.y-(${FL.toFixed(2)}),.01),s=h/uSun.y;vec2 o=(q+uSun*s).xz;float R=uDB.w*.62;float a=exp(-dot(o,o)/(R*R*1.1+h*h*.05));li*=1.-.8*a*step(.001,uDB.w)*R*R/(R*R+h*h*.10);}
        {vec2 q=vec2(dot(p.xz,uPk.xy),dot(p.xz,vec2(-uPk.y,uPk.x)));vec2 e=vec2(max(abs(q.x)-1.6,0.),max(abs(q.y-.0)-.2,0.));li*=1.-.75*uPk.w*exp(-dot(e,e)*3.);}
        sh=(1.-li)*uSh;float gr=vn(p.xz*vec2(1.3,3.1))*.6+vn(p.xz*vec2(7.,5.))*.4;vec4 m=uMirM*vec4(p,1.);float f=.30+.70*pow(1.-abs(d.y),3.);vec2 uv=m.xy/m.w;vec3 r=textureLod(uMir,uv,.4+gr*.9).rgb;
        vec3 z=uTone*.35+vec3(.62,.66,.72)*.20*pool(p)*li*(.86+.28*gr);z+=min(r,vec3(5.))*f*.62;c=mix(z,c,smoothstep(14.,70.,t));}
       float al=nt+(1.-nt)*sh*.22;if(al<.002)discard;gl_FragColor=vec4((c*nt+vec3(.05,.05,.04)*(1.-nt)*sh*.22)/al,al);}` }), -900);
    set.onBeforeRender = (r, s, cam) => { su.uCam.value.setFromMatrixPosition(cam.matrixWorld); rays(su.uM.value, cam); set.material.uniformsNeedUpdate = true; };

    // The pack: metal wets it from the torn corner, then it can no longer stand.
    const pack = S.pack = S.makePack({ uniforms: look, deform: "vec3 deform(vec3 p,vec2 q){float h=(p.y+2.5)/5.;float m=clamp(uK2*(1.+h*(.55*p.x*p.x/3.1+.9*(vn(vec2(p.x*1.1+3.,1.))-.5))),0.,1.);p.y=-2.5+5.*h*(1.-m*.97);p.x*=1.+m*.35*(1.-h)-.25*m*h;p.z+=(p.z>0.?1.:-1.)*m*.55*sqrt(max(0.,h*(1.-h)));p.z+=.25*sin(p.y*2.+uTime*5.)*m*(1.-m)*h;return p;}",
      skin: `${LOOK}void skin(inout vec4 c,vec2 q,vec3 n){if(uK<=0.)return;float f=uK*8.3-length((q-vec2(.985,.97))*vec2(3.5,5.))+(vn(vec2(q.x*6.+.4,q.y*.7+2.))-.5)*1.7*smoothstep(0.,.25,uK)+(vn(q*vec2(15.,9.))-.5)*.22-.1;if(f<-.25)return;c.a=max(c.a,smoothstep(.25,.7,f));mat3 iv=mat3(viewMatrix);vec3 P=(vP-viewMatrix[3].xyz)*iv,N=n*iv,W=normalize(cameraPosition-P);float h=1.-pow(1.-clamp(f/.28,0.,1.),2.);vec3 dx=dFdx(P),dy=dFdy(P),a=cross(dy,N),b=cross(N,dx);float e=dot(dx,a);h+=.55*vn(q*vec2(7.,4.)+vec2(0.,uTime*1.6))+.25*vn(q*vec2(15.,7.)+vec2(3.,uTime*2.3));vec3 m=normalize(abs(e)*N-sign(e)*(dFdx(h)*a+dFdy(h)*b)*.10);if(dot(m,W)<0.)m=normalize(m-W*dot(m,W)*1.02);vec3 r=reflect(-W,m);float l=clamp(log2(max(length(fwidth(r)),1e-4)*170.),0.,5.);c.rgb*=1.-.5*smoothstep(-.25,.02,f);c.rgb=mix(c.rgb,around(P,r,l)*F(max(0.,dot(m,W))),smoothstep(0.,.03,f));}` });

    // The cards: their own faces, with a coat of metal that draws back.
    for (const c of S.cards) { const u = { ...c.u, ...look, uMet: { value: 0 }, uPB: { value: 0 }, uPC: { value: 0 }, uLum: { value: 0 }, uEdge: { value: 0 } }; c.material = S.own(S.shader({ vertexShader: CARD_V, fragmentShader: S.round(CARD_F), uniforms: u })); c.u = u; }

    // Loose beads: balls too small to need the body's care.
    const NB = 64, bg = new T.InstancedBufferGeometry(); bg.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); bg.setIndex([0, 1, 2, 2, 1, 3]); const ba = new T.InstancedBufferAttribute(new Float32Array(NB * 4), 4); ba.setUsage(T.DynamicDrawUsage); bg.setAttribute("ball", ba); bg.instanceCount = 0;
    const beads = S.add(bg, S.shader({ uniforms: look, vertexShader: "attribute vec4 ball;varying vec2 q;varying vec3 vP;varying float vR;void main(){q=position.xy;vec4 m=viewMatrix*vec4(ball.xyz,1.);m.xy+=q*ball.w*1.02;vP=ball.xyz;vR=ball.w;gl_Position=projectionMatrix*m;}", fragmentShader: `varying vec2 q;varying vec3 vP;varying float vR;${LOOK}void main(){float r=length(q)*1.02,w=fwidth(r),a=1.-smoothstep(1.-w,1.+w*.3,r);if(a<.02)discard;float z=sqrt(max(0.,1.-r*r));mat3 iv=mat3(viewMatrix);vec3 n=vec3(q*1.02,z)*iv,p=vP+n*vR,v=normalize(cameraPosition-p),k=reflect(-v,n);float l=clamp(log2(max(length(fwidth(k)),1e-4)*170.),0.,5.);gl_FragColor=vec4(around(p,k,l)*F(max(0.,dot(n,v))),a);}` }), 14);
    let nb = 0; const bead = (x, y, z, r) => { if (nb < NB && r > .004) ba.setXYZW(nb++, x, y, z, r); };
    const seeds = Array.from({ length: 80 }, () => [S.rng(), S.rng(), S.rng(), S.rng()]);

    // ——— The body's bones ———
    const X = V(), Y = V(), Z = V(), hand = { o: V(), X, Y, Z, H: 1 }; const at = (x, y, z) => V().copy(hand.o).addScaledVector(X, x).addScaledVector(Y, y).addScaledVector(Z, z);
    const frame = (t) => { const c = (k) => BODY(t, k), b = c("bx"); hand.o.set(b + c("wx"), FL + c("wy"), 0); Y.set(c("yx"), c("yy"), c("yz")).normalize(); Z.set(c("zx"), c("zy"), c("zz")); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z); hand.H = c("H"); };
    const rig = (t) => {
      const c = (k, d = 0) => BODY(t - d, k); if (t < TM.melt || t > 10.24) return; frame(t); const H = hand.H, kk = c("kk"), bx = c("bx"), mw = c("mw"), mr = c("mr"), bk = c("bk"), bud = c("bud");
      hand.o.y -= ring(t, TM.palm, .16, 5, 13);
      const pz = .1 + OUT.z * E.io(seg(t, 9.98, 10.22)); M.cap(V(bx - mw, FL - mr * .35, pz), mr * .85, V(bx + mw * .7, FL - mr * .35, pz), mr, .7); // the pool it stands in
      const o = hand.o, bz = OUT.z * E.io(seg(t, 9.98, 10.22)), a = V(bx, FL, bz), m = V(bx + c("cx"), FL + c("cy"), bz); o.z += bz; const rb = c("rb"), rw = c("rw"), P = (k) => V(0, 0, 0).addScaledVector(a, (1 - k) ** 2).addScaledVector(m, 2 * k * (1 - k)).addScaledVector(o, k * k); // the arm
      const e = .30 * H * Math.min(1, rw * 1.6) * (1 - bud); let p0 = P(0), r0 = rb; for (let i = 1; i <= 3; i++) { const k = i / 3, p = P(k), r = lerp(rb, rw, E.sin(k) * .5 + k * .5) * (i < 3 ? 1 : .9); if (i < 3) M.cap(p0, r0, p, r, .4); else for (const s of [-1, 1]) M.cap(p0, r0 * .9, p.clone().addScaledVector(X, s * e), r * .86, .3); p0 = p; r0 = r; }
      if (bk > .02) for (let i = 0; i < 3; i++) { const z = (i - 1) * 1.7 * bk, w = Math.sin(t * 3.1 + i * 2.1) * .2, lo = V(bx - (4.4 - .7 * Math.abs(i - 1)) * bk + w, FL - .12, z * 1.2), md = P(.45).add(V(-1.35 * bk, -.45 * bk, z)), hi = P(.95).addScaledVector(X, (i - 1) * 1.3 * bk).add(V(-.3 * bk, -.1, 0)); M.cap(lo, .34 * bk + .05, md, .98 * bk + .04, 1.3); if (i !== 1) M.cap(md, .98 * bk + .04, hi, .86 * bk + .04, 1.3); } // the wave's long back
      const sp = c("sp") * .62 * H, rs = c("rs") * H, cup = Math.max(.02, c("cup")), ab = c("ab"), tp = c("tp"), op = E.io(seg(t, TM.open - .05, TM.open + .75)), mel = 1 - E.sin(seg(t, TM.open + .12, TM.open + .52)); if (H < .05 || (bud >= 1 && mel <= 0)) return;
      const q = V(), d = V(), n = V(), up = V(), wv = Math.max(0, rs / H - 1.1); if (bud > 0) bloom(t);
      // five fingers: a hand's while it is a hand, set in a ring when it closes to a bud
      const chain = (f, pts, rr, ks) => {
        if (bud > 0) for (let i = 0; i < 5; i++) { const h = [0, .85, 1.8, 2.65, 3.25][i], r = [.10, .64, .80, .58, .15][i] + op * [.1, .5, 1.5, 2.5, 3.2][i] * (.05 + .95 * mel), y = h * (1 - .55 * op) * (.35 + .65 * mel), ph = (f === 4 ? Math.PI : (f - 1.5) * 1.2566) - 2.2 + h * .34 * (1 - op), g = heart.clone().addScaledVector(ax, y - .15).addScaledVector(e1, Math.sin(ph) * r).addScaledVector(e2, Math.cos(ph) * r); pts[i].lerp(g, bud); rr[i] = lerp(rr[i], [.36, .68, .78, .62, .30][i] * mel ** [.8, .9, 1, 1.2, 1.4][i], bud); }
        for (let i = 0; i < 4; i++) M.cap(pts[i], rr[i], pts[i + 1], rr[i + 1], lerp(ks[i], .22, bud)); };
      for (let f = 0; f < 4; f++) {
        const L = LEN[f], lag = .03 + .018 * Math.abs(f - 1.3), psi = (f - 1.5) * cup, Rc = sp / cup, w = L[4]; const base = at((f - 1.5) * .26 * H * (1 + wv * 1.5), .05 * H, 0), kn = at(Math.sin(psi) * Rc, L[0] * H, (1 - Math.cos(psi)) * Rc), pts = [base, kn];
        n.copy(X).multiplyScalar(-Math.sin(psi)).addScaledVector(Z, Math.cos(psi)); up.copy(Y).addScaledVector(X, Math.sin((f - 1.5) * ab)).normalize(); let an = 0; q.copy(kn); const j = Math.sin(t * 2.3 + f * 1.9) * .03 + wv * .22 * Math.sin(f * 2.4 + t * 2.2);
        for (let i = 0; i < 3; i++) { an += c("c" + (i + 1), lag * (i + 1) * (1 + wv)) * (1 + (f === 3 ? .16 : f === 0 ? -.08 : 0)) + j; d.copy(up).multiplyScalar(Math.cos(an)).addScaledVector(n, Math.sin(an)); q.addScaledVector(d, L[i + 1] * H * (1 + tp * .12 * i)); pts.push(q.clone()); }
        chain(f, pts, [.44 * rs, .385 * rs * w, K1[1] * rs * w * (1 - tp * .22), K1[2] * rs * w * (1 - tp * .55), K1[3] * rs * w * (1 - tp * 1.05)], [kk + .16, kk, kk, kk]);
      }
      const th = c("th"), s = Math.min(1.25, rs / H); const a0 = at(-.42 * H, .35 * H, .12 * H), a1 = at(lerp(-1.18, -.72, th) * H, lerp(1.22, 1.15, th) * H, lerp(.38, .85, th) * H), a2 = at(lerp(-1.78, -.55, th) * H, lerp(1.92, 1.95, th) * H, lerp(.60, 1.28, th) * H), a3 = at(lerp(-2.02, -.25, th) * H, lerp(2.55, 2.55, th) * H, lerp(.72, 1.35, th) * H);
      chain(4, [a0, a0.clone().lerp(a1, .6), a1, a2, a3], [.50 * s * H, .43 * s * H, .37 * s * H, .325 * s * H, .245 * s * H * (1 - tp * .5)], [kk + .22, kk + .1, kk + .02, kk]);
      if (bud < 1) M.cap(at(.55 * H, .4 * H, .1 * H), .40 * s * H * (1 - bud), at(.80 * H, 1.45 * H, .12 * H), .36 * s * H * (1 - bud), kk + .2);
    };

    // ——— The drop ———
    const mood = curve([[2.45, 0], [2.6, -.14], [2.74, .34], [2.95, .2], [3.0, .0], [3.24, 0], [3.4, -.1], [3.6, .05], [3.8, .0], [3.9, -.28], [4.0, .1], [5.45, 0], [5.62, -.2], [6.0, -.36], [6.3, -.30], [6.55, .12], [6.8, .1], [6.95, -.16], [7.1, .1], [7.2, -.3], [7.32, .1], [7.6, 0]]), hx = curve([[2.6, 0], [2.72, -.5], [2.82, -.5], [2.92, .45], [3.05, .3], [3.3, .15], [3.62, .1], [3.78, -.6], [3.9, -.7], [4.0, .5], [5.4, .5], [5.6, -.35], [6.0, -.25], [6.5, -.35], [6.9, -.4], [7.05, .3], [7.18, -.4], [7.35, -.1]]), hz = curve([[2.6, 0], [2.75, .3], [3.24, .2], [3.42, .75], [3.58, .7], [3.7, 0], [7.4, 0]]), hy = curve([[3.24, 0], [3.42, -.35], [3.58, -.3], [3.7, .1], [7.4, 0]]);
    const mood2 = curve([[10.1, 0], [10.3, .2], [10.42, .16], [10.52, -.26], [10.6, -.22], [10.66, .05], [10.8, 0]]), hx2 = curve([[10.15, 0], [10.28, -.8], [10.45, -.7], [10.55, 0]]);
    const corner = V(), up = V(0, 1, 0);
    const drop = (t) => {
      const D = mu.uD0.value, A = mu.uD1.value, Hd = mu.uD2.value; D.w = 0; Hd.w = 0; mu.uKd.value = .03; mu.uDf.value = FL; if (t < TM.bead) return; let r = R, s = 1, axx = up, ax2, p;
      if (t < TM.hit) { // squeezed out, let go
        const g = E.io(seg(t, TM.bead, TM.snap)), hang = V(corner.x + .16 + .22 * g, corner.y - .05 - .62 * g * g, corner.z + .16 + .14 * g); r = R * (.18 + .82 * E.out(seg(t, TM.bead, TM.snap - .05)) ** .8); p = hang; mu.uEk.value = .16;
        const f = t - TM.snap; if (f > 0) { const y0 = hang.y, y1 = FL + R, T0 = TM.hit - TM.snap; const k = f / T0; p = V(lerp(hang.x, 2.2, k), lerp(y0, y1, k * k * .92 + k * .08), lerp(hang.z, .3, k)); s = 1 + .16 * bump(k, .1, .6, .8, 1) + ring(t, TM.snap, .16, 7, 26); }
        const th = lerp(.17, .035, E.in2(seg(t, TM.bead + .15, TM.snap))); const c0 = corner.clone(); const back = E.out(seg(f, 0, .16)); if (f < 0) { const mid = c0.clone().lerp(p, .55); M.extra(c0, lerp(.05, .17, seg(t, TM.bead, TM.bead + .2)), mid, th); M.extra(mid, th, p, th * 1.3); s = 1 + .14 * g; } else { const n = c0.clone().lerp(hang, .5 * (1 - back)); M.extra(c0, .17, n, lerp(.03, .12, back)); if (back < 1) M.extra(p, .1, p.clone().add(c0.clone().sub(p).setLength(lerp(.62, .3, back))), .03); }
      } else if (t < TM.leap) {
        const h = spot(t), v = h.v.length(); let q = 0; q += ring(t, TM.hit, -.62, 6.5, 21); for (const k of HOPS) { q += ring(t, k[1], -.62 * Math.min(1, k[4] * 1.3 + .1), 7, 24); q -= .26 * bump(t, k[0] - .15, k[0] - .04, k[0] - .02, k[0] + .05) * (k[0] > 2.6 ? 1 : 0); }
        s = Math.max(.6, 1 + q + mood(t)); if (h.k >= 0) { const w = bump(h.k, 0, .2, .8, 1); s += .035 * v * w * .55; axx = up.clone().lerp(h.v.clone().multiplyScalar(Math.sign(h.v.y || 1) / Math.max(v, .1)), w * .8).normalize(); }
        const shake = bump(t, 5.55, 5.7, 6.15, 6.4) * .022; p = V(h.x + Math.sin(t * 47) * shake, FL + r * s * .97 + h.y, h.z);
        Hd.set(p.x + hx(t) * r * .55 * 1, p.y + r * s * .42 + hy(t) * r * .5, p.z + hz(t) * r * .55, r * .66 * bump(t, 2.45, 2.7, 7.2, 7.4));
        // splash: a few beads thrown flat, called back by the skin
        for (let i = 0; i < 5; i++) { const a = i * 1.257 + .4, k = seg(t, TM.hit + .02, TM.hit + .5 + i * .03); if (k <= 0 || k >= 1) continue; const d = Math.sin(Math.PI * Math.pow(k, .62)) * (.95 + .25 * Math.sin(i * 5)), z = .11 + .035 * Math.sin(i * 7); M.extra(V(lerp(2.2, p.x, k) + Math.cos(a) * d, FL + z, lerp(.3, p.z, k) + Math.sin(a) * d * .8), z, V(lerp(2.2, p.x, k) + Math.cos(a) * d * .9, FL + z, lerp(.3, p.z, k) + Math.sin(a) * d * .72), z * .8); } mu.uEk.value = .12;
      } else {
        frame(Math.max(t, TM.palm)); if (t >= TM.palm) hand.o.y -= ring(t, TM.palm, .16, 5, 13); const c = BODY(t, "cup"), seat = at(0, lerp(1.75, 2.0, seg(t, 7.8, 8.6)) * hand.H, lerp(.60, .95, seg(t, 7.8, 8.6)) * hand.H + 0 * c); const k = seg(t, TM.leap, TM.palm);
        if (k < 1) { const h = spot(TM.leap), a = V(h.x, FL + R, h.z); p = a.clone().lerp(seat, k); p.y += 4 * 1.7 * k * (1 - k); mu.uDf.value = -9; const v = V((seat.x - a.x), (seat.y - a.y) + 6.8 * (1 - 2 * k), 0); axx = up.clone().lerp(v.normalize().multiplyScalar(Math.sign(v.y || 1)), bump(k, 0, .2, .8, 1) * .8).normalize(); s = 1 + .22 * bump(k, .0, .2, .75, 1); }
        else { bloom(t); const bd = BODY(t, "bud"); p = seat.lerp(heart.clone().addScaledVector(ax, lerp(1.35, .55, seg(t, TM.open, TM.open + .7))), bd); ax2 = Z.clone().lerp(ax, bd).normalize(); s = 1 + ring(t, TM.palm, -.45, 6, 21); p.addScaledVector(ax2, (s - 1) * r); axx = ax2; mu.uKd.value = .16 + .3 * bump(t, 7.9, 8.5, 8.7, 9.0) - .08 * seg(t, 8.7, 9.0);
          const J = TM.land - .06, D0 = J + .44; mu.uDf.value = t < D0 - .12 ? -9 : FL; s -= .26 * bump(t, J - .14, J - .03, J - .02, J + .05);
          if (t > J) { const k = seg(t, J, D0), q = seg(t, 10.62, 11.02), from = p; axx = up; p = from.clone().lerp(OUT, k); p.y += 4 * .75 * k * (1 - k); s = 1 + .2 * bump(k, 0, .2, .8, 1) + ring(t, D0, -.5, 7, 23) + mood2(t) + .22 * bump(q, 0, .2, .9, 1); if (k >= 1) { p = V(OUT.x + .7 * q, FL + R * s + 5.2 * q - 10.8 * q * q, OUT.z + 4.6 * q); Hd.set(p.x + hx2(t) * r * .5, p.y + r * s * .42, p.z - .1 * bump(t, 10.2, 10.3, 10.5, 10.6), r * .66 * bump(t, D0, D0 + .15, 10.55, 10.62)); } if (q > 0) mu.uDf.value = -9; mu.uKd.value = .1; if (q >= 1) r = 0; } }
      }
      D.set(p.x, p.y, p.z, r); A.set(axx.x, axx.y, axx.z, s);
    };

    // ——— The flower ———
    const n = S.n, outer = n <= 6 ? n : Math.ceil(n * .56), big = Math.max(S.rowS, Math.min(1.95, S.asp * 1.55)), heart = V(), ax = V(), e1 = V(), e2 = V(), mat = new T.Matrix4();
    const FLAT = (t) => E.sin(seg(t, TM.open + .42, TM.land - .02)); // before they fly, the petals turn to face us, one above another
    const bloom = (t) => { t = Math.min(t, TM.land); const tilt = lerp(0, 1.02, E.sin(seg(t, TM.open, TM.open + .8))) + (Math.PI / 2 - 1.02) * FLAT(t); heart.set(HX, FL + lerp(1.05, 3.1, E.sin(seg(t, TM.open - .1, TM.open + .75))), .75 * FLAT(t)); ax.set(0, Math.cos(tilt), Math.sin(tilt)); e1.set(1, 0, 0); e2.crossVectors(ax, e1); };
    const order = []; const petal = (i, t) => { const fk = FLAT(t); i = order[i] ?? i;
      const inn = i >= outer, m = inn ? n - outer : outer, j = inn ? i - outer : i, o = E.io(seg(t, TM.open + (inn ? .06 : 0), TM.open + .85)), ph = Math.PI / 2 + (j + (inn ? .5 : 0)) / m * Math.PI * 2 - .5 * (1 - o);
      bloom(t); const rad = V().addScaledVector(e1, Math.cos(ph)).addScaledVector(e2, Math.sin(ph)), th = lerp(lerp(-.06, inn ? .85 : 1.32, o), Math.PI / 2, fk);
      const y = ax.clone().multiplyScalar(Math.cos(th)).addScaledVector(rad, Math.sin(th)), z = rad.clone().multiplyScalar(-Math.cos(th)).addScaledVector(ax, Math.sin(th)), x = V().crossVectors(y, z); const sc = big * lerp(.82, .94, o), q = new T.Quaternion().setFromRotationMatrix(mat.makeBasis(x, y, z)); q.multiply(Q(0, lerp(.35, .2, o) * (n > 1 ? 1 : 0) * (1 - fk), 0));
      const p = heart.clone().addScaledVector(rad, lerp(inn ? .4 : .62, .25, o) * Math.min(1, n / 3) * big / 2.35).addScaledVector(y, .7 * sc).addScaledVector(ax, inn ? .12 * o * (1 - fk) : 0); return { p, q, s: sc, o };
    };

    { const q = Array.from({ length: n }, (_, i) => ({ i, p: petal(i, TM.land).p })); q.sort((a, b) => b.p.y - a.p.y); for (let r = 0; r < S.rows; r++) order.push(...q.slice(r * S.cols, (r + 1) * S.cols).sort((a, b) => a.p.x - b.p.x).map((x) => x.i)); } // no two cross on the way to the row, and each keeps its own height above the table
    const rank = []; { const q = order.map((j, i) => ({ i, k: (j >= outer ? 100 : 0) - i })).sort((a, b) => a.k - b.k); q.forEach((x, r) => { rank[x.i] = r; }); }
    const at0 = V();
    const run = (t) => {
      nb = 0; M.begin(); mu.uW.value.set(BODY(t, "wob"), 0, 0, 0); mu.uR.value.set(0, 0, 0, 0); mu.uGl.value.set(0, 0, 0, 0); mu.uGp.value.set(0, 0, 0, 0);
      const ez = (x) => (x + E.sin(x)) / 2, night = ez(seg(t, .02, .95)), dawn = ez(seg(t, 9.12, 10.7)), day = 1 - night + dawn; S.day(day, S.pal[0].clone().multiplyScalar(.3), S.pal[0].clone().multiplyScalar(.12), warm); su.uK.value = day; look.uDay.value = dawn; su.uAsp.value = S.asp; set.visible = night > 0 && t < TM.end - .02; su.uSh.value = night * (1 - E.sin(seg(t, 10.64, 10.86))); S.mirror.on = night > 0 && dawn < 1;
      // the pack stands down on the floor, swells, leaks
      const a = S.lift(t), dn = E.io(seg(t, .3, .86)); a.p.lerp(at0.set(0, FL + 2.5, 0), dn); a.q.slerp(Q(0, .2, 0), dn); a.s = lerp(a.s, 1, dn); put(pack, a); pack.updateMatrixWorld(true); const sq = bump(t, .72, .95, 1.35, 1.6); pack.u.uPuff.value = .34 + .20 * sq + .03 * Math.sin(t * 14) * sq; pack.u.uDim.value = 1 - .22 * night; pack.u.uK.value = seg(t, TM.film, 3.5) ** 1.2; pack.u.uK2.value = E.in2(seg(t, TM.melt, 3.95)); pack.visible = t < 3.95; su.uPk.value.set(Math.cos(.2), -Math.sin(.2), 1, night * dn * (1 - pack.u.uK2.value));
      corner.set(1.68, 2.36, .05).applyMatrix4(pack.matrixWorld);
      rig(t); drop(t);
      if (t > TM.palm) { const d = mu.uD0.value, k = t - TM.palm; mu.uGp.value.set(d.x, d.y, d.z, 1.9 * bump(t, 7.75, 8.3, 9.0, 9.5)); mu.uR.value.set(d.x, d.y, d.z, .035 * Math.exp(-k * 3) * (1 - seg(k, .6, .9))); mu.uW.value.y = k * 4.2; for (const x of [8.25]) { const j = t - x; if (j > 0) mu.uGl.value.set(1.1 * bump(j, 0, .15, .5, .9), j * 3.6, 0, 0); } }
      // beads thrown by the crest, falling back into it
      for (let i = 0; i < 34; i++) { const s = seeds[i], t0 = 4.45 + s[0] * 1.35, k = t - t0; if (k <= 0 || k > .9) continue; const f = i % 4; BEAD(t0, f, s, k); }
      M.end(t); ba.needsUpdate = true; bg.instanceCount = nb; beads.visible = nb > 0;
      // the camera: one take
      const c = (k) => CAM(t, k), C = S.cam, tg = V(c("tx"), c("ty"), c("tz")), po = V(c("px"), c("py"), c("pz")), dist = po.distanceTo(tg), need = c("w") / (Math.tan(17.5 * Math.PI / 180) * S.asp), nar = Math.min(1, Math.max(0, (1.3 - S.asp) * 2)) * bump(t, 9.65, 10.15, 10.25, 10.95), f = Math.max(1, need / dist) * (1 + .2 * nar); tg.x += 1.3 * nar; po.x += 1.3 * nar; po.sub(tg).multiplyScalar(f).add(tg); po.y = Math.max(po.y, FL + .45); C.position.copy(po); C.lookAt(tg);
      look.uPool.value.set(lerp(1.2, tg.x, seg(t, 3.4, 4.6)), .6, lerp(4.2, 7.5, seg(t, 3.6, 5)), 1); 
      S.post.bloom = .28; S.post.vig = .30 * night * (1 - dawn);
      // petals, then cards
      const L0 = TM.land; for (let i = 0; i < n; i++) { const c0 = S.cards[i], u = c0.u; u.uMet.value = 0; u.uPB.value = u.uPC.value = u.uLum.value = 0; if (t < TM.open - .1) continue; const p = petal(i, t); S.card(i, p, { lit: 1, gloss: .8 }); }
      S.land(t, (i) => petal(i, t), { a: L0, d: .85, gap: .06, arc: 0 });
      const fly = FLAT(t) * (1 - E.sin(seg(t, L0 + .75, L0 + 1.38))) , high = 1.1 * bump(t, L0, L0 + .4, L0 + .6, L0 + 1.3);
      for (let i = 0; i < n && t >= TM.open - .1; i++) { const u = S.cards[i].u, k = E.io(seg(t, L0 + i * Math.min(.06, .5 / n), L0 + i * Math.min(.06, .5 / n) + .85)), o = petal(i, t).o; u.uBend.value = 0; u.uEdge.value = 1 - k; if (t >= L0) { const c1 = S.cards[i], g = rank[i] * Math.min(.1, .9 / n) * fly; c1.position.z = heart.z * (1 - E.io(seg(t, L0, L0 + 1.35))) + g + high; if (k > 0) S.cardShadow(c1, E.io(k) * S.dayK, c1.position.z); } else S.cards[i].position.z += rank[i] * Math.min(.1, .9 / n) * fly; u.uMet.value = 1 - E.sin(seg(t, TM.open + .42, L0 + .20)); u.uPB.value = lerp(n < 3 ? 4.6 : 2.5, .35 - .25 * FLAT(t), o) * (1 - k); u.uPC.value = lerp(.55, -.22 * (1 - FLAT(t)), o) * (1 - k); u.uLum.value = 1.5 * bump(t, TM.open, TM.open + .25, TM.open + .4, TM.land); }
    };
    const BEAD = (t0, f, s, k) => { const c = BODY(t0, "bx"); frame(t0); const H = hand.H, q = at((f - 1.5) * .8 * H, 3.6 * H, 1.4 * H); bead(q.x + (2.5 + 2 * s[1]) * k, Math.max(FL + .04, q.y + (1.5 + 2 * s[2]) * k - 16 * k * k), q.z + (s[3] - .5) * 3 * k, (.03 + .07 * s[1] * s[2]) * (1 - seg(k, .75, .9))); void c; };
    let hot = false; S.pre = () => { M.bake(); if (hot) return; hot = true; const v = [M.m, beads, ...S.cards].map((o) => [o, o.visible]), k = bg.instanceCount; v.forEach(([o]) => { o.visible = true; }); bg.instanceCount = 1; S.r.setRenderTarget(S.rt); S.r.render(S.scene, S.cam); v.forEach(([o, z]) => { o.visible = z; }); bg.instanceCount = k; }; 
    return run;
  },
};
