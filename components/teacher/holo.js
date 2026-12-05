// The hologram a card is built in (Mirror.tsx): a WebGL2 port of the chosen design, card-mirror-ideas-holo-hud.html.
/* eslint-disable */
// ───────────────────────── helpers ─────────────────────────
const lerp=(a,b,x)=>a+(b-a)*x;
const cl=(x,a=0,b=1)=>x<a?a:x>b?b:x;
const seg=(t,a,b)=>cl((t-a)/(b-a));
const ss=(t,a,b)=>{const x=seg(t,a,b);return x*x*(3-2*x)};
const eOut=x=>1-Math.pow(1-x,3), eIn=x=>x*x*x, eIO=x=>x<.5?4*x*x*x:1-Math.pow(-2*x+2,3)/2;
const eBack=x=>{const c1=1.4,c3=c1+1;return 1+c3*Math.pow(x-1,3)+c1*Math.pow(x-1,2)};
const bump=(t,a,b,c)=>ss(t,a,b)*(1-ss(t,b,c));
const pulse=(t,t0,d)=>t<t0?0:Math.exp(-(t-t0)/d);
const sheen=(t,a,b)=>t>a&&t<b?lerp(-1.3,1.3,seg(t,a,b)):-9;

// ───────────────────────── GLSL ─────────────────────────
const COMMON=`
precision highp float; precision highp int;
uniform float uT; uniform vec2 uHalf; uniform vec2 uCam; uniform int uScheme; uniform vec4 uP[6];
uniform vec4 uCardT; uniform vec4 uCardR; uniform vec3 uTint; uniform vec4 uBox;
#define PI 3.14159265
#define TAU 6.2831853
const vec2 CB=vec2(.5,.7); const float CR=.06;
float h11(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h21(vec2 p){vec3 p3=fract(vec3(p.xyx)*.1031);p3+=dot(p3,p3.yzx+33.33);return fract((p3.x+p3.y)*p3.z);}
vec2 h22(vec2 p){vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));p3+=dot(p3,p3.yzx+33.33);return fract((p3.xx+p3.yz)*p3.zy);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1.,0.)),u.x),mix(h21(i+vec2(0.,1.)),h21(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vnoise(p);p=mat2(1.6,1.2,-1.2,1.6)*p+3.1;a*=.5;}return s;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float sdRBox(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float sdSeg(vec2 p,vec2 a,vec2 b){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h);}
vec3 bbody(float t){t=clamp(t,0.,1.5);
  vec3 c=vec3(1.,.28,.05)*smoothstep(0.,.35,t)+vec3(0.,.45,.12)*smoothstep(.3,.7,t)+vec3(0.,.25,.6)*smoothstep(.65,1.1,t);
  return c*(t*t*4.+t*.6);}
vec3 lin(vec3 c){return pow(max(c,0.),vec3(2.2));}
float perim(vec2 p){return fract(atan(p.x,p.y)/TAU+1.);}
float voro(vec2 x,out vec2 cid,out vec2 mr){
  vec2 n=floor(x),f=fract(x),mg=vec2(0.);float md=8.;mr=vec2(0.);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){vec2 g=vec2(float(i),float(j));vec2 r=g+h22(n+g)-f;float d=dot(r,r);if(d<md){md=d;mr=r;mg=g;}}
  float ed=8.;
  for(int j=-2;j<=2;j++)for(int i=-2;i<=2;i++){vec2 g=mg+vec2(float(i),float(j));vec2 r=g+h22(n+g)-f;if(dot(mr-r,mr-r)>1e-5)ed=min(ed,dot(.5*(mr+r),normalize(r-mr)));}
  cid=n+mg;return ed;}
float glyph(vec2 q,float h){
  float d=1e3;
  for(int k=0;k<3;k++){
    float r1=h11(h*13.1+float(k)*3.7),r2=h11(h*7.3+float(k)*5.1+1.);
    vec2 a=vec2(floor(r1*3.)-1.,floor(fract(r1*7.)*3.)-1.)*.3;
    vec2 b=vec2(floor(r2*3.)-1.,floor(fract(r2*7.)*3.)-1.)*.3;
    if(length(a-b)<.01)b=vec2(-a.x,.3);
    d=min(d,sdSeg(q,a,b));
  }
  if(h11(h*3.3)>.55)d=min(d,abs(length(q)-.16));
  return d;}
float runeRing(vec2 p,float r,float w,float n,float rotA,float seed){
  float a=atan(p.y,p.x)+rotA;float l=length(p);
  float u=(a/TAU+.5)*n;float ci=mod(floor(u),n);
  float cw=TAU*r/n;
  vec2 q=vec2((fract(u)-.5)*cw,l-r)/(2.*w);
  if(abs(q.y)>.5)return 1e3;
  return glyph(q,ci+seed*17.)*2.*w;}
`;

const VS_FULL=`#version 300 es
out vec2 vUV;
void main(){vec2 p=vec2(float((gl_VertexID<<1)&2),float(gl_VertexID&2));vUV=p;gl_Position=vec4(p*2.-1.,0.,1.);}`;


const VS_CARD=`#version 300 es
${COMMON}
uniform vec2 uSq;
out vec2 vUV; out vec2 vL; out vec3 vN;
const float FOC=6.;
void main(){
  vec2 c=vec2(float(gl_VertexID&1),float((gl_VertexID>>1)&1));
  vUV=c; vec2 L=(c-.5)*vec2(1.,1.4); vL=L;
  vec3 P=vec3(L*uCardT.w*uSq,0.); vec3 N=vec3(0.,0.,1.);
  P.yz=rot(uCardR.x)*P.yz; N.yz=rot(uCardR.x)*N.yz;
  P.xz=rot(uCardR.y)*P.xz; N.xz=rot(uCardR.y)*N.xz;
  vN=N; P+=uCardT.xyz;
  gl_Position=vec4((P.xy-uCam)/uHalf,0.,(FOC-P.z)/FOC);
}`;

