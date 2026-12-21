// The lesson pack covers (the teacher picks one per lesson on the course map; the student's sealed pack wears it).
// Each is a fixed design (screen-printed posters, and opal foils with one raised shape), drawn as HTML/SVG layers;
// only the words follow the lesson: its name is fitted into the design's title box (1–3 lines, the biggest size that
// fits, balanced breaks, Chinese by word), with the week and the number of cards under it. No AI is needed.
// Ported from the mockups (pack-poster-50.html, pack-opal.html in the repo root). Plain JS: string-built markup.
/* eslint-disable */
const T={rust:"#a0561f",blue:"#3d68a6",green:"#3f7a52",rose:"#ad4767",honey:"#94680f"};
const TINTS=[T.rust,T.blue,T.green,T.rose,T.honey];
// Noise from SVG turbulence, as a tile: the grain, fibres and clouds the materials are made of.
function noise(freq,{oct=3,k=1.4,o=-.5,rgb=[0,0,0],seed=3,size=220}={}){
  const svg=`<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><filter id='f' x='0' y='0'><feTurbulence type='fractalNoise' baseFrequency='${freq}' numOctaves='${oct}' seed='${seed}' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 ${rgb[0]} 0 0 0 0 ${rgb[1]} 0 0 0 0 ${rgb[2]} ${k} 0 0 0 ${o}'/></filter><rect width='100%' height='100%' filter='url(#f)'/></svg>`;
  return `url('data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g,"%27")}')`;
}
const N={
  grain:noise(".85",{k:1.5,o:-.55}),
  grainL:noise(".85",{k:1.5,o:-.6,rgb:[1,1,1],seed:5}),
  fiber:noise(".09 .3",{oct:3,k:2.2,o:-1.05,seed:8,size:260}),
  fiberL:noise(".09 .3",{oct:3,k:2,o:-1.05,rgb:[1,1,1],seed:9,size:260}),
  mottle:noise(".013",{oct:3,k:1.25,o:-.42,seed:2,size:300}),
  mottleL:noise(".011",{oct:3,k:1.3,o:-.5,rgb:[1,1,1],seed:4,size:300}),
  brush:noise(".003 .95",{oct:2,k:1.9,o:-.75,seed:6,size:300}),
  brushL:noise(".003 .95",{oct:2,k:1.9,o:-.8,rgb:[1,1,1],seed:7,size:300}),
  spark:noise(".9",{oct:1,k:9,o:-7.6,rgb:[1,1,1],seed:11}),
  cloth:noise(".6 .06",{oct:1,k:1.4,o:-.55,seed:12}),
  fleck:noise(".55",{oct:1,k:9,o:-7.7,seed:14}),
  crinkle:noise(".02 .035",{oct:4,k:2.2,o:-1.0,rgb:[1,1,1],seed:15,size:320}),
};
// How strong each texture really is: grain should be felt more than seen.
const STRENGTH={grain:.38,grainL:.5,fiber:.4,fiberL:.45,brush:.45,brushL:.5,cloth:.7,fleck:1,crinkle:1,mottle:.9,mottleL:.9,spark:1};
const tex=(n,op,blend="multiply",size)=>`<div class="L" style="background-image:${N[n]};${size?`background-size:${size};`:""}opacity:${(op*STRENGTH[n]).toFixed(3)};mix-blend-mode:${blend}"></div>`;
let seed=7;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;
let gid=0;const uid=()=>"m"+(++gid);
const RNG=(s)=>{let v=(s*9301+49297)%233280||7;return()=>(v=(v*16807)%2147483647)/2147483647;};
const CJK="'PingFang SC','Hiragino Sans GB','Heiti SC',sans-serif";
const F={din:"'DIN Condensed','Avenir Next Condensed'",fut:"Futura,'Avenir Next'",did:"Didot,'Bodoni 72'",rock:"Rockwell,'American Typewriter'",cop:"Copperplate",avc:"'Avenir Next Condensed','DIN Condensed'",bod:"'Bodoni 72',Didot",bask:"Baskerville,Georgia",gill:"'Gill Sans'",opt:"Optima",typ:"'American Typewriter'"};
const LESSON={title:"Fire safety",week:"Week 2",count:5};
const isCJK=s=>/[⺀-鿿가-힯＀-￯]/.test(s);
let ctx=null;
const wcache=new Map();
function width(t,fam,fw){const k=t+"|"+fam+"|"+fw;if(!wcache.has(k)){if(typeof document==="undefined")return t.length*.55;if(!ctx)ctx=document.createElement("canvas").getContext("2d");ctx.font=`${fw} 100px ${fam}`;wcache.set(k,ctx.measureText(t).width/100);}return wcache.get(k);}
// The lesson's name in a box: returns lines and a size (in the poster's units).
function fit(text,{fam,fw,box,max=24,min=6,upper=true,lh}){
  const cjk=isCJK(text);
  const t=(upper&&!cjk?text.toUpperCase():text).trim().replace(/\s+/g," ");
  // Chinese and Japanese break between words (not inside one), and never put punctuation at a line's start.
  let toks;
  if(cjk){const seg=typeof Intl!=="undefined"&&Intl.Segmenter?[...new Intl.Segmenter("zh",{granularity:"word"}).segment(t.replace(/\s/g,""))].map(x=>x.segment):[...t.replace(/\s/g,"")];
    toks=[];for(const x of seg){if(/^[，。、：；！？）」』》,.:;!?)]+$/.test(x)&&toks.length)toks[toks.length-1]+=x;else toks.push(x);}}
  else toks=t.split(" ");
  const sep=cjk?"":" ";
  const L=lh||(cjk?1.12:.94);
  const lines=(cuts)=>{const out=[];let a=0;for(const c of [...cuts,toks.length]){out.push(toks.slice(a,c).join(sep));a=c;}return out;};
  const cands=[[ ]];
  for(let i=1;i<toks.length;i++)cands.push([i]);
  if(toks.length<=40)for(let i=1;i<toks.length;i++)for(let j=i+1;j<toks.length;j++)cands.push([i,j]);
  let best=null;
  for(const c of cands){
    const ls=lines(c),n=ls.length,wmax=Math.max(...ls.map(l=>width(l,fam,fw)));
    // up to 6% narrower than natural is fine (the type is squeezed that little)
    let size=Math.min(max,(box.w*1.06)/wmax,box.h/(n*L));
    const punct=ls.slice(0,-1).filter(l=>/[，。、：；！？:;,.!?—-]$/.test(l)).length;
    const score=size*(n===1?1.06:n===2?1:.94)-(Math.max(...ls.map(l=>l.length))-Math.min(...ls.map(l=>l.length)))*.01+punct*size*.2;
    if(!best||score>best.score)best={ls,size,score,wmax};
  }
  let size=Math.max(min,best.size);
  return {lines:best.ls,size,lh:L,cjk,squeeze:best.wmax*size>box.w};
}
/** Words put into the SVG as text: never markup. */
const esc=(t)=>String(t).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
function titleSvg(o,box){
  const fam=`${o.font||F.din},${CJK}`,fw=o.fw||700;
  const f=fit(LESSON.title,{fam,fw,box,max:o.max||24,min:o.min||6,upper:o.upper!==false});
  const n=f.lines.length,step=f.size*f.lh,anchor=box.anchor||"top";
  // (The week's name is the teacher's own words: escaped, like the title, before it goes into the picture.)
  const subTxt=`${esc(LESSON.week.toUpperCase())} · ${Number(LESSON.count)||0} CARD${LESSON.count==1?"":"S"}`;
  let first,sy;
  if(anchor==="top"){sy=box.y+3;first=box.y+5+f.size*.82;}
  else if(anchor==="bottom"){const last=box.y+box.h-6;first=last-(n-1)*step;sy=box.y+box.h;}
  else{const mid=box.y+box.h/2;first=mid-(n-1)*step/2+f.size*.32;sy=first+(n-1)*step+6;}
  const x=box.align==="left"?box.x:box.x+box.w/2,ta=box.align==="left"?"start":"middle";
  const tl=f.lines.map((l,i)=>{const w=width(l,fam,fw)*f.size;const fitW=w>box.w?`textLength="${box.w}" lengthAdjust="spacingAndGlyphs"`:(o.justify&&w>box.w*.86&&!f.cjk?`textLength="${box.w}" lengthAdjust="spacingAndGlyphs"`:"");return `<text x="${x}" y="${(first+i*step).toFixed(2)}" text-anchor="${ta}" font-family="${fam}" font-weight="${fw}" font-size="${f.size.toFixed(2)}" ${fitW} fill="${o.tc}" ${o.ls&&!f.cjk?`letter-spacing="${o.ls}"`:""}>${esc(l)}</text>`;}).join("");
  const sub=o.nosub?"":`<text x="${x}" y="${sy.toFixed(2)}" text-anchor="${ta}" font-family="${F.din},${CJK}" font-size="3.5" letter-spacing=".9" fill="${o.sc||o.tc}" opacity=".9">${subTxt}</text>`;
  return tl+sub;
}
const BOX={top:{x:9,y:8,w:82,h:30,anchor:"top"},bottom:{x:9,y:98,w:82,h:32,anchor:"bottom"},mid:{x:12,y:52,w:76,h:34,anchor:"mid"},topL:{x:9,y:8,w:70,h:30,anchor:"top",align:"left"},botL:{x:9,y:96,w:72,h:34,anchor:"bottom",align:"left"}};
function poster(o){
  const id=uid(),r=RNG(o.seed||7),defs=[];
  const off=()=>`translate(${((r()-.5)*1.1).toFixed(2)} ${((r()-.5)*1.1).toFixed(2)})`;
  const L=(fill,inner,extra="")=>`<g fill="${fill}" transform="${off()}" ${extra}>${inner}</g>`;
  let hn=0;const ht=(c,rad=.5,size=1.7,ang=30)=>{const pid=`${id}h${hn++}`;defs.push(`<pattern id="${pid}" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="rotate(${ang})"><circle cx="${size/2}" cy="${size/2}" r="${rad}" fill="${c}"/></pattern>`);return `url(#${pid})`;};
  let gn=0;const lg=(stops,x2=0,y2=1)=>{const g=`${id}g${gn++}`;defs.push(`<linearGradient id="${g}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([a,c,op=1])=>`<stop offset="${a}" stop-color="${c}" stop-opacity="${op}"/>`).join("")}</linearGradient>`);return `url(#${g})`;};
  const art=o.scene({L,ht,lg,r,id});
  const box=typeof o.box==="string"?BOX[o.box]:o.box;
  const frame=o.frame?`<rect x="5" y="5" width="90" height="127" fill="none" stroke="${o.frame}" stroke-width=".8"/>`:"";
  const filt=`<filter id="${id}i" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="2.6" numOctaves="1" seed="${o.seed||3}" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale=".22" result="d"/><feColorMatrix in="t" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -14 9.6" result="m"/><feComposite in="d" in2="m" operator="in"/></filter>`;
  return `<svg class="L" viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice"><defs>${filt}${defs.join("")}</defs><g filter="url(#${id}i)">${art}${frame}${titleSvg(o,box)}</g></svg>`;
}
const P={
  mtn:(y,pk,fill)=>`<path d="M-5 ${y}${pk.map(([x,h])=>`L${x} ${y-h}`).join("")}L105 ${y}V145H-5Z" fill="${fill}"/>`,
  hill:(y,a,f,ph=0,n=2)=>{let d=`M-5 ${y}`;for(let x=-5;x<=105;x+=5)d+=`L${x} ${(y-Math.sin((x/110)*Math.PI*n+ph)*a).toFixed(1)}`;return `<path d="${d}V145H-5Z" fill="${f}"/>`;},
  waves:(y,a,f,k=8,ph=0)=>{let d=`M-5 ${y}`;for(let x=-5;x<=105;x+=2.5)d+=`L${x} ${(y-Math.sin(x/k+ph)*a).toFixed(2)}`;return `<path d="${d}V145H-5Z" fill="${f}"/>`;},
  pines:(y,xs,h,f)=>xs.map((x,i)=>{const hh=h*(.7+((i*37)%10)/22);return `<path d="M${x} ${y-hh}L${x+hh*.28} ${y}H${x-hh*.28}Z" fill="${f}"/>`}).join(""),
  stars:(r,n,y0,y1,f,max=.45)=>Array.from({length:n},()=>`<circle cx="${(r()*100).toFixed(1)}" cy="${(y0+r()*(y1-y0)).toFixed(1)}" r="${(.15+r()*max).toFixed(2)}" fill="${f}"/>`).join(""),
  rays:(cx,cy,r1,r2,n,f,rot=0)=>Array.from({length:n},(_,i)=>{const a=(i/n)*Math.PI*2+rot,b=a+Math.PI/n;return `<path d="M${(cx+Math.cos(a)*r1).toFixed(1)} ${(cy+Math.sin(a)*r1).toFixed(1)}L${(cx+Math.cos(a)*r2).toFixed(1)} ${(cy+Math.sin(a)*r2).toFixed(1)}L${(cx+Math.cos(b)*r2).toFixed(1)} ${(cy+Math.sin(b)*r2).toFixed(1)}L${(cx+Math.cos(b)*r1).toFixed(1)} ${(cy+Math.sin(b)*r1).toFixed(1)}Z" fill="${f}"/>`}).join(""),
  cloud:(x,y,s,f)=>`<path transform="translate(${x} ${y}) scale(${s})" d="M-14 4a6 6 0 0 1 3-11 9 9 0 0 1 17-2 7 7 0 0 1 9 7 5 5 0 0 1 0 10H-11a4 4 0 0 1-3-4z" fill="${f}"/>`,
};
const mk=(name,zh,paper,o)=>({name,zh,bg:paper,ink:o.tc||"#1b1b1a",finish:"matte",inkIn:1,layers:()=>poster(o)+tex("grain",.45)+tex("mottle",.22)+tex("fleck",.35),print:()=>""});

