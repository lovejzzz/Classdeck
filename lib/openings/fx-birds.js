// 化鸟 — the cover comes apart into paper birds: each square of print folds itself and joins the flock.
import { T, E, seg, lerp, bump, put, pose, V, Q, PWs, PHs, CZ, NOISE } from "./engine.js";
const GX = 22, GY = 30;
export default {
  id: "birds", name: "化鸟", en: "Flock", dur: 7.2, peak: 3.35, cover: "waves", film: { a: .95, b: 5.2, fps: 30, sub: 14 },
  line: "封面裂成 660 只纸鸟，绕着卡片盘旋。几只贴着镜头一掠而过，整段用 30 帧的电影快门，快的地方真的会糊。",
  build(S) {
    const { pack } = S, g = new T.InstancedBufferGeometry();
    // A wing each side in two parts (inner, outer), which lie flat as the square of print; a body and tail that appear as it folds.
    const P = [], I = []; for (const sd of [-1, 1]) { const b = P.length / 3; for (const x of [0, .5, 1]) for (const y of [1, -1]) P.push(sd * x, y, sd * .1); I.push(b, b + 1, b + 2, b + 2, b + 1, b + 3, b + 2, b + 3, b + 4, b + 4, b + 3, b + 5); }
    { const b = P.length / 3; for (const [x, y] of [[0, .62], [-.085, .15], [.085, .15], [0, -.3], [-.17, -.78], [.17, -.78], [0, -.64]]) P.push(x, y, 9); I.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 3, b + 4, b + 6, b + 3, b + 6, b + 5); }
    g.setAttribute("position", new T.BufferAttribute(new Float32Array(P), 3)); g.setIndex(I);
    const c = new Float32Array(GX * GY * 4); for (let i = 0; i < GX * GY; i++) { c[i * 4] = ((i % GX) + .5) / GX; c[i * 4 + 1] = (Math.floor(i / GX) + .5) / GY; c[i * 4 + 2] = S.rng(); c[i * 4 + 3] = S.rng(); } g.setAttribute("cell", new T.InstancedBufferAttribute(c, 4)); g.instanceCount = GX * GY;
    const u = { uMap: { value: S.tex[S.cover.id] }, uPk: { value: new T.Matrix4() }, uPaper: { value: new T.Color(S.cover.paper) }, uC1: { value: S.pal[1] }, uSkyA: { value: V() }, uFade: { value: 1 } };
    const mat = (hero) => ({ uniforms: hero ? { ...u, uCamP: { value: S.cam.position } } : u, vertexShader: `${hero ? "#define HERO\n" : ""}attribute vec4 cell;uniform float uTime;uniform mat4 uPk;varying vec2 vUv;varying vec3 vN,vP;varying float vA;varying vec2 vQ;${NOISE}
      float go(vec4 c){return .85+(c.x*.5+(1.-c.y)*.55)*.95+c.z*.28;}
      vec3 home(vec4 c){vec2 q=c.xy*2.-1.;float b=pow(max(0.,1.-pow(abs(q.x),2.6)),.62)*smoothstep(0.,.2,c.y)*smoothstep(0.,.24,1.-c.y);return (uPk*vec4((c.x-.5)*${PWs},(c.y-.5)*${PHs},b*.34,1.)).xyz;}
      
#ifdef HERO
      uniform vec3 uCamP;float go2(vec4 c){return c.x;}
      // Past the lens: from far off on one side, an arm's length from the glass, and gone over the other shoulder.
      vec3 path(vec4 c,float t){float u=(t-c.x)/(1.25+.3*fract(c.w*7.));float s=c.y;vec3 a=vec3(-s*(9.+3.*c.z),-2.5+4.*c.w,2.),b=vec3(-s*2.2,(c.w-.5)*1.2-.3,12.2+.8*c.z),d=vec3(s*.9,(c.w-.5)*1.6+.2,12.9+.6*c.z),e=vec3(s*8.5,1.6+c.z*2.,14.6);float k=1.-u;return a*k*k*k+3.*b*k*k*u+3.*d*k*u*u+e*u*u*u;}
#else
      vec3 path(vec4 c,float t){float a=max(0.,t-go(c));vec3 h=home(c);float k=smoothstep(0.,1.,a/1.35);float th=c.z*6.283+a*(1.75+.5*c.w)+2.;float R=3.4+2.9*c.w+.8*sin(a*1.3+c.z*20.);vec3 v=vec3(cos(th)*R*1.25,sin(th*1.+c.w*6.)*1.7+sin(a*1.9+c.z*9.)*.7,sin(th)*R*.95);vec3 p=mix(h,v,k)+vec3(0.,.6,1.6)*sin(k*3.14)*(.5+c.w);float x=max(0.,t-4.4-c.w*.35);p+=vec3(7.,8.,9.)*x*x*vec3(.6+c.z,1.,.7+c.w);return p;}
#endif
      void main(){
#ifdef HERO
 float a=uTime-cell.x;float f=1.;if(a<0.||a>1.55){gl_Position=vec4(9.);return;}
#else
 float a=max(0.,uTime-go(cell));float f=smoothstep(0.,.35,a);
#endif
 vec2 q=position.xy;if(position.z>5.)q=q*.4;
#ifdef HERO
 vUv=vec2(.28+.44*cell.z,.24+.5*cell.w)+q*vec2(.16,.115);
#else
 vUv=cell.xy+q*vec2(.5/float(${GX}),.5/float(${GY}))*1.02;
#endif
 vQ=position.xy;
       vec2 hs=vec2(${PWs}/float(${GX}),${PHs}/float(${GY}))*.5*1.02;q=position.xy;vec3 sq=vec3(q*hs,0.);float body=step(5.,position.z);float sd=body>.5?0.:sign(position.z);float w=abs(q.x);if(body>.5)sq=vec3(0.);
#ifdef HERO
 float ph=a*6.5+cell.w*20.;
#else
 float ph=a*(12.+cell.z*5.)+cell.w*20.;
#endif
 float glide=smoothstep(.55,.95,sin(a*1.6+cell.z*17.));float fl=mix(sin(ph),.25,glide),f2=mix(sin(ph-.95),.1,glide);float a1=mix(0.,.18+fl*.75,f),a2=a1+mix(0.,-.12+f2*.55,f);
       
#ifdef HERO
 float S=1.05+.35*cell.w;
#else
 float S=.40+.13*cell.w;
#endif
 float up=step(0.,q.y);vec2 ch=w<.25?vec2(.24,-.22):w<.75?vec2(.33,-.08):vec2(-.06,-.13);float x1=min(w,.5)*1.1,x2=max(0.,w-.5)*1.5;vec3 bd=body>.5?vec3(q.x*S,q.y*S,.012):vec3(sd*(x1*cos(a1)+x2*cos(a2))*S,mix(ch.y,ch.x,up)*S,(x1*sin(a1)+x2*sin(a2))*S);float ang=w>.6?a2:a1;
       vec3 p0=path(cell,uTime),p1=path(cell,uTime+.03);vec3 vel=p1-p0;vec3 F=normalize(mix((uPk*vec4(0.,1.,0.,0.)).xyz,vel*30.+vec3(0.,.001,0.),f));vec3 U0=normalize(mix((uPk*vec4(0.,0.,1.,0.)).xyz,vec3(0.,1.,0.)-cross(F,vec3(0.,1.,0.))*.0+vec3(-p0.x,2.,-p0.z)*.25,f));
#ifdef HERO
 U0=normalize(vec3(-cell.y*.25,.45+.5*sin(a*3.+cell.w*9.),.9));
#endif
 vec3 X=normalize(cross(F,U0));vec3 U=cross(X,F);mat3 B=mat3(X,F,U);
       vec3 l=mix(sq,bd,f);vec3 p=p0+B*l;vec3 nl=normalize(mix(vec3(0.,0.,1.),vec3(-sd*sin(ang),0.,cos(ang)),f));vN=normalize(mat3(viewMatrix)*(B*nl));vA=f;vec4 m=viewMatrix*vec4(p,1.);vP=m.xyz;gl_Position=projectionMatrix*m;}`,
      fragmentShader: `${hero ? "#define HERO\n" : ""}varying vec2 vQ;${NOISE}uniform sampler2D uMap;uniform vec3 uPaper,uC1;uniform float uFade;varying vec2 vUv;varying vec3 vN,vP;varying float vA;void main(){vec4 c=texture2D(uMap,vUv);if(vA<.02&&c.a<.3)discard;c.rgb=mix(uPaper,c.rgb,c.a);float dk=1.-smoothstep(.02,.22,dot(uPaper,vec3(.3,.6,.1)));c.rgb=mix(c.rgb,uC1,dk*vA*(.30+.45*step(.55,fract(vUv.x*22.*.37+vUv.y*30.*.61))));vec3 n=normalize(vN);if(!gl_FrontFacing){n=-n;c.rgb=mix(c.rgb,uPaper*1.05,.3*vA);}vec3 L=normalize(vec3(-.4,.7,.6));float d=clamp(.72+.46*dot(n,L),.5,1.16);
#ifdef HERO
 float fib=vn(vQ*vec2(90.,24.))*.5+vn(vQ*210.)*.5;c.rgb*=(.90+.2*fib)*.97;float cr=min(abs(abs(vQ.x)-.5),abs(abs(vQ.x)-.02));c.rgb*=1.-.30*exp(-cr*90.);c.rgb+=.14*exp(-abs(cr-.02)*90.);
#endif
 vec3 k=c.rgb*mix(1.,d,vA);k+=c.rgb*vec3(1.,.86,.62)*vA*.42*pow(max(0.,dot(-n,normalize(vec3(.15,.55,-.8)))),1.5);k=mix(k,uC1*.6+.4,smoothstep(22.,34.,-vP.z)*.4);
#ifdef HERO
 gl_FragColor=vec4(k,smoothstep(.12,.4,-vP.z));
#else
 gl_FragColor=vec4(k,uFade*smoothstep(.5,2.,-vP.z));
#endif
}` });
    const birds = S.add(g, S.shader(mat(false)), 5);
    // The ones that nearly touch the glass: [when, side], each cut from a bigger piece of the print.
    const HP = [[1.75, 1], [2.25, -1], [2.42, -1], [2.95, 1], [3.4, -1], [3.55, 1], [3.95, 1], [4.1, -1]], gh = new T.InstancedBufferGeometry(); gh.setAttribute("position", g.attributes.position); gh.setIndex(I); gh.setAttribute("cell", new T.InstancedBufferAttribute(new Float32Array(HP.flatMap(([a, b]) => [a, b, S.rng(), S.rng()])), 4)); gh.instanceCount = HP.length; const heroes = S.add(gh, S.shader(mat(true)), 30);
    const air = S.sky(`uniform vec3 uA1,uB1;vec3 look(vec3 d){vec2 p=d.xy/max(.2,-d.z);float r=length(p-vec2(.10,.17));float a=atan(p.y-.17,p.x-.10);vec3 c=mix(uB1,uA1,exp(-r*2.6));float cl=smoothstep(.42,.85,fbm(vec2(p.x*2.2-uTime*.03,p.y*7.+fbm(p*3.)*1.6)));c=mix(c,vec3(1.,.98,.95),cl*.42);c+=vec3(1.,.93,.8)*(.34*exp(-r*5.)+.12*smoothstep(.45,.9,vn(vec2(a*9.,uTime*.12)))*exp(-r*1.8));return c;}`, { uA1: { value: S.pal[1].clone().lerp(new T.Color("#ffffff"), .68) }, uB1: { value: S.pal[2].clone().lerp(new T.Color("#ffffff"), .16) } }, -800);
    const plume = S.dust(420, { normal: true, glsl: `vec4 place(vec4 s,float t){float a=t-1.-s.x*1.6;if(a<0.||a>2.6)return vec4(0.);vec3 p=vec3((s.y-.5)*4.,(s.z-.5)*5.,1.);p+=vec3(sin(a*2.+s.w*20.)*.8+a*(s.y-.5)*2.,-a*.9+.4,s.w*2.*a);return vec4(p,.09*(1.-a/2.6)+.02);} vec4 tint(vec4 s,float t){return vec4(mix(uC1,uC3,step(.5,s.w)),.9);}`, frag: "varying vec4 vC;void main(){vec2 p=gl_PointCoord-.5;if(abs(p.x+p.y*.4)>.22||abs(p.y)>.4)discard;gl_FragColor=vC;}" }); void plume;
    const sky = S.pal[1].clone().lerp(new T.Color("#ffffff"), .55), sky2 = S.pal[2].clone().lerp(new T.Color("#ffffff"), .22);
    return (t) => {
      const on = E.sin(seg(t, .15, .9)), dawn = E.io(seg(t, 5.05, 5.9)); S.day(1 - on + dawn, sky, sky2); S.bg.material.uniforms.uY.value = -.2;
      const a = S.lift(t); a.q.multiply(Q(-.12 * on, .22 * on, 0)); put(pack, a); pack.updateMatrixWorld(); u.uPk.value.copy(pack.matrixWorld); pack.visible = t < .85; birds.visible = t >= .85 && t < 6; heroes.visible = t > 1.8 && t < 5.7; S.post.bloom = .25;
      const c = bump(t, 1.2, 2.4, 3.6, 5); S.cam.position.set(Math.sin(t * .8) * 1.6 * c, .9 * c, CZ + .3 * c); { const q = Math.floor((S.real ?? t) * 30), w = .010 * c; S.cam.position.x += Math.sin(q * 12.9) * w; S.cam.position.y += Math.sin(q * 7.3) * w; } S.cam.lookAt(0, 0, 0); air.u.uA.value = on * (1 - dawn); air.visible = on > 0 && dawn < 1; air.aim(); S.post.grain = .045 * on * (1 - dawn); S.post.vig = .30 * on * (1 - dawn);
      // The cards stand in the eye of the flock, turning together.
      const N = S.n, ring = (i) => { const k = E.io(seg(t, 1.75, 3.0)), th = (i / N) * Math.PI * 2 + (1 - E.io(seg(t, 2.0, 4.8))) * -4.4, r = N === 1 ? 0 : 1.9 + N * .06; const fan = S.fan(i, 2.5, 9, .0); const x = Math.sin(th) * r * 1.35, z = Math.cos(th) * r; const p = { p: V(x, Math.sin(t * 1.4 + i * 1.3) * .22, z), q: Q(0, th * .92 > Math.PI ? th - Math.PI * 2 : th, 0), s: 1.9 }; const st = pose(0, 0, .5 + i * .015, -.12, .22, 0, 3.0); void fan; return { p: st.p.clone().lerp(p.p, k), q: st.q.clone().slerp(p.q, k), s: lerp(st.s, p.s, k) }; };
      if (t > 1) for (let i = 0; i < N; i++) S.card(i, ring(i), { lit: .55, gloss: .35 });
      if (t > 5.15) S.land(t, ring, { a: 5.2, d: .95, arc: 1 });
    };
  },
};