// The card: a hologram of what's known so far (dark ink = bright light), printed top-down, made solid by a second beam.
const FS_CARD=`#version 300 es
${COMMON}
uniform sampler2D uCard; uniform vec3 uInk,uGlass; uniform float uReal,uPrint,uSolid,uHoloA,uGl,uFlick,uPulse,uAlpha,uEdge,uSheen,uGlow2; uniform vec4 uPic,uPicS;
in vec2 vUV; in vec2 vL; in vec3 vN; out vec4 o;
void main(){
  vec2 uv=vUV,L=vL;
  if(!gl_FrontFacing){uv.x=1.-uv.x;L.x=-L.x;}
  if(uGl>0.){float band=floor(uv.y*28.);float tt=floor(uT*26.);float g=step(.55,h21(vec2(band*3.1,tt)));uv.x+=(h21(vec2(band,tt))-.5)*.09*uGl*g;}
  bool inPic=uv.x>uPic.x&&uv.x<uPic.z&&uv.y>uPic.y&&uv.y<uPic.w;
  vec2 pq=(uv-uPic.xy)/(uPic.zw-uPic.xy);
  if(inPic&&uPicS.z>=0.&&uPicS.z<.85){float k=smoothstep(0.,.8,uPicS.z);float bs=mix(.11,.004,k*k);vec2 g=floor(pq/vec2(bs,bs*1.6));uv=uPic.xy+((g+.5)*vec2(bs,bs*1.6))*(uPic.zw-uPic.xy);}
  vec4 tx=texture(uCard,uv);
  vec3 col=lin(tx.rgb/max(tx.a,1e-4)); float a=tx.a;
  float lum=dot(col,vec3(.299,.587,.114));
  float d=sdRBox(L,CB,CR);
  float built=step(1.-uPrint,uv.y);
  float solid=step(uv.y,uSolid);
  float scan=.7+.3*sin(uv.y*430.-uT*3.);
  float flick=(.92+.05*sin(uT*53.)+.03*sin(uT*31.7))*(1.-.6*uFlick*step(.45,h11(floor(uT*24.))));
  vec2 bc=floor(uv*vec2(12.,17.));float bt=floor(uT*6.+h21(bc)*5.);float blk=step(.972,h21(bc+vec2(bt*.37,bt*.11)));
  vec3 holo=uInk*(.1+1.15*(1.-lum))*scan*flick*(1.+blk*.7+uPulse*.6);
  if(uGl>0.){vec4 g2=texture(uCard,uv+vec2(.012*uGl,0.));float ink=1.-dot(lin(g2.rgb/max(g2.a,1e-4)),vec3(.299,.587,.114));holo+=vec3(.9,.1,.35)*ink*ink*g2.a*uGl*.8;}
  vec3 pem=vec3(0.);
  if(inPic&&uPicS.x>0.){
    float age=uPicS.y;
    float n=fbm(pq*vec2(5.,2.8)+vec2(uT*.12,-uT*.07));
    float hatch=smoothstep(.8,1.,sin((pq.x*1.6+pq.y)*55.-uT*2.4));
    float sy=fract(age*.29+.18*sin(age*.37));
    float sl=exp(-abs(pq.y-(1.-sy))*70.);
    float dens=1.-exp(-age/10.);
    vec2 cb=floor(pq*vec2(30.,13.));float on=step(h21(cb+floor(uT*2.5)*.173),.05+.55*dens*n);
    pem=uTint*(n*n*.5+hatch*.07+sl*1.1+on*.3)*uPicS.x;
  }
  if(inPic&&uPicS.z>=0.)pem+=uTint*exp(-uPicS.z*3.5)*1.4;
  float hz=built*(1.-solid)*uHoloA;
  vec3 em=(holo*tx.a+pem)*hz;
  em+=uTint*(exp(-abs(d)/.004)*1.1+exp(-abs(d)/.03)*.1)*hz*(.6+uPulse*1.4+uEdge);
  col=mix(uGlass,col,solid);
  float sh=.82+.18*max(dot(normalize(vN),normalize(vec3(-.3,.45,1.))),0.)/.88;
  col*=sh;
  em+=uTint*uGlow2*exp(d*30.)*a*1.4;
  if(uSheen>-5.){float sb=exp(-pow((L.x*.8+L.y*.6-uSheen)*7.,2.));col+=vec3(1.,.95,.85)*sb*.5*solid;}
  a*=solid*(1.-uReal)+.8*hz;
  a*=uAlpha;
  o=vec4(col*a+em*uAlpha,a);
}`;

// Light that isn't the card: the floor grid, the corner brackets, the outline and its progress trace, the beams, the leader line.
const FS_FX=`#version 300 es
${COMMON}
uniform int uLayer;
in vec2 vUV; out vec4 o;
void add(inout vec4 acc,vec3 c){acc.rgb+=max(c,0.);}
vec2 headPt(float f,vec2 bh){float an=f*TAU;vec2 d=vec2(sin(an),cos(an));float s=min(bh.x/max(abs(d.x),1e-4),bh.y/max(abs(d.y),1e-4));return d*s;}
void main(){
  vec2 p=(vUV*2.-1.)*uHalf+uCam;
  vec4 acc=vec4(0.);vec4 A=uP[0],B=uP[1],C=uP[2],D=uP[3];float t=uT;
  vec2 c=uBox.xy,bh=uBox.zw;vec2 q=p-c;
  if(uLayer==0){
    if(A.y>.001){
      vec2 g=abs(fract(q*10.)-.5);float ld=min(g.x,g.y)*.1;
      float r=length(q*vec2(1.,.8));
      float m=A.y*smoothstep(1.9,.3,r);
      float ring=C.w<4.?exp(-abs(r-C.w*1.5)/.05)*exp(-C.w*1.6):0.;
      float br=.2+.05*sin(t*1.3)+.04*sin(t*2.71+1.);
      add(acc,uTint*exp(-ld/.0022)*m*(br+1.1*ring));
      vec2 g2=abs(fract(q*2.)-.5);add(acc,uTint*exp(-min(g2.x,g2.y)*.5/.003)*m*(.22+.5*ring));
      add(acc,uTint*.05*m*exp(-max(sdRBox(q,CB,CR),0.)/.25));
    }
  }else{
    float hud=B.w;
    if(hud>.001){
      vec2 b=bh+.05+mix(1.05,0.,A.x);
      float arm=.14+.12*(1.-A.x);
      vec2 aq=abs(q);
      float dL=min(sdSeg(aq,vec2(b.x-arm,b.y),b),sdSeg(aq,vec2(b.x,b.y-arm),b));
      add(acc,uTint*(exp(-dL/.0035)*1.8+exp(-dL/.03)*.22)*hud);
      for(int k=0;k<5;k++){float fk=float(k);float x0=-b.x-.05;float wd=.03+.07*h11(fk*3.+floor(t*5.+fk*.7));
        vec2 s0=vec2(x0,b.y-.07-fk*.045);
        add(acc,uTint*exp(-sdSeg(q,s0,s0-vec2(wd,0.))/.004)*.8*hud*step(.5,A.x)*D.w);}
      float ch=min(sdSeg(q,vec2(-.08,0.),vec2(.08,0.)),sdSeg(q,vec2(0.,-.08),vec2(0.,.08)));
      add(acc,uTint*(exp(-ch/.003)+exp(-abs(length(q)-.12)/.003))*(1.-A.x)*hud);
    }
    if(C.x>.001){
      float sd=abs(sdRBox(q,bh,min(CR,min(bh.x,bh.y))));float per=perim(q);
      add(acc,uTint*exp(-sd/.0025)*step(per,A.z)*.9*C.x);
      float on=step(per,C.y);
      add(acc,uTint*(exp(-sd/.003)*1.5+exp(-sd/.025)*.25)*on*C.x*D.w);
      vec2 hp=headPt(C.y,bh);float hd=length(q-hp);
      add(acc,uTint*(exp(-hd/.012)*1.6+exp(-hd/.06)*.3)*C.x*D.w*(.75+.25*sin(t*7.)));
      float dc=fract(C.z-per);
      add(acc,uTint*exp(-sd/.004)*exp(-dc*28.)*1.3*C.x*D.w);
      vec2 cp=headPt(C.z,bh);add(acc,uTint*exp(-length(q-cp)/.01)*1.1*C.x*D.w);
    }
    if(B.x>.001){float y=c.y+A.w;float d=abs(p.y-y);float inX=smoothstep(bh.x+.18,bh.x+.01,abs(q.x));
      add(acc,uTint*(exp(-d/.004)*2.4+exp(-d/.05)*.45)*inX*B.x);
      float inside=step(sdRBox(q,bh,.05),0.);
      add(acc,uTint*.07*exp(-d/.18)*inside*B.x);}
    if(B.z>.001){float y=c.y+B.y;float d=abs(p.y-y);float inX=smoothstep(bh.x+.22,bh.x+.01,abs(q.x));
      add(acc,mix(uTint,vec3(1.2,1.3,1.4),.5)*(exp(-d/.0045)*3.2+exp(-d/.06)*.6)*inX*B.z);}
    acc.a=clamp(max(acc.g,acc.b)*.22,0.,.5);
    if(D.x>.001){vec2 a0=vec2(c.x+.5+.09,D.z);vec2 a1=vec2(mix(a0.x,D.y-.025,D.x),D.z);
      float dl=sdSeg(p,a0,a1);add(acc,uTint*(exp(-dl/.0025)*1.1+exp(-dl/.02)*.15));
      add(acc,uTint*exp(-length(p-a0)/.008)*1.5*D.x);add(acc,uTint*exp(-length(p-a1)/.008)*1.5*step(.98,D.x));}
  }
  o=acc;
}`;