function art(o){
  const id=uid(),r=RNG(o.seed||7),defs=[];
  const reg=o.reg??1.1;
  const off=()=>`translate(${((r()-.5)*reg).toFixed(2)} ${((r()-.5)*reg).toFixed(2)})`;
  const blend=o.multiply?` style="mix-blend-mode:multiply"`:"";
  const L=(fill,inner,extra="")=>`<g fill="${fill}" transform="${off()}"${blend} ${extra}>${inner}</g>`;
  let hn=0;const ht=(c,rad=.5,size=1.7,ang=30)=>{const pid=`${id}h${hn++}`;defs.push(`<pattern id="${pid}" width="${size}" height="${size}" patternUnits="userSpaceOnUse" patternTransform="rotate(${ang})"><circle cx="${size/2}" cy="${size/2}" r="${rad}" fill="${c}"/></pattern>`);return `url(#${pid})`;};
  let gn=0;const lg=(stops,x2=0,y2=1)=>{const g=`${id}g${gn++}`;defs.push(`<linearGradient id="${g}" x1="0" y1="0" x2="${x2}" y2="${y2}">${stops.map(([a,c,op=1])=>`<stop offset="${a}" stop-color="${c}" stop-opacity="${op}"/>`).join("")}</linearGradient>`);return `url(#${g})`;};
  // paper cut: a layer at a depth, with its own shadow, moving with the pointer
  defs.push(`<filter id="${id}ds" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx=".5" dy="1.1" stdDeviation="1" flood-color="#2b2016" flood-opacity=".38"/></filter>`);
  const D=(depth,fill,inner)=>`<g fill="${fill}" filter="url(#${id}ds)" style="transform:translate(calc(var(--mx,0)*${depth}px),calc(var(--my,0)*${depth*.6}px));transition:transform .25s ease-out">${inner}</g>`;
  // relief: a shape pressed into the paper (or raised from it): a light edge and a dark edge
  const R=(inner,{up=false,fill="none",k=1}={})=>{const a=up?1:-1;return `<g fill="#fff" opacity="${Math.min(1,.9*k)}" transform="translate(${.6*a*-1} ${.75*a*-1})">${inner}</g><g fill="#000" opacity="${Math.min(.6,.32*k)}" transform="translate(${.6*a} ${.75*a})">${inner}</g><g fill="${fill}">${inner}</g>`;};
  // woodcut: gouge marks cut into a shape
  // woodcut: rows of gouge cuts across a shape, at an angle, each row broken into tapered strokes
  let cn=0;const carve=(shape,{ang=-20,gap=2.6,w=.8,col="#f1e8d6",fade=[0,1],wave=1.2}={})=>{const c=`${id}c${cn++}`;defs.push(`<clipPath id="${c}">${shape}</clipPath>`);let s="";
    for(let y=-40;y<180;y+=gap){const pts=[];for(let x=-20;x<=120;x+=4)pts.push(`${x} ${(y+Math.sin(x/9+y)*wave).toFixed(2)}`);const dash=Array.from({length:8},()=>`${(3+r()*12).toFixed(1)} ${(1+r()*5).toFixed(1)}`).join(" ");
      s+=`<path d="M${pts.join("L")}" stroke="${col}" stroke-width="${(w*(.6+r()*.7)).toFixed(2)}" stroke-dasharray="${dash}" stroke-linecap="round" fill="none"/>`;}
    return `<g clip-path="url(#${c})"><g transform="rotate(${ang} 50 70)">${s}</g></g>`;};
  const art=o.scene({L,ht,lg,r,id,D,R,carve});
  const box=typeof o.box==="string"?BOX[o.box]:o.box;
  let words=titleSvg(o,box);
  if(o.title==="deboss")words=`<g transform="translate(.3 .4)" opacity=".85">${titleSvg({...o,tc:"#fff",sc:"#fff"},box)}</g><g transform="translate(-.25 -.35)" opacity=".3">${titleSvg({...o,tc:"#000",sc:"#000"},box)}</g>`+words;
  if(o.title==="emboss")words=`<g transform="translate(-.3 -.4)" opacity=".9">${titleSvg({...o,tc:"#fff",sc:"#fff"},box)}</g><g transform="translate(.35 .45)" opacity=".35">${titleSvg({...o,tc:"#000",sc:"#000"},box)}</g>`+words;
  if(o.title==="riso")words=`<g transform="translate(.9 .6)" style="mix-blend-mode:multiply">${titleSvg({...o,tc:o.tc2||"#ff48b0",sc:o.tc2||"#ff48b0"},box)}</g><g style="mix-blend-mode:multiply">${words}</g>`;
  if(o.title==="cut")words=`<g filter="url(#${id}ds)" style="transform:translate(calc(var(--mx,0)*3px),calc(var(--my,0)*2px));transition:transform .25s ease-out">${words}</g>`;
  const F2={
    screen:`<feTurbulence type="fractalNoise" baseFrequency="2.6" numOctaves="1" seed="${o.seed||3}" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale=".22" result="d"/><feColorMatrix in="t" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -14 9.6" result="m"/><feComposite in="d" in2="m" operator="in"/>`,
    riso:`<feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="1" seed="${o.seed||3}" result="t"/><feColorMatrix in="t" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -11 7.1" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/>`,
    wood:`<feTurbulence type="fractalNoise" baseFrequency=".03 .7" numOctaves="2" seed="${o.seed||3}" result="t"/><feColorMatrix in="t" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -12 7.4" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/>`,
    none:``,
  };
  const fk=o.filter||"none";
  const filt=fk==="none"?"":`<filter id="${id}i" x="-5%" y="-5%" width="110%" height="110%">${F2[fk]}</filter>`;
  const inside=fk==="wood"?"":words,outside=fk==="wood"?words:"";
  return `<svg class="L" viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice"><defs>${filt}${defs.join("")}</defs><g ${fk==="none"?"":`filter="url(#${id}i)"`}>${art}${inside}</g>${outside}</svg>`;
}
const sheen=(o=.75)=>`<div class="L" style="background:linear-gradient(calc(112deg + var(--mx,0)*40deg),transparent 30%,rgba(255,255,255,${o}) 45%,transparent 58%);mix-blend-mode:soft-light"></div>`;
// —— opal: milky white, soft colour moving under it, one raised shape ——
const OPALP=(c)=>`<div class="L" style="background:${c.base||"#f3f0eb"}"></div><div class="L" style="filter:blur(.45em) hue-rotate(calc(var(--mx,0)*110deg));background:radial-gradient(42% 30% at calc(30% + var(--mx,0)*15%) 30%,${c.a},transparent 70%),radial-gradient(42% 30% at 75% calc(55% + var(--my,0)*12%),${c.b},transparent 70%),radial-gradient(48% 32% at 40% 85%,${c.c},transparent 70%),radial-gradient(30% 20% at 70% 18%,${c.d},transparent 70%);opacity:.78"></div><div class="L" style="background:rgba(255,255,255,.26)"></div>`+tex("crinkle",.55,"soft-light")+sheen(.7);
const PAL={
  classic:{a:"#ff9fc6",b:"#8fe3c6",c:"#b9a4ff",d:"#ffe08a"},
  peach:{a:"#ffb38a",b:"#9fd0ff",c:"#ffc4d8",d:"#fff0a0"},
  aqua:{a:"#8fe0e8",b:"#c4b0ff",c:"#9fe8c0",d:"#ffd0e8"},
  rose:{a:"#ffa8b8",b:"#ffd9a0",c:"#e0b0ff",d:"#ffe8f0"},
  mint:{a:"#9fecc8",b:"#a8d8ff",c:"#fff2a8",d:"#c8f0e0"},
  dusk:{a:"#c8a0ff",b:"#ff9fb8",c:"#8fb8ff",d:"#ffd0a0"},
  sea:{a:"#7fd8e0",b:"#9fb8ff",c:"#b8f0d8",d:"#e0d0ff"},
  berry:{a:"#ff8fb8",b:"#b89fff",c:"#ffb0d0",d:"#a0e0ff"},
  warm:{base:"#f5efe6",a:"#ffc48f",b:"#ffa0b0",c:"#f0d090",d:"#ffe0c0"},
  cool:{base:"#eff1f4",a:"#a0c8ff",b:"#a8f0e0",c:"#c8b8ff",d:"#d8f0ff"},
};
// shapes, drawn around (50,70)
const SH={
  star:`<path d="M50 40l9 20 22 2-17 15 5 22-19-11-19 11 5-22-17-15 22-2z"/>`,
  moon:`<path d="M60 42a28 28 0 1 0 0 56a36 36 0 0 1 0-56z"/>`,
  sun:`<circle cx="50" cy="70" r="14"/>`+Array.from({length:12},(_,i)=>{const a=i/12*Math.PI*2;return `<path d="M${(50+Math.cos(a)*19).toFixed(1)} ${(70+Math.sin(a)*19).toFixed(1)}L${(50+Math.cos(a+.13)*30).toFixed(1)} ${(70+Math.sin(a+.13)*30).toFixed(1)}L${(50+Math.cos(a-.13)*30).toFixed(1)} ${(70+Math.sin(a-.13)*30).toFixed(1)}Z"/>`}).join(""),
  planet:`<circle cx="50" cy="70" r="16"/><path fill-rule="evenodd" transform="rotate(-16 50 70)" d="M12 70a38 8 0 1 0 76 0a38 8 0 1 0-76 0zM18 70a32 5 0 1 1 64 0a32 5 0 1 1-64 0z"/>`,
  peaks:`<path d="M12 96L36 56L48 70L62 46L88 96Z"/><path d="M62 46l7 12-4-2-3 4-3-4-4 2z" fill="rgba(255,255,255,.5)"/>`,
  wave:`<path d="M14 96C14 70 34 50 56 52C74 54 84 66 80 78C77 86 66 88 60 82C56 77 58 70 64 69C60 64 50 64 44 70C36 78 38 92 50 96Z"/>`,
  leaf:`<path d="M50 40C76 54 78 94 50 108C22 94 24 54 50 40Z"/>`,
  feather:`<path d="M66 38C44 48 32 72 34 100L38 100C40 90 46 82 54 76C50 76 46 76 44 74C52 70 58 66 62 60C58 60 54 59 52 58C60 54 66 48 66 38Z"/><path d="M36 100l-4 8 2 1 4-9z"/>`,
  flower:Array.from({length:6},(_,i)=>`<ellipse cx="50" cy="52" rx="8" ry="16" transform="rotate(${i*60} 50 70)"/>`).join("")+`<circle cx="50" cy="70" r="7"/>`,
  shell:`<path d="M50 100L22 64C30 48 70 48 78 64Z"/><path d="M44 100h12l-3 6h-6z"/>`,
  key:`<path fill-rule="evenodd" d="M50 34a13 13 0 1 1 0 26a13 13 0 1 1 0-26zM50 41a6 6 0 1 0 0 12a6 6 0 1 0 0-12z"/><path d="M47 58h6v44h-6z"/><path d="M53 84h9v5h-9zM53 94h7v5h-7z"/>`,
  compass:`<path d="M50 38l6 26 26 6-26 6-6 26-6-26-26-6 26-6z"/><path d="M50 52l3 15 15 3-15 3-3 15-3-15-15-3 15-3z" transform="rotate(45 50 70)"/>`,
  cloud:`<path d="M24 86a10 10 0 0 1 4-19 15 15 0 0 1 28-6 12 12 0 0 1 20 10 9 9 0 0 1 0 15z"/>`,
  keyhole:`<circle cx="50" cy="58" r="13"/><path d="M42 64L36 100H64L58 64Z"/>`,
  hourglass:`<path d="M30 38h40v5C70 58 56 64 56 70S70 82 70 97v5H30v-5C30 82 44 76 44 70S30 58 30 43z"/>`,
  butterfly:`<path d="M49 70C40 50 20 44 18 56C16 66 30 72 44 72C30 76 22 88 30 94C38 100 48 86 49 74Z"/><path d="M51 70C60 50 80 44 82 56C84 66 70 72 56 72C70 76 78 88 70 94C62 100 52 86 51 74Z"/><path d="M48.5 60h3v30h-3z"/>`,
  snow:[0,60,120].map(a=>`<g transform="rotate(${a} 50 70)"><rect x="48" y="40" width="4" height="60" rx="2"/><path d="M50 50l-7-7 2.8-2.8 4.2 4.2 4.2-4.2 2.8 2.8zM50 90l-7 7 2.8 2.8 4.2-4.2 4.2 4.2 2.8-2.8z"/></g>`).join(""),
  plane:`<path d="M18 72L84 44L64 98L52 80L40 92L42 76Z"/>`,
  bird:`<path d="M20 74C30 66 42 66 50 72C56 60 70 52 84 56C74 58 66 64 62 72C70 72 76 76 80 82C68 80 58 80 50 84C40 86 28 82 20 74Z"/>`,
  gem:`<path d="M32 50h36l16 18-34 38-34-38z"/>`,
};
const opal=(name,zh,pal,shape,{box="bottom",font=F.did,fw=400,tc="#4a4458",dy}={})=>({name,zh,bg:PAL[pal].base||"#f3f0eb",ink:tc,finish:"foil",inkIn:0,
  layers:()=>OPALP(PAL[pal])+art({reg:0,title:"emboss",seed:name.length,box,font,fw,tc,scene:({R})=>`<g transform="translate(0 ${dy??(box==="top"?12:-12)})">${R(SH[shape],{up:true,k:1.25,fill:"rgba(251,250,248,.93)"})}</g>`})+tex("spark",.6,"screen")+tex("grain",.1),print:()=>""});

