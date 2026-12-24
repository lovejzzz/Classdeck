// The stage every opening plays on. Everything is a function of the time `t` (seconds): any moment can be drawn on its
// own, so the bar can be dragged and each run is the same. World units: the stage is 10 high at z = 0.
import * as T from "three";
export { T };
export const PW = 3.525, PH = 5, STRIP = 20 / 278, FOV = 35, CZ = 5 / Math.tan((FOV / 2) * Math.PI / 180);
export const cl = (x) => Math.min(1, Math.max(0, x));
export const seg = (t, a, b) => cl((t - a) / (b - a));
export const lerp = (a, b, k) => a + (b - a) * k;
export const E = {
  io: (x) => (x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2), out: (x) => 1 - (1 - x) ** 3, out5: (x) => 1 - (1 - x) ** 5,
  in: (x) => x * x * x, in2: (x) => x * x, sin: (x) => .5 - .5 * Math.cos(Math.PI * x),
  back: (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2, spring: (x) => (x >= 1 ? 1 : 1 - Math.exp(-6.5 * x) * Math.cos(9 * x) * (1 - x * x)),
};
export const bump = (t, a, b, c, d) => E.sin(seg(t, a, b)) * (1 - E.sin(seg(t, c, d)));
export const RNG = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
export const Q = (x = 0, y = 0, z = 0, o = "XYZ") => new T.Quaternion().setFromEuler(new T.Euler(x, y, z, o));
export const pose = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) => ({ p: V(x, y, z), q: Q(rx, ry, rz), s });
export const mixPose = (a, b, k, arc = 0) => { const p = a.p.clone().lerp(b.p, k); p.z += Math.sin(Math.PI * cl(k)) * arc; return { p, q: a.q.clone().slerp(b.q, cl(k)), s: lerp(a.s, b.s, k) }; };
export const put = (o, a) => { o.position.copy(a.p); o.quaternion.copy(a.q); o.scale.setScalar(a.s); };

export const PHs = PH.toFixed(3), PWs = PW.toFixed(4);
export const NOISE = /* glsl */`
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p+7.;a*=.5;}return s/.94;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
`;
// ——— Paper pack: two shells pressed together at the ends. Openings add their own bending (deform) and surface (skin).
const PACK_V = (deform) => /* glsl */`
uniform float uPuff,uSide,uK,uK2; uniform float uTime; varying vec2 vUv; varying vec3 vN,vP; ${NOISE}
${deform || "vec3 deform(vec3 p,vec2 q){return p;}"}
vec3 surf(vec2 q){ vec2 c=q*2.-1.; float b=pow(max(0.,1.-pow(abs(c.x),2.6)),.62)*smoothstep(0.,.2,q.y)*smoothstep(0.,.24,1.-q.y);
 float w=(vn(q*vec2(5.,7.)+3.)-.5)*.10*b+(vn(vec2(q.x*26.,q.y*2.))-.5)*.05*(1.-b)*smoothstep(1.,.5,abs(c.x));
 return deform(vec3((q.x-.5)*${PW.toFixed(4)},(q.y-.5)*${PH.toFixed(4)},(b*uPuff+w*uPuff*2.)*uSide),q); }
void main(){ vUv=uv; vec3 p=surf(uv); float e=.004; vec3 n=cross(surf(uv+vec2(e,0.))-p,surf(uv+vec2(0.,e))-p); vN=normalize(normalMatrix*(n+vec3(0,0,1e-9)));
 vec4 m=modelViewMatrix*vec4(p,1.); vP=m.xyz; gl_Position=projectionMatrix*m; }`;
const PACK_F = (skin) => /* glsl */`
uniform sampler2D uMap; uniform vec3 uPaper; uniform float uSide,uPart,uLit,uAlpha,uK,uK2,uTime,uDim; uniform vec3 uC1,uC2,uC3; varying vec2 vUv; varying vec3 vN,vP; ${NOISE}
${skin || "void skin(inout vec4 c,vec2 q,vec3 n){}"}
void main(){ vec4 c=texture2D(uMap,vUv); if(uPart>.5&&uPart<1.5&&vUv.y>1.-${STRIP.toFixed(5)})discard; if(uPart>1.5&&vUv.y<1.-${STRIP.toFixed(5)})discard;
 vec3 n=normalize(vN); if(uSide<0.&&(vUv.y<.03||vUv.y>.985))discard; if(uSide<0.||!gl_FrontFacing){c.rgb=uPaper*(.86+.1*vn(vUv*60.));} if(!gl_FrontFacing)n=-n;
 float d=dot(n,normalize(vec3(-.45,.6,.75))); float sh=mix(1.,clamp(.42+.8*d,0.25,1.18)/ .98,uLit); vec3 v=normalize(-vP); float sp=pow(max(dot(reflect(-normalize(vec3(-.45,.6,.75)),n),v),0.),22.)*.10*uLit;
 c.rgb=c.rgb*sh*uDim+sp; c.a*=uAlpha; skin(c,vUv,n); if(c.a<.02)discard; gl_FragColor=c; }`;
const CARD_V = /* glsl */`
uniform float uBend,uCurl; varying vec2 vUv; varying vec3 vN,vP;
void main(){ vUv=uv; vec3 p=position; vec3 n=vec3(0,0,1); if(abs(uBend)>.001){float a=p.x*uBend;p.z+=(1.-cos(a))/uBend;p.x=sin(a)/uBend;n=vec3(-sin(a),0.,cos(a));}
 if(abs(uCurl)>.001){float a=p.y*uCurl;float z=p.z;p.z=z*cos(a)+(1.-cos(a))/uCurl;p.y=sin(a)/uCurl;n=normalize(vec3(n.x,-sin(a)*n.z,cos(a)*n.z));}
 vN=normalize(normalMatrix*n); vec4 m=modelViewMatrix*vec4(p,1.); vP=m.xyz; gl_Position=projectionMatrix*m; }`;