const VS_PART=`#version 300 es
${COMMON}
uniform int uMode; uniform float uT0,uT1; uniform vec3 uPCol; uniform vec4 uPA,uPB,uPC;
out vec4 vCol; out vec2 vQ; flat out int vShape; out float vOcc;
const float FOC=6.;
struct Pt{vec3 pos;vec3 col;float size;float a;float occ;float rot;int shape;};
float eio(float x){return x<.5?4.*x*x*x:1.-pow(-2.*x+2.,3.)/2.;}
Pt part(int i,float t){
  Pt P;P.pos=vec3(0.);P.col=uPCol;P.size=.01;P.a=0.;P.occ=0.;P.rot=0.;P.shape=0;
  float fi=float(i);
  float h1=h11(fi*.7313+.1),h2=h11(fi*1.917+.3),h3=h11(fi*3.071+.7),h4=h11(fi*5.39+.9),h5=h11(fi*7.13+.2),h6=h11(fi*9.71+.4);
  if(uMode==0){
    float birth=mix(uT0,uT1,h1);float age=t-birth;float life=.45+.6*h2;
    if(age<0.||age>life)return P;
    float kb=(birth-uT0)/(uT1-uT0);
    vec2 o=vec2(uPB.x+(h3*2.-1.)*uPB.z*1.04,uPB.y-uPB.w+2.*uPB.w*eio(kb));
    float an=h4*TAU;vec2 v=vec2(cos(an),sin(an))*(.25+.9*h5*h5)+vec2(0.,.35);
    float e=(1.-exp(-2.6*age))/2.6;
    P.pos=vec3(o+v*e+vec2(0.,-.6*age*age),(h6-.5)*.3);
    float x=age/life;P.col=uPCol*(1.+3.*(1.-x)*(1.-x));P.size=(.003+.0035*h4)*(1.-.5*x);P.a=(1.-x)*uPA.x;
  }else if(uMode==1){
    if(t<uT0||h6>uPA.x)return P;
    float cyc=1.3+1.1*h2;float age=mod(t-uT0+h1*cyc,cyc);
    float s=h3*4.;vec2 o;vec2 bh=uPB.zw;
    if(s<1.)o=vec2(mix(-bh.x,bh.x,fract(s)),bh.y);else if(s<2.)o=vec2(bh.x,mix(-bh.y,bh.y,fract(s)));else if(s<3.)o=vec2(mix(-bh.x,bh.x,fract(s)),-bh.y);else o=vec2(-bh.x,mix(-bh.y,bh.y,fract(s)));
    vec2 nrm=normalize(o*vec2(1.,.7)+1e-4);
    P.pos=vec3(uPB.xy+o+nrm*age*.12+vec2(0.,age*.2),.1);
    P.col=uPCol*(1.+step(.5,fract(age*11.+h4)));
    P.size=.0035+.0045*h5;P.a=(1.-age/cyc)*smoothstep(0.,.1,age)*uPA.y;P.shape=4;
  }else if(uMode==2){
    float birth=uT0+h1*uPC.x;float age=t-birth;float dur=(.5+.45*h2)*uPC.y;
    if(age<0.||age>dur+.3)return P;
    vec2 s=uPA.xy+(vec2(h3,h4)-.5)*uPA.zw;
    vec2 e=uPB.xy+(vec2(h5,h6)-.5)*2.*uPB.zw;
    float k=clamp(age/dur,0.,1.);float ke=k*k*(3.-2.*k);
    vec2 dd=e-s;vec2 pr=vec2(-dd.y,dd.x);
    P.pos=vec3(s+dd*ke+pr*sin(ke*PI)*(h2-.5)*.45,sin(ke*PI)*.25*uPC.z);
    if(age<dur){P.a=(.35+.65*ke)*uPC.w;P.col=uPCol*(1.2+1.8*ke);P.size=.0028+.003*h4;}
    else{float x=(age-dur)/.3;P.a=(1.-x)*uPC.w*1.2;P.col=uPCol*3.;P.size=(.003+.003*h4)*(1.+x*1.5);}
    P.shape=h3<.25?4:0;
  }else if(uMode==3){
    float birth=uT0+h1*.15;float age=t-birth;float life=.7+.8*h2;
    if(age<0.||age>life)return P;
    vec2 o=uPB.xy+(vec2(h3,h4)*2.-1.)*uPB.zw;
    vec2 v=(vec2(h5,h6)-.5)*.5+vec2(0.,.15);
    P.pos=vec3(o+v*age+vec2(vnoise(vec2(h1*30.,age*2.))-.5)*.06,0.);
    float x=age/life;P.a=(1.-x)*(.5+.5*step(.5,fract(age*9.+h2*7.)))*uPA.x;P.col=uPCol*1.3;P.size=.004+.004*h5;P.shape=4;
  }
  return P;
}
void main(){
  int i=gl_VertexID/6;int c=gl_VertexID-i*6;
  vec2 cr=(c==0)?vec2(-1.,-1.):(c==1)?vec2(1.,-1.):(c==2)?vec2(-1.,1.):(c==3)?vec2(-1.,1.):(c==4)?vec2(1.,-1.):vec2(1.,1.);
  Pt P=part(i,uT);
  vQ=cr;vShape=P.shape;vOcc=P.occ;vCol=vec4(P.col,P.a);
  if(P.a<=.002){gl_Position=vec4(9.,9.,9.,1.);return;}
  Pt Q=part(i,uT-1./60.);
  float sP=FOC/(FOC-P.pos.z),sQ=FOC/(FOC-Q.pos.z);
  vec2 wP=(P.pos.xy-uCam)*sP,wQ=(Q.pos.xy-uCam)*sQ;
  vec2 v=wP-wQ;float len=length(v);
  float sz=P.size*sP;
  vec2 dir;float st=0.;
  if(P.shape==0&&Q.a>0.&&len>1e-5&&len<.2){dir=v/len;st=len*1.8;}else dir=vec2(cos(P.rot),sin(P.rot));
  vec2 off=dir*cr.x*(sz+st*.5)+vec2(-dir.y,dir.x)*cr.y*sz;
  gl_Position=vec4((wP-dir*st*.5+off)/uHalf,0.,1.);
}`;

