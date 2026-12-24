// New Year — a red and gold pack breaks out of a lake on the last night of the year. It waits over it (S.ny.go = null) and leans
// with the pointer; pressed, its seal burns like a fuse, it goes up as a rocket, the year opens in the sky, and nine
// shells each let a collector card down. Afterwards the night stays, with a few quiet shells far off.
// The clock here never stops: S.ny.go is when it was pressed, S.ny.fin when the cards were collected.
import { T, E, seg, lerp, bump, put, V, Q, pose, PW, PH, CZ, NOISE, STRIP } from "./engine.js";
import { packSheets, yearPoints } from "./ny-art.js";

const LAKE = -2.5, EYE = -1.25; // the water, and the eye's height over it (the horizon)
const UP = 1.55, BOOM = 2.65, FIRST = 4.0, GAP = .17; // seconds after the press: it leaves, it bursts, the first card's shell
export const LANDED = 7.9;
// Up out of the water (seconds after S.ny.in): what drives it, when its top breaks the surface, when it's clear of it, and when it can be pressed.
const PUSH = .85, BREAK = PUSH + .165, CLEAR = PUSH + .53, DEEP = -5.6, HANG = .55, S0 = .78;
export const RISEN = 2.1;
/** Its light is seen coming up through the water for this long before it breaks the surface. */
const COMES = 3.1;
const leap = (x) => (x <= 0 ? 0 : 1 - Math.exp(-2.6 * x) * (Math.cos(3.2 * x) + .8125 * Math.sin(3.2 * x)));
const LEAP = `float leap(float x){return x<=0.?0.:1.-exp(-2.6*x)*(cos(3.2*x)+.8125*sin(3.2*x));}float packY(float b){return mix(${DEEP.toFixed(2)},${HANG.toFixed(2)},leap(b+${(BREAK - PUSH).toFixed(3)}));}`;
/** What is heard, and when (seconds after the press). */
export const CUES = [["tear", .02], ["away", UP - .35], ["burst", BOOM - .5], ["music", BOOM]];
/** The splash (seconds after S.ny.in): its recording has the water break .9 in. */
export const WET = BREAK - .9;
const SHOW = `uniform float uGo;uniform vec3 uTint[9];`;

