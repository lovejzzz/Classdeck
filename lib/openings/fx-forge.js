// 熔铸 — a torch runs along the seal, the paper burns off, the cards inside are still molten and cool into themselves.
import { T, E, seg, lerp, bump, put, pose, mixPose, V, Q, PW, PHs, STRIP } from "./engine.js";
const FRONT = `float front(vec2 q){return (1.-q.y)*.72+(fbm(q*vec2(4.,5.6)+3.)*.36)+(vn(q*38.)-.5)*.035;}`;
export default {
  id: "forge", name: "熔铸", en: "Forge", dur: 6.2, peak: 2.75, cover: "plain", part: 1,
  line: "焊枪划开封口，纸包烧成灰烬，里面是还在流动的熔金，冷却成一张张卡。",
  pack: {
    deform: `${FRONT} vec3 deform(vec3 p,vec2 q){float d=front(q)-uK;float c=exp(-max(d,0.)*9.)*step(.001,uK);p.z+=c*.34;p.y+=c*.06;return p;}`,
    skin: `${FRONT} void skin(inout vec4 c,vec2 q,vec3 n){ if(uK>.001){float d=front(q)-uK; if(d<0.){c.a=0.;return;} c.rgb*=mix(.03,1.,smoothstep(.03,.16,d)); float e=exp(-d*70.),g=exp(-d*26.); c.rgb+=vec3(9.,4.6,1.1)*e+vec3(3.2,.62,.05)*g;}
      if(uK2>0.){float y=(1.-${STRIP.toFixed(5)})-q.y; float b=step(q.x,uK2); c.rgb+=vec3(7.,3.2,.7)*exp(-abs(y)*160.)*b*(.35+.65*exp(-(uK2-q.x)*2.2));} }`,
  },
  build(S) {
    const { pack } = S, strip = S.makePack({ skin: `void skin(inout vec4 c,vec2 q,vec3 n){float y=q.y-(1.-${STRIP.toFixed(5)});c.rgb*=mix(1.,smoothstep(0.,.03,y)*.8+.2,uK);c.rgb+=vec3(7.,3.,.6)*exp(-abs(y)*160.)*step(q.x,uK2)*(1.-uK);}` }, 2);
    const hot = S.pal[1].clone().lerp(new T.Color("#ffae3b"), .72);
    const at = `vec3 at(vec2 q){return vec3((q.x-.5)*${PW},(q.y-.5)*${PHs}+.05,1.95);}`;
    const embers = S.dust(5200, { glsl: `${FRONT}${at} float age(vec4 s){return uTime-(1.85+front(s.xy)*1.62);} 
      vec4 place(vec4 s,float t){float a=age(s);float L=.7+s.z*1.7;if(a<0.||a>L)return vec4(0.);vec3 p=at(s.xy);float k=s.w*6.28;p+=vec3(cos(k)*.5+sin(a*4.+k*3.)*.22,1.1+s.z*2.2,(sin(k)*.8+.5))*a*vec3(1.,1.-a*.12,1.);p.x+=(fbm(p.xy*.8+a)-.5)*1.5*a;return vec4(p,(.028+.07*pow(s.w,5.))*(1.-a/L));}
      vec4 tint(vec4 s,float t){float a=age(s)/(.7+s.z*1.7);return vec4(mix(vec3(14.,6.4,1.6),vec3(5.,.7,.04),a)*(.6+.6*sin(t*30.+s.w*90.)*.5+.3),1.);}` });
    const sparks = S.dust(1500, { glsl: `${at} float b(vec4 s){return .75+s.x*.95;} vec4 place(vec4 s,float t){float a=t-b(s);float L=.25+s.y*.55;if(a<0.||a>L)return vec4(0.);vec3 p=at(vec2(s.x,1.-${STRIP}));float k=(s.z-.3)*3.6;float v=2.+7.*s.w*s.w;p+=vec3(-cos(k)*v*.7,sin(k)*v+1.,(s.y-.2)*v*.8)*a+vec3(0.,-9.*a*a,0.);return vec4(p,.05*(1.-a/L)+.012);}
      vec4 tint(vec4 s,float t){return vec4(vec3(16.,8.,2.4)*(1.-.6*(t-b(s))),1.);}` });
    const torch = S.dust(1, { glsl: `${at} vec4 place(vec4 s,float t){float x=(t-.75)/.95;return vec4(at(vec2(x,1.-${STRIP})),x>0.&&x<1.02?1.25+.3*sin(t*80.):0.);} vec4 tint(vec4 s,float t){return vec4(20.,12.,5.,1.);}`, frag: "varying vec4 vC;void main(){vec2 p=gl_PointCoord-.5;float d=length(p)*2.;float a=.02/(d*d+.015)+.008/(abs(p.x)+.02)*pow(max(0.,1.-abs(p.y)*2.2),4.)*.0;a*=smoothstep(1.,.3,d);gl_FragColor=vec4(vC.rgb*a,a);}" });
    void embers; void sparks; void torch;
    return (t) => {
      const night = E.sin(seg(t, .1, .7)), dawn = E.io(seg(t, 4.75, 5.55)); S.day(1 - night + dawn * night, S.pal[0].clone().multiplyScalar(.75).add(new T.Color(.05, .014, .002).multiplyScalar(bump(t, .9, 2.4, 3.3, 4.4) * 1.6)));
      const a = S.lift(t); const shake = bump(t, .75, .85, 1.6, 1.75) * .012; a.p.x += Math.sin(t * 97) * shake; a.p.y += Math.cos(t * 83) * shake; put(pack, a);
      const u = pack.u; u.uK2.value = seg(t, .75, 1.7); u.uK.value = t < 1.85 ? 0 : (t - 1.85) / 1.62; u.uLit.value = .75; u.uDim.value = lerp(1, .8, night); pack.visible = u.uK.value < 1.12;
      const f = Math.max(0, t - 1.7); strip.visible = f < 1; strip.u.uK2.value = u.uK2.value; strip.u.uK.value = seg(f, 0, .3); strip.u.uDim.value = u.uDim.value;
      put(strip, a); strip.position.add(V(f * 1.6, 1.8 * f - 7.5 * f * f, f * 2.4)); strip.quaternion.multiply(Q(f * 3.2, f * .8, -f * 1.5));
      S.post.bloom = .6; S.post.vig = .45 * night * (1 - dawn);
      // The castings: in a stack behind the paper, then open like a hand while still running.
      const open = (i) => { const inPack = pose(0, -.12, 1.6 + i * .012, 0, 0, 0, 3.05), k = E.io(seg(t, 2.75, 3.75)); const fa = S.fan(i, 2.75, 8.5, .1); fa.p.z += .6; const p = mixPose(inPack, fa, k, .8); p.p.y += Math.sin(t * 1.5 + i) * .05 * k; p.q.multiply(Q(Math.sin(t * 1.1 + i) * .05 * k, Math.sin(k * Math.PI) * .7, 0)); return p; };
      if (t > 1.8 && t < 5.9) for (let i = 0; i < S.n; i++) { const cool = seg(t, 3.55 + i * Math.min(.1, .5 / S.n), 4.55 + i * Math.min(.1, .5 / S.n)); S.card(i, open(i), { heat: 1 - E.sin(cool) * 1.0, lit: .5, gloss: .6 }); S.cards[i].u.uHot.value.copy(hot); }
      if (t > 4.75) S.land(t, open, { a: 4.8, d: .8, arc: 1.6 });
    };
  },
};