const FS_PART=`#version 300 es
${COMMON}
in vec4 vCol; in vec2 vQ; flat in int vShape; in float vOcc; out vec4 o;
void main(){
  float m;vec2 q=vQ;
  if(vShape==0)m=exp(-dot(q,q)*3.5);
  else if(vShape==1){float d=max(abs(q.x)*.866+q.y*.5,-q.y)-.5;m=smoothstep(.06,-.06,d);}
  else if(vShape==2){vec2 f=q*vec2(1.,2.8);float e=dot(f,f);m=smoothstep(1.,.5,e)*(.55+.45*smoothstep(0.,.12,abs(q.y)))*(.7+.3*vnoise(q*vec2(30.,6.)));}
  else if(vShape==3)m=step(max(abs(q.x),abs(q.y)*1.4),.75);
  else if(vShape==4){float b=max(abs(q.x),abs(q.y));m=step(b,.8)*(.55+.45*step(b,.45));}
  else if(vShape==5){float l=length(q);m=smoothstep(1.,.2,l);m*=m;}
  else{float l2=dot(q,q);m=mix(exp(-l2*3.),step(max(abs(q.x),abs(q.y)),1.),vOcc);}
  float a=vCol.a*m;
  o=vec4(vCol.rgb*a,a*vOcc);
}`;

const FS_DOWN=`#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uTexel; uniform float uThresh;
in vec2 vUV; out vec4 o;
void main(){
  vec3 c=texture(uSrc,vUV).rgb*4.;
  c+=texture(uSrc,vUV+uTexel*vec2(-1.,-1.)).rgb+texture(uSrc,vUV+uTexel*vec2(1.,-1.)).rgb;
  c+=texture(uSrc,vUV+uTexel*vec2(-1.,1.)).rgb+texture(uSrc,vUV+uTexel*vec2(1.,1.)).rgb;
  c/=8.;
  if(uThresh>0.){float l=max(c.r,max(c.g,c.b));c*=max(l-uThresh,0.)/max(l,1e-4);c=min(c,vec3(60.));}
  o=vec4(c,1.);
}`;
const FS_UP=`#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uTexel;
in vec2 vUV; out vec4 o;
void main(){
  vec3 c=vec3(0.);
  c+=texture(uSrc,vUV+uTexel*vec2(-1.,0.)).rgb+texture(uSrc,vUV+uTexel*vec2(1.,0.)).rgb;
  c+=texture(uSrc,vUV+uTexel*vec2(0.,-1.)).rgb+texture(uSrc,vUV+uTexel*vec2(0.,1.)).rgb;
  c+=(texture(uSrc,vUV+uTexel*vec2(-.5,-.5)).rgb+texture(uSrc,vUV+uTexel*vec2(.5,-.5)).rgb+texture(uSrc,vUV+uTexel*vec2(-.5,.5)).rgb+texture(uSrc,vUV+uTexel*vec2(.5,.5)).rgb)*2.;
  o=vec4(c/12.,1.);
}`;

const FS_COMP=`#version 300 es
${COMMON}
uniform sampler2D uScene,uBloom; uniform float uExposure,uBloomStr,uFlash,uCA,uGlitch; uniform vec3 uFlashCol; uniform vec4 uLens,uHaze;
in vec2 vUV; out vec4 o;
vec3 aces(vec3 x){return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
vec2 toUV(vec2 w){return ((w-uCam)/uHalf+1.)*.5;}
void main(){
  vec2 uv=vUV;
  vec2 p=(uv*2.-1.)*uHalf+uCam;
  if(uLens.z!=0.){vec2 d=p-uLens.xy;float k=uLens.z*exp(-dot(d,d)/(uLens.w*uLens.w));d=rot(k*2.)*d*(1.-.3*k);uv=toUV(uLens.xy+d);}
  if(uHaze.x>0.){vec2 q=p-vec2(0.,uHaze.y);float m=exp(-dot(q*vec2(1.2,.6),q*vec2(1.2,.6))/(uHaze.z*uHaze.z));
    uv+=(vec2(vnoise(p*6.+vec2(0.,-uT*3.)),vnoise(p*6.+vec2(5.,-uT*3.)))-.5)*.012*uHaze.x*m;}
  if(uGlitch>0.){float band=floor(uv.y*36.);float tt=floor(uT*30.);float g=step(1.-uGlitch*.35,h21(vec2(band,tt)));uv.x+=(h21(vec2(band*1.7,tt+3.))-.5)*.06*g;}
  vec2 cd=uv-.5;float ca=uCA*.006+.0006;
  vec3 c;
  c.r=texture(uScene,uv+cd*ca).r;c.g=texture(uScene,uv).g;c.b=texture(uScene,uv-cd*ca).b;
  float sa=texture(uScene,uv).a;
  c+=texture(uBloom,uv).rgb*uBloomStr*.35;
  c+=uFlashCol*uFlash*.6*sa;
  c*=uExposure;
  c=aces(c);
  c=pow(c,vec3(1./2.2));
  float a=clamp(max(sa,max(c.r,max(c.g,c.b))),0.,1.);
  o=vec4(min(c,vec3(a)),a);
}`;


