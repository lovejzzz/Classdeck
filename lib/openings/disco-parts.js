// The dance hall's light: a mirror ball of flat facets, and everything its reflections touch. One rule (BALL) says where facet f sends lamp i;
// the walls, floor, dancers, cards, beams, dust and the ball itself all ask it, so every spot has a facet and every beam ends in its spot.
import { T, V, NOISE, PW, PH } from "./engine.js";
export const Y = -3.55, R0 = .98, BP = V(0, 2.50, 3), ROWS = 40, X0 = 16, Z0 = -9, TOP = 9.5;
const F = (x) => { const s = String(x), k = /[.e]/.test(s) ? s : s + "."; return x < 0 ? `(${k})` : k; };
const across = (r) => Math.max(5, Math.floor(Math.cos((r + .5) / ROWS * Math.PI - Math.PI / 2) * ROWS * 2 + .5));

/** The facets, once: a small tilt each (glued by hand), how clean each is, and when it lands on the ball. */
export function facets(S, T0) {
  const W = ROWS * 2, d = new Float32Array(W * ROWS * 4), L = [];
  for (let r = 0; r < ROWS; r++) { const la = (r + .5) / ROWS * Math.PI - Math.PI / 2, m = across(r); for (let k = 0; k < m; k++) {
    const j = () => (S.rng() + S.rng() - 1) * .030, up = 1 - (r + .5) / ROWS, c = S.rng(), x = (k + .5) / m, go = T0 + .10 + up * .36 + Math.abs(x - .5) * .10 + S.rng() * .12, f = [j(), j(), c, go + .60];
    d.set(f, (r * W + k) * 4); L.push({ la, lo: x * Math.PI * 2, hx: Math.PI * Math.cos(la) / m, hy: Math.PI / ROWS / 2, u: x, v: (r + .5) / ROWS, f, go });
  } }
  const t = S.own(new T.DataTexture(d, W, ROWS, T.RGBAFormat, T.FloatType)); t.needsUpdate = true; return { L, t };
}
/** GLSL: vec3 ballLight(vec3 w, vec3 n) — the spots on a surface; ballSpots(w) — the same without the slope; ballShade(w) — what stands in the way. */
export const BALL = /* glsl */`
uniform highp sampler2D bFac; uniform float bSp,bT,bPx; uniform vec3 bC,bLp[3],bLc[3]; uniform sampler2DShadow bSh; uniform mat4 bShP;
void facet(vec4 f,float la,float lo,out vec3 n0,out vec3 rt,out vec3 up,out vec3 n){n0=vec3(sin(lo)*cos(la),sin(la),cos(lo)*cos(la));rt=vec3(cos(lo),0.,-sin(lo));up=cross(n0,rt);n=normalize(n0+rt*f.x+up*f.y);}
float spot1(vec3 q,vec3 s,out vec3 rd){
  vec3 n=normalize(s+normalize(q));n=normalize(s+normalize(q-n*${F(R0)}));n=normalize(s+normalize(q-n*${F(R0)}));
  float r=clamp(floor((asin(clamp(n.y,-1.,1.))/3.14159265+.5)*${F(ROWS)}),0.,${F(ROWS - 1)}),la=(r+.5)/${F(ROWS)}*3.14159265-1.57079633,m=max(5.,floor(cos(la)*${F(ROWS * 2)}+.5));
  float k=min(m-1.,floor(fract((atan(n.x,n.z)-bSp)/6.2831853)*m));vec4 f=texelFetch(bFac,ivec2(int(k),int(r)),0);vec3 n0,rt,up,nf;facet(f,la,(k+.5)/m*6.2831853+bSp,n0,rt,up,nf);
  float c=dot(nf,s);rd=2.*c*nf-s;if(c<.05)return 0.;vec3 o=q-n0*${F(R0)};float L=dot(o,rd);if(L<=0.)return 0.;o-=rd*L;
  rt-=rd*dot(rt,rd);up-=rd*dot(up,rd);float a=length(rt)+1e-4,b=length(up)+1e-4;vec2 h=vec2(3.14159265*cos(la)/m*a,${F(Math.PI / ROWS / 2)}*b)*${F(R0 * .93)};
  float w=.0088*L,sd=length(max(abs(vec2(dot(o,rt)/a,dot(o,up)/b))-h,0.)),e=max(min(w,.030),bPx*distance(bC+q,cameraPosition));
  return smoothstep(w+e,w-e*.8,sd)*(.10+1.15*f.z*f.z)*sqrt(c)*${F(.075)}/(.045+w)*smoothstep(0.,.10,bT-f.w)*step(f.w,bT);}
vec3 ballSpots(vec3 w){vec3 q=w-bC,rd,o=vec3(0.);for(int i=0;i<3;i++)o+=bLc[i]*spot1(q,normalize(bLp[i]-bC),rd);return o;}
vec3 ballLight(vec3 w,vec3 n){vec3 q=w-bC,rd,o=vec3(0.);for(int i=0;i<3;i++){float k=spot1(q,normalize(bLp[i]-bC),rd);o+=bLc[i]*k*max(0.,-dot(rd,n));}return o;}
float ballShade(vec3 w,float r){vec4 c=bShP*vec4(w,1.);vec3 p=c.xyz/c.w;if(c.w<=.05||max(abs(p.x-.5),abs(p.y-.5))>.499)return 1.;p.z-=.0012;float s=texture(bSh,p)*.2;for(int i=0;i<4;i++){float a=float(i)*1.5708+.5;s+=texture(bSh,vec3(p.xy+vec2(cos(a),sin(a))*r,p.z))*.2;}return s;}
float ballShade1(vec3 w){vec4 c=bShP*vec4(w,1.);vec3 p=c.xyz/c.w;if(c.w<=.05||max(abs(p.x-.5),abs(p.y-.5))>.499)return 1.;p.z-=.0012;return texture(bSh,p);}
float roomHit(vec3 o,vec3 r,out vec3 n){vec3 t=(mix(vec3(${F(-X0)},${F(Y)},${F(Z0)}),vec3(${F(X0)},${F(TOP)},14.),step(0.,r))-o)/(r+vec3(1e-5));if(t.x<t.y&&t.x<t.z){n=vec3(-sign(r.x),0.,0.);return t.x;}if(t.y<t.z){n=vec3(0.,-sign(r.y),0.);return t.y;}n=vec3(0.,0.,-sign(r.z));return t.z;}
`;
// The page's light opens and closes as a circle (as the engine paints it); the hall is what is outside it.
export const IRIS = "uniform float uDayK,uAsp;float iris(vec4 c){float d=length(c.xy/c.w*.5*vec2(uAsp,1.));return 1.-smoothstep(0.,1.,uDayK*2.35-d*1.3*min(1.,1.6/uAsp));}\n";