// Small print stays as dark and sharp as the page's own: four finer looks at it, averaged the way a screen blends.
export const PRINT = "vec3 print(vec2 u){vec2 x=dFdx(u),y=dFdy(u);vec3 c=vec3(0.);for(int i=0;i<4;i++){vec2 o=i==0?vec2(.125,.375):i==1?vec2(-.125,-.375):i==2?vec2(.375,-.125):vec2(-.375,.125);c+=sqrt(max(texture2D(uFront,u+o.x*x+o.y*y,-1.).rgb,0.));}c*=.25;return c*c;}";
const CARD_F = /* glsl */`
uniform sampler2D uFront,uBack; uniform float uLit,uGloss,uAlpha,uHeat,uEdge,uGrow,uTime,uWhite,uSeed,uAsh; uniform vec3 uHot,uEdgeCol,uAmb; varying vec2 vUv; varying vec3 vN,vP; ${NOISE}
${PRINT}
void main(){ vec2 q=(vUv-.5)*vec2(1.,1.4); vec2 b=abs(q)-vec2(.5,.7)+.062; float d=length(max(b,0.))+min(max(b.x,b.y),0.)-.062; float w=fwidth(d); float a=1.-smoothstep(-w,w*.4,d);
 if(a*uAlpha<.01)discard; vec3 n=normalize(vN); vec3 c; if(gl_FrontFacing)c=print(vUv); else{c=texture2D(uBack,vec2(1.-vUv.x,vUv.y)).rgb;n=-n;}
 vec3 L=normalize(vec3(-.4,.6,.8)),v=normalize(-vP); float df=clamp(.35+.75*dot(n,L),.12,1.25); c*=mix(1.,df,uLit)*uAmb;
 float sp=pow(max(dot(reflect(-L,n),v),0.),30.); float sweep=smoothstep(.0,.16,abs(fract((vUv.x+vUv.y*.6)*.55+uTime*.25+n.x*1.4)-.5)); c+=(sp*.7+(1.-sweep)*.20)*uGloss;
 if(uHeat>.001){ float f=vUv.y*.55+fbm(vUv*vec2(4.,5.6)+7.)*.45; float m=smoothstep(f-.02,f+.02,uHeat*1.08); float e=exp(-abs(f-uHeat*1.08)*26.)*step(uHeat,.995);
  vec2 hq=vUv*vec2(1.1,1.5)+uSeed*3.7+vec2(uTime*.07,uTime*.11); float w0=fbm(hq+fbm(hq*1.7-uTime*.12)*1.4), wx=fbm(hq+vec2(.03,0.)+fbm((hq+vec2(.03,0.))*1.7-uTime*.12)*1.4)-w0, wy=fbm(hq+vec2(0.,.03)+fbm((hq+vec2(0.,.03))*1.7-uTime*.12)*1.4)-w0;
  vec3 mn=normalize(n+vec3(-wx,-wy,0.)*6.); vec3 rr=reflect(-v,mn); float bands=smoothstep(.55,.95,sin(rr.y*5.+rr.x*2.2+.6))+.8*smoothstep(.8,1.,sin(rr.x*7.-rr.y*3.+uTime*.7)); float up=.5+.5*rr.y;
  vec3 h=uHot*mix(vec3(.10,.045,.015),vec3(.95,.72,.42),up*up)+mix(uHot,vec3(1.,.93,.75),.55)*bands*.62+uHot*vec3(1.4,.6,.2)*pow(max(0.,1.-w0*1.5),3.)*1.5; h+=vec3(1.,.9,.7)*pow(max(dot(rr,normalize(vec3(-.4,.7,.6))),0.),90.)*3.;
  c=mix(c,h,m)+uHot*e*3.2*smoothstep(0.,.1,uHeat); }
 if(uAsh>.001){ float f=clamp((fbm(vUv*vec2(4.2,5.9)+uSeed*3.1)*.8+vn(vUv*vec2(34.,48.)+uSeed)*.2-.24)/.5,0.,1.),g=uAsh*1.16-.06; if(f<g)discard; float o=exp(-(f-g)*30.),m=smoothstep(0.,.25,uAsh); c=mix(c,c*vec3(.35,.24,.2),exp(-(f-g)*7.)*.8*m)+(uHot*vec3(1.9,1.1,.6)*o*o*2.+uHot*vec3(1.,.45,.15)*o*.8)*m; }
 c+=uEdgeCol*uEdge*(exp(d*34.)*2.2+exp(d*9.)*.35); c=mix(c,vec3(1.)*max(1.,uWhite*2.5),clamp(uWhite,0.,1.)); gl_FragColor=vec4(c,a*uAlpha); }`;
const FS = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const hex = (c) => new T.Color(c);