// ───────────────────────── the engine ─────────────────────────
// World units: the card is 1 wide and 1.4 tall, centred at 0,0. The canvas shows HX each side and HY up and down.
export const HX = 0.9, HY = 1.12;
const TINT = { cy: [.25, .95, 1.35], amber: [1.45, .82, .28], grey: [.42, .55, .66] };
/** The colours it's drawn in: its light, the light of the card's words, the dark of its glass, the sparks as it turns real, the flash. */
export const PALETTES = {
  cyan: { tint: [.25, .95, 1.35], ink: [.25, .95, 1.35], glass: [.006, .03, .05], spark: [.6, 1.1, 1.4], flash: [.5, 1, 1.3], exposure: 1.45, bloom: .6 },
  // Moonlight silver (chosen from hologram-colors.html): cool silver light on graphite glass.
  silver: { tint: [.95, 1.0, 1.12], ink: [.85, .92, 1.05], glass: [.012, .014, .02], spark: [1.05, 1.08, 1.18], flash: [.9, .95, 1.05], exposure: 1.2, bloom: .5, ca: .2 },
};
const mixv = (a, b, k) => a.map((x, i) => lerp(x, b[i], k));
const LIVE = ['open', 'forming', 'answered'];
const building = (s) => (s.kind === 'did' || /\b(add|mak|build|draw|chang)/i.test(s.text)) && s.kind !== 'fail';
const quoted = (t) => [...String(t).matchAll(/“([^”]+)”/g)].map((m) => m[1]);
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
function spaced(g, s, x, y, sp) { for (const ch of s) { g.fillText(ch, x, y); x += g.measureText(ch).width + sp; } }
function fitFont(g, s, maxW, px, fam) { let f = px; g.font = fam.replace('{}', f); while (g.measureText(s).width > maxW && f > px * .62) { f -= 1; g.font = fam.replace('{}', f); } return f; }
function ellip(g, s, maxW) { if (g.measureText(s).width <= maxW) return s; while (s.length > 1 && g.measureText(s + '…').width > maxW) s = s.slice(0, -1); return s.trimEnd() + '…'; }
const SANS = '-apple-system,"SF Pro Text","Helvetica Neue",Arial,sans-serif';
const TITLE_CPS = 24;

/**
 * The hologram a card is built in, drawn into this canvas (transparent where nothing shows). Null if this browser
 * can't (no WebGL2, or a shader didn't build): the caller shows its plain mirror then.
 * on.solid(ms): the second beam has started up the card (the real card is shown under it, bottom first, for ms);
 * on.after(): it's all done (landed, folded away, or closed).
 */