/** Light these meshes from the ball: their one spot light becomes the ball, with each facet's reflection in it. They all share ONE program (the cloth
 *  patterns are picked by number), so a hall full of clothes costs one compile, not twenty-five. `gone` = [front, foot, height] eats a mesh from the top. */
export function lit(S, list, B, key) {
  const NO = { uGone: { value: V(9, 0, 1) } }, pats = [], pick = (a, b) => { const k = a + "\n@" + b; let i = pats.indexOf(k); if (i < 0) i = pats.push(k) - 1; return i; };
  for (const [m, gone] of list) {
    const q = m.material, w = q.customProgramCacheKey().split("|"), g = m.geometry; m.customDepthMaterial = undefined; q.uPat = { value: pick(w[4] || "", w[6] || "") }; q.side = T.DoubleSide; q.clearcoat = Math.max(q.clearcoat, .001); q.sheen = Math.max(q.sheen, .001); q.vertexColors = true;
    if (!g.attributes.color) g.setAttribute("color", new T.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3)); if (!g.attributes.cu) g.setAttribute("cu", new T.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    q.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uB: { value: new T.Color() } }, q.uniforms, B, key, gone || NO, { uPat: q.uPat }); const pt = (j) => pats.map((k, i) => { const c = k.split("\n@")[j]; return c ? `if(uPat==${i}){${c}}` : ""; }).join("\n");
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 cu;varying vec2 cq;varying vec3 vWb;").replace("#include <project_vertex>", "#include <project_vertex>\ncq=cu;vWb=(modelMatrix*vec4(transformed,1.)).xyz;");
      sh.fragmentShader = sh.fragmentShader.replace("#include <common>", `#include <common>\nvarying vec2 cq;varying vec3 vWb;uniform vec3 uKey,uB,uGone;uniform int uPat;${NOISE}${BALL}`)
        .replace("#include <color_fragment>", `#include <color_fragment>\nif(vWb.y<${F(Y - .06)})discard;float eat=0.;if(uGone.x<1.5){float h=(vWb.y-uGone.y)/uGone.z+(vn(vWb.xy*9.+vWb.z*5.)-.5)*.16+(h21(floor(vWb.xy*34.))-.5)*.10;if(h>uGone.x)discard;eat=smoothstep(uGone.x-.05,uGone.x,h);}\n${pt(0)}`)
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + pt(1)).replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance+=(diffuseColor.rgb+.10)*eat*.9;")
        .replace("#include <lights_fragment_begin>", T.ShaderChunk.lights_fragment_begin.replace("getSpotLightInfo( spotLight, geometryPosition, directLight );", "{vec3 q=bC-vWb;directLight.direction=normalize((viewMatrix*vec4(q,0.)).xyz);directLight.color=(ballSpots(vWb)*4.*smoothstep(1.4,2.4,length(q))+uKey/(1.+.02*dot(q,q)))*3.14159;directLight.visible=true;}"));
    };
    q.customProgramCacheKey = () => "ball" + pats.join("|");
  }
}
/** The cards' own shader, with the ball's light on it while uBall > 0. */
export function litCard(c, B, key) {
  const m = c.material; Object.assign(m.uniforms, B, key, { uBall: { value: 0 }, uBare: { value: 0 } });
  m.vertexShader = m.vertexShader.replace("varying vec2 vUv;", "varying vec2 vUv;varying vec3 vWb;").replace("vP=m.xyz;", "vP=m.xyz;vWb=(modelMatrix*vec4(p,1.)).xyz;");
  m.fragmentShader = m.fragmentShader.replace("void main(){", `varying vec3 vWb;uniform vec3 uKey;uniform float uBall,uBare;${BALL}void main(){`)
    .replace("uLit)*uAmb;", "uLit)*uAmb;if(uBall>.001){vec3 wn=normalize((vec4(n,0.)*viewMatrix).xyz),q=bC-vWb;vec3 li=(uKey/(1.+.02*dot(q,q))*max(0.,dot(normalize(q),wn))+ballLight(vWb,wn)*4.)*mix(ballShade(vWb+wn*.04,.0016),1.,uBare)+vec3(.045,.040,.045);c*=mix(vec3(1.),li,uBall);}");
}