const POSTERS=[
mk("Sunrise","大太阳从三层山后升起，暖橙到深紫。","#f3e4c8",{seed:1,box:"top",font:F.fut,fw:600,tc:"#2c1d33",scene:({L,ht})=>L("#f0a04b",`<circle cx="50" cy="92" r="26"/>`)+L(ht("#e0603a",.5),`<circle cx="50" cy="92" r="26"/>`)+L("#d9643f",P.hill(102,5,"#d9643f",.5,1.3))+L("#8f3a4a",P.hill(114,5,"#8f3a4a",2,1.7))+L("#2c1d33",P.hill(126,4,"#2c1d33",1,2.2))}),
mk("Eclipse","藏青底上一轮日食，黑盘外一圈光芒。","#14182c",{seed:2,box:"bottom",font:F.did,fw:400,tc:"#efe3c2",upper:true,scene:({L,ht})=>L("#e9b649",P.rays(50,48,22,38,36,"#e9b649"))+L(ht("#e9b649",.4),`<circle cx="50" cy="48" r="26"/>`)+L("#0a0c16",`<circle cx="50" cy="48" r="20"/>`)+L("#efe3c2",`<circle cx="50" cy="48" r="20.6" fill="none" stroke="#efe3c2" stroke-width=".6"/>`)}),
mk("Night peaks","星空下的雪山和一弯月亮。","#151d33",{seed:3,box:"top",font:F.cop,fw:400,tc:"#e6dcc4",max:13,scene:({L,r})=>L("#e6dcc4",P.stars(r,60,36,90,"#e6dcc4"))+L("#e6dcc4",`<circle cx="72" cy="52" r="7"/>`)+L("#151d33",`<circle cx="75" cy="50" r="6.2"/>`)+L("#3c4d74",P.mtn(112,[[14,30],[36,46],[58,28],[80,42],[100,26]],"#3c4d74"))+L("#e6dcc4",`<path d="M36 66l6 8 3-3 3 5H31zM80 70l5 7 3-2 3 4H75z"/>`)+L("#0b1122",P.mtn(140,[[0,18],[30,26],[64,16],[92,24]],"#0b1122"))}),
mk("Waves","一层层的浪从下往上，深海蓝到浅青。","#ece4d2",{seed:4,box:"top",font:F.avc,tc:"#0f2f48",scene:({L})=>["#9fd1cc","#5fa8b0","#2f7a91","#174d6b","#0f2f48"].map((c,i)=>L(c,P.waves(58+i*16,3.2,c,5.5,i*1.3))).join("")}),
mk("Horizon","海平线上的太阳，倒影碎成一条条。","#f2e6cf",{seed:5,box:"top",font:F.did,fw:400,tc:"#1c3550",scene:({L})=>L("#e7663f",`<path d="M26 88a24 24 0 0 1 48 0z"/>`)+L("#1c3550",`<rect y="88" width="100" height="52"/>`)+L("#e7663f",[0,1,2,3,4,5,6].map(i=>`<rect x="${30+i*1.5}" y="${92+i*5.5}" width="${40-i*3}" height="${2.4-i*.2}" rx="1"/>`).join(""))}),
mk("Dunes","沙丘的曲线和一颗白色的太阳。","#f0dcb8",{seed:6,box:"bottom",font:F.rock,tc:"#f6e6c8",scene:({L,ht})=>L("#f7efe0",`<circle cx="66" cy="34" r="10"/>`)+L("#e2a05a",P.hill(60,8,"#e2a05a",.3,1.2))+L(ht("#b8562c",.45),P.hill(60,8,"#b8562c",.3,1.2).replace(/fill="[^"]*"/,""))+L("#c2672f",P.hill(78,7,"#c2672f",1.8,1.5))+L("#7a3018",P.hill(94,6,"#7a3018",3,1.8))}),
mk("Pines","一排排松树，后面是雾里的网点。","#e9ece3",{seed:7,box:"top",font:F.fut,fw:500,tc:"#1d3a2d",ls:1,scene:({L,ht})=>L(ht("#8fae9b",.45),`<rect y="40" width="100" height="60"/>`)+L("#8fae9b",P.pines(108,[0,12,22,34,46,58,70,82,94],34,"#8fae9b"))+L("#3f6b52",P.pines(122,[6,18,30,42,54,66,78,90],36,"#3f6b52"))+L("#1d3a2d",P.pines(140,[0,14,28,42,56,70,84,98],38,"#1d3a2d"))}),
mk("Comet","一颗彗星斜着划过星空，尾巴是网点。","#10162a",{seed:8,box:"bottom",font:F.din,tc:"#efe6cf",scene:({L,r,ht})=>L("#efe6cf",P.stars(r,70,4,98,"#efe6cf"))+L(ht("#7fd0d8",.5,1.5),`<path d="M10 20L74 62L70 68Z"/>`)+L("#7fd0d8",`<path d="M30 34L74 62L72 65Z"/>`)+L("#fff6da",`<circle cx="74" cy="64" r="4"/>`)}),
mk("Ringed planet","一颗巨大的带环行星，压在包的下半部。","#1a1430",{seed:9,box:"top",font:F.fut,fw:600,tc:"#f2e2c2",scene:({L,r,ht})=>L("#f2e2c2",P.stars(r,40,36,140,"#f2e2c2"))+L("#e07b4f",`<circle cx="50" cy="98" r="28"/>`)+L(ht("#8a3a3a",.55),`<path d="M50 70a28 28 0 0 1 0 56z"/>`)+L("none",`<ellipse cx="50" cy="98" rx="48" ry="10" fill="none" stroke="#f2c76a" stroke-width="3" transform="rotate(-14 50 98)"/>`)}),
mk("Beacon","灯塔的光柱是留白的，扫过夜海。","#0f2340",{seed:10,box:"bottom",font:F.did,fw:400,tc:"#f1cf5a",scene:({L,ht})=>L("#f1cf5a",`<path d="M58 40L110 22V58Z"/>`)+L(ht("#f1cf5a",.4,1.6),`<path d="M58 40L-10 12V68Z"/>`)+L("#e9e1cc",`<path d="M53 86L55 44H61L63 86Z"/><rect x="54" y="38" width="8" height="6"/><path d="M53 38l5-6 5 6z"/>`)+L("#c33b2e",`<rect x="54" y="56" width="9" height="5"/><rect x="53.5" y="72" width="10" height="5"/>`)+L("#08162b",P.waves(90,1.6,"#08162b",4))}),
mk("Keyhole","一个大钥匙孔，孔里是另一个世界的落日——想打开看看。","#1d1b1a",{seed:11,box:"bottom",font:F.bod,fw:400,tc:"#efe2c6",scene:({L})=>L("#f0a04b",`<circle cx="50" cy="50" r="16"/><path d="M41 58L36 92H64L59 58Z"/>`)+L("#d9533a",`<path d="M34 76Q50 70 66 76V92H34Z"/>`)+L("#efe2c6",`<circle cx="50" cy="46" r="5"/>`)+L("#1d1b1a",`<rect x="30" y="84" width="40" height="10"/>`)}),
mk("Open door","一扇半开的门，暖光从门缝洒出来。","#20232e",{seed:12,box:"top",font:F.fut,fw:500,tc:"#f1dca8",scene:({L,ht})=>L(ht("#f1c56a",.55,1.6),`<path d="M44 104L66 104L100 140H-10Z"/>`)+L("#f1c56a",`<rect x="36" y="48" width="30" height="56"/>`)+L("#3a3f52",`<path d="M36 48L50 52V108L36 104Z"/>`)+L("#f1c56a",`<circle cx="47" cy="80" r="1"/>`)}),
mk("Lit window","夜里墙上一扇亮着的窗，窗里一盏灯。","#1b2233",{seed:13,box:"bottom",font:F.rock,tc:"#f2d98a",scene:({L})=>L("#26304a",`<rect x="0" y="0" width="100" height="96"/>`)+L("#f2c862",`<rect x="30" y="26" width="40" height="50"/>`)+L("#26304a",`<rect x="49" y="26" width="2" height="50"/><rect x="30" y="50" width="40" height="2"/>`)+L("#c8552f",`<path d="M58 62h8l-2-6h-4z"/><rect x="61.4" y="62" width="1.2" height="8"/>`)+L("#11172a",`<rect x="26" y="76" width="48" height="4"/>`)}),
mk("Moon stairs","一道楼梯一直通到月亮。","#eadfca",{seed:14,box:"bottom",font:F.did,fw:400,tc:"#1e2742",scene:({L})=>L("#1e2742",`<rect width="100" height="96"/>`)+L("#efe3c4",`<circle cx="70" cy="26" r="11"/>`)+L("#c96a45",[0,1,2,3,4,5,6,7].map(i=>`<rect x="${12+i*6}" y="${88-i*8}" width="${10}" height="${3}"/>`).join(""))}),
mk("Labyrinth","圆形迷宫，一圈圈缺口，中心一个点。","#efe6d3",{seed:15,box:"top",font:F.cop,fw:400,tc:"#2a2438",max:13,scene:({L})=>L("none",[8,14,20,26,32].map((rr,i)=>{const g=40+i*67;return `<circle cx="50" cy="88" r="${rr}" fill="none" stroke="${i%2?"#c4553a":"#2a2438"}" stroke-width="2.4" stroke-dasharray="${(2*Math.PI*rr-6).toFixed(1)} 6" stroke-dashoffset="${g}"/>`}).join(""))+L("#c4553a",`<circle cx="50" cy="88" r="2.6"/>`)}),
mk("Spiral","一条黄金螺旋线和对应的方格。","#f1ebde",{seed:16,box:"bottom",font:F.fut,fw:500,tc:"#1d1d1b",scene:({L})=>L("none",`<rect x="10" y="20" width="80" height="50" fill="none" stroke="#1d1d1b" stroke-width=".5"/><path d="M60 20V70M60 51H90M72.4 51V70M72.4 58.5H60" stroke="#1d1d1b" stroke-width=".5"/>`)+L("none",`<path d="M10 70A50 50 0 0 1 60 20A30 30 0 0 1 90 50A19 19 0 0 1 72 69A12 12 0 0 1 60 58" fill="none" stroke="#d9553a" stroke-width="2.2"/>`)+L("#e8b43a",`<rect x="60" y="51" width="12.4" height="19"/>`)}),
mk("Target","三种颜色的同心圆，正中一个点。","#efe8db",{seed:17,box:"top",font:F.din,tc:"#1d1d1b",scene:({L})=>["#1d1d1b","#e2512f","#efe8db","#2e5aa6","#efe8db","#e8b43a"].map((c,i)=>L(c,`<circle cx="50" cy="88" r="${36-i*6}"/>`)).join("")}),
mk("Rays","老海报的放射光芒，红黄两色。","#f3dc9a",{seed:18,box:"mid",font:F.rock,tc:"#3a1c10",scene:({L})=>L("#e05a35",P.rays(50,70,4,120,22,"#e05a35"))+L("#f3dc9a",`<rect x="6" y="48" width="88" height="44" rx="2"/>`)+L("none",`<rect x="8" y="50" width="84" height="40" fill="none" stroke="#3a1c10" stroke-width=".6"/>`)}),
mk("Checker","斜放的棋盘格，中间一个红色圆。","#efe8da",{seed:19,box:"bottom",font:F.fut,fw:700,tc:"#1b1b1a",scene:({L})=>`<g transform="rotate(-12 50 50)">${L("#1b1b1a",Array.from({length:9*9},(_,k)=>{const i=k%9,j=Math.floor(k/9);return (i+j)%2?`<rect x="${-10+i*14}" y="${-20+j*14}" width="14" height="14"/>`:""}).join(""))}</g>${L("#efe8da",`<rect y="94" width="100" height="50"/>`)}${L("#e2462f",`<circle cx="50" cy="52" r="16"/>`)}`}),
mk("Stripes","粗斜条纹，中间挖出一个圆。","#efe6d4",{seed:20,box:"bottom",font:F.avc,tc:"#22324a",scene:({L})=>L("#22324a",Array.from({length:14},(_,i)=>`<path d="M${-60+i*12} 0L${-30+i*12} 0L${30+i*12} 96L${0+i*12} 96Z"/>`).join(""))+L("#efe6d4",`<circle cx="50" cy="50" r="22"/>`)+L("#e8a33a",`<circle cx="50" cy="50" r="16"/>`)}),
mk("Bauhaus","圆、半圆、方块和线的构成。","#f0eadc",{seed:21,box:"topL",font:F.fut,fw:700,tc:"#1b1b1a",scene:({L})=>L("#2c56a5",`<rect x="52" y="56" width="40" height="40"/>`)+L("#e2462f",`<circle cx="36" cy="84" r="22"/>`)+L("#f2c230",`<path d="M52 120a20 20 0 0 1 40 0z"/>`)+L("#1b1b1a",`<rect x="8" y="118" width="84" height="2"/><rect x="18" y="44" width="2" height="76"/>`)}),
mk("Arches","一排拱门往远处退，像走廊。","#ecdcc0",{seed:22,box:"top",font:F.bask,fw:600,tc:"#4a2418",scene:({L})=>L("#c96a45",`<rect y="46" width="100" height="96"/>`)+L("#ecdcc0",[[50,128,22],[50,118,15],[50,111,10],[50,106,6.5]].map(([x,y,w])=>`<path d="M${x-w} ${y}V${y-w*2.2}a${w} ${w} 0 0 1 ${w*2} 0V${y}Z"/>`).join(""))+L("#8a3a24",`<path d="M28 128V79.6a22 22 0 0 1 44 0V128h-7V83a15 15 0 0 0-30 0v45z"/>`)}),
mk("Bridge","拱桥和水里的倒影合成一个圆。","#e9e3d2",{seed:23,box:"top",font:F.did,fw:400,tc:"#20344a",scene:({L,ht})=>L("#20344a",`<path d="M-5 84H105V90H80a30 30 0 0 0-60 0H-5Z"/>`)+L(ht("#20344a",.4),`<path d="M-5 90H20a30 30 0 0 0 60 0H105V96H80a30 30 0 0 1-60 0H-5Z" opacity=".9"/>`)+L("#6f9fb0",`<rect y="96" width="100" height="44"/>`)+L("#e9e3d2",`<path d="M20 96a30 30 0 0 0 60 0" fill="none" stroke="#e9e3d2" stroke-width=".8" stroke-dasharray="3 2"/>`)}),
mk("Island","大月亮下一座小岛，一棵棕榈树。","#122638",{seed:24,box:"bottom",font:F.rock,tc:"#f1e2bf",scene:({L,r})=>L("#f1e2bf",P.stars(r,30,0,60,"#f1e2bf",.3)+`<circle cx="50" cy="44" r="22"/>`)+L("#1f4a5e",P.waves(78,1.4,"#1f4a5e",3))+L("#0a1622",`<path d="M30 78a20 6 0 0 1 40 0z"/><path d="M52 76C52 66 50 60 46 54" stroke="#0a1622" stroke-width="1.6" fill="none"/><path d="M46 54c-6-2-12 0-14 4 5-2 9-2 14-4zM46 54c6-3 12-2 14 2-5-1-9-1-14-2zM46 54c-2-5-7-8-12-7 4 2 8 4 12 7zM46 54c3-5 8-7 12-5-4 1-8 2-12 5z"/>`)}),
mk("Clouds","一层层叠起来的云，粉蓝和奶油。","#cfe0ea",{seed:25,box:"top",font:F.fut,fw:600,tc:"#2a3a5c",scene:({L})=>L("#f4ead8",P.cloud(30,70,2,"#f4ead8")+P.cloud(74,84,1.6,"#f4ead8"))+L("#f2c2c8",P.cloud(52,100,2.4,"#f2c2c8"))+L("#9cb4d6",P.cloud(24,118,2.2,"#9cb4d6")+P.cloud(80,124,2,"#9cb4d6"))}),
mk("Rain","斜斜的雨线落在一把红伞上。","#d9dfe4",{seed:26,box:"top",font:F.din,tc:"#243243",scene:({L})=>L("#243243",Array.from({length:60},(_,i)=>`<rect x="${(i*37)%100}" y="${40+((i*53)%90)}" width=".7" height="6" transform="rotate(16 ${(i*37)%100} ${40+((i*53)%90)})"/>`).join(""))+L("#d23b30",`<path d="M26 92a24 20 0 0 1 48 0c-4-3-8-3-12 0-4-3-8-3-12 0-4-3-8-3-12 0-4-3-8-3-12 0z"/>`)+L("#243243",`<path d="M49.4 72h1.2v34a4 4 0 0 1-8 0h1.2a2.8 2.8 0 0 0 5.6 0z"/>`)}),
mk("Snow peaks","冬天的雪山，蓝白两色，干净。","#e8eef2",{seed:27,box:"bottom",font:F.fut,fw:500,tc:"#e8eef2",ls:1.5,scene:({L,r})=>L("#9cb7cf",P.mtn(90,[[12,40],[40,58],[66,36],[92,50]],"#9cb7cf"))+L("#e8eef2",`<path d="M40 32l8 12 4-4 5 7H32zM92 40l5 8 3-2 4 6H85z"/>`)+L("#1f3a5c",P.mtn(96,[[0,18],[26,30],[54,16],[82,26],[100,14]],"#1f3a5c"))+L("#ffffff",P.stars(r,40,0,90,"#ffffff",.5))}),
mk("Aurora","松林上方的极光带，绿和紫。","#0e1a24",{seed:28,box:"top",font:F.did,fw:400,tc:"#e7f2e8",scene:({L,lg})=>L(lg([[0,"#58e0a0",0],[.4,"#58e0a0",.9],[1,"#58e0a0",0]]),`<path d="M-5 80C20 50 40 90 60 62S90 50 105 60V90C80 76 70 106 50 86S10 86-5 106Z"/>`)+L(lg([[0,"#a46ad8",0],[.5,"#a46ad8",.7],[1,"#a46ad8",0]]),`<path d="M-5 60C20 40 50 70 70 46S100 40 105 44V62C80 56 70 80 50 66S10 64-5 80Z"/>`)+L("#050b10",P.pines(126,[4,14,24,36,48,60,70,82,94],26,"#050b10")+`<rect y="124" width="100" height="20"/>`)}),
mk("Fields","起伏的田野，一条条耕地的线。","#f0e5c9",{seed:29,box:"top",font:F.avc,tc:"#3a4a1e",scene:({L})=>L("#c9b25a",P.hill(70,5,"#c9b25a",.4,1.3))+L("#8a9a3e",P.hill(88,6,"#8a9a3e",2.2,1.6))+L("#3a4a1e",P.hill(108,5,"#3a4a1e",1.1,2))+L("none",Array.from({length:10},(_,i)=>`<path d="M-5 ${92+i*4.5}Q50 ${84+i*4.5} 105 ${94+i*4.5}" stroke="#c9b25a" stroke-width=".5" fill="none"/>`).join(""))}),
mk("River","俯看一条蜿蜒的河穿过色块田。","#ece4cf",{seed:30,box:"bottom",font:F.fut,fw:700,tc:"#163a4f",scene:({L})=>L("#a8b86a",`<rect x="0" y="0" width="48" height="44"/><rect x="52" y="48" width="48" height="44"/>`)+L("#d6b65c",`<rect x="52" y="0" width="48" height="44"/><rect x="0" y="48" width="48" height="44"/>`)+L("none",`<path d="M20 -4C60 10 70 26 40 40S20 64 60 70S80 86 70 96" stroke="#2c7fa0" stroke-width="7" fill="none" stroke-linecap="round"/>`)}),
mk("City lights","夜里的城市，窗户一格格亮着。","#151a2c",{seed:31,box:"top",font:F.did,fw:400,tc:"#f2d66a",scene:({L,r})=>{let b="",w="";[[2,60],[16,40],[30,74],[44,52],[58,84],[72,46],[86,66]].forEach(([x,h])=>{b+=`<rect x="${x}" y="${140-h}" width="13" height="${h}"/>`;for(let yy=140-h+4;yy<136;yy+=5)for(let xx=x+2;xx<x+11;xx+=4)if(r()<.45)w+=`<rect x="${xx}" y="${yy}" width="2" height="2.4"/>`;});return L("#2e3858",b)+L("#f2d66a",w)}}),
mk("Balloon","热气球飘在山谷上，红白条纹。","#e8eef0",{seed:32,box:"top",font:F.fut,fw:600,tc:"#2a3550",scene:({L})=>L("#d23b30",`<path d="M50 50a18 20 0 0 1 18 20c0 10-10 18-14 24H46c-4-6-14-14-14-24a18 20 0 0 1 18-20z"/>`)+L("#efe8dc",`<path d="M50 50c-4 6-6 14-6 20s2 14 4 24h4c2-10 4-18 4-24s-2-14-6-20z"/>`)+L("#2a3550",`<rect x="46" y="98" width="8" height="5" rx="1"/><path d="M46 94l1 4M54 94l-1 4" stroke="#2a3550" stroke-width=".5"/>`)+L("#9bb08a",P.hill(124,5,"#9bb08a",.5,1.6))+L("#4f6b55",P.hill(134,4,"#4f6b55",2,2))}),
mk("Paper boat","一只纸船漂在大浪上。","#e7eef0",{seed:33,box:"top",font:F.bask,fw:600,tc:"#173a55",scene:({L})=>L("#f5efe2",`<path d="M30 92h40l-6 8H36z"/><path d="M38 92l12-20 12 20z"/>`)+L("#d9cfbc",`<path d="M50 72v20h12z"/>`)+L("#3d7fa3",P.waves(100,3,"#3d7fa3",6))+L("#173a55",P.waves(114,3,"#173a55",6,2))}),
mk("Kite","一只风筝高高飞着，长长的线。","#f0e6cf",{seed:34,box:"bottom",font:F.fut,fw:700,tc:"#2a2a40",scene:({L})=>L("#e2512f",`<path d="M62 18L76 34L62 58L48 34Z"/>`)+L("#2e5aa6",`<path d="M62 18L76 34H48Z"/>`)+L("none",`<path d="M62 58C50 70 60 80 40 92S20 96 14 100" stroke="#2a2a40" stroke-width=".5" fill="none"/>`)+L("#e8b43a",`<path d="M62 62l-2 3 3 1zM58 68l-3 2 3 2zM54 74l-3 1 2 3z"/>`)}),
mk("Constellation","深蓝星图，金色的线连成一个星座。","#0f1733",{seed:35,box:"bottom",font:F.did,fw:400,tc:"#f1ecdc",scene:({L,r})=>{const Pp=[[20,74],[34,52],[52,60],[64,36],[82,46],[72,24]];return L("#f1ecdc",P.stars(r,70,0,96,"#f1ecdc",.3))+L("none",`<polyline points="${Pp.map(p=>p.join(",")).join(" ")}" fill="none" stroke="#d8b660" stroke-width=".6"/>`)+L("#d8b660",Pp.map(([x,y],i)=>`<circle cx="${x}" cy="${y}" r="${i===3?2.4:1.6}"/>`).join(""))}}),
mk("Launch","火箭从网点的烟里升起。","#efe6d2",{seed:36,box:"top",font:F.avc,tc:"#1f3b6b",scene:({L,ht})=>L(ht("#1f3b6b",.55,1.5),`<path d="M-5 140C0 112 20 108 30 116C34 100 66 100 70 116C80 108 100 112 105 140Z"/>`)+L("#c73a2b",`<path d="M50 40C58 50 60 70 58 92H42C40 70 42 50 50 40Z"/><path d="M42 82l-8 14h8zM58 82l8 14h-8z"/>`)+L("#efe6d2",`<circle cx="50" cy="64" r="3.5"/>`)+L("#e8a13a",`<path d="M44 92h12l-6 18z"/>`)}),
mk("Compass","一个罗盘玫瑰，老纸色加细框。","#ecdfc3",{seed:37,box:"bottom",font:F.cop,fw:400,tc:"#4a2a18",max:12,frame:"#4a2a18",scene:({L})=>L("none",`<circle cx="50" cy="56" r="30" fill="none" stroke="#4a2a18" stroke-width=".6"/><circle cx="50" cy="56" r="26" fill="none" stroke="#4a2a18" stroke-width=".3"/>`)+L("#b9402c",`<path d="M50 20l5 36-5 4-5-4z"/>`)+L("#4a2a18",`<path d="M50 92l5-36-5-4-5 4zM14 56l36 5 4-5-4-5zM86 56l-36 5-4-5 4-5z"/>`)}),
mk("Hourglass","沙漏，沙子用网点慢慢漏下来。","#efe7d6",{seed:38,box:"bottom",font:F.did,fw:400,tc:"#1d1d1b",scene:({L,ht})=>L("#1d1d1b",`<rect x="28" y="14" width="44" height="4" rx="1"/><rect x="28" y="82" width="44" height="4" rx="1"/>`)+L("none",`<path d="M32 18C32 38 48 44 48 50S32 62 32 82H68C68 62 52 56 52 50S68 38 68 18Z" fill="none" stroke="#1d1d1b" stroke-width="1"/>`)+L(ht("#c9822f",.55,1.4),`<path d="M36 30H64C62 40 52 46 50 48C48 46 38 40 36 30Z"/>`)+L("#c9822f",`<path d="M49.5 50h1v20h-1zM36 82C38 72 46 68 50 68S62 72 64 82Z"/>`)}),
mk("Open book","一本打开的书，书页上长出山和月亮。","#efe6d3",{seed:39,box:"bottom",font:F.bask,fw:600,tc:"#2a2238",scene:({L})=>L("#e7b04a",`<circle cx="62" cy="30" r="7"/>`)+L("#5a4a7a",`<path d="M18 68L24 50L34 58L42 36L54 54L66 32L74 52L82 68Z"/>`)+L("#2a2238",`<path d="M14 70C28 64 42 66 50 72C58 66 72 64 86 70V88C72 82 58 84 50 90C42 84 28 82 14 88Z"/>`)+L("#efe6d3",`<path d="M49.5 73h1v16h-1z"/>`)}),
mk("Lightbulb","一只灯泡，光晕用网点。","#16181d",{seed:40,box:"bottom",font:F.din,tc:"#f6d34a",scene:({L,ht})=>L(ht("#f6d34a",.6,1.5),`<circle cx="50" cy="46" r="32"/>`)+L("#e9e4d6",`<path d="M50 20a20 20 0 0 1 12 36c-3 2-4 5-4 8H42c0-3-1-6-4-8a20 20 0 0 1 12-36z"/><rect x="42" y="68" width="16" height="10" rx="1.5"/>`)+L("none",`<path d="M44 60l2-14 2 6 2-6 2 6 2-6 2 14" stroke="#f6a531" stroke-width="1.1" fill="none"/>`)}),
mk("Big tree","一棵圆圆的大树，树冠里有小点点。","#f1e9d6",{seed:41,box:"top",font:F.fut,fw:600,tc:"#24412c",scene:({L,ht})=>L("#5c8a4a",`<circle cx="50" cy="80" r="30"/>`)+L(ht("#24412c",.5),`<path d="M50 50a30 30 0 0 1 0 60z"/>`)+L("#24412c",`<path d="M47 104h6v24h-6z"/><rect x="20" y="126" width="60" height="2"/>`)+L("#e2512f",`<circle cx="40" cy="70" r="2"/><circle cx="62" cy="76" r="2"/><circle cx="48" cy="92" r="2"/><circle cx="66" cy="62" r="2"/>`)}),
mk("Blooms","几朵大花的剪影，粉、橙、深绿。","#f2e9da",{seed:42,box:"bottom",font:F.avc,tc:"#1f4430",scene:({L})=>{const fl=(x,y,s,f,c)=>`<g transform="translate(${x} ${y}) scale(${s})">${[0,1,2,3,4,5].map(i=>`<ellipse cx="0" cy="-8" rx="4.5" ry="8" fill="${f}" transform="rotate(${i*60})"/>`).join("")}<circle r="3.5" fill="${c}"/></g>`;return L("#1f4430",`<path d="M26 94V60M54 94V42M76 94V66" stroke="#1f4430" stroke-width="1.8"/><path d="M26 80c-8 0-12-6-12-10 8 0 12 4 12 10zM54 70c8 0 12-6 12-10-8 0-12 4-12 10z"/>`)+L("none",fl(26,56,1.1,"#e46a86","#f2c84b")+fl(54,38,1.4,"#ef8a3c","#5a2a14")+fl(76,62,1,"#c94a6a","#f2c84b"))}}),
mk("Falling leaves","叶子从上往下飘，黄、橙、深红。","#f0e4cf",{seed:43,box:"top",font:F.bask,fw:600,tc:"#5a1f14",scene:({L,r})=>{const leaf=(x,y,a,f)=>`<path transform="translate(${x} ${y}) rotate(${a})" d="M0-6C5-3 5 3 0 7C-5 3-5-3 0-6Z" fill="${f}"/>`;let s="";const cs=["#e9a23a","#d8582c","#8f2a1e"];for(let i=0;i<24;i++)s+=leaf(5+r()*90,42+r()*94,r()*360,cs[i%3]);return L("none",s)}}),
mk("Flock","一群鸟排成人字飞过落日。","#f2e2c6",{seed:44,box:"top",font:F.fut,fw:500,tc:"#2a1d2e",scene:({L})=>L("#ec8a4c",`<circle cx="50" cy="104" r="28"/>`)+L("#c7524a",P.mtn(116,[[20,18],[38,9],[58,24],[80,11],[100,20]],"#c7524a"))+L("#2a1d2e",P.hill(126,4,"#2a1d2e",1,2)+[[30,58],[36,54],[42,50],[48,46],[54,50],[60,54],[66,58],[38,66],[62,66]].map(([x,y])=>`<path d="M${x-3} ${y}q3-2 3 0q0-2 3 0q-3-.6-3 1q0-1.6-3-1z"/>`).join(""))}),
mk("School of fish","一大群小鱼朝一个方向游，只有一条反着。","#e3eef0",{seed:45,box:"top",font:F.din,tc:"#123a52",scene:({L,r})=>{let s="",odd="";for(let i=0;i<34;i++){const x=10+r()*80,y=46+r()*84,f=`<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)})" d="M0 0c3-2.4 7-2.4 9 0-2 2.4-6 2.4-9 0zM9 0l3-2v4z"/>`;if(i===17)odd=f.replace("translate","transform-origin=\"0 0\" transform=\"scale(-1 1)\" data-t").replace('data-t="',"");else s+=f;}return L("#2e7a9a",s)+L("#e2512f",`<path transform="translate(60 86) scale(-1 1)" d="M0 0c3-2.4 7-2.4 9 0-2 2.4-6 2.4-9 0zM9 0l3-2v4z"/>`)}}),
mk("Whale moon","鲸鱼在浪下游，月亮在上面。","#123049",{seed:46,box:"top",font:F.avc,tc:"#e9e2cf",scene:({L,ht})=>L("#e9e2cf",`<circle cx="72" cy="50" r="8"/>`)+L("#2b7a86",P.waves(72,2,"#2b7a86",5))+L(ht("#e9e2cf",.35,1.8),`<rect y="76" width="100" height="64" opacity=".35"/>`)+L("#0b1e30",`<path d="M14 108c10-12 34-14 52-6 6 3 12 2 16-4-1 8-5 13-12 15-16 6-40 6-56-5z"/><path d="M80 98l10-8-2 10 6 4-12 0z"/>`)}),
mk("Orbits","三条轨道交叉，中心一个橙核。","#1b2340",{seed:47,box:"top",font:F.fut,fw:500,tc:"#f0e6cf",ls:1.5,scene:({L})=>L("none",[0,60,120].map(a=>`<ellipse cx="50" cy="88" rx="34" ry="12" transform="rotate(${a} 50 88)" fill="none" stroke="#f0e6cf" stroke-width="1.1"/>`).join(""))+L("#ef7d3a",`<circle cx="50" cy="88" r="7"/><circle cx="82" cy="82" r="2.2"/><circle cx="30" cy="116" r="2.2"/><circle cx="40" cy="59" r="2.2"/>`)}),
mk("Halftone sun","一个只用网点画的大圆，由密到疏。","#efe3c8",{seed:48,box:"bottom",font:F.did,fw:400,tc:"#2b1d16",scene:({L})=>{let s="";for(let y=14;y<96;y+=2.4)for(let x=14;x<88;x+=2.4){const d=Math.hypot(x-50,y-54);if(d<36){const rr=Math.max(0,1.15*(1-(y-18)/80));if(rr>.08)s+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${rr.toFixed(2)}"/>`;}}return L("#d9533a",s)}}),
mk("Big initial","这一课名字的第一个字母（或第一个字）做成巨大的图形。","#f3eee3",{seed:49,box:"bottom",font:F.fut,fw:700,tc:"#1b1b1a",scene:({L})=>{const ch=[...LESSON.title.trim()][0]||"?";const c=isCJK(ch)?ch:ch.toUpperCase();return L("#2e5aa6",`<text x="50" y="${isCJK(ch)?72:78}" text-anchor="middle" font-family="Futura,${CJK}" font-weight="700" font-size="${isCJK(ch)?60:80}">${c.replace(/&/g,"&amp;").replace(/</g,"&lt;")}</text>`)+L("#e2512f",`<circle cx="74" cy="30" r="9"/>`)+L("#1b1b1a",`<rect x="8" y="86" width="84" height="1.2"/>`)}}),
mk("Two inks","只有两种墨：上半一块红，下半一块蓝，中间叠出紫。","#f1ebdf",{seed:50,box:"mid",font:F.din,tc:"#f1ebdf",scene:({L})=>`<g style="mix-blend-mode:multiply">${L("#e04a3a",`<rect x="0" y="0" width="100" height="84"/>`)}${L("#2c4fa0",`<rect x="0" y="56" width="100" height="90"/>`)}</g>`}),
];
const OPALS=[
opal("Star","凸起的五角星，经典的粉、绿、紫。","classic","star"),
opal("Crescent","一弯凸起的月亮，冷色的蓝和紫。","cool","moon",{box:"top"}),
opal("Sun","圆太阳带十二道光芒，暖橙和粉。","warm","sun",{font:F.fut,fw:600}),
opal("Ringed planet","带环的行星，海蓝和薄荷。","sea","planet",{box:"top",font:F.fut,fw:600}),
opal("Peaks","两座山，雪顶多一层亮。","mint","peaks",{font:F.bask,fw:600}),
opal("Wave","一个卷起的浪头。","aqua","wave",{box:"top"}),
opal("Leaf","一片饱满的叶子。","mint","leaf",{font:F.bask,fw:600}),
opal("Feather","一根羽毛。","rose","feather",{box:"top",font:F.bask,fw:600}),
opal("Bloom","六瓣花，粉和金。","rose","flower"),
opal("Shell","一枚扇贝壳，珍珠最搭的形状。","peach","shell",{box:"top"}),
opal("Key","一把老式钥匙——像是要打开什么。","dusk","key",{font:F.cop,fw:400}),
opal("Compass","八角的罗盘星。","cool","compass",{box:"top",font:F.cop,fw:400}),
opal("Cloud","一朵软软的云。","peach","cloud",{font:F.fut,fw:600}),
opal("Keyhole","一个钥匙孔。","berry","keyhole",{box:"top",font:F.bod}),
opal("Hourglass","一只沙漏。","warm","hourglass",{font:F.bod}),
opal("Butterfly","一只蝴蝶，翅膀的颜色在底下流动。","dusk","butterfly",{box:"top",font:F.bask,fw:600}),
opal("Snowflake","一片雪花，冷色。","cool","snow",{font:F.fut,fw:600}),
opal("Paper plane","一只纸飞机。","sea","plane",{box:"top",font:F.fut,fw:600}),
opal("Dove","一只飞着的鸟。","classic","bird",{font:F.bask,fw:600}),
opal("Gem","一颗切面宝石。","berry","gem",{box:"top",font:F.fut,fw:600}),
];
const P41=['Night peaks', 'Waves', 'Dunes', 'Pines', 'Comet', 'Ringed planet', 'Beacon', 'Open door', 'Lit window', 'Moon stairs', 'Labyrinth', 'Spiral', 'Target', 'Rays', 'Checker', 'Bauhaus', 'Arches', 'Bridge', 'Island', 'Clouds', 'Rain', 'Snow peaks', 'Aurora', 'Fields', 'River', 'City lights', 'Balloon', 'Paper boat', 'Kite', 'Constellation', 'Launch', 'Compass', 'Hourglass', 'Open book', 'Lightbulb', 'Big tree', 'Blooms', 'Falling leaves', 'Flock', 'Whale moon', 'Two inks'];
const O10=['Star', 'Ringed planet', 'Feather', 'Bloom', 'Key', 'Compass', 'Butterfly', 'Snowflake', 'Dove', 'Gem'];

// —— the launch set ——
const slug=(s)=>s.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
const LAUNCH=[
  ...P41.filter((n)=>n!=="Rain").map((n)=>{const l=POSTERS.find((x)=>x.name===n);return {id:slug(n),look:l};}),
  ...O10.map((n)=>{const l=OPALS.find((x)=>x.name===n);return {id:"opal-"+slug(n),look:l};}),
];
const byId=new Map(LAUNCH.map((c)=>[c.id,c]));
/** The covers a teacher can pick, in order. */
export const PACK_COVERS=LAUNCH.map((c)=>({id:c.id,name:c.look.name,paper:c.look.bg}));
export const isPackCover=(id)=>typeof id==="string"&&byId.has(id);
/** The cover's paper colour (the pack's body and strip). */
export const coverPaper=(id)=>byId.get(id)?.look.bg;
/** The cover drawn for a lesson: markup for the pack's body (absolutely placed layers, class "L"). */
export function coverLayers(id,{title,week,count}){
  const c=byId.get(id);if(!c)return "";
  LESSON.title=title||" ";LESSON.week=week||"";LESSON.count=count||0;
  return c.look.layers();
}
/** The same paper's texture alone, for the tear strip. */
export function stripLayers(id){
  const c=byId.get(id);if(!c)return "";
  return (c.look.layers().match(/<div class="L" style="background-image:url\('[^']*'\);[^"]*"><\/div>/g)||[]).join("");
}