export function createHolo(cv, on = {}, palette = PALETTES.silver) {
  const pal = { ...PALETTES.cyan, ...palette };
  const gl = cv.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true });
  if (!gl) return null;
  let progs;
  const hasF = !!(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
  gl.getExtension('OES_texture_float_linear');
  const IF = hasF ? gl.RGBA16F : gl.RGBA8, TY = hasF ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader'); return s; };
  const program = (vs, fs) => { const p = gl.createProgram(); gl.attachShader(p, shader(gl.VERTEX_SHADER, vs)); gl.attachShader(p, shader(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) || 'link'); p._u = {}; return p; };
  try {
    progs = { card: program(VS_CARD, FS_CARD), fx: program(VS_FULL, FS_FX), part: program(VS_PART, FS_PART), down: program(VS_FULL, FS_DOWN), up: program(VS_FULL, FS_UP), comp: program(VS_FULL, FS_COMP) };
  } catch (e) { console.warn('[holo]', e); return null; }
  const vao = gl.createVertexArray();
  const U = (p, n) => (n in p._u) ? p._u[n] : (p._u[n] = gl.getUniformLocation(p, n));
  const uf = (p, n, ...v) => { const l = U(p, n); if (l !== null) [gl.uniform1f, gl.uniform2f, gl.uniform3f, gl.uniform4f][v.length - 1].call(gl, l, ...v); };
  const ui = (p, n, v) => { const l = U(p, n); if (l !== null) gl.uniform1i(l, v); };
  const ut = (p, n, tex, unit) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, tex); ui(p, n, unit); };
  const CW = 640, CH = 896;
  const cardCv = document.createElement('canvas'); cardCv.width = CW; cardCv.height = CH; const cg = cardCv.getContext('2d');
  const cardTex = gl.createTexture();
  const upload = () => {
    gl.bindTexture(gl.TEXTURE_2D, cardTex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cardCv); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };
  const makeFB = (w, h) => {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, IF, w, h, 0, gl.RGBA, TY, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fb, w, h };
  };
  let W = 0, H = 0, scene = null, levels = [];
  const size = (w, h) => {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (w === W && h === H) return; W = w; H = h; cv.width = W; cv.height = H;
    for (const f of [scene, ...levels]) if (f) { gl.deleteTexture(f.tex); gl.deleteFramebuffer(f.fb); }
    scene = makeFB(W, H); levels = []; let lw = W >> 1, lh = H >> 1;
    for (let i = 0; i < 5; i++) { levels.push(makeFB(Math.max(1, lw), Math.max(1, lh))); lw >>= 1; lh >>= 1; }
  };

  // ——— what it knows, and where it's at ———
  let T = 0;
  const st = {};
  const emptyC = () => ({ lesson: null, kind: null, title: null, titleT: 0, color: null, video: null, pic: null });
  Object.assign(st, { phase: 'idle', T0: 0, tForm: null, tAns: null, tArr: null, tSolid: null, tEnd: null, tOk: null, end: null, rows: [], p: 0, beamPh: 0, cometPh: 0, lastPulse: -99, pulses: [], c: emptyC(), unfold: null, saidSolid: false, saidAfter: false });
  let cardKey = '';
  const beat = (t, k = 1) => { st.lastPulse = t; st.pulses.push({ t, k }); st.pulses = st.pulses.filter((p) => T - p.t < 2); };
  const content = (x) => {
    const c = st.c;
    if (x.lesson) c.lesson = x.lesson; if (x.kind) c.kind = x.kind; if (x.color) c.color = x.color;
    if (x.title && x.title !== c.title) { c.title = x.title; c.titleT = T; }
    if (x.video) c.video = x.video === 'search' ? { state: 'search', t: T } : { state: 'found', title: x.video };
    if (x.picture === 'drawing' && c.pic?.state !== 'draw') c.pic = { state: 'draw', t: T };
    if (x.picture === 'done' && c.pic?.state === 'draw') { c.pic = { state: 'land', t: c.pic.t, tl: T }; beat(T, .8); }
  };
  // What the step words say about the card (its title, a video being found, a picture being drawn).
  const inferFrom = (steps) => {
    for (const s of steps) {
      const t = s.text || '';
      const q = quoted(t);
      if (/^(Adding \d+ cards?|Asking you: add|Drawing “|Making )/.test(t)) content({ color: st.c.color || ['#4b56a8', '#8f84f0'] });
      if (/^Drawing “/.test(t) && q[0]) content({ title: q[0] });
      if (/^(Looking for|Finding) videos/.test(t)) content({ video: s.done ? 'A video' : 'search' });
      if (/^Changing the picture/.test(t)) content({ picture: s.done ? 'done' : 'drawing' });
    }
  };
  const api = {
    begin(lessonTitle) { st.phase = 'open'; st.T0 = T; st.rows = []; if (lessonTitle) st.c.lesson = lessonTitle; },
    live(steps) {
      if (!LIVE.includes(st.phase)) return;
      let added = 0;
      steps.forEach((s, i) => {
        const r = st.rows[i];
        if (!r) { st.rows.push({ text: s.text, kind: s.kind, done: !!s.done }); beat(T + added * .14); added++; }
        else { if (r.text !== s.text) { r.text = s.text; beat(T, .6); } r.done = !!s.done; r.kind = s.kind; }
      });
      if (added) st.p += (.95 - st.p) * .1 * added;
      inferFrom(steps);
      if (st.phase === 'open' && steps.some(building)) { st.phase = 'forming'; st.tForm = T; }
    },
    answered(waitsForOk) {
      if (!LIVE.includes(st.phase)) return;
      if (waitsForOk) { st.phase = 'waiting'; st.end = 'ok'; st.tEnd = st.tOk = T; return; }
      st.phase = 'answered'; st.tAns = T;
    },
    /** The card is on the map: what's known is filled in from it, and the second beam makes it real. */
    arrived(card) {
      const fromOk = st.end === 'ok';
      if (!LIVE.includes(st.phase) && !fromOk) return;
      if (fromOk) st.unfold = { t: T, from: sqAt(T) };
      const c = st.c;
      if (card?.title) { c.title = card.title; c.titleT = Math.min(c.titleT || T, T - 60); }
      if (card?.color) c.color = card.color; else if (!c.color) c.color = ['#4b56a8', '#8f84f0'];
      if (c.video?.state === 'search') c.video = { state: 'found', title: 'A video' };
      if (c.pic && c.pic.state !== 'land') c.pic = { state: 'land', t: c.pic.t, tl: T };
      st.rows.forEach((r) => (r.done = true));
      st.phase = 'finishing'; st.end = 'done'; st.tArr = T;
      st.tSolid = Math.max(T + (fromOk ? .8 : .45), st.T0 + 1.3);
    },
    close() {
      if (!LIVE.includes(st.phase) && st.phase !== 'waiting') return;
      const was = st.phase; st.phase = 'closing'; st.end = 'none'; st.tEnd = T;
      if (was === 'waiting') st.end = 'none';
    },
    size,
    // (Its GL things go with the canvas: forcing the context lost makes browsers wary of giving the page another.)
    destroy() { off = true; cancelAnimationFrame(raf); for (const f of [scene, ...levels]) if (f) { gl.deleteTexture(f.tex); gl.deleteFramebuffer(f.fb); } gl.deleteTexture(cardTex); Object.values(progs).forEach((p) => gl.deleteProgram(p)); },
  };

  function sqAt(t) {
    if (st.unfold) { const k = eOut(seg(t, st.unfold.t, st.unfold.t + .45)); return mixv(st.unfold.from, [1, 1], k); }
    if (st.end === 'ok') { const e = t - st.tOk; return [1 - .96 * eIn(seg(e, .75, 1.05)), 1 - .985 * eIn(seg(e, .35, .75))]; }
    if (st.end === 'none') { const e = t - st.tEnd; return [1 - .97 * eIn(seg(e, .6, .85)), 1 - .99 * eIn(seg(e, .3, .6))]; }
    return [1, 1];
  }
  const reopen = () => st.unfold ? ss(T, st.unfold.t, st.unfold.t + .4) : 1;
  function fadeOf() {
    if (st.end === 'done') return reopen() * (1 - ss(T, st.tSolid + .9, st.tSolid + 1.8));
    if (st.end === 'ok') return 1 - ss(T, st.tOk + 2.6, st.tOk + 3.4);
    if (st.end === 'none') return 1 - ss(T, st.tEnd + 1.3, st.tEnd + 2.1);
    return 1;
  }

  // The card as known so far, drawn the way a card on the map looks (bars for what isn't known yet).
  function drawLive() {
    const c = st.c, g = cg, W = CW, H = CH, r = W * .06, hh = H * .40, pad = W * .075;
    const title = c.title != null ? (() => { const n = Math.floor((T - c.titleT) * TITLE_CPS); return n >= c.title.length ? c.title : c.title.slice(0, Math.max(0, n)); })() : null;
    const picDraw = c.pic && c.pic.state === 'draw';
    const typing = title != null && title !== c.title;
    const dots = Math.floor(T * 2.2) % 4, caret = Math.floor(T * 2.4) % 2;
    const key = [c.kind, c.color, title, c.lesson, c.pic && c.pic.state, picDraw ? dots : '', c.video && c.video.state, c.video && c.video.state === 'search' ? dots : '', typing ? caret : ''].join('¦');
    if (key === cardKey) return false; cardKey = key;
    g.clearRect(0, 0, W, H);
    g.save(); rr(g, 0, 0, W, H, r); g.clip();
    g.fillStyle = '#fffdf8'; g.fillRect(0, 0, W, H);
    if (c.color && !picDraw) {
      const gr = g.createLinearGradient(0, 0, W * .5, hh); gr.addColorStop(0, c.color[0]); gr.addColorStop(1, c.color[1]); g.fillStyle = gr; g.fillRect(0, 0, W, hh);
      const rg = g.createRadialGradient(W * .25, hh * .15, 0, W * .25, hh * .15, W * .8); rg.addColorStop(0, 'rgba(255,255,255,.25)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, W, hh);
      g.fillStyle = 'rgba(0,0,0,.09)'; g.beginPath(); g.moveTo(0, hh * .82); g.bezierCurveTo(W * .3, hh * .62, W * .6, hh * .98, W, hh * .74); g.lineTo(W, hh); g.lineTo(0, hh); g.fill();
    } else {
      g.save(); g.setLineDash([16, 12]); g.strokeStyle = '#c3c9d2'; g.lineWidth = 3; rr(g, pad * .6, pad * .6, W - pad * 1.2, hh - pad * .9, 18); g.stroke(); g.restore();
      if (picDraw) { g.fillStyle = '#4d5563'; g.font = `600 30px ${SANS}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('Drawing the picture' + '.'.repeat(dots), W / 2, hh * .52); g.textAlign = 'left'; }
    }
    g.restore();
    g.save(); rr(g, W * .003, W * .003, W - W * .006, H - W * .006, r); g.strokeStyle = 'rgba(70,55,30,.2)'; g.lineWidth = W * .006; g.stroke(); g.restore();
    g.textBaseline = 'middle';
    const bar = (x, y, w, h) => { g.fillStyle = '#d4d9e0'; rr(g, x, y - h / 2, w, h, h / 2); g.fill(); };
    if (c.kind) { g.fillStyle = '#8a8f99'; g.font = `600 ${W * .033}px ${SANS}`; spaced(g, c.kind, pad, H * .465, W * .006); } else bar(pad, H * .465, W * .32, W * .024);
    if (title != null) {
      fitFont(g, c.title, W - 2 * pad, W * .078, '700 {}px Georgia,"Times New Roman",serif');
      g.fillStyle = '#1d2230'; g.fillText(title, pad, H * .535);
      if (typing && caret) { const x = pad + g.measureText(title).width + 4; g.fillRect(x, H * .535 - W * .035, W * .007, W * .07); }
    } else bar(pad, H * .535, W * .6, W * .05);
    for (let i = 0; i < 3; i++) bar(pad, H * (.613 + .052 * i), (W - 2 * pad) * [.84, .78, .56][i], W * .022);
    if (c.video) {
      const y = H * .79, h = H * .056; g.fillStyle = '#e9eef4'; rr(g, pad, y - h / 2, W * .66, h, h / 2); g.fill();
      g.fillStyle = c.video.state === 'found' ? '#c0392b' : '#9aa3b0'; g.beginPath(); g.arc(pad + h * .55, y, h * .32, 0, 7); g.fill();
      g.fillStyle = '#fff'; g.beginPath(); g.moveTo(pad + h * .46, y - h * .15); g.lineTo(pad + h * .46, y + h * .15); g.lineTo(pad + h * .72, y); g.fill();
      g.fillStyle = '#3d4452'; g.font = `600 ${W * .03}px ${SANS}`;
      g.fillText(ellip(g, c.video.state === 'found' ? c.video.title : 'Finding a video' + '.'.repeat(dots), W * .52), pad + h * 1.05, y + 1);
    }
    if (c.lesson) {
      g.fillStyle = '#eef2f1'; rr(g, pad, H * .88, W * .4, H * .05, H * .025); g.fill();
      g.fillStyle = '#5d6b6a'; g.font = `600 ${W * .03}px ${SANS}`; g.fillText(ellip(g, c.lesson, W * .35), pad + W * .03, H * .905);
    } else bar(pad, H * .905, W * .4, H * .05);
    g.fillStyle = '#c9ced6'; for (let k = 0; k < 3; k++) { g.beginPath(); g.arc(W - pad - k * W * .04, H * .905, W * .011, 0, 7); g.fill(); }
    return true;
  }

  function update(dt) {
    T += dt;
    if (st.phase === 'idle') return;
    const target = st.phase === 'open' ? .5 : LIVE.includes(st.phase) ? .95 : null;
    if (target !== null && target > st.p) st.p += (target - st.p) * (1 - Math.exp(-dt / (st.phase === 'open' ? 7 : 15)));
    if (st.end === 'done') st.p += (1 - st.p) * (1 - Math.exp(-dt / .12));
    st.beamPh += dt * (.36 + .22 * Math.sin(T * .21 + 1.3) + .1 * Math.sin(T * .53));
    st.cometPh = (st.cometPh + dt * (.15 + .07 * Math.sin(T * .17) + .04 * Math.sin(T * .61))) % 1;
    if (st.phase === 'finishing' && !st.saidSolid && T >= st.tSolid) { st.saidSolid = true; on.solid?.(850); }
    if (st.phase === 'finishing' && T > st.tSolid + 1.9) st.phase = 'after';
    if (st.phase === 'closing' && T - st.tEnd > 2.2) st.phase = 'after';
    if (st.phase === 'after' && !st.saidAfter) { st.saidAfter = true; on.after?.(); }
  }

  function look() {
    const u = { P: new Float32Array(24), tint: pal.tint, box: [0, 0, .5, .7], card: null, parts: [], flash: 0, chroma: 0, glitch: 0 };
    if (st.phase === 'idle') return u;
    const a = T - st.T0, P = u.P, fade = fadeOf(), active = LIVE.includes(st.phase);
    let tint = pal.tint;
    if (st.tOk != null) tint = mixv(tint, TINT.amber, ss(T, st.tOk, st.tOk + .35) * (st.unfold ? 1 - ss(T, st.unfold.t, st.unfold.t + .4) : 1));
    if (st.end === 'none') tint = mixv(tint, TINT.grey, ss(T, st.tEnd, st.tEnd + .3));
    u.tint = tint;
    const sq = sqAt(T), solid = st.tSolid != null ? eIO(seg(T, st.tSolid, st.tSolid + .85)) : 0;
    const alive = (active ? 1 : st.end === 'done' ? 1 - ss(T, st.tArr, st.tArr + .6) : st.tEnd != null ? 1 - ss(T, st.tEnd, st.tEnd + .3) : 0) * ss(a, 1, 1.6);
    u.box = [0, 0, .5 * sq[0], .7 * sq[1]];
    let lock = eOut(seg(a, .05, .85));
    if (st.tOk != null) { const back = (t) => .6 * eIn(seg(t, st.tOk + 1.0, st.tOk + 2.2)); lock *= 1 - (st.unfold ? back(st.unfold.t) * (1 - ss(T, st.unfold.t, st.unfold.t + .45)) : back(T)); }
    if (st.end === 'none') lock *= 1 - .7 * eIn(seg(T, st.tEnd + .5, st.tEnd + 1.6));
    P[0] = lock; P[1] = 0; P[2] = seg(a, .45, 1.5);
    P[3] = Math.cos(st.beamPh * Math.PI) * .62 * sq[1];
    P[4] = alive * (st.tForm != null ? .85 : .5) * ss(a, 1.1, 1.7);
    const pk = (T - st.lastPulse) / .6;
    if (st.tSolid != null && T >= st.tSolid - .05) { const k = seg(T, st.tSolid, st.tSolid + .85); P[5] = -.72 + 1.44 * eIO(k); P[6] = bump(T, st.tSolid - .05, st.tSolid + .05, st.tSolid + .95); }
    else if (active && pk > 0 && pk < 1 && a > 1) { P[5] = (.72 - 1.44 * eIO(pk)) * sq[1]; P[6] = .7 * Math.sqrt(1 - pk); }
    P[7] = ss(a, 0, .25) * fade;
    P[8] = ss(a, .4, .6) * fade * (1 - solid) * (sq[1] > .05 ? 1 : sq[1] / .05); P[9] = st.p; P[10] = st.cometPh; P[11] = active || st.phase === 'finishing' ? T - st.lastPulse : 9;
    P[15] = alive;
    const pr = Math.max(eOut(seg(a, .85, 2.1)), st.tArr != null ? ss(T, st.tArr, st.tArr + .4) : 0);
    const holoA = st.tForm != null ? .5 + .5 * ss(T, st.tForm, st.tForm + .8) : st.tArr != null ? .5 + .5 * ss(T, st.tArr, st.tArr + .4) : .5;
    const pz = Math.exp(-(T - st.lastPulse) / .3);
    let flick = active ? .25 * pz : 0, glv = 0, cA = ss(a, .85, 1.1);
    if (st.tSolid != null) glv = .8 * bump(T, st.tSolid - .32, st.tSolid - .22, st.tSolid + .02);
    if (st.end === 'none') { const e = T - st.tEnd; flick = 1 - ss(e, .35, .5); glv = Math.max(glv, .5 * bump(T, st.tEnd, st.tEnd + .05, st.tEnd + .4)); cA *= 1 - ss(e, .8, .95); }
    if (st.end === 'ok' && !st.unfold) cA *= 1 - ss(T - st.tOk, .95, 1.1);
    const pic = st.c.pic;
    u.card = { print: pr, solid: solid * 1.02, holoA, gl: glv, flick, pulse: active ? pz : 0, alpha: cA * (st.end === 'done' ? 1 - ss(T, st.tSolid + .9, st.tSolid + 1.8) : 1), edge: 0,
      sheen: -9, glow2: st.tSolid != null ? .8 * bump(T, st.tSolid + .75, st.tSolid + .95, st.tSolid + 1.9) : 0,
      picS: [pic && pic.state === 'draw' ? 1 : 0, pic ? T - pic.t : 0, pic && pic.state === 'land' ? T - pic.tl : -1, 0], sq,
      cz: (.1 + .012 * Math.sin(T * 1.1)) * (1 - solid), rx: (.035 * Math.sin(T * .7) + .015 * Math.sin(T * 1.93)) * (1 - solid), ry: .045 * Math.sin(T * .53 + 1) * (1 - solid) };
    u.glitch = glv; u.chroma = .5 * pz * (active ? 1 : 0) + glv * 2 + (st.tSolid != null ? pulse(T, st.tSolid + .85, .2) : 0);
    u.flash = st.tSolid != null ? .35 * pulse(T, st.tSolid + .85, .12) : 0;
    if (alive > .01) u.parts.push({ m: 1, n: 240, t0: st.T0 + 1.2, col: tint, a: [1, alive * .9, 0, 0], b: [0, 0, .5 * sq[0], .7 * sq[1]] });
    // Each new step: a stream of light from the tab above into the card.
    for (const p of st.pulses) if (T - p.t < 1.6 && T >= p.t - .05 && active) u.parts.push({ m: 2, n: Math.round(70 * p.k), t0: p.t, col: tint, a: [-.38, .86, .05, .03], b: [0, 0, .42, .58], c: [.25, 1, 1, 1] });
    if (st.tSolid != null && T > st.tSolid - .1 && T < st.tSolid + 2.2) u.parts.push({ m: 0, n: 340, t0: st.tSolid, t1: st.tSolid + .85, col: pal.spark, a: [1, 0, 0, 0], b: [0, 0, .5, .7] });
    if (st.end === 'none' && T - st.tEnd < 2.2) u.parts.push({ m: 3, n: 170, t0: st.tEnd + .3, col: tint, a: [.9, 0, 0, 0], b: [0, 0, .5, .1] });
    return u;
  }

  // (Waiting or closing turns its light amber or grey: the words go with it.)
  const tintShift = (t) => Math.min(1, Math.abs(t[0] - pal.tint[0]) + Math.abs(t[2] - pal.tint[2]));
  function common(p, u) {
    uf(p, 'uT', T); uf(p, 'uHalf', HX, HY); uf(p, 'uCam', 0, 0); ui(p, 'uScheme', 8);
    const l = U(p, 'uP'); if (l !== null) gl.uniform4fv(l, u.P);
    const c = u.card; uf(p, 'uCardT', 0, 0, c ? c.cz : 0, 1); uf(p, 'uCardR', c ? c.rx : 0, c ? c.ry : 0, 0, 0);
    uf(p, 'uTint', ...u.tint); uf(p, 'uBox', ...u.box);
  }
  function render(u) {
    if (!scene) return;
    gl.bindVertexArray(vao);
    gl.bindFramebuffer(gl.FRAMEBUFFER, scene.fb); gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const c = u.card;
    if (c && c.alpha > .001) {
      if (drawLive()) upload();
      const p = progs.card; gl.useProgram(p); common(p, u); ut(p, 'uCard', cardTex, 0);
      uf(p, 'uReal', on.real === false ? 0 : 1); uf(p, 'uInk', ...mixv(pal.ink, u.tint, tintShift(u.tint))); uf(p, 'uGlass', ...pal.glass); uf(p, 'uPrint', c.print); uf(p, 'uSolid', c.solid); uf(p, 'uHoloA', c.holoA); uf(p, 'uGl', c.gl); uf(p, 'uFlick', c.flick);
      uf(p, 'uPulse', c.pulse); uf(p, 'uAlpha', c.alpha); uf(p, 'uEdge', c.edge); uf(p, 'uSheen', c.sheen); uf(p, 'uGlow2', c.glow2);
      uf(p, 'uPic', 0, .6, 1, 1); uf(p, 'uPicS', ...c.picS); uf(p, 'uSq', ...c.sq);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    if (st.phase !== 'idle') { const p = progs.fx; gl.useProgram(p); common(p, u); ui(p, 'uLayer', 1); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    const pp = progs.part; gl.useProgram(pp); common(pp, u);
    for (const pt of u.parts) {
      ui(pp, 'uMode', pt.m); uf(pp, 'uT0', pt.t0); uf(pp, 'uT1', pt.t1 ?? pt.t0 + 1); uf(pp, 'uPCol', ...pt.col);
      uf(pp, 'uPA', ...(pt.a || [0, 0, 0, 0])); uf(pp, 'uPB', ...(pt.b || [0, 0, 1, 0])); uf(pp, 'uPC', ...(pt.c || [0, 1, 0, 1]));
      gl.drawArrays(gl.TRIANGLES, 0, pt.n * 6);
    }
    gl.disable(gl.BLEND);
    const pd = progs.down; gl.useProgram(pd);
    let src = scene;
    levels.forEach((L, i) => { gl.bindFramebuffer(gl.FRAMEBUFFER, L.fb); gl.viewport(0, 0, L.w, L.h); ut(pd, 'uSrc', src.tex, 0); uf(pd, 'uTexel', 1 / src.w, 1 / src.h); uf(pd, 'uThresh', i === 0 ? 1.0 : 0); gl.drawArrays(gl.TRIANGLES, 0, 3); src = L; });
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); const pu = progs.up; gl.useProgram(pu);
    for (let i = levels.length - 2; i >= 0; i--) { const L = levels[i], S2 = levels[i + 1]; gl.bindFramebuffer(gl.FRAMEBUFFER, L.fb); gl.viewport(0, 0, L.w, L.h); ut(pu, 'uSrc', S2.tex, 0); uf(pu, 'uTexel', 1 / S2.w, 1 / S2.h); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    gl.disable(gl.BLEND);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    const pc = progs.comp; gl.useProgram(pc); common(pc, u); ut(pc, 'uScene', scene.tex, 0); ut(pc, 'uBloom', levels[0].tex, 1);
    uf(pc, 'uExposure', pal.exposure); uf(pc, 'uBloomStr', pal.bloom); uf(pc, 'uFlash', u.flash); uf(pc, 'uFlashCol', ...pal.flash);
    uf(pc, 'uCA', u.chroma * (pal.ca ?? 1)); uf(pc, 'uGlitch', u.glitch); uf(pc, 'uLens', 0, 0, 0, 1); uf(pc, 'uHaze', 0, 0, 1, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  let off = false, raf = 0, last = performance.now();
  const frame = (now) => {
    if (off) return;
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    update(dt); render(look());
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  api.state = () => st;
  return api;
}