/** The hall: velvet between fluted pilasters, on three sides; and a dance floor of dark glass. */
export function room(S, B, u, mir, NF) {
  const P = [], N = [], quad = (a, b, c, d, n) => { for (const q of [a, b, c, a, c, d]) { P.push(...q); N.push(...n); } }, z1 = 9;
  quad([-X0, Y, Z0], [X0, Y, Z0], [X0, TOP, Z0], [-X0, TOP, Z0], [0, 0, 1]); quad([-X0, Y, z1], [-X0, Y, Z0], [-X0, TOP, Z0], [-X0, TOP, z1], [1, 0, 0]); quad([X0, Y, Z0], [X0, Y, z1], [X0, TOP, z1], [X0, TOP, Z0], [-1, 0, 0]);
  const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(N), 3));
  const VS = "varying vec3 w,wn;varying vec4 cp;varying vec4 m0;uniform mat4 uMirM;void main(){vec4 m=modelMatrix*vec4(position,1.);w=m.xyz;wn=normal;m0=uMirM*m;cp=projectionMatrix*viewMatrix*m;gl_Position=cp;}";
  const hall = S.add(g, S.shader({ depthWrite: false, uniforms: { ...u, ...B, uMirM: mir.uMirM }, vertexShader: VS, fragmentShader: `uniform vec3 uVel,uKey;uniform float uTime;varying vec3 w,wn;varying vec4 cp;${NOISE}${BALL}${IRIS}
    void main(){float al=iris(cp);if(al<.004)discard;bool back=wn.z>.5;float s=back?w.x:(w.z-${F(Z0)})*sign(w.x);vec3 tx=back?vec3(1.,0.,0.):vec3(0.,0.,sign(w.x));float y=w.y-(${F(Y)});
      const float BAY=5.3333;float c=fract(s/BAY+.5)-.5,id=floor(s/BAY+.5);if(!back){c=fract((s+.35)/BAY)-.0;c=c>.5?c-1.:c;id=floor((s+.35)/BAY+.5)+20.;}c*=BAY;float ac=abs(c);
      vec3 alb,n=wn;float ao=1.,sp=0.,aa=fwidth(s);
      if(ac<.56){ // a fluted pilaster
        float f=ac<.44?c/.11:0.;float fl=ac<.42?fract(f)-.5:0.;float shaft=step(1.35,y)*step(y,10.4);n=normalize(wn+tx*(shaft*fl*1.3*smoothstep(.09,.03,aa)+smoothstep(.50,.56,ac)*sign(c)*1.2));ao=1.-shaft*.45*(1.-4.*fl*fl)*smoothstep(.12,.03,aa);
        alb=vec3(.40,.35,.29);float gd=max(smoothstep(.10,.06,abs(y-1.25)),max(smoothstep(.16,.12,abs(y-10.55)),smoothstep(.05,.03,abs(y-10.05))));alb=mix(alb,vec3(.62,.40,.14),gd);sp=.15+gd*.9;
      }else{ // velvet, hung in deep folds
        float q=s*4.1+1.1*sin(s*1.3+id*2.)+.35*sin(y*.35+s*2.)+.5*vn(vec2(s*2.,y*.22));float a=sin(q),dv=cos(q)*(4.1+1.4*cos(s*1.3+id*2.));float k=smoothstep(.45,.12,aa*4.);n=normalize(wn-tx*dv*.17*k);ao=mix(.6,.30+.70*(.5+.5*a),k);ao*=smoothstep(.56,.95,ac)*.75+.25;
        float sc=c/2.1;float hem=9.0-1.15*(1.-sc*sc)*1.0;if(y>hem){ // the swag above it
          float v=(y-hem);float w1=sin(v*7.+sc*sc*3.);n=normalize(wn+vec3(0.,w1*.55,0.));ao=.45+.4*(.5+.5*w1)-.25*smoothstep(.0,.5,.5-v)*0.;if(v<.16){alb=vec3(.62,.40,.14);}ao*=1.;}
        else ao*=mix(.35,1.,smoothstep(.0,.8,hem-y));
        float g=.75+.5*vn(vec2(s*9.,y*.8));alb=uVel*g;vec3 v=normalize(cameraPosition-w);alb+=uVel*1.4*pow(1.-max(0.,dot(n,v)),3.);if(y>hem&&y-hem<.16)alb=vec3(.62,.40,.14)*(.6+.6*step(.5,fract(s*7.)));
      }
      if(y<1.05&&ac>=.56){alb=vec3(.075,.040,.024)*(.7+.6*vn(vec2(s*1.6,y*22.)));float pn=smoothstep(.0,.05,abs(abs(y-.55)-.30)-.0);n=wn;ao=.55+.45*pn;sp=.25;if(abs(y-1.0)<.05){alb=vec3(.62,.40,.14);sp=1.;}}
      vec3 li=ballLight(w,n)*ballShade1(w)*13.;vec3 q=bC-w;li+=uKey*.55*max(0.,dot(normalize(q),n))/(1.+.012*dot(q,q));
      vec3 o=alb*ao*(li+vec3(.010,.008,.009))+li*li*sp*.05;o*=smoothstep(.0,.35,y)*.5+.5;gl_FragColor=vec4(o,al);}` }), -600);
  const fg = new T.PlaneGeometry(X0 * 2, z1 - Z0); fg.rotateX(-Math.PI / 2); const floor = S.add(fg, S.shader({ depthWrite: false, uniforms: { ...u, ...B, ...mir }, vertexShader: VS, fragmentShader: `uniform sampler2D uMir;uniform vec3 uKey,uC1,uC3;uniform float uTime,uBeat,uGlow;uniform vec4 uFeet[${NF}];varying vec3 w;varying vec4 m0,cp;${NOISE}${BALL}${IRIS}
    void main(){float al=iris(cp);if(al<.004)discard;vec2 k=w.xz*.62+vec2(.5,.35);vec2 i=floor(k),f=fract(k)-.5;float e=max(abs(f.x),abs(f.y)),aa=fwidth(k.x)+fwidth(k.y);float h=h21(i+31.);
      float tile=1.-smoothstep(.484-aa*.7,.490+aa*.4,e),bev=smoothstep(.455,.486,e)*tile*smoothstep(.10,.02,aa);vec2 bn=abs(f.x)>abs(f.y)?vec2(sign(f.x),0.):vec2(0.,sign(f.y));
      vec3 v=normalize(cameraPosition-w);float fz=.045+.955*pow(1.-max(0.,v.y),5.);float wear=vn(w.xz*vec2(1.7,2.3))*.5+vn(w.xz*7.)*.3+vn(w.xz*31.)*.2;
      vec2 mu=m0.xy/m0.w+bn*bev*.010+(vec2(h,fract(h*7.))-.5)*.006;vec3 r=textureLod(uMir,mu,.6+wear*1.6).rgb*.6+textureLod(uMir,mu+vec2(0.,.006),3.).rgb*.4;
      float sh=ballShade(w,.0026);vec3 q=bC-w;float nl=normalize(q).y;vec3 li=(ballLight(w,vec3(0.,1.,0.))*11.+uKey*.8*nl/(1.+.02*dot(q,q)))*sh;
      vec3 alb=mix(vec3(.105,.095,.100),vec3(.060,.050,.054),step(.5,fract((i.x+i.y)*.5)))*(.8+.4*wear);alb=mix(vec3(.16,.115,.06),alb,tile);
      float ct=1.;for(int j=0;j<${NF};j++){vec2 d=(w.xz-uFeet[j].xz)*vec2(2.3,1.7);float a=clamp(uFeet[j].y,0.,1.);ct*=1.-uFeet[j].w*exp(-dot(d,d)*mix(6.,2.,a))*mix(.72,0.,a);}
      float br=pow(.5+.5*sin(h*40.+uTime*(1.3+h)),6.)*step(.70,h);vec3 c=alb*(li+.012)*ct+mix(uC1,uC3,step(.85,h))*br*.020*uGlow*tile*(1.+.4*uBeat)*exp(-dot(f,f)*4.);
      c+=r*(.20+1.0*fz)*mix(.4,1.,tile)*(1.-.35*wear)*mix(1.,ct,.5);gl_FragColor=vec4(c,al);}` }), -500);
  floor.position.set(0, Y, (z1 + Z0) / 2); floor.noMirror = true; return { hall, floor };
}