export class Stage {
  constructor(canvas, tex, meta) {
    this.tex = tex; this.meta = meta; this.canvas = canvas;
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance", preserveDrawingBuffer: true });
    r.outputColorSpace = T.LinearSRGBColorSpace; r.toneMapping = T.NoToneMapping; r.autoClear = false;
    this.scene = new T.Scene(); this.cam = new T.PerspectiveCamera(FOV, 1.6, .1, 400);
    // backdrop
    this.bg = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uA: { value: hex("#f5f5f3") }, uB: { value: hex("#f5f5f3") }, uDay: { value: 1 }, uTint: { value: hex("#fff") }, uAsp: { value: 1.6 }, uY: { value: 0 } }, vertexShader: "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}", fragmentShader: `uniform vec3 uA,uB,uTint;uniform float uAsp,uY,uDay;varying vec2 vUv;void main(){float d=length((vUv-vec2(.5,.5+uY))*vec2(uAsp,1.));vec3 c=mix(uA,uB,smoothstep(0.,1.,d));float k=smoothstep(0.,1.,uDay*2.35-d*1.3*min(1.,1.6/uAsp));vec3 L=vec3(.9131,.9131,.8963);c=mix(c,L,k)+uTint*.5*k*(1.-k)*4.*(1.-uDay);gl_FragColor=vec4(c,1.);}` }));
    this.bg.frustumCulled = false; this.bg.renderOrder = -1000; this.scene.add(this.bg);
    this.fx = new T.Group(); this.scene.add(this.fx);
    // post
    const mat = (f, u) => new T.ShaderMaterial({ depthTest: false, depthWrite: false, vertexShader: FS, fragmentShader: f, uniforms: u });
    this.qs = new T.Scene(); this.qm = new T.Mesh(new T.PlaneGeometry(2, 2)); this.qm.frustumCulled = false; this.qs.add(this.qm); this.qc = new T.Camera();
    this.mAdd = mat(`uniform sampler2D t;uniform float k;varying vec2 vUv;void main(){gl_FragColor=vec4(min(texture2D(t,vUv).rgb,vec3(30.))*k,1.);}`, { t: { value: null }, k: { value: 1 } }); this.mAdd.blending = T.CustomBlending; this.mAdd.blendSrc = this.mAdd.blendDst = T.OneFactor; this.mAdd.transparent = true;
    this.mPre = mat(`uniform sampler2D t;varying vec2 vUv;uniform vec2 px;void main(){vec3 c=vec3(0);float w=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec3 s=min(texture2D(t,vUv+vec2(x,y)*px).rgb,vec3(24.));float m=max(s.r,max(s.g,s.b));s*=max(0.,m-1.03)/max(m,1e-4);float k=1./(1.+m*.25);c+=s*k;w+=k;}gl_FragColor=vec4(c/w,1.);}`, { t: { value: null }, px: { value: new T.Vector2() } });
    this.mDown = mat(`uniform sampler2D t;varying vec2 vUv;uniform vec2 px;void main(){vec3 c=texture2D(t,vUv).rgb*.25;for(int i=0;i<4;i++){vec2 o=vec2(i<2?-1.:1.,(i==0||i==2)?-1.:1.);c+=texture2D(t,vUv+o*px).rgb*.125;}for(int i=0;i<4;i++){vec2 o=i==0?vec2(2,0):i==1?vec2(-2,0):i==2?vec2(0,2):vec2(0,-2);c+=texture2D(t,vUv+o*px).rgb*.0625;}gl_FragColor=vec4(c,1.);}`, { t: { value: null }, px: { value: new T.Vector2() } });
    this.mUp = mat(`uniform sampler2D t,t2;varying vec2 vUv;uniform vec2 px;uniform float k;void main(){vec3 c=vec3(0);for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)c+=texture2D(t,vUv+vec2(x,y)*px).rgb*(2.-abs(float(x)))*(2.-abs(float(y)));gl_FragColor=vec4(texture2D(t2,vUv).rgb+c/16.*k,1.);}`, { t: { value: null }, t2: { value: null }, px: { value: new T.Vector2() }, k: { value: .95 } });
    this.post = { bloom: 1, chroma: 0, radial: 0, vig: 0, flash: 0, flashCol: hex("#ffffff"), cx: .5, cy: .5, wave: 0, waveR: 0, grain: 0, pix: 0, crt: 0 };
    this.mOut = mat(`uniform sampler2D t,b;uniform float bloom,chroma,radial,vig,flash,asp,wave,waveR,grain,tm,pix,crt;uniform vec2 c0,res;uniform vec3 flashCol;varying vec2 vUv;${NOISE}
      void main(){vec2 uv=vUv;if(crt>.001){vec2 k=uv-.5;uv=.5+k*(1.+crt*.10*dot(k,k)*2.);}if(pix>.0011){float N=1./pix;vec2 g=vec2(floor(N*asp),N);uv=(floor(uv*g)+.5)/g;}vec2 d=(uv-c0);vec2 da=d*vec2(asp,1.);float r=length(da);if(wave>.0001){float x=(r-waveR)*9.;uv-=d/max(r,.001)*x*exp(-x*x)*wave;}
      vec3 c;if(radial>.0005||chroma>.0005){c=vec3(0);float j=h21(gl_FragCoord.xy+tm*60.);for(int i=0;i<12;i++){float k=(float(i)+j)/12.;vec2 o=d*radial*k;vec2 q=d*chroma*(k-.5)*2.;c.r+=texture2D(t,uv-o-q).r*(1.-abs(k-.17)*0.);c.g+=texture2D(t,uv-o).g;c.b+=texture2D(t,uv-o+q).b;}c/=12.;}else c=texture2D(t,uv).rgb;
      c+=texture2D(b,uv).rgb*bloom;c*=1.-vig*smoothstep(.35,1.15,r*min(1.,1.6/asp));c=mix(c,flashCol,flash);
      float m=max(c.r,max(c.g,c.b));if(m>1.)c=mix(c/m,vec3(1.),smoothstep(1.,7.,m)*.9);c=max(c,0.);if(pix>.0011){c=mix(c,floor(c*c*0.+sqrt(c)*9.+.5)/9.*floor(sqrt(c)*9.+.5)/9.,crt);}if(crt>.001){float N=1./max(pix,.002);c*=1.-crt*.20*step(.5,fract(vUv.y*N*2.));vec2 k=abs(vUv-.5)*2.;c*=1.-crt*smoothstep(.94,1.06,max(k.x,k.y));}
      c=mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));c+=(h21(gl_FragCoord.xy+fract(tm)*97.)-.5)*(grain+.006);gl_FragColor=vec4(c,1.);}`,
      { t: { value: null }, b: { value: null }, bloom: { value: 1 }, chroma: { value: 0 }, radial: { value: 0 }, vig: { value: 0 }, flash: { value: 0 }, flashCol: { value: hex("#fff") }, c0: { value: new T.Vector2(.5, .5) }, asp: { value: 1.6 }, wave: { value: 0 }, waveR: { value: 0 }, grain: { value: 0 }, pix: { value: 0 }, crt: { value: 0 }, res: { value: new T.Vector2() }, tm: { value: 0 } });
    // A lens: what is away from the focus goes soft, in round spots.
    this.mDof = mat(`uniform sampler2D t,z;uniform vec2 px;uniform vec3 k;varying vec2 vUv;float dz(vec2 u){float d=texture2D(z,u).r*2.-1.;return 2.*.1*400./(400.1-d*399.9);}float coc(float d){return clamp((d-k.x)/k.y*(d<k.x?1.4:1.),-1.,1.)*k.z;}
      void main(){float cd=dz(vUv),c0=abs(coc(cd));vec3 c=texture2D(t,vUv).rgb;float n=1.;float r=.0012;for(int i=0;i<56;i++){float a=float(i)*2.39996;r=k.z*sqrt((float(i)+.5)/56.);vec2 u=vUv+vec2(cos(a),sin(a))*px*r;float d=dz(u),s=abs(coc(d));if(d>cd)s=min(s,c0*2.);float m=smoothstep(r-.0016,r+.0016,s);vec3 q=min(texture2D(t,u).rgb,vec3(12.));c+=mix(c/n,q,m);n+=1.;}gl_FragColor=vec4(c/n,1.);}`, { t: { value: null }, z: { value: null }, px: { value: new T.Vector2() }, k: { value: V() } });
    this.cardGeo = new T.PlaneGeometry(1, 1.4, 14, 20); this.packGeo = new T.PlaneGeometry(1, 1, 60, 84);
    this.owned = [];
    this.faces();
  }
  /** The cards' faces on one sheet (for the openings that make cards out of grains). */
  faces() {
    const tex = this.tex; this.atlas?.dispose(); const cv = document.createElement("canvas"); cv.width = 1440; cv.height = 1512; const g = cv.getContext("2d"); for (let i = 0; i < 12; i++) g.drawImage(tex["card" + i].image, (i % 4) * 360, Math.floor(i / 4) * 504, 360, 504); this.atlas = new T.CanvasTexture(cv); this.atlas.colorSpace = T.SRGBColorSpace; this.atlas.anisotropy = 8;
  }
  resize(w, h, dpr = 1) {
    const k = Math.min(dpr, Math.sqrt(3.2e6 / (w * h))); this.w = w; this.h = h; this.asp = w / h; this.pxr = k;
    this.r.setPixelRatio(k); this.r.setSize(w, h, false); const W = Math.round(w * k), H = Math.round(h * k); this.W = W; this.H = H;
    this.held = null; this.acc?.dispose(); this.acc = null; this.mips?.forEach((m) => { m.a.dispose(); m.b.dispose(); });
    const o = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter };
    this.target(!!this.effect?.dof); this.mips = []; if (this.mirror) this.mirror.rt.setSize(W >> 1, H >> 1);
    for (let i = 1; i <= 6; i++) { const a = Math.max(2, W >> i), b = Math.max(2, H >> i); this.mips.push({ w: a, h: b, a: new T.WebGLRenderTarget(a, b, { ...o, depthBuffer: false }), b: new T.WebGLRenderTarget(a, b, { ...o, depthBuffer: false }) }); }
    this.cam.aspect = this.asp; this.cam.updateProjectionMatrix(); this.bg.material.uniforms.uAsp.value = this.asp;
  }
  /** The picture's own buffer; with `depth`, one a lens can focus in. */
  target(depth) { const o = { type: T.HalfFloatType, minFilter: T.LinearFilter, magFilter: T.LinearFilter }; this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.rtD?.dispose(); this.rtD = null; this.rt = new T.WebGLRenderTarget(this.W, this.H, { ...o, samples: 4 }); if (depth) { this.rt.depthTexture = new T.DepthTexture(this.W, this.H, T.UnsignedIntType); this.rtD = new T.WebGLRenderTarget(this.W, this.H, { ...o, depthBuffer: false }); } }
  /** A level mirror at height y: returns the uniforms a floor or a lake reads it with. Things with `noMirror` are not in it. */
  mirrorAt(y, scale = 1) { const rt = this.own(new T.WebGLRenderTarget(Math.round(this.W * scale / 2), Math.round(this.H * scale / 2), { type: T.HalfFloatType, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, samples: 4 })); this.mirror = { y, rt, cam: new T.PerspectiveCamera(), on: true, u: { uMir: { value: rt.texture }, uMirM: { value: new T.Matrix4() } } }; return this.mirror.u; }
  drawMirror() {
    const M = this.mirror, c = this.cam, v = M.cam, r = this.r, d = V(); v.copy(c); c.getWorldDirection(d); v.position.set(c.position.x, 2 * M.y - c.position.y, c.position.z); const up = V(0, 1, 0).applyQuaternion(c.quaternion); v.up.set(-up.x, up.y, -up.z); v.lookAt(v.position.x + d.x, v.position.y - d.y, v.position.z + d.z); v.updateMatrixWorld(); v.projectionMatrix.copy(c.projectionMatrix); v.projectionMatrix.elements[9] *= -1; // (A picture shifted up is shifted down in the mirror.)
    if (M.sky) M.sky.u.uM.value.copy(v.matrixWorld).multiply(v.projectionMatrixInverse.copy(v.projectionMatrix).invert()); // (A sky drawn by where the eye looks: here, the mirror's.)
    { // nothing under the mirror is in it
      const P = v.projectionMatrix.elements, pl = new T.Plane().setFromNormalAndCoplanarPoint(V(0, 1, 0), V(0, M.y, 0)).applyMatrix4(v.matrixWorldInverse), k = new T.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), q = new T.Vector4((Math.sign(k.x) + P[8]) / P[0], (Math.sign(k.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); k.multiplyScalar(2 / k.dot(q)); P[2] = k.x; P[6] = k.y; P[10] = k.z + 1; P[14] = k.w; }
    M.u.uMirM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const pl = new T.Plane(V(0, 1, 0), -M.y + .02).applyMatrix4(v.matrixWorldInverse), cp = new T.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), P = v.projectionMatrix, e = P.elements, q = new T.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(q)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w; v.projectionMatrixInverse.copy(P).invert();
    const hid = []; this.fx.traverse((o) => { if (o.noMirror && o.visible) { o.visible = false; hid.push(o); } }); const sh = r.shadowMap.autoUpdate; r.shadowMap.autoUpdate = false; if (!M.warm) { r.shadowMap.needsUpdate = true; M.warm = true; }
    r.setRenderTarget(M.rt); r.setClearColor(0, 1); r.clear(); r.render(this.scene, v); r.shadowMap.autoUpdate = sh; hid.forEach((o) => { o.visible = true; }); M.sky?.aim();
  }
  /** Gives the graphics memory back. Nothing can be drawn after this. */
  dispose() {
    for (const o of this.owned) o.dispose?.(); this.owned = []; this.fx.clear(); this.env = null; this.mirror = null; this.effect = null; this.game = null;
    for (const m of [this.baked, this.envs]) { m?.forEach((x) => x.dispose()); m?.clear(); }
    this.keep?.forEach((w) => w.forEach((q) => { q.g.dispose(); q.t.dispose(); q.sh.dispose(); })); this.keep?.clear();
    this.rt?.depthTexture?.dispose(); for (const x of [this.rt, this.rtD, this.acc, this.atlas, this.cardGeo, this.packGeo, this.qm.geometry, this.bg.geometry, this.bg.material, this.mAdd, this.mPre, this.mDown, this.mUp, this.mOut, this.mDof]) x?.dispose();
    this.mips?.forEach((m) => { m.a.dispose(); m.b.dispose(); }); this.mips = null; for (const k in this.tex) this.tex[k].dispose(); this.tex = {};
    this.r.dispose(); this.r.forceContextLoss();
  }
  own(x) { this.owned.push(x); return x; }
  add(geo, mat, order = 0) { const m = new T.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; this.fx.add(m); this.own(mat); if (geo !== this.cardGeo && geo !== this.packGeo) this.own(geo); return m; }
  shader(o) { const G = "#define pow(a,b) pow(max(a,1e-6),b)\n"; o = { ...o, vertexShader: G + o.vertexShader, fragmentShader: G + o.fragmentShader }; return new T.ShaderMaterial({ transparent: true, side: T.DoubleSide, ...o, uniforms: { uTime: { value: 0 }, ...o.uniforms } }); }
  /** A pack in two shells. opt.deform / opt.skin are GLSL; opt.uniforms go to both. */
  makePack(opt = {}, part = 0) {
    const g = new T.Group(); g.mats = [];
    const c = this.cover; const shared = { uPuff: { value: .34 }, uK: { value: 0 }, uK2: { value: 0 }, uTime: { value: 0 }, uLit: { value: .55 }, uAlpha: { value: 1 }, uDim: { value: 1 }, uPart: { value: part }, uPaper: { value: hex(c.paper) }, uC1: { value: hex(c.pal[1]) }, uC2: { value: hex(c.pal[2]) }, uC3: { value: hex(c.pal[3]) }, uMap: { value: this.tex[c.id] }, ...opt.uniforms };
    for (const side of [-1, 1]) { const m = this.shader({ vertexShader: PACK_V(opt.deform), fragmentShader: PACK_F(opt.skin), uniforms: { ...shared, uSide: { value: side } } }); const x = new T.Mesh(this.packGeo, m); x.frustumCulled = false; x.renderOrder = side > 0 ? 12 : 2; g.add(x); this.own(m); }
    g.u = shared; this.fx.add(g); return g;
  }
  load(effect, coverId, n) {
    for (const o of this.owned) o.dispose?.(); this.owned = []; this.fx.clear(); this.env = null; this.mirror = null; this.pre = null; this.held = null; this.game = null; this.r.shadowMap.enabled = false; if (!!effect.dof !== !!this.rt?.depthTexture) this.target(!!effect.dof);
    this.cover = this.meta.covers.find((c) => c.id === coverId); this.pal = this.cover.pal.map(hex); this.n = n; this.effect = effect; this.rng = RNG(41 + effect.id.length * 7);
    const cols = n <= 6 ? n : Math.ceil(n / 2), rows = n <= 6 ? 1 : 2; this.rowS = Math.min(2.35, (this.asp * 10 - 1.6) / (cols * 1.13), 8.6 / (rows * 1.4 * 1.13)); this.cols = cols; this.rows = rows;
    this.packShadow = this.shadow(PW, PH); this.cards = [];
    for (let i = 0; i < n; i++) {
      const u = { uFront: { value: this.tex["card" + (i % 12)] }, uBack: { value: this.tex.back }, uBend: { value: 0 }, uCurl: { value: 0 }, uLit: { value: 0 }, uGloss: { value: 0 }, uAlpha: { value: 1 }, uHeat: { value: 0 }, uEdge: { value: 0 }, uWhite: { value: 0 }, uAsh: { value: 0 }, uSeed: { value: i }, uAmb: { value: hex("#ffffff") }, uHot: { value: hex("#ffb347") }, uEdgeCol: { value: this.pal[3].clone() } };
      const m = this.add(this.cardGeo, this.shader({ vertexShader: CARD_V, fragmentShader: this.round(CARD_F), uniforms: u }), 6); m.u = m.material.uniforms; m.sh = this.shadow(1, 1.4); m.i = i; m.tint = hex(this.meta.cards[i % 12]); this.cards.push(m);
    }
    this.pack = effect.ownPack ? null : this.makePack(effect.pack || {}, effect.part || 0);
    this.run = effect.build(this); if (effect.warm) { this.cam.updateMatrixWorld(); this.r.setRenderTarget(this.rt); this.r.compile(this.scene, this.cam); }
  }
  /** A plain solid: a colour, lit; `glow` makes it a light. */
  solid(geo, color, o = {}) { return this.add(geo, this.shader({ side: o.side ?? T.DoubleSide, uniforms: { uCol: { value: hex(color) }, uGlow: { value: o.glow || 0 }, uFlat: { value: o.flat ? 1 : 0 }, uA: { value: 1 }, uSpec: { value: o.spec ?? .35 } }, vertexShader: "varying vec3 vN,vP;void main(){vN=normalMatrix*normal;vec4 m=modelViewMatrix*vec4(position,1.);vP=m.xyz;gl_Position=projectionMatrix*m;}", fragmentShader: "uniform vec3 uCol;uniform float uGlow,uFlat,uA,uSpec;varying vec3 vN,vP;void main(){vec3 n=normalize(uFlat>.5?cross(dFdx(vP),dFdy(vP)):vN),v=normalize(-vP);if(dot(n,v)<0.)n=-n;vec3 L=normalize(vec3(-.45,.65,.65));float d=.38+.72*max(0.,dot(n,L));vec3 c=uCol*d+uCol*.35*pow(1.-max(dot(n,v),0.),3.);c+=uSpec*pow(max(dot(reflect(-L,n),v),0.),36.);c+=uCol*uGlow;gl_FragColor=vec4(c,uA);}" }), o.order ?? 7); }
  /** A sprite from rows of characters; `cols` maps a character to a colour. One character = `u` units. */
  sprite(rows, cols, u, o = {}) { const w = Math.max(...rows.map((r) => r.length)), h = rows.length, c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); rows.forEach((r, y) => [...r].forEach((k, x) => { if (cols[k]) { g.fillStyle = cols[k]; g.fillRect(x, y, 1, 1); } })); const t = this.own(new T.CanvasTexture(c)); t.magFilter = t.minFilter = T.NearestFilter; t.generateMipmaps = false; t.colorSpace = T.SRGBColorSpace; return this.add(new T.PlaneGeometry(w * u, h * u), this.shader({ depthTest: false, depthWrite: false, uniforms: { uMap: { value: t }, uW: { value: 0 }, uA: { value: 1 } }, vertexShader: "varying vec2 q;void main(){q=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "uniform sampler2D uMap;uniform float uW,uA;varying vec2 q;void main(){vec4 c=texture2D(uMap,q);if(c.a<.5)discard;gl_FragColor=vec4(mix(c.rgb,vec3(1.),uW),uA);}" }), o.order ?? 24); }
  shadow(w, h) {
    const m = this.add(new T.PlaneGeometry(w * 1.5, h * 1.5), this.shader({ depthWrite: false, uniforms: { uA: { value: 0 }, uS: { value: new T.Vector2(w, h) }, uBl: { value: .16 } }, vertexShader: "varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: "varying vec2 p;uniform vec2 uS;uniform float uA,uBl;void main(){vec2 b=abs(p)-uS*.5+.1;float d=length(max(b,0.))+min(max(b.x,b.y),0.)-.1;gl_FragColor=vec4(.05,.05,.04,uA*smoothstep(uBl,-uBl*1.2,d));}" }), -5); m.visible = false; return m;
  }
  /** The cards' corners: the page's own, when it says (`corner`, as a part of the card's width). */
  round(glsl) { return this.corner ? glsl.replaceAll(".062", this.corner.toFixed(4)) : glsl; }
  /** Where card i ends: the lesson's row. The page can say where its own cards are (`place(i)` → a pose, or nothing). */
  row(i) { const at = this.place?.(i); if (at) return at; const c = i % this.cols, r = Math.floor(i / this.cols), k = this.rowS, inRow = r === this.rows - 1 ? this.n - r * this.cols : this.cols; void inRow; return pose((c - (this.cols - 1) / 2) * k * 1.12, ((this.rows - 1) / 2 - r) * k * 1.4 * 1.1, 0, 0, 0, 0, k); }
  fan(i, s = 2.3, R = 7, y = 0) { const a = (i - (this.n - 1) / 2) * Math.min(.2, 1.15 / this.n); return { p: V(Math.sin(a) * R, Math.cos(a) * R - R + y, i * .05), q: Q(0, 0, -a), s }; }
  /** Day (1): the page's own light table. Night (0): the opening's dark. */
  day(k, near = this.pal[0], far = near.clone().multiplyScalar(.35), tint = this.pal[1]) { this.dayK = k; const u = this.bg.material.uniforms; u.uA.value.copy(near); u.uB.value.copy(far); u.uDay.value = k; u.uTint.value.copy(tint); }
  card(i, a, o = {}) { const c = this.cards[i]; c.visible = true; put(c, a); for (const k in o) c.u["u" + k[0].toUpperCase() + k.slice(1)].value = o[k]; return c; }
  /** Cards fly from where they are (`from(i)`) to the row, `opt.a`…: the last act of every opening. (`turn(i)`: which goes when.) */
  land(t, from, { a, d = .8, gap = .07, arc = 1.2, spin = 0, o = {}, ease = E.io, turn = (i) => i } = {}) {
    const g = Math.min(gap, .5 / this.n); let done = true;
    for (let i = 0; i < this.n; i++) {
      const b = a + turn(i) * g, k = seg(t, b, b + d), e = ease(k); if (k <= 0) { done = false; continue; }
      const f = from(i), r = this.row(i), m = mixPose(f, r, e, arc); if (spin) m.q.multiply(Q(0, spin * (1 - e) * Math.PI * 2, 0));
      const settle = k >= 1 ? 0 : 1 - e; const c = this.card(i, m, { lit: settle, gloss: settle * .8, edge: (o.edge || 0) * settle, bend: Math.sin(k * Math.PI) * .5, heat: 0, white: 0, alpha: 1, curl: 0 });
      this.cardShadow(c, e * this.dayK, m.p.z);
    }
    return done;
  }
  cardShadow(c, a, z = 0) { c.sh.visible = a > .01; c.sh.position.set(c.position.x + .03 + z * .1, c.position.y - .07 - z * .2, -.12); c.sh.scale.setScalar(c.scale.x); c.sh.quaternion.copy(c.quaternion); c.sh.material.uniforms.uA.value = a * .2; c.sh.material.uniforms.uBl.value = .05 + z * .06; }
  /** The pack picked up from the table: 0 → `up` s. Returns its pose. */
  lift(t, up = .6) { const k = E.back(seg(t, 0, up)); const a = pose(0, lerp(-.0, .05, k) + Math.sin(t * 1.6) * .03 * k, k * 1.7, Math.sin(k * Math.PI) * -.18, Math.sin(t * 1.3) * .05 * k, 0, lerp(.76, 1, k)); if (this.pack) put(this.pack, a); return a; }
  /** One moment. `effect.warp(t)` bends the clock (slow a beat down); `effect.film` = { a, b, fps, sub } shows that stretch at a film's rate, each frame a real open shutter. */
  draw(real) {
    const f = this.effect, w = (x) => { this.real = x; return f.warp ? f.warp(x) : x; }, F = f.film;
    if (F && real >= F.a && real < F.b) {
      const q = Math.floor(real * F.fps + 1e-4), n = F.sub || 10; if (this.held === q) return; if (!this.acc) this.acc = new T.WebGLRenderTarget(this.W, this.H, { type: T.HalfFloatType, depthBuffer: false });
      for (let i = 0; i < n; i++) { const t = w((q + (i / n) * .5) / F.fps); this.frame(t); this.mAdd.uniforms.t.value = this.rt.texture; this.mAdd.uniforms.k.value = 1 / n; if (!i) { this.r.setRenderTarget(this.acc); this.r.setClearColor(0, 0); this.r.clear(); } this.qm.material = this.mAdd; this.r.setRenderTarget(this.acc); this.r.render(this.qs, this.qc); }
      this.finish(q / F.fps, this.acc.texture); this.held = q; return;
    }
    this.held = null; const t = w(real); this.frame(t); this.finish(t, this.rt.texture);
  }
  frame(t) {
    const P = this.post; Object.assign(P, { bloom: .55, chroma: 0, radial: 0, vig: 0, flash: 0, cx: .5, cy: .5, wave: 0, waveR: 0, grain: 0, pix: 0, crt: 0, dof: 0, focus: CZ, range: 6 }); P.flashCol.set("#ffffff");
    this.cam.position.set(0, 0, CZ); this.cam.up.set(0, 1, 0); this.cam.fov = FOV; this.cam.lookAt(0, 0, 0); this.bg.material.uniforms.uY.value = 0; this.bg.visible = true;
    for (const c of this.cards) { c.visible = false; c.sh.visible = false; const u = c.u; u.uHeat.value = u.uEdge.value = u.uGloss.value = u.uLit.value = u.uBend.value = u.uCurl.value = u.uWhite.value = u.uAsh.value = 0; u.uAlpha.value = 1; u.uTime.value = t; u.uAmb.value.setRGB(1, 1, 1); c.renderOrder = 6; }
    if (this.pack) { this.pack.visible = true; const u = this.pack.u; u.uTime.value = t; u.uAlpha.value = 1; u.uDim.value = 1; u.uK.value = u.uK2.value = 0; u.uPuff.value = .34; u.uLit.value = .55; }
    this.packShadow.visible = true; this.day(1); this.fx.traverse((o) => { if (o.material?.uniforms?.uTime) o.material.uniforms.uTime.value = t; });
    this.run(t);
    // The pack's own shadow on the table, while there is a table.
    const ps = this.packShadow, up = seg(t, 0, .5); ps.material.uniforms.uA.value = .26 * this.dayK * (1 - up) * (t < 1 ? 1 : 0); ps.visible = t < .5; ps.position.set(.12 + up * .4, -.18 - up * .6, -.3); ps.scale.setScalar(lerp(.76, 1.05, up)); ps.material.uniforms.uBl.value = .25 + up * .5;
    this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld();
    if (this.pre) this.pre(t); if (this.mirror?.on) this.drawMirror();
    const r = this.r; r.setRenderTarget(this.rt); r.setClearColor(0, 1); r.clear(); r.render(this.scene, this.cam);
  }
  finish(t, pic) {
    const P = this.post, r = this.r, pass = (m, to) => { this.qm.material = m; r.setRenderTarget(to); r.render(this.qs, this.qc); };
    if (this.rtD && P.dof > .0004) { const d = this.mDof.uniforms; d.t.value = pic; d.z.value = this.rt.depthTexture; d.px.value.set(1 / this.asp, 1); d.k.value.set(P.focus, P.range, P.dof); pass(this.mDof, this.rtD); pic = this.rtD.texture; }
    this.mPre.uniforms.t.value = pic; this.mPre.uniforms.px.value.set(1 / this.W, 1 / this.H); pass(this.mPre, this.mips[0].a);
    for (let i = 1; i < 6; i++) { const s = this.mips[i - 1]; this.mDown.uniforms.t.value = s.a.texture; this.mDown.uniforms.px.value.set(1 / s.w, 1 / s.h); pass(this.mDown, this.mips[i].a); }
    let last = this.mips[5].a; for (let i = 4; i >= 0; i--) { const s = this.mips[i + 1]; const u = this.mUp.uniforms; u.t.value = last.texture; u.t2.value = this.mips[i].a.texture; u.px.value.set(1 / s.w, 1 / s.h); pass(this.mUp, this.mips[i].b); last = this.mips[i].b; }
    const u = this.mOut.uniforms; u.t.value = pic; u.b.value = last.texture; u.asp.value = this.asp; u.tm.value = t; u.c0.value.set(P.cx, P.cy); for (const k of ["bloom", "chroma", "radial", "vig", "flash", "wave", "waveR", "grain", "pix", "crt"]) u[k].value = P[k]; u.flashCol.value.copy(P.flashCol);
    pass(this.mOut, null);
  }
  /** Everything behind everything: a picture by direction, so it has no edge at any shape of window. `glsl` gives vec3 look(vec3 d); alpha = uA. */
  sky(glsl, uniforms = {}, order = -900) {
    const u = { uCam: { value: V() }, uM: { value: new T.Matrix4() }, uA: { value: 1 }, uC1: { value: this.pal[1] }, uC2: { value: this.pal[2] }, uC3: { value: this.pal[3] }, uD: { value: this.pal[0] }, ...uniforms };
    const m = this.add(new T.PlaneGeometry(2, 2), this.shader({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: "uniform mat4 uM;uniform vec3 uCam;varying vec3 vD;varying vec2 vS;void main(){vS=position.xy;vec4 w=uM*vec4(position.xy,1.,1.);vD=w.xyz/w.w-uCam;gl_Position=vec4(position.xy,0.,1.);}", fragmentShader: `uniform vec3 uCam,uC1,uC2,uC3,uD;uniform float uA,uTime;varying vec3 vD;varying vec2 vS;${NOISE}${glsl}\nvoid main(){gl_FragColor=vec4(look(normalize(vD)),uA);}` }), order);
    m.noMirror = true; m.u = m.material.uniforms; m.aim = () => { const c = this.cam; c.updateMatrixWorld(); c.updateProjectionMatrix(); m.u.uCam.value.copy(c.position); m.u.uM.value.copy(c.matrixWorld).multiply(c.projectionMatrixInverse); }; return m;
  }
  /** A picture painted once, at load: GLSL `vec4 paint(vec2 uv)` (or by direction with `round`: vec4 paint(vec3 d)). Kept while it is wanted. */
  bake(key, w, h, glsl, uniforms = {}, round = true) {
    this.baked ||= new Map(); key += [this.cover.id, w, h].join(); let rt = this.baked.get(key); if (rt) { this.baked.delete(key); this.baked.set(key, rt); return rt.texture; }
    rt = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, generateMipmaps: true, depthBuffer: false, wrapS: round ? T.RepeatWrapping : T.ClampToEdgeWrapping }); rt.texture.anisotropy = 4;
    const m = new T.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { uC1: { value: this.pal[1] }, uC2: { value: this.pal[2] }, uC3: { value: this.pal[3] }, uD: { value: this.pal[0] }, ...uniforms }, vertexShader: FS, fragmentShader: `#define pow(a,b) pow(max(a,1e-6),b)\nuniform vec3 uC1,uC2,uC3,uD;varying vec2 vUv;${NOISE}${glsl}\nvoid main(){${round ? "float a=(vUv.x-.5)*6.2831853,b=(vUv.y-.5)*3.14159265;gl_FragColor=paint(vec3(sin(a)*cos(b),sin(b),-cos(a)*cos(b)));" : "gl_FragColor=paint(vUv);"}}` });
    this.qm.material = m; this.r.setRenderTarget(rt); this.r.render(this.qs, this.qc); this.r.setRenderTarget(null); m.dispose(); this.baked.set(key, rt); if (this.baked.size > 6) { const k = this.baked.keys().next().value; this.baked.get(k).dispose(); this.baked.delete(k); } return rt.texture;
  }
  /** GLSL to read a round `bake`: vec4 pano(sampler2D, vec3 d, float blur). */
  static PANO = "vec4 pano(sampler2D m,vec3 d,float l){d=normalize(d);return textureLod(m,vec2(atan(d.x,-d.z)/6.2831853+.5,asin(clamp(d.y,-1.,1.))/3.14159265+.5),l);}";
  /** The cover's picture as a sampler's GLSL: card i's face at uv q (atlas 4 × 3). */
  static ATLAS = "vec2 at12(float i,vec2 q){float r=floor(i/4.);return vec2((i-r*4.+q.x)/4.,1.-(r+1.-q.y)/3.);}";
  dust(n, opt = {}) { // soft points, placed by GLSL: vec4 place(vec4 seed, float t) → position + size; vec4 tint(vec4 seed,float t)
    const g = new T.BufferGeometry(), s = new Float32Array(n * 4), p = new Float32Array(n * 3); for (let i = 0; i < n * 4; i++) s[i] = this.rng(); g.setAttribute("position", new T.BufferAttribute(p, 3)); g.setAttribute("seed", new T.BufferAttribute(s, 4));
    const u = { uPx: { value: 1 }, uK: { value: 0 }, uK2: { value: 0 }, uC1: { value: this.pal[1] }, uC2: { value: this.pal[2] }, uC3: { value: this.pal[3] }, ...opt.uniforms };
    const m = this.shader({ depthWrite: false, blending: opt.normal ? T.NormalBlending : T.AdditiveBlending, uniforms: u, vertexShader: `attribute vec4 seed;uniform float uTime,uPx,uK,uK2;uniform vec3 uC1,uC2,uC3;varying vec4 vC;${NOISE}${opt.glsl}
      void main(){vec4 a=place(seed,uTime);vC=tint(seed,uTime);vec4 m=modelViewMatrix*vec4(a.xyz,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(${(opt.cap || this.effect.cap || 90).toFixed(1)},a.w*uPx/max(.1,-m.z));if(vC.a<=.001||a.w<=0.)gl_Position=vec4(2.,2.,2.,1.);}`,
      fragmentShader: opt.frag || "varying vec4 vC;void main(){float d=length(gl_PointCoord-.5)*2.;float a=pow(max(0.,1.-d),1.6);gl_FragColor=vec4(vC.rgb,vC.a*a);}" });
    m.uniforms.uPx.value = this.H / 2 / Math.tan(FOV * Math.PI / 360); const pts = new T.Points(g, m); pts.frustumCulled = false; pts.renderOrder = opt.order ?? 20; this.fx.add(pts); this.own(g); this.own(m); pts.u = m.uniforms; return pts;
  }
}