const effect = {
  id: "newyear", dur: LANDED, peak: BOOM + .2, cap: 160, font: "serif", ownPack: true,
  build(S) {
    const N = S.n, wide = Math.min(1, S.asp / 1.45), go = { value: 0 }, fin = { value: 1e6 }, glow = { value: 0 }, glowAt = { value: V(0, .2, 0) }, glowCol = { value: new T.Color("#ffb45a") };
    const tints = { value: Array.from({ length: 9 }, (_, i) => S.cards[i % N].tint.clone()) };
    // —— The night: hills around the lake, a town on its far shore.
    S.cards.forEach((c) => { c.noMirror = true; }); // (The page's own cards have no reflection: one that stops as they take over looks false.)
    const sky = S.sky(`uniform float uGl;uniform vec3 uGp,uGc;
      float ridge(float x,float k){return fbm(vec2(x*k,k*1.7))*.7+.3*vn(vec2(x*k*4.3,k));}
      vec3 look(vec3 d){float z=max(.12,-d.z),e=d.y/z,x=d.x/z;vec3 c=mix(vec3(.0085,.0135,.040),vec3(.0010,.0018,.0085),smoothstep(0.,.36,e));
        c+=vec3(.085,.036,.020)*exp(-max(e,0.)*17.)*(.6+.8*fbm(vec2(x*3.,1.)));
        c+=uGc*uGl*exp(-length(vec2(x-uGp.x,(e-uGp.y)*1.15))*6.2)*(.30+.9*fbm(vec2(x,e)*7.+uTime*.05))*vec3(.21,.15,.13);
        vec2 g=vec2(x,e)*92.;vec2 id=floor(g);float h=h21(id);vec2 o=fract(g)-.5-(vec2(h21(id+3.),h21(id+9.))-.5)*.7;c+=vec3(.75,.85,1.)*step(.93,h)*smoothstep(.09,.0,length(o))*(.25+1.1*pow(h21(id+5.),4.))*(.75+.25*sin(uTime*(1.+h*2.)+h*90.))*smoothstep(.05,.2,e);
        for(int i=0;i<3;i++){float f=float(i),k=3.1+f*1.9,y=(.085-.024*f)*(.35+1.1*ridge(x+f*3.7+.4,k))*smoothstep(-.12,.45,abs(x)+.16-f*.03);float a=smoothstep(y+.0014,y-.0014,e);vec3 q=mix(vec3(.0052,.0072,.019),vec3(.0012,.0018,.0055),f*.5);q+=uGc*uGl*(.010-.003*f)*exp(-abs(x-uGp.x)*3.5)*(1.+2.2*smoothstep(y-.022,y,e));q+=vec3(.05,.022,.011)*exp(-max(e,0.)*70.)*(.4+f*.3);c=mix(c,q,a);}
        vec2 t=vec2(x*330.,e*330.);t.y+=(h11(floor(t.x)+.5)-.5)*.9;t.x+=(h11(floor(t.y)+40.)-.5)*.7;vec2 ti=floor(t);float th=h21(ti+31.),dens=smoothstep(.34,.72,fbm(vec2(x*7.,8.)));float hi=(1.2+4.5*vn(vec2(x*26.,4.)))*dens;
        if(ti.y>=0.&&ti.y<hi){float w=step(.60,th)*smoothstep(.40,.08,length((fract(t)-.5)+(vec2(h21(ti+2.),h21(ti+5.))-.5)*.35));c+=mix(vec3(1.7,.92,.38),vec3(1.2,1.15,1.),step(.86,h21(ti+7.)))*w*(.35+1.3*th*th)*(.85+.15*sin(uTime*2.*th+th*80.));}
        return c;}`, { uGl: glow, uGp: { value: V() }, uGc: glowCol }, -900); sky.noMirror = false;
    // —— The lake.
    const mir = S.mirrorAt(LAKE, 1.4), geo = new T.PlaneGeometry(260, 150); geo.rotateX(-Math.PI / 2); geo.translate(0, LAKE, CZ - 74); S.mirror.sky = sky;
    const lake = S.add(geo, S.shader({ depthWrite: false, uniforms: { ...mir, uCam: { value: V() }, uRip: { value: new T.Vector4() }, uBr: { value: new T.Vector4(0, .4, -9, 0) } }, vertexShader: "uniform mat4 uMirM;varying vec3 w;varying vec4 m;void main(){w=position;m=uMirM*vec4(position,1.);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}", fragmentShader: `uniform sampler2D uMir;uniform vec3 uCam;uniform vec4 uRip,uBr;uniform float uTime;varying vec3 w;varying vec4 m;${NOISE}
      float wave(vec2 p){return fbm(p*vec2(.55,1.5)+vec2(uTime*.05,uTime*.16))*1.1+.34*fbm(p*vec2(2.,4.6)-vec2(uTime*.12,uTime*.21));}
      void main(){vec3 v=w-uCam;float far=length(v);v/=far;vec2 p=w.xz;float e=.05+far*.006;float h=wave(p),hx=wave(p+vec2(e,0.))-h,hz=wave(p+vec2(0.,e))-h;vec2 n=vec2(hx,hz)/e;float calm=1./(1.+far*.045);
        // Rings from what comes up out of the water (uRip: where, since when, how strongly).
        float ring=0.;if(uRip.w>0.){vec2 q=p-uRip.xy;float s=length(vec2(max(0.,abs(q.x)-.42),q.y)),fr=uRip.z*.62;float g=cos(s*15.-uRip.z*7.5)*exp(-s*1.15)*smoothstep(fr,fr-.6,s)*smoothstep(0.,.10,s)*uRip.w;n+=normalize(q+1e-4)*g*1.3;ring=max(0.,g);}
        // Where the pack comes up (uBr: where, seconds since it broke the surface, how strongly): the water swells and reddens over it, bursts, and runs out in rings.
        vec3 lit=vec3(0.);float foam=0.;if(uBr.w>0.){float b=uBr.z;vec2 q=p-uBr.xy;q.x-=clamp(q.x,-1.15,1.15);float s=length(q);vec2 o=q/(s+1e-3);float pre=smoothstep(-.85,-.02,b)*(1.-smoothstep(0.,.16,b));
          n+=o*pre*pre*2.6*s*exp(-s*s*1.5);n+=vec2(vn(p*7.+uTime*3.)-.5,vn(p*7.-uTime*3.+9.)-.5)*pre*1.3*exp(-s*1.1);
          // Before that, its light on the way up from the deep: what the eye sees of it is bent by the surface and dimmed by the water it has yet to pass, so it's a dark red blur at first, and then nearer, brighter, clearer.
          if(b>-${COMES.toFixed(2)}&&b<.6){float k=clamp(1.+b/${COMES.toFixed(2)},0.,1.),deep=mix(5.6,.03,pow(k,1.7));vec3 rd=refract(v,normalize(vec3(-n.x*.12,1.,-n.y*.12)),.75),d=vec3(uBr.x,${LAKE}-deep,uBr.y)-w;float s0=dot(d,rd);vec3 o3=rd*max(s0,0.)-d;o3.x-=clamp(o3.x,-.98,.98);o3.y-=clamp(o3.y,-2.4,0.);
            o3.x*=.8;o3.z+=(vn(p*vec2(3.2,5.)+uTime*1.3)-.5)*.75*smoothstep(1.6,.1,deep);float g=sqrt(dot(o3,o3)+.05+.05*deep),way=max(s0,0.)+g;lit+=vec3(1.05,.40,.15)*exp(-way*vec3(.17,.62,1.05))*(1.57+atan(s0/g))/g*(1.-.9*pow(1.-abs(v.y),4.))*smoothstep(0.,.35,k)*(1.-smoothstep(.02,.45,b))*.30;}
          if(b>0.){float fr=b*2.5,w1=exp(-pow((s-fr)/(.35+b*.55),2.)),w2=exp(-pow((s-fr*.55)/(.3+b*.5),2.)),g=(cos((s-fr)*7.)*w1+.8*cos((s-fr*.55)*11.)*w2)*exp(-b*.62);n+=o*g*1.25*uBr.w;ring=max(ring,g*.8);
            foam=smoothstep(.50,.74,fbm(p*vec2(2.6,4.6)+o*b*-1.2+3.))*(exp(-s*1.25)+.7*w1*exp(-s*.35))*exp(-b*1.25)*1.5*smoothstep(0.,.08,b);          }}
        vec2 u=m.xy/m.w;vec3 r=vec3(0.);for(int i=0;i<6;i++){float k=(float(i)-2.5)/2.5;r+=textureLod(uMir,u+vec2(n.x*.016,n.y*.026+k*.012)*(.35+calm),.6+abs(k)*1.2).rgb;}r/=6.;
        float f=.10+.90*pow(1.-abs(v.y),4.);vec3 c=r*min(1.,f*1.15)*.92+vec3(.0016,.0032,.0078)*(1.+h);c+=vec3(.105,.088,.066)*ring*ring+lit+vec3(.17,.19,.27)*foam;c*=mix(1.,.62,smoothstep(9.,4.5,far));gl_FragColor=vec4(c,1.);}` }), -400); lake.noMirror = true;
    // —— The pack: red lacquered foil, the year stamped in gold.
    const art = packSheets(effect.font), tex = (c, srgb) => { const t = S.own(new T.CanvasTexture(c)); t.colorSpace = srgb ? T.SRGBColorSpace : T.NoColorSpace; t.anisotropy = 8; return t; };
    const burn = { value: -1 }, heat = { value: 0 };
    const pack = S.makePack({ uniforms: { uMap: { value: tex(art.shape, true) }, uPaper: { value: new T.Color("#c9a25c") }, uArt: { value: tex(art.art) }, uBurn: burn, uHeat: heat, uGl: glow, uGc: glowCol, uTurn: { value: new T.Vector2() }, uWet: { value: 0 } }, skin: `uniform sampler2D uArt;uniform float uBurn,uHeat,uGl,uWet;uniform vec3 uGc;uniform vec2 uTurn;
      vec3 room(vec3 r){vec3 c=mix(vec3(.030,.034,.075),vec3(.20,.17,.20),smoothstep(-.5,.9,r.y));float a=r.x+r.y*.32;c+=vec3(1.,.83,.60)*2.5*smoothstep(.20,.03,abs(a-.46));c+=vec3(1.,.90,.74)*1.1*smoothstep(.055,.01,abs(a-.80));c+=vec3(.52,.66,1.)*1.0*smoothstep(.16,.02,abs(a+.62));c+=vec3(1.,.62,.30)*.55*smoothstep(-.25,-.75,r.y);c+=uGc*uGl*1.4*smoothstep(-.2,.9,r.y);return c;}
      void skin(inout vec4 c,vec2 q,vec3 n){float up=vP.y+(${(EYE - LAKE).toFixed(2)})-.05*sin(vP.x*7.+uTime*9.)-.04*vn(vec2(vP.x*9.,uTime*6.));if(up<0.)discard; // (Under the water it isn't seen.)
        if(uSide<0.||!gl_FrontFacing)return;
        vec2 px=vec2(1./1024.,1./1452.);vec2 a=texture2D(uArt,q).rg;float g=smoothstep(.35,.65,a.r);vec2 b=vec2(texture2D(uArt,q+vec2(px.x*1.5,0.)).g-texture2D(uArt,q-vec2(px.x*1.5,0.)).g,texture2D(uArt,q+vec2(0.,px.y*1.5)).g-texture2D(uArt,q-vec2(0.,px.y*1.5)).g);
        float cr=vn(q*vec2(9.,13.))+.5*vn(q*vec2(23.,31.)+4.),cx=vn((q+vec2(.004,0.))*vec2(9.,13.))+.5*vn((q+vec2(.004,0.))*vec2(23.,31.)+4.)-cr,cy=vn((q+vec2(0.,.004))*vec2(9.,13.))+.5*vn((q+vec2(0.,.004))*vec2(23.,31.)+4.)-cr;
        float end=smoothstep(.045,.02,min(q.y,1.-q.y));float rib=sin(q.y*1452.*.42)*end;
        vec3 v=normalize(-vP),m=normalize(n+vec3(-b*1.15,0.)-vec3(cx,cy,0.)*mix(2.2,1.3,g)+vec3(0.,rib*.10,0.)+vec3(uTurn*.55,0.));
        // Wet: the water runs down it in threads and hangs in beads, and lets go.
        float film=0.;if(uWet>.003){vec2 w=vec2(q.x*34.+1.6*vn(vec2(q.x*7.,q.y*5.)),q.y*5.5+uTime*(1.1+1.5*uWet));float a0=vn(w),ax=vn(w+vec2(.22,0.))-a0,th=smoothstep(.70-.36*uWet,.80,a0);vec2 bq=q*vec2(46.,65.),bi=floor(bq);float bh=h21(bi);vec2 bd=fract(bq)-.5-(vec2(h21(bi+4.),h21(bi+7.))-.5)*.5;float br=.16+.22*bh,bl=smoothstep(br,br*.4,length(bd))*step(1.-.55*uWet,h21(bi+11.));film=max(th*uWet,bl);m=normalize(m+vec3(-ax*3.2*th*uWet,0.,0.)+vec3(bd*2.6*bl,0.));}
        vec3 r=reflect(-v,m);vec3 e=room(r);
        float fr=pow(1.-max(dot(m,v),0.),4.);float grain=.93+.14*h21(floor(q*vec2(1024.,1452.)));
        vec3 red=vec3(.27,.0045,.008)*(.45+.65*max(0.,dot(m,normalize(vec3(-.35,.55,.8)))))+e*vec3(.62,.020,.022)*.42+e*(.012+.26*fr);
        vec3 au=vec3(1.,.70,.29)*(e*1.05+.16)*grain;au+=vec3(1.,.9,.7)*pow(max(e.r-1.5,0.),2.)*.30;
        c.rgb=mix(red*(1.-.35*smoothstep(.0,.25,a.g)*(1.-g)),au,g)*uDim;
        c.rgb+=film*(e*e*.20+vec3(.8,.9,1.1)*pow(max(dot(r,normalize(vec3(-.35,.65,.6))),0.),26.)*1.1);c.rgb+=vec3(.30,.36,.48)*exp(-up*16.)*uWet; // the water's edge on it
        if(uBurn>-.5){float top=1.-${(STRIP * 1.02).toFixed(5)},f=uBurn*1.12-.05+(vn(vec2(q.y*90.,uTime*7.))-.5)*.035,d=q.x-f;if(q.y>top+(vn(vec2(q.x*70.,2.))-.5)*.006&&d<0.)discard;float lip=smoothstep(top-.10,top,q.y);
          c.rgb=mix(c.rgb*(1.-.75*exp(-max(d,0.)*26.)*smoothstep(top-.02,top,q.y)),c.rgb,.0);c.rgb+=vec3(6.,2.3,.55)*exp(-abs(d)*42.)*smoothstep(top-.012,top+.004,q.y);c.rgb+=vec3(1.7,.62,.16)*exp(-length(vec2(d,(q.y-top)*1.4))*9.)*.8;
          c.rgb+=vec3(2.6,1.0,.28)*exp(-abs(q.y-top)*130.)*step(d,0.)*exp(d*2.2);c.rgb+=vec3(1.,.50,.18)*lip*step(d,0.)*.22;}
        c.rgb+=vec3(1.9,.62,.16)*uHeat*(g*1.3+.10);}` });
    pack.children.forEach((m) => { m.renderOrder += 4; });
    // —— Water: a sheet of it thrown up around the pack, drops flung off it and drops that run off it, each drawn as long as it moves while a shutter is open.
    const br = { value: -9 }, HW = (PW * S0 * .5).toFixed(3), HH = (PH * S0 * .5).toFixed(3), water = { depthWrite: false, uniforms: { uB: br, uGl: glow, uGc: glowCol } };
    const WET = `vec3 wetlook(vec3 n,vec3 v,float red){vec3 r=reflect(-v,n);float f=.06+.94*pow(1.-max(dot(n,v),0.),4.);vec3 c=mix(vec3(.012,.018,.045),vec3(.10,.11,.20),smoothstep(-.3,.9,r.y));c+=vec3(.30,.13,.06)*exp(-abs(r.y+.02)*9.);c=c*f*3.2+vec3(.030,.037,.066);c+=vec3(.85,.93,1.15)*pow(max(dot(r,normalize(vec3(-.35,.72,.5))),0.),24.)*1.3;c+=vec3(1.,.72,.45)*pow(max(dot(r,normalize(vec3(.6,.25,.6))),0.),40.)*.7;return c+vec3(.42,.045,.03)*red;}`;
    const collar = new T.PlaneGeometry(1, 1, 220, 26), sheet = S.add(collar, S.shader({ ...water, vertexShader: `uniform float uB,uTime;varying vec2 q;varying vec3 vP;varying float vA,vY;${NOISE}
      vec3 at(vec2 u){float th=u.x*6.2831853,te=(1.-u.y)*min(uB,.36),a=max(0.,uB-te),c=cos(th),s=sin(th);float f=vn(vec2(c*2.6+5.,s*2.6+5.))*.6+vn(vec2(c*9.,s*9.)+20.)*.4;float vy=(3.6+4.8*f)*(1.-.62*te/.36)*(1.-.35*abs(c));vec2 o=vec2(c*${HW}*1.02,s*.30);vec2 d=vec2(c*(1.1+1.5*f),s*(1.5+1.2*f));return vec3(o.x+d.x*a*exp(-a*.35),max(${LAKE}-.02,${LAKE}+vy*a-4.6*a*a),.4+o.y+d.y*a);}
      void main(){q=position.xy+.5;vec3 p=at(q);vA=uB;vY=p.y-(${LAKE});vec4 m=modelViewMatrix*vec4(p,1.);vP=m.xyz;gl_Position=uB<=0.||uB>1.7?vec4(2.,2.,2.,1.):projectionMatrix*m;}`, fragmentShader: `uniform float uB,uTime;varying vec2 q;varying vec3 vP;varying float vA,vY;${NOISE}${WET}
      void main(){float x=cos(q.x*6.2831853),z=sin(q.x*6.2831853);vec2 u=vec2(x*4.+z*2.6,q.y*2.4-uB*1.6);float w=fbm(u*vec2(2.4,1.2)),wx=fbm(u*vec2(2.4,1.2)+vec2(.06,0.))-w,wy=fbm(u*vec2(2.4,1.2)+vec2(0.,.06))-w;vec3 n=normalize(cross(dFdx(vP),dFdy(vP)));vec3 v=normalize(-vP);if(dot(n,v)<0.)n=-n;n=normalize(n+vec3(wx,wy,0.)*7.);
        float hole=fbm(vec2(x*7.+z*5.,q.y*5.-uB*2.)),thr=mix(.10,.80,smoothstep(.12,1.05,uB))*(.40+.80*q.y),a=smoothstep(thr,thr+.07,hole);float rim=a*(1.-smoothstep(thr+.05,thr+.17,hole));a*=smoothstep(0.,.05,vY)*smoothstep(1.55,.7,uB);if(a<.01)discard;
        vec3 c=wetlook(n,v,exp(-abs(x)*1.2)*.35)+vec3(.42,.47,.60)*rim*.7+vec3(.20,.23,.32)*pow(fbm(u*vec2(7.,2.6)+9.),2.);gl_FragColor=vec4(c,a*(.62+.36*rim));}` }), 18); sheet.noMirror = false;
    const DN = S.asp < .85 ? 9000 : 19000, dg = new T.InstancedBufferGeometry(); dg.setAttribute("position", new T.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); dg.setIndex([0, 1, 2, 0, 2, 3]); { const s = new Float32Array(DN * 4), s2 = new Float32Array(DN * 2); for (let i = 0; i < s.length; i++) s[i] = S.rng(); for (let i = 0; i < s2.length; i++) s2[i] = S.rng(); dg.setAttribute("seed", new T.InstancedBufferAttribute(s, 4)); dg.setAttribute("two", new T.InstancedBufferAttribute(s2, 2)); dg.instanceCount = DN; }
    // Where a drop comes from, and when and where it falls back in (the same sums for the drop and for the ring it makes).
    const DROP = `attribute vec4 seed;attribute vec2 two;uniform float uB,uTime;${NOISE}${LEAP}
      void born(vec4 s,out vec3 o,out vec3 v,out float tb){float x=(s.x-.5)*2.;float J=floor(s.x*64.),jx=(J+.5)/32.-1.,jh=h11(J*3.7+1.),jk=h11(J*9.1+4.),al=s.w; // (Water leaves in threads: a jet's drops share its way, the first of them the fastest.)
        if(two.x<.52){float zs=step(.4,jk)*2.-1.,wild=step(.80,s.y);tb=.02+.16*jh+.07*two.y+wild*.12*s.z;float sp=(3.0+6.6*jh*jh+1.2*jk)*(.34+.66*al);vec3 w=(h33(vec3(s.y,s.z,two.y)*57.)-.5);o=vec3((jx+w.x*.03)*${HW}*1.04,${LAKE},.4+zs*.32+w.z*.08);v=vec3(jx*(.8+1.5*jk)*(.4+.6*al)+(jh-.5)*.9,sp,zs*(.4+1.5*jk)*(.4+.6*al))+w*vec3(1.,1.4,1.)*(.18+.35*al+wild*2.2);}
        else if(two.x<.74){tb=.04+jh*.42+s.y*.06;float side=step(.5,s.z)*2.-1.;float e=step(.62,s.w);o=vec3(mix(side*${HW},x*${HW},e),packY(tb)+mix((two.y*2.-1.)*${HH},${HH},e),.45);float up=(packY(tb+.02)-packY(tb-.02))/.04;vec3 w=(h33(vec3(s.y,s.z,two.y)*57.)-.5);v=vec3(mix(side*(.5+2.0*jk)*(.4+.6*al),jx*1.4,e),up*(.30+.42*al*(.5+.5*jk)),(jk-.4)*2.2)+w*(.25+.7*al);if(o.y<${LAKE})o.y=${LAKE}+.02;}
        else{tb=${(CLEAR - BREAK - .12).toFixed(3)}+2.6*pow(s.y,2.1);o=vec3(x*${HW}*.97+.05*sin(tb*9.+x*20.),packY(tb)-${HH}+.03+.16*pow(two.y,6.),.42);float up=(packY(tb+.02)-packY(tb-.02))/.04;v=vec3((s.z-.5)*.5,up*.55,(s.w-.5)*1.5);}
        }
      float fall(vec3 o,vec3 v){return (v.y+sqrt(max(0.,v.y*v.y+18.4*(o.y-(${LAKE}))))) / 9.2;}`;
    const inst = (n, order, x) => { const g = new T.InstancedBufferGeometry(); g.setAttribute("position", dg.attributes.position); g.setIndex(dg.index); g.setAttribute("seed", dg.attributes.seed); g.setAttribute("two", dg.attributes.two); g.instanceCount = n; return S.add(g, S.shader({ ...water, ...x }), order); };
    // The ring each one makes on the lake, there and then: its near side catches the sky, its far side is dark.
    inst(DN >> 4, -300, { vertexShader: `${DROP}varying vec2 q;varying vec3 k;varying float kd;void main(){vec3 o,v;float tb;born(seed,o,v,tb);kd=two.x<.74?1.:.30*step(.45,h11(seed.x*61.+seed.y*17.));/* (What runs off the pack lands close together: its rings are few and faint, or they add up to a line.) */float tl=fall(o,v),a=uB-tb-tl,big=h11(seed.z*77.+two.y*31.),L=.7+.9*big,R=(.04+.42*a/L)*(.6+1.1*big*big);k=vec3(a/L,big,h11(two.x*83.));q=vec2(position.x,position.y*2.-1.)*1.25;vec3 p=vec3(o.xz+v.xz*tl,0.).xzy;p.y=${LAKE}+.004;p.xz+=q*R;gl_Position=uB<=0.||a<0.||a>L||tl<.12?vec4(2.,2.,2.,1.):projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
      fragmentShader: "varying vec2 q;varying vec3 k;varying float kd;void main(){float r=length(q),w=mix(.26,.09,k.x),g=exp(-pow((r-.86)/w,2.)),g2=exp(-pow((r-.48)/(w*.8),2.))*.55*step(.25,k.x);float dot0=exp(-r*r*14.)*exp(-k.x*9.)*1.6;float side=q.y/max(r,.05);vec3 c=mix(vec3(.010,.014,.032),vec3(.56,.62,.80),smoothstep(-.5,.75,side));c=mix(c,vec3(1.,.55,.30)*.8,.18*step(.85,k.z));float a=(g+g2)*(.22+.40*k.y)*pow(1.-k.x,1.5)*kd+dot0*(1.-k.x)*mix(.4,1.,kd);gl_FragColor=vec4(mix(c,vec3(.8,.87,1.05),min(1.,dot0)),min(.85,a));}" }).noMirror = true;
    // The drops themselves; the heavier ones knock a little water up where they land.
    inst(DN, 19, { vertexShader: `${DROP}varying vec2 q;varying vec3 vC;varying float vA,vL;
      vec3 where(float t,out float a,out float hop){vec3 o,v;float tb;born(seed,o,v,tb);a=t-tb;hop=0.;float x=max(a,0.),tl=fall(o,v);if(x>tl&&h11(seed.y*37.)<.45){hop=1.;x-=tl;vec3 w=h33(seed.xyz*71.)-.5;o=vec3(o.x+v.x*tl,${LAKE}+.005,o.z+v.z*tl);v=vec3(w.x*1.1,.75+1.5*(w.y+.5)*(w.y+.5),w.z*1.1);}return o+v*x+vec3(0.,-4.6*x*x,0.);}
      void main(){float a,b,h,h0;vec3 p=where(uB,a,h),p0=where(uB-.028,b,h0);if(b<0.)p0=where(uB-a,b,h0);if(h!=h0)p0=p-vec3(0.,.012,0.);q=vec2(position.x,position.y);float big=h11(seed.z*77.+two.y*31.),sz=.0055+.007*big+.020*pow(big,14.);sz*=mix(1.,.62,h);vec4 A=modelViewMatrix*vec4(p0,1.),B=modelViewMatrix*vec4(p,1.);vec2 d=B.xy-A.xy;float l=length(d);d=l>1e-4?d/l:vec2(0.,1.);vec2 s=vec2(-d.y,d.x);vec4 m=mix(A,B,position.y);m.xy+=s*position.x*sz+d*(position.y*2.-1.)*sz;
        vA=min(1.,a*30.)*min(1.,sz*2.4/(sz+l*.10))*(.30+.70*h11(seed.y*51.+seed.x*7.))*mix(1.,exp(-max(0.,a-.35)*1.9),step(h11(seed.w*23.+seed.y),.72));vL=l/sz;float r=h11(seed.x*91.+two.y*17.);vC=mix(vec3(.26,.30,.43),vec3(1.0,1.08,1.28),pow(r,5.));vC=mix(vC,vec3(1.0,.74,.55),.6*step(.94,h11(r*7.)));vC=mix(vC,vec3(.9,.12,.07),exp(-abs(p.x)*1.4)*.35*step(p.z,.9));
        gl_Position=uB<=0.||a<0.||p.y<${LAKE}?vec4(2.,2.,2.,1.):projectionMatrix*m;}`, fragmentShader: "varying vec2 q;varying vec3 vC;varying float vA,vL;void main(){float y=q.y*(vL+2.)-1.,x=q.x/mix(.45,1.,smoothstep(0.,1.,q.y)),d=max(max(-y,y-vL),0.),e=1.-x*x-d*d;if(e<=0.)discard;float a=smoothstep(0.,.55,e)*mix(.35,1.,q.y)*vA;gl_FragColor=vec4(vC*(.45+.9*pow(e,3.)),a);}" });
    S.dust(420, { normal: true, order: 17, cap: 340, uniforms: { uB: br }, glsl: `uniform float uB;vec4 place(vec4 s,float t){float a=uB-s.x*.45;if(a<0.||a>2.6)return vec4(0.);float x=(s.y-.5)*2.;return vec4(x*(${HW}+.25+a*(.5+.9*s.z)),${LAKE}+.12+(1.5*s.w*s.w+.35)*(1.-exp(-a*2.2))-.10*a*a,.5+(s.z-.4)*1.6,.55+a*.75);}vec4 tint(vec4 s,float t){float a=uB-s.x*.45;return vec4(mix(vec3(.16,.18,.27),vec3(.26,.13,.11),s.z*.6),.13*smoothstep(0.,.10,a)*exp(-a*1.5));}` });
    // —— Fire.
    const fire = (n, o) => S.dust(n, { ...o, uniforms: { uGo: go, uTint: tints, ...o.uniforms }, glsl: SHOW + o.glsl });
    const at = { value: V() }, half = (PW * .78 * .5).toFixed(3);
    fire(2600, { uniforms: { uAt: at }, order: 21, glsl: `uniform vec3 uAt;vec4 place(vec4 s,float t){float tb=s.x*1.18,a=t-uGo-tb,L=.18+.62*s.y*s.y;if(a<0.||a>L)return vec4(0.);vec3 o=uAt+vec3(mix(-${half},${half},tb/1.12-.04),0.,.12);float th=s.z*6.283,v=.7+3.*s.w*s.w;vec3 d=vec3(cos(th)*v*.8-.9,sin(th)*v*.75+1.1,abs(sin(th*2.3))*1.4);return vec4(o+d*a+vec3(0.,-3.4*a*a,0.),(.022+.05*pow(s.w,4.))*(1.-a/L));}vec4 tint(vec4 s,float t){return vec4(mix(vec3(4.,1.9,.55),vec3(4.,3.2,2.2),s.w),1.);}` });
    fire(5200, { order: 21, glsl: `float hy(float a){float b=max(0.,a-${UP});return .55+b*b*17.;}vec4 place(vec4 s,float t){float q=t-uGo,tb=${(UP - .42).toFixed(2)}+s.x*1.35,a=q-tb,L=.35+1.15*s.y;if(a<0.||a>L)return vec4(0.);float up=smoothstep(${(UP - .02).toFixed(2)},${(UP + .1).toFixed(2)},tb);vec3 o=vec3((s.z-.5)*1.9*(1.-.5*up),hy(tb)-1.9,1.);float th=s.w*6.283;vec3 d=vec3(cos(th)*(.35+1.1*s.y),-2.8-3.6*s.y,sin(th)*.8);vec3 p=o+d*a*mix(.5,1.,up)+vec3(0.,-1.3*a*a,0.);if(p.y<${LAKE})return vec4(0.);return vec4(p,(.024+.075*pow(s.y,3.))*(1.-a/L));}vec4 tint(vec4 s,float t){return vec4(mix(vec3(4.,1.7,.5),vec3(4.2,3.1,1.9),s.y*s.y),1.);}` });
    const tall = S.asp < .85;
    // The year: every spark flies to its own place in the figures, holds, then falls as gold rain.
    const pts = S.own(new T.DataTexture(yearPoints(256 * 128, S.rng, tall), 256, 128, T.RGBAFormat, T.FloatType)); pts.needsUpdate = true;
    const K = (tall ? 3.9 * S.asp : 5.7 * wide).toFixed(3), C = "vec3(0.,1.75,-.6)", grain = Math.min(1, tall ? 5.4 * S.asp / 3.6 : wide).toFixed(3);
    const HOLD = 1.35; fire(32000, { uniforms: { uPts: { value: pts }, uGo: go }, glsl: `uniform sampler2D uPts;vec4 place(vec4 s,float t){float a=t-uGo-${BOOM};if(a<0.||a>${(HOLD + 2.05).toFixed(2)})return vec4(0.);vec4 q=texelFetch(uPts,ivec2(s.xy*vec2(255.99,127.99)),0);vec3 g=vec3(q.xy*${K},0.)+${C};float e=1.-exp(-a*(4.2+2.4*s.z));vec3 p=mix(${C},g,e);p.z+=(s.w-.5)*6.*e*exp(-a*2.3);p.xy+=(h33(s.xyz*41.).xy-.5)*.05;float f=max(0.,a-${HOLD.toFixed(2)}-s.z*.5);p.y-=f*f*1.05+f*.22;p.x+=(vn(vec2(s.w*40.,t*1.3))-.5)*f*.9;float l=max(0.,1.-f/1.55);return vec4(p,(.040+.05*pow(s.w,9.)+.11*exp(-a*7.))*l*${grain});}
      vec4 tint(vec4 s,float t){float a=t-uGo-${BOOM};vec4 q=texelFetch(uPts,ivec2(s.xy*vec2(255.99,127.99)),0);vec3 c=mix(vec3(1.0,.50,.085),vec3(1.10,.80,.40),step(.80,q.w));c=mix(c,vec3(1.05,.09,.045),step(q.w,.15));c=mix(c,vec3(4.,3.4,2.6),exp(-a*4.));float f=max(0.,a-${HOLD.toFixed(2)});c=mix(c,vec3(1.5,.66,.17),smoothstep(0.,.8,f));float tw=mix(1.,.3+1.5*step(.5,fract(t*8.+s.w*31.)),smoothstep(${(HOLD - .45).toFixed(2)},${(HOLD + .45).toFixed(2)},a));return vec4(c*tw,.85);}` });
    // A wide golden burst around it, thin, like the one on the pack.
    fire(9000, { glsl: `vec4 place(vec4 s,float t){float a=t-uGo-${BOOM}-s.y*.30;if(a<0.||a>2.3)return vec4(0.);float k=floor(s.x*84.),th=k/84.*6.2832,ph=(h11(k*3.1)-.5)*1.5;vec3 d=vec3(cos(th)*cos(ph),sin(th)*cos(ph),sin(ph));float R=(5.2+1.7*h11(k))*${wide.toFixed(3)};vec3 p=${C}+d*R*(1.-exp(-a*2.3));p.y-=.42*a*a;return vec4(p,(.075-.045*s.y/.8)*(1.-a/2.35));}vec4 tint(vec4 s,float t){float a=t-uGo-${BOOM}-s.y*.30;return vec4(mix(vec3(3.4,2.9,2.),vec3(2.1,.95,.26),smoothstep(0.,.5,a)),(.75-.6*s.y)*smoothstep(2.3,1.2,a));}` });
    // Nine shells, each in its card's own colour.
    const ctr = (i) => { const u = N > 1 ? i / (N - 1) - .5 : 0; return V(u * 11.4 * wide, 2.35 + 1.15 * Math.sin(i * 2.4 + .6) - Math.abs(u) * .9, -1.4); }, cs = { value: Array.from({ length: 9 }, (_, i) => ctr(i % N)) };
    const order = [4, 1, 7, 3, 6, 0, 8, 2, 5], when = (i) => FIRST + (N === 9 ? order.indexOf(i) : i) * GAP, ws = { value: Array.from({ length: 9 }, (_, i) => when(i)) };
    fire(27000, { uniforms: { uCs: cs, uWs: ws }, glsl: `uniform vec3 uCs[9];uniform float uWs[9];vec4 place(vec4 s,float t){int k=int(s.x*9.);float q=fract(s.x*9.),a=t-uGo-uWs[k];vec3 c=uCs[k];if(a<0.){float b=(a+.5-s.y*.12)/.5;if(q>.08||b<0.)return vec4(0.);b=min(b,1.);return vec4(mix(vec3(c.x*.75,${LAKE},c.z),c,1.-(1.-b)*(1.-b))+(h33(s.yzw*9.)-.5)*.10,.045);}
      a-=q*.30;if(a<0.||a>2.)return vec4(0.);float j=floor(s.y*110.)+float(k)*131.,z=h11(j*1.7+.3)*2.-1.,th=h11(j*2.3+7.)*6.283,ty=mod(float(k),3.);vec3 d=vec3(sqrt(1.-z*z)*vec2(cos(th),sin(th)),z);float R=(1.75+.7*h11(float(k)*2.+1.))*(ty<1.?1.:ty<2.?(h11(j*3.1)>.4?1.:.52):.70+.30*h11(j*3.1));vec3 p=c+d*R*(1.-exp(-a*2.9));p.y-=(ty>1.?.9:.5)*a*a;return vec4(p,(.078-.05*q)*(1.-a/2.05));}
      vec4 tint(vec4 s,float t){int k=int(s.x*9.);float a=t-uGo-uWs[k],q=fract(s.x*9.);if(a<0.)return vec4(2.2,1.3,.6,.8);vec3 c=uTint[k];c=c/max(.25,max(c.r,max(c.g,c.b)));if(h11(floor(s.y*110.)*5.3)<.22)c=vec3(1.,.66,.28);c=mix(c*.9,c*c,.55);c=mix(vec3(2.6),c*2.5,smoothstep(0.,.28,a));float tw=mix(1.,step(.45,fract(t*10.+s.w*53.))*1.6,smoothstep(.8,1.5,a));return vec4(c*tw,(1.-q*.75)*smoothstep(2.,1.1,a));}` });
    // Far off, all night: a shell now and then. And when the cards are collected, the lake lights up once more.
    const quiet = { value: 0 };
    S.dust(4200, { uniforms: { uQ: quiet }, order: 9, glsl: `uniform float uQ;vec4 who(vec4 s,float t){float k=floor(s.x*7.),x=t/8.4+k/7.+h11(k)*.06;return vec4(k,floor(x),fract(x)*8.4,h11(k*5.3+floor(x)*17.1));}
      vec4 place(vec4 s,float t){vec4 w=who(s,t);if(w.w<.30||uQ<=0.)return vec4(0.);float j=w.x*3.7+w.y*11.3,q=fract(s.x*7.);vec3 c=vec3((h11(j)-.5)*21.,1.1+4.2*h11(j+2.),-11.-7.*h11(j+4.));float a=w.z-1.-q*.34;if(a<0.||a>2.3)return vec4(0.);float r=floor(s.y*64.),z=h11(r*1.7+j)*2.-1.,th=h11(r*2.9+j+5.)*6.283;vec3 d=vec3(sqrt(1.-z*z)*vec2(cos(th),sin(th)),z);vec3 p=c+d*(.92+.08*h11(r))*(1.1+1.1*h11(j+6.))*(1.-exp(-a*2.5));p.y-=.32*a*a;return vec4(p,(.085-.045*q)*(1.-a/2.35));}
      vec4 tint(vec4 s,float t){vec4 w=who(s,t);float j=w.x*3.7+w.y*11.3,a=w.z-1.,h=h11(j+8.);vec3 c=h<.45?vec3(1.7,.92,.34):h<.72?vec3(1.6,.26,.16):h<.88?vec3(1.5,1.35,1.05):vec3(.35,.95,.95);return vec4(mix(vec3(2.),c,smoothstep(0.,.3,a)),.62*uQ*smoothstep(2.3,1.2,a));}` });
    S.dust(26000, { uniforms: { uFin: fin }, order: 9, glsl: `uniform float uFin;vec4 place(vec4 s,float t){float k=floor(s.x*13.),q=fract(s.x*13.),a=t-uFin-k*.13-h11(k)*.1;vec3 c=vec3((h11(k*7.)-.5)*15.*${wide.toFixed(3)},2.9+2.3*h11(k*3.+1.),-5.-3.*h11(k));if(a<0.)return vec4(0.);a-=q*.34;if(a<0.||a>2.5)return vec4(0.);float r=floor(s.y*90.)+k*97.,z=h11(r*1.7)*2.-1.,th=h11(r*2.9+5.)*6.283;vec3 d=vec3(sqrt(1.-z*z)*vec2(cos(th),sin(th)),z);vec3 p=c+d*(1.8+.9*h11(k*2.))*(mod(k,2.)<1.?1.:.7+.3*h11(r))*(1.-exp(-a*2.4));p.y-=.5*a*a;return vec4(p,(.080-.05*q)*(1.-a/2.55));}
      vec4 tint(vec4 s,float t){float k=floor(s.x*13.),a=t-uFin-k*.13;vec3 c=mod(k,3.)<1.?vec3(1.5,.74,.18):mod(k,3.)<2.?vec3(1.5,.16,.08):vec3(1.3,1.05,.68);if(s.w<.2)c=vec3(1.6,1.1,.5);float tw=mix(1.,step(.4,fract(t*9.+s.w*53.))*1.5,smoothstep(1.,1.7,a));return vec4(mix(vec3(3.2),c,smoothstep(0.,.35,a))*tw,smoothstep(2.6,1.3,a));}` });
    fire(420, { normal: true, order: 8, cap: 300, glsl: `vec4 place(vec4 s,float t){float k=floor(s.x*6.),a=t-uGo-(k<1.?${BOOM.toFixed(2)}:${FIRST.toFixed(2)}+k*.24);if(a<0.||a>5.)return vec4(0.);vec3 c=k<1.?vec3(0.,1.75,-2.5):vec3((h11(k*7.)-.5)*10.,1.6+1.6*h11(k*3.),-5.);vec3 d=normalize(h33(s.yzw*31.)-.5)*(.2+.5*s.y)*(1.+3.*(1.-exp(-a*1.6)));return vec4(c+d+vec3(a*.4,a*.08,0.),1.2+a*.9);}vec4 tint(vec4 s,float t){float k=floor(s.x*6.),a=t-uGo-(k<1.?${BOOM.toFixed(2)}:${FIRST.toFixed(2)}+k*.24);return vec4(mix(vec3(.13,.07,.05),vec3(.07,.07,.11),s.z),.15*smoothstep(0.,.4,a)*exp(-a*.7));}` });
    // The page says where on the picture something floats (st.rip = { x, y } from -1 to 1, `at` since when): there on the lake.
    const ripple = (st, t) => { const u = lake.material.uniforms.uRip.value, q = st.rip; if (!q) { u.w = 0; return; } S.cam.updateProjectionMatrix(); S.cam.updateMatrixWorld(); const d = V(q.x, q.y, .5).unproject(S.cam).sub(S.cam.position); if (d.y > -.001) { u.w = 0; return; } const k = (LAKE - S.cam.position.y) / d.y, x = t - q.at; u.set(S.cam.position.x + d.x * k, S.cam.position.z + d.z * k, x, q.off ? Math.max(0, 1 - (t - q.off) * 1.2) : seg(x, 0, .5) * (.30 + .70 * Math.exp(-Math.max(0, x - 2.2) * .5))); };
    const base = new T.Color("#ffb45a"), year = new T.Color("#ffc06a");
    return (t) => {
      const st = S.ny || { go: 0, mx: 0, my: 0, fin: null, hide: false, in: -9 }, a = st.go === null ? -1 : t - st.go;
      go.value = st.go === null ? 1e6 : st.go; fin.value = st.fin ?? 1e6; S.day(0, new T.Color("#04060f"), new T.Color("#02030a"));
      // The eye is low over the water; the picture is shifted back, so that what stands at z = 0 is where the page has it.
      S.cam.position.y = EYE; S.cam.lookAt(0, EYE, 0); S.cam.setViewOffset(1000 * S.asp, 1000, 0, EYE * 100, 1000 * S.asp, 1000);
      // The pack: comes up out of the lake, hangs there, leans with the pointer; the fuse; away.
      const on = t - st.in, up = leap(on - PUSH), rise = seg(on, PUSH, PUSH + 1.6), b = on - BREAK, hush = 1 - seg(a, 0, .5), f = Math.max(0, a - UP), shake = bump(a, .5, 1.2, UP - .06, UP + .25);
      const p = pose(Math.sin(a * 91) * .035 * shake, lerp(DEEP, HANG, up) + Math.sin(t * 1.15) * .055 * hush * rise - .30 * bump(a, 1.15, UP - .06, UP, UP + .14) + f * f * 17, .4, -st.my * .26 * hush + .34 * (1 - up) - .12 * bump(b, .2, .6, .7, 1.5), st.mx * .46 * hush + Math.sin(t * .7) * .07 * hush + f * f * 7, Math.sin(t * .9) * .012 * hush + .085 * Math.exp(-Math.max(0, b) * 1.5) * Math.cos(b * 3.4) + Math.sin(a * 77) * .008 * shake, .78);
      put(pack, p); pack.visible = a < BOOM - .2 && b > -.05; br.value = b; lake.material.uniforms.uBr.value.set(0, .4, b, b < 6 ? 1 : 0); pack.u.uWet.value = b > 5 ? 0 : Math.exp(-Math.max(0, b - .25) * .75) * (1 - seg(b, 3.6, 5)); pack.u.uTurn.value.set(-st.mx * .5 * hush + Math.sin(t * .5) * .10, st.my * .4 * hush);
      burn.value = a < 0 ? -1 : seg(a, .02, 1.14); heat.value = .16 * E.in2(seg(a, .9, UP)) + .30 * seg(f, 0, .5); at.value.set(0, p.p.y + PH * .78 * (.5 - STRIP * .5), p.p.z);
      // Light on the hills, the lake and the pack.
      let gl = 0, gx = 0, gy = .2; glowCol.value.copy(base); const boom = (x, k, d, px, py, col) => { if (a > x) { const v = k * Math.exp(-(a - x) * d); if (v > gl) { gl = v; gx = px; gy = py; glowCol.value.copy(col); } } };
      if (a > 0 && a < BOOM) { gl = .22 * bump(a, 0, .25, 1.1, 1.3) + .9 * bump(a, UP - .2, UP + .1, UP + .5, UP + .95); gy = .12; }
      boom(BOOM, 1.9, .85, 0, .19, year); for (let i = 0; i < N; i++) boom(when(i), .85, 2.2, cs.value[i].x / 17, .22, tints.value[i]);
      if (st.fin !== null && t > st.fin) { const x = t - st.fin; gl = Math.max(gl, 1.1 * bump(x, 0, .25, 1.5, 4)); gx = 0; gy = .2; glowCol.value.copy(year); }
      glow.value = gl; sky.u.uGp.value.set(gx, gy, 0); quiet.value = st.go === null ? .9 * seg(on, 0, 1.5) : .9 * seg(a, LANDED - 1, LANDED + 1.5);
      const hit = a > BOOM ? Math.exp(-(a - BOOM) * 6) : 0; S.post.flash = .13 * hit; S.post.flashCol.set("#fff0d0"); S.post.bloom = .5; S.post.radial = .07 * hit; S.post.cy = .66; S.cam.position.x = Math.sin(a * 90) * .06 * hit; S.cam.position.z = CZ + .9 * E.out(seg(a, BOOM, 3.4)) * (1 - E.io(seg(a, 5.6, 6.8)));
      lake.material.uniforms.uCam.value.copy(S.cam.position); ripple(st, t); sky.aim();
      if (st.hide || a < FIRST) return;
      // How they come: each is written out of its shell's own fire, from the ash inwards. No light passes over a face.
      const fall = (i) => { const t0 = when(i), x = Math.max(0, a - t0), c = cs.value[i], s = 1.25 * Math.min(1, wide * 1.2), sw = .55; return { p: V(c.x + Math.sin(a * 1.9 + i) * .16, c.y - 1.7 * (1 - Math.exp(-x * .6)), lerp(-1.4, .6, seg(a, t0, t0 + 1))), q: Q(.22 * sw * Math.sin(a * 1.7 + i * 2), .5 * sw * Math.sin(a * 1.5 + i), .14 * Math.sin(a * 1.9 + i)), s: s * lerp(.86, 1, E.out(seg(a, t0, t0 + 1))) }; };
      for (let i = 0; i < N; i++) if (a > when(i) + .01) S.card(i, fall(i));
      // They're gathered up while they still fall, the first out first, in one movement: soon under way, long in settling. (Waited for, they'd all but stop in the air.)
      if (a > 5.7) S.land(a, fall, { a: 5.75, d: 1.65, gap: .05, arc: .7, turn: (i) => (N === 9 ? order.indexOf(i) : i), ease: (k) => k * k * (6 - 8 * k + 3 * k * k) });
      // Which lies over which is settled from the first: the large one over all, each of the others under its neighbour nearer the middle. (Each is moved along the line of sight and sized to match, so it looks the same: only what covers what is decided.)
      if (N === 9) for (let i = 0; i < N; i++) { const c = S.cards[i], k = (CZ - (1.2 - .55 * Math.abs(i - 4))) / (CZ - c.position.z); if (a > when(i) + .01) { c.position.sub(S.cam.position).multiplyScalar(k).add(S.cam.position); c.scale.multiplyScalar(k); } }
      for (let i = 0; i < N; i++) { const c = S.cards[i], u = c.u, x = a - when(i); c.renderOrder = 22; u.uGloss.value = u.uLit.value = u.uWhite.value = 0; u.uEdgeCol.value.copy(tints.value[i]);
        u.uAsh.value = 1 - E.sin(seg(x, .10, 1.25)); u.uHot.value.copy(base).lerp(tints.value[i], .25); u.uAmb.value.setScalar(lerp(.90, 1, E.io(seg(a, 6.5, 7.6)))); }
    };
  },
};
export default effect;
