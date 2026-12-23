// 星尘 — a hundred thousand grains of the print blow off, grow into a flower, and each petal settles as a card.
import { T, Stage, E, seg, lerp, bump, put, pose, V, Q, CZ, NOISE, PWs, PHs } from "./engine.js";
export default {
  id: "bloom", name: "星尘", en: "Stardust", dur: 8.0, peak: 4.55, cover: "aurora",
  line: "封面化成 11 万颗发光的沙，长成一朵大花。花开到最里面，花蕊里一片片花瓣舒展开来，每一片都是一张卡。",
  pack: { skin: `void skin(inout vec4 c,vec2 q,vec3 n){float d=(q.x*.62+(1.-q.y)*.25+fbm(q*vec2(6.,8.))*.35)-uK*1.35;if(uK>0.){if(d<0.)discard;c.rgb+=uC1*exp(-d*70.)*2.4;}}` },
  build(S) {
    const { pack } = S, N = 112000; const u = { uMap: { value: S.tex[S.cover.id] }, uAt: { value: S.atlas }, uN: { value: S.n }, uPet: { value: 7 }, uRow: { value: Array.from({ length: 12 }, (_, i) => { if (i >= S.n) return new T.Vector4(); const r = S.row(i); return new T.Vector4(r.p.x, r.p.y, r.s, 0); }) }, uOpen: { value: 0 }, uFade: { value: 1 }, uPk: { value: new T.Matrix4() } };
    const sand = S.dust(N, { uniforms: u, normal: false, glsl: `uniform sampler2D uMap,uAt;uniform float uN,uPet,uOpen,uFade;uniform vec4 uRow[12];uniform mat4 uPk;${Stage.ATLAS}
      vec2 q1(vec4 s){return s.xy;} float leave(vec4 s){vec2 q=s.xy;return .95+(q.x*.62+(1.-q.y)*.25+fbm(q*vec2(6.,8.))*.35)/1.35*1.15;}
      vec3 flower(vec4 s,float t){float w=floor(s.z*3.);float pn=uPet;float id=floor(fract(s.w*13.7)*pn);float r=sqrt(fract(s.z*3.));float x=(fract(s.w*571.3)*2.-1.);float edge=pow(abs(x),1.);float wd=.98*pow(sin(3.1416*pow(r,.72)),.8)*(6.2/pn+.25)*(1.-.18*w);float len=(4.3-.75*w);float op=clamp(uOpen*1.25-.12*w,0.,1.);float el=mix(1.42,.20+.40*w,op)-r*r*mix(-.2,.30,op);float th=(id+.5*w)/pn*6.28318+w*.2+t*.22+(1.-op)*1.2;
        vec3 R=vec3(cos(th),0.,sin(th)),TT=vec3(-sin(th),0.,cos(th));vec3 p=(R*cos(el)+vec3(0.,1.,0.)*sin(el))*r*len+TT*x*wd*mix(.45,1.,op);p.y+=x*x*.30*r*len*.3+.03*sin(r*30.+x*8.);p.y-=.6;float ti=1.02;float c=cos(ti),sn=sin(ti);p=vec3(p.x,p.y*c-p.z*sn,p.y*sn+p.z*c);return p+vec3(0.,-.15,0.);}
      vec4 place(vec4 s,float t){float a=t-leave(s);if(a<0.)return vec4(0.);vec3 h=(uPk*vec4((s.x-.5)*${PWs},(s.y-.5)*${PHs},.3,1.)).xyz;float k=smoothstep(0.,1.,a/1.35);vec3 f=flower(s,t);vec3 wn=vec3(1.9,.5,1.4)*a+vec3(fbm(h.xy*.8+a*.8)-.5,fbm(h.yx*.8+5.+a*.7)-.5,fbm(h.xy+9.)-.5)*5.*min(1.,a);vec3 p=mix(h+wn*(1.-k),f,k);
        float i=floor(fract(s.w*13.7)*uN);float d=max(0.,t-5.45-.35*s.x);vec3 aw=vec3(fbm(p.xy*.7+3.)-.5,.45+.5*s.z,fbm(p.yx*.7+8.)-.3);p+=aw*d*d*7.+normalize(p+.01)*d*2.2;return vec4(p,(.030+.05*pow(s.x,18.))*(1.-smoothstep(.2,1.1,d)));}
      vec4 tint(vec4 s,float t){float a=t-leave(s);vec3 c=textureLod(uMap,vec2(.02+.96*s.x,.03+.94*s.y),1.).rgb;float k=smoothstep(.2,1.4,a);float r=sqrt(fract(s.z*3.));vec3 fl=mix(uC2*1.5,uC1,smoothstep(.38,.92,r));fl=mix(fl,uC3,smoothstep(.86,1.,r)*.7+.8*smoothstep(.16,.0,r));vec3 o=mix((c*.42+uC1*.30*exp(-a*3.))*(.22+.78*smoothstep(0.,.55,a)),(fl*.8+c*.25)*(.26+.42*pow(r,2.))*(.35+.65*pow(.5+.5*cos(fract(s.w*571.3)*2.*31.4+3.14),1.5))*mix(.16,1.,uOpen)+uC3*.0,k);o+=uC3*3.5*pow(s.x,60.)*(.5+.5*sin(t*6.+s.y*60.));
        float hr=smoothstep(.40,.0,r)*k;o=mix(o,uC3*.55+uC1*.2,hr*.5*uOpen);return vec4(o,uFade*.85);}`,
      frag: "varying vec4 vC;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,.25,d);gl_FragColor=vec4(vC.rgb,vC.a*a);}" });
    const pollen = S.dust(700, { order: 23, glsl: `vec4 place(vec4 s,float t){float a=fract(s.x+uK*(.10+.10*s.y));float th=s.z*6.283+a*2.5+t*.3;float r=.08+1.5*a*(.4+s.w);vec3 p=vec3(cos(th)*r,a*3.2-.3,sin(th)*r);float c=cos(1.02),n=sin(1.02);p=vec3(p.x,p.y*c-p.z*n,p.y*n+p.z*c);return vec4(p,(.03+.06*pow(s.w,6.))*sin(a*3.1416));} vec4 tint(vec4 s,float t){return vec4(mix(uC3,uC1,s.y*.6)*2.6,uK2*(.5+.5*sin(t*4.+s.w*50.)));}` });
    const air = S.dust(700, { glsl: `vec4 place(vec4 s,float t){return vec4((s.x-.5)*26.+sin(t*.4+s.w*9.),(s.y-.5)*15.+t*.35*s.w,(s.z-.5)*16.,.02+.07*pow(s.w,8.));} vec4 tint(vec4 s,float t){return vec4(mix(uC1,uC2,s.z)*1.4,uK*(.4+.6*sin(t*2.+s.w*40.)));}` });
    return (t) => {
      const night = E.sin(seg(t, .1, .8)), dawn = E.io(seg(t, 5.95, 6.8)); S.day(1 - night + dawn, S.pal[0].clone().multiplyScalar(.7).add(S.pal[2].clone().multiplyScalar(.05 * E.sin(seg(t, 2, 3.4)))), S.pal[0].clone().multiplyScalar(.25));
      const a = S.lift(t); put(pack, a); pack.updateMatrixWorld(); u.uPk.value.copy(pack.matrixWorld); pack.u.uK.value = t < .95 ? 0 : (t - .95) / 1.15; pack.visible = t < 2.3; u.uOpen.value = E.io(seg(t, 2.35, 4.05)); u.uFade.value = 1 - E.sin(seg(t, 6.0, 6.7)); sand.visible = t > .9 && t < 6.75; pollen.u.uK2.value = E.sin(seg(t, 3.0, 4.2)) * (1 - E.sin(seg(t, 5.6, 6.2))); pollen.u.uK.value = Math.max(0, t - 3.2); air.u.uK.value = night * (1 - dawn);
      const c = bump(t, 1.8, 3.4, 5.2, 6.3), into = bump(t, 3.3, 4.7, 5.4, 6.3); S.cam.position.set(Math.sin(t * .6) * 1.4 * c, .8 * c + 1.5 * into, CZ - 2.4 * c - 3.4 * into); S.cam.lookAt(0, -.05 * c, 0); S.post.bloom = .62; S.post.vig = .35 * night * (1 - dawn);
      // In the heart: cards furled like a bud, in one whorl or two, each bent the way a petal bends. They open one after another, then let go.
      const N = S.n, two = N > 6, axis = Q(1.02, 0, 0); const petal = (i) => {
        const inner = two && i >= 7, cnt = two ? (inner ? N - 7 : 7) : N, j = inner ? i - 7 : i, t0 = 3.15 + (two ? (inner ? 0 : .35) : 0) + j * .5 / N, o = E.io(seg(t, t0, t0 + 1.35)), grow = E.out(seg(t, 2.75, 3.7)), one = N === 1;
        const th = (j + (inner ? .5 : 0)) / cnt * Math.PI * 2 + Math.PI / 2 + t * .22 + (1 - o) * 1.1, lean = one ? lerp(1.45, .95, o) : lerp(1.48, inner ? .78 : .46, o) + .03 * Math.sin(t * 1.6 + i), s = (two ? 1.02 : 1.42) * lerp(.35, 1, grow) * (one ? 1.35 : 1), root = lerp(.10, one ? 0 : .30, o), h = .7 * s;
        const R = V(Math.cos(th), 0, Math.sin(th)), U = R.clone().multiplyScalar(Math.cos(lean)).add(V(0, Math.sin(lean), 0)), X = V(-Math.sin(th), 0, Math.cos(th)), Z = X.clone().cross(U); // U: along the petal; the face looks in and up
        if (Z.y < 0 || (Math.abs(Z.y) < .02 && Z.dot(R) > 0)) { X.negate(); Z.negate(); } const p = R.multiplyScalar(root).add(U.clone().multiplyScalar(h)).add(V(0, -.55, 0)), q = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(X, U, Z)); p.applyQuaternion(axis); p.y -= .15; q.premultiply(axis);
        return { p, q, s, o, grow };
      };
      if (t > 2.75) for (let i = 0; i < N; i++) { const a = petal(i); S.card(i, a, { lit: .55, gloss: .35, edge: .9 * (1 - a.o) + .25 * night * (1 - dawn), alpha: seg(a.grow, .0, .5), bend: lerp(1.5, .42, a.o), curl: lerp(.0, -.42, a.o) }).renderOrder = 21; }
      if (t > 5.45) S.land(t, petal, { a: 5.5, d: 1.15, gap: .09, arc: 2.2 });
    };
  },
};