/** The ball. Each tile starts as a piece of the cover, turns over to its silvered side, and flies to its place. */
export function ballMesh(S, B, u, L, T0) {
  const bx = new T.BufferGeometry(), p = [], n = [], b = .84, q = [[-1, -1], [1, -1], [1, 1], [-1, 1]], f = (a, c, d, e, m) => { p.push(...a, ...c, ...d, ...a, ...d, ...e); for (let i = 0; i < 6; i++) n.push(...m); };
  f([-b, -b, 1], [b, -b, 1], [b, b, 1], [-b, b, 1], [0, 0, 1]); q.forEach(([x, y], i) => { const [X, Z] = q[(i + 1) % 4], nx = (x + X) / 2, ny = (y + Z) / 2; f([x, y, .3], [X, Z, .3], [X * b, Z * b, 1], [x * b, y * b, 1], [nx * .55, ny * .55, .83]); f([x, y, -1], [X, Z, -1], [X, Z, .3], [x, y, .3], [nx, ny, 0]); }); f([1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1], [0, 0, -1]);
  const g = new T.InstancedBufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array(p), 3)); g.setAttribute("normal", new T.BufferAttribute(new Float32Array(n), 3));
  const at = (name, k, fn) => g.setAttribute(name, new T.InstancedBufferAttribute(new Float32Array(L.flatMap(fn)), k)); at("a0", 4, (e) => [e.la, e.lo, e.hx, e.hy]); at("a1", 4, (e) => [e.u, e.v, S.rng(), S.rng()]); at("fc", 4, (e) => e.f); g.instanceCount = L.length;
  return S.add(g, S.shader({ uniforms: { ...u, ...B }, vertexShader: `attribute vec4 a0,a1,fc;uniform float uTime,uUp;varying vec3 vN,vW;varying vec2 q;varying float vR,vS,vK,vP;${NOISE}${BALL}
    vec3 surf(vec2 q){vec2 c=q*2.-1.;float b=pow(max(0.,1.-pow(abs(c.x),2.6)),.62)*smoothstep(0.,.2,q.y)*smoothstep(0.,.24,1.-q.y);float w=(vn(q*vec2(5.,7.)+3.)-.5)*.10*b+(vn(vec2(q.x*26.,q.y*2.))-.5)*.05*(1.-b)*smoothstep(1.,.5,abs(c.x));return vec3((q-.5)*vec2(${PW},${F(PH)}),1.75+.34*(b+w*2.));}
    void main(){float la=a0.x,lo=a0.y+bSp;vec3 n0,rt,up,nf;facet(fc,la,lo,n0,rt,up,nf);vec3 c=n0*${F(R0)};vec2 hs=vec2(${(PW / 2).toFixed(4)}*a0.z/(3.14159265*cos(la)),${(PH / ROWS / 2).toFixed(4)});
      float go=fc.w-.60,k=clamp((uTime-go)/.60,0.,1.),e=k*k*(3.-2.*k);float tw=clamp((uTime-(${F(T0)}+(1.-a1.y+a1.x*.6)*.17+a1.z*.05))/.26,0.,1.);tw=tw*tw*(3.-2.*tw);
      vec3 l=position*vec3(1.,1.,.013),nl=normal;vec3 X=vec3(1,0,0),U=vec3(0,1,0),Z=vec3(0,0,1),o=c+bC;vec2 sz=a0.zw*${F(R0)}*.945;
      if(k<1.){vec3 f=surf(a1.xy);vec3 pn=normalize(cross(surf(a1.xy+vec2(.004,0.))-f,surf(a1.xy+vec2(0.,.004))-f));
        float r2=length(c.xz)+1.35*sin(3.14159*e)*(.45+a1.z*.8),an=lo-(1.-e)*(3.4+a1.w*1.2);vec3 hx=vec3(sin(an)*r2,c.y,cos(an)*r2)+bC;hx.y=mix(f.y+.2,hx.y,e);float bl=smoothstep(0.,.62,k);o=mix(f+vec3(0.,0.,.16*sin(3.14159*tw)),hx,bl);
        sz=mix(hs*mix(1.004,.93,smoothstep(0.,.25,tw)),sz,smoothstep(.1,.9,k));
        X=normalize(mix(X,rt,bl));Z=normalize(mix(mix(vec3(0,0,1),pn,step(0.,uUp)),n0,bl)+1e-4);U=normalize(cross(Z,X));X=cross(U,Z);
        float a=3.14159*(1.-tw)+sin(3.14159*k)*(5.+6.*a1.w)*(a1.z>.5?1.:-1.),b=sin(3.14159*k)*3.*(a1.w-.5);l.xy*=sz;l.yz=rot(a)*l.yz;nl.yz=rot(a)*nl.yz;l.xz=rot(b)*l.xz;nl.xz=rot(b)*nl.xz;
      }else{l.xy*=sz;X=rt;U=up;Z=n0;}
      vec3 j=(X*fc.x+U*fc.y)*smoothstep(.9,1.,k);vec3 pw=o+X*l.x+U*l.y+Z*l.z;pw.y+=uUp;vN=normalize(X*nl.x+U*nl.y+Z*nl.z+j+(X*position.x+U*position.y)*(a1.w-.5)*.016);vS=normal.z;q=a1.xy+vec2(position.x,-position.y)*hs/vec2(${PW},${F(PH)});if(tw<.12){float fl=smoothstep(0.,.12,tw);vec2 q2=clamp(q,0.,1.);vec3 s0=surf(q2);vec3 sn=normalize(cross(surf(q2+vec2(.004,0.))-s0,surf(q2+vec2(0.,.004))-s0));pw=mix(s0-vec3(0.,0.,step(-.5,position.z)*.02),pw,fl);vN=normalize(mix(sn,vN,fl));}vR=fc.z;vK=k;vP=tw;vW=pw;gl_Position=projectionMatrix*viewMatrix*vec4(pw,1.);}`,
    fragmentShader: `uniform sampler2D uMap;uniform vec3 uVel,uKey;uniform vec3 uCrew[12];uniform vec4 uRow;uniform float uDayK,uSpotP;varying vec3 vN,vW;varying vec2 q;varying float vR,vS,vK,vP;${NOISE}${BALL}
    vec3 see(vec3 o,vec3 r){vec3 n;float t=roomHit(o,r,n);vec3 p=o+r*t;vec3 al=n.y>.5?vec3(.07):n.y<-.5?vec3(.05,.045,.04):uVel*.8+.05;vec3 c=al*(ballLight(p,n)*14.+uKey*1.1+.05);
      if(r.z<-.01){float d=(uRow.x-o.z)/r.z;vec3 h=o+r*d;float i=floor(h.x/uRow.y+uRow.z*.5);if(d<t&&i>=0.&&i<uRow.z&&abs(h.y-uRow.w)<1.2&&abs(fract(h.x/uRow.y+uRow.z*.5)-.5)<.36)c=(h.y>uRow.w?uCrew[int(i)]:vec3(.8))*(uKey*.8+ballSpots(h)*.8);}
      for(int i=0;i<3;i++){float d=dot(r,normalize(bLp[i]-o));c+=bLc[i]*(22.*smoothstep(.9982,.9993,d)+1.6*smoothstep(.965,1.,d)*smoothstep(.965,1.,d)+.20*pow(max(0.,d),7.));}return c;}
    void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vW);vec3 r=reflect(-v,n);vec3 o;
      if(vS<-.5){vec4 m=texture2D(uMap,clamp(q,0.,1.));if(vK<.02&&m.a<.3)discard;vec3 vn0=normalize((viewMatrix*vec4(n,0.)).xyz);float sh=mix(1.,clamp(.42+.8*dot(vn0,normalize(vec3(-.45,.6,.75))),.25,1.18)/.98,.55);o=m.rgb*sh*mix(.22+.78*uSpotP,1.,uDayK);}
      else{vec3 e=see(vW,r);e=mix(e,vec3(.95,.95,.93)*mix(.22,1.,smoothstep(-.5,.55,r.y+.35*sin(r.x*5.+r.z*3.)*.5)),uDayK);float g=0.;for(int i=0;i<3;i++)e+=bLc[i]*max(0.,dot(n,normalize(bLp[i]-vW)))*.055*(1.6-vR);o=e*vec3(.93,.95,.97)*(.55+.45*vR)+.004;}
      gl_FragColor=vec4(o,1.);}` }), 13);
}
/** The beams: the cleaner facets, each lamp, from the facet to where the light lands. */
export function beams(S, B, u, L) {
  const pick = L.filter((e) => e.f[2] > .88), g = new T.InstancedBufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]);
  const A = [], C = [], I = []; for (let i = 0; i < 3; i++) for (const e of pick) { A.push(e.la, e.lo); C.push(...e.f); I.push(i); } g.setAttribute("a0", new T.InstancedBufferAttribute(new Float32Array(A), 2)); g.setAttribute("fc", new T.InstancedBufferAttribute(new Float32Array(C), 4)); g.setAttribute("li", new T.InstancedBufferAttribute(new Float32Array(I), 1)); g.instanceCount = I.length;
  const m = S.add(g, S.shader({ depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...u, ...B }, vertexShader: `attribute vec2 a0;attribute vec4 fc;attribute float li;varying vec2 q;varying vec3 w,vc;varying vec4 cp;${BALL}
    void main(){gl_Position=vec4(9.);q=vec2(0.);w=vec3(0.);cp=vec4(0.,0.,0.,1.);vc=vec3(0.);vec3 n0,rt,up,n;facet(fc,a0.x,a0.y+bSp,n0,rt,up,n);int i=int(li+.5);vec3 s=normalize(bLp[i]-bC);float c=dot(n,s);float on=smoothstep(0.,.25,bT-fc.w);if(c<.08||on<=0.)return;
      vec3 d=2.*c*n-s,o=bC+n0*${F(R0)},nn;float L=roomHit(o,d,nn);vec3 e=o+d*L;vec4 A=viewMatrix*vec4(o,1.),Z=viewMatrix*vec4(e,1.);if(A.z>-1.2)return;if(Z.z>-1.2){float k=(-1.2-A.z)/(Z.z-A.z);Z=mix(A,Z,k);L*=k;}
      vec2 sd=normalize(Z.xy/-Z.z-A.xy/-A.z+1e-5);vec4 m=mix(A,Z,position.y);float wd=.034+.0090*L*position.y;m.xy+=vec2(-sd.y,sd.x)*position.x*wd*1.15;q=position.xy;w=mix(o,o+d*L,position.y);
      float ph=dot(d,normalize(cameraPosition-o));vc=bLc[i]*on*(fc.z-.86)*7.*sqrt(c)*(.42+.58*pow(max(0.,.5+.5*ph),2.))*.046/wd;cp=projectionMatrix*m;gl_Position=cp;}`,
    fragmentShader: `uniform float uTime;varying vec2 q;varying vec3 w,vc;varying vec4 cp;${NOISE}${BALL}${IRIS}void main(){float x=max(0.,1.-q.x*q.x);float hz=.30+1.1*vn(w.xy*.75+vec2(uTime*.22,w.z*.6-uTime*.07));gl_FragColor=vec4(vc*x*x*(1.-.55*q.y)*hz*.037*ballShade1(w)*iris(cp),1.);}` }), 14);
  return m;
}
/** Where a facet throws a lamp straight into the lens: a star, as a cross filter draws it. */
export function stars(S, B, u, L) {
  const g = new T.InstancedBufferGeometry(); g.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3)); g.setIndex([0, 1, 2, 2, 1, 3]); g.setAttribute("a0", new T.InstancedBufferAttribute(new Float32Array(L.flatMap((e) => [e.la, e.lo])), 2)); g.setAttribute("fc", new T.InstancedBufferAttribute(new Float32Array(L.flatMap((e) => e.f)), 4)); g.instanceCount = L.length;
  const m = S.add(g, S.shader({ depthWrite: false, depthTest: false, blending: T.AdditiveBlending, uniforms: { ...u, ...B }, vertexShader: `attribute vec2 a0;attribute vec4 fc;uniform float uUp;varying vec2 q;varying vec3 c;${BALL}void main(){gl_Position=vec4(9.);q=position.xy;c=vec3(0.);if(bT<fc.w)return;vec3 n0,rt,up,n;facet(fc,a0.x,a0.y+bSp,n0,rt,up,n);vec3 p=bC+n0*${F(R0)};p.y+=uUp;vec3 v=normalize(cameraPosition-p);if(dot(n0,v)<.05)return;vec3 r=reflect(-v,n);float t=0.;
      for(int i=0;i<3;i++){float k=smoothstep(.9962,.9996,dot(r,normalize(bLp[i]-p)));c+=bLc[i]*k*k;t+=k*k*max(bLc[i].x,bLc[i].y);}if(t<.01)return;t=min(1.4,t*.5);vec4 m=viewMatrix*vec4(p+v*.1,1.);float a=.20;m.xy+=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xy*(.16+.62*t);gl_Position=projectionMatrix*m;}`,
    fragmentShader: "varying vec2 q;varying vec3 c;void main(){vec2 a=abs(q);float r=length(q),f=max(0.,1.-r);float s=exp(-a.y*70.)*f*f*f+exp(-a.x*70.)*f*f*f+.9*exp(-r*22.);gl_FragColor=vec4(c*s*1.1,1.);}" }), 23); m.noMirror = true; return m;
}
/** Costumes that come off as sequins: points taken from the real clothes in the pose they are in. */
export function sequins(S, B, u, pts) {
  const g = new T.InstancedBufferGeometry(); const q = []; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; q.push(Math.cos(a), Math.sin(a), 0); } g.setAttribute("position", new T.BufferAttribute(new Float32Array(q), 3)); g.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
  const at = (n, k, f) => g.setAttribute(n, new T.InstancedBufferAttribute(new Float32Array(pts.flatMap(f)), k)); at("p0", 4, (p) => [p.p.x, p.p.y, p.p.z, p.t]); at("cl", 3, (p) => [p.c.r, p.c.g, p.c.b]); at("dr", 4, (p) => [p.d.x, p.d.y, p.d.z, p.r]); at("sd", 2, () => [S.rng(), S.rng()]); g.instanceCount = pts.length;
  return S.add(g, S.shader({ uniforms: { ...u, ...B }, vertexShader: `attribute vec4 p0,dr;attribute vec3 cl;attribute vec2 sd;uniform float uTime,uUp;varying vec3 n,w,c;varying float vA;${NOISE}${BALL}void main(){float a=uTime-p0.w,f=.78+sd.x*.24;gl_Position=vec4(9.);n=w=c=vec3(0.);vA=0.;if(a<=0.||a>f)return;float k=a/f,e=k*k*(1.8*k-.8);
      vec3 T=bC+vec3(0.,uUp,0.),p=p0.xyz+dr.xyz*(1.-exp(-a*4.))*.34;p.y+=(1.-k)*0.;vec3 v=p-T;float an=(2.4+sd.y*1.4)*k*k*k;v.xz=rot(an)*v.xz;float m=1.-e;p=T+v*vec3(m,mix(m,m*m,.4),m)+vec3(sin(k*3.14159)*sin(sd.x*40.),0.,cos(sd.x*40.)*sin(k*3.14159))*.28;vec3 s=vec3(sin(sd.x*50.),cos(sd.x*50.),0.);float g=sd.y*40.+a*(6.+7.*sd.x),h=sd.x*30.+a*4.5;
      vec3 l=position;vec3 N=vec3(0,0,1);l.yz=rot(g)*l.yz;N.yz=rot(g)*N.yz;l.xz=rot(h)*l.xz;N.xz=rot(h)*N.xz;float z=dr.w*smoothstep(0.,.05,a)*(1.-.55*smoothstep(.4,1.,k))*(1.-smoothstep(.95,1.,k));w=p+l*z;n=N;c=mix(cl,vec3(.75),.12);vA=k;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `uniform float uDayK;uniform vec3 uKey;varying vec3 n,w,c;varying float vA;${NOISE}${BALL}void main(){vec3 N=normalize(n),v=normalize(cameraPosition-w);if(dot(N,v)<0.)N=-N;vec3 r=reflect(-v,N);vec3 q=normalize(bC-w);float gl=pow(max(0.,dot(r,q)),30.);vec3 dk=c*(ballSpots(w)*1.4+uKey*1.5+.03)*(.35+.65*abs(dot(N,q)))+(c+.25)*gl*(bLc[0]*5.+bLc[1]*2.);
      vec3 L=normalize(vec3(-.4,.6,.8));vec3 dy=mix(c,vec3(.93,.90,.84),.45)*(.62+.5*max(0.,dot(N,L)))+pow(max(0.,dot(r,L)),24.)*.5;gl_FragColor=vec4(mix(dk,dy,uDayK),1.);}` }), 16);
}
/** A pin spot's own shaft of light in the haze, from a lamp out of the picture to `to`. */
export function shaft(S, B, u, i) {
  const m = S.add(new T.BufferGeometry().setAttribute("position", new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0]), 3)).setIndex([0, 1, 2, 2, 1, 3]), S.shader({ depthWrite: false, blending: T.AdditiveBlending, uniforms: { ...u, ...B, uTo: { value: V() }, uLi: { value: i }, uW: { value: 1 }, uI: { value: 0 } }, vertexShader: `uniform vec3 uTo;uniform int uLi;uniform float uW;varying vec2 q;varying vec3 w;varying vec4 cp;${BALL}
    void main(){vec3 a=bLp[uLi];vec4 A=viewMatrix*vec4(a,1.),Z=viewMatrix*vec4(uTo,1.);vec2 d=normalize(Z.xy/-Z.z-A.xy/-A.z);vec4 m=mix(A,Z,position.y);m.xy+=vec2(-d.y,d.x)*position.x*mix(.15,uW,position.y);q=position.xy;w=mix(a,uTo,position.y);cp=projectionMatrix*m;gl_Position=cp;}`,
    fragmentShader: `uniform float uTime,uI;uniform int uLi;varying vec2 q;varying vec3 w;varying vec4 cp;${NOISE}${BALL}${IRIS}void main(){float x=max(0.,1.-q.x*q.x);float hz=.45+.9*fbm(w.xy*vec2(.55,.8)+vec2(uTime*.25+q.x*.5,w.z*.4));gl_FragColor=vec4(bLc[uLi]*pow(x,2.4)*1.35*hz*uI*mix(1.5,.8,q.y)*iris(cp),1.);}` }), 14.5);
  m.noMirror = true; return m;
}
