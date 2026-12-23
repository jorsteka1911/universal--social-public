// GYSTE r218 · Aspecto de los reels: paisajes animados que cambian con cada frase, letras grandes que entran palabra a palabra,
// movimiento de cámara, cortes con transición y música con acompañamiento. Todo se dibuja en el teléfono: sin servicios, descargas ni IA.
const W=540,H=960,TAU=Math.PI*2,clamp=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),mix=(a,b,t)=>a+(b-a)*t;
const ease=t=>1-(1-clamp(t))**3,back=t=>{t=clamp(t)-1;return 1+2.2*t**3+1.2*t**2;};
const rnd=seed=>{let s=seed>>>0;return()=>{s=(s+0x6d2b79f5)|0;let t=Math.imul(s^s>>>15,1|s);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};};
const norm=s=>String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
const cache=new Map();
function layer(key,w,h,draw){let c=cache.get(key);if(!c){c=document.createElement("canvas");c.width=w;c.height=h;draw(c.getContext("2d"),w,h);cache.set(key,c);}return c;}
function sky(g,stops){const x=g.createLinearGradient(0,-60,0,H+60);stops.forEach(([p,c])=>x.addColorStop(p,c));g.fillStyle=x;g.fillRect(-80,-80,W+160,H+160);}
function glow(g,x,y,r,color,a=1){const k=layer("glow"+color,256,256,q=>{const z=q.createRadialGradient(128,128,0,128,128,128);z.addColorStop(0,color+"ff");z.addColorStop(.25,color+"88");z.addColorStop(.6,color+"22");z.addColorStop(1,color+"00");q.fillStyle=z;q.fillRect(0,0,256,256);});g.globalAlpha=clamp(a);g.drawImage(k,x-r,y-r,r*2,r*2);g.globalAlpha=1;}
function ridge(key,seed,base,amp,rough,top,bottom){return layer(key,W+240,H,(q,w,h)=>{const r=rnd(seed),o=[1,2,3,5,9,17].map(n=>[n,r()*TAU,amp/Math.pow(n,rough)]);q.beginPath();q.moveTo(0,h);for(let x=0;x<=w;x+=3){let y=base;for(const [n,p,a] of o)y+=Math.sin(x/w*TAU*n+p)*a;q.lineTo(x,y);}q.lineTo(w,h);q.closePath();const z=q.createLinearGradient(0,base-amp,0,h);z.addColorStop(0,top);z.addColorStop(1,bottom);q.fillStyle=z;q.fill();});}
function stars(g,t,n,ymax,seed=7){const r=rnd(seed);for(let i=0;i<n;i++){const x=r()*W,y=r()*ymax,s=.5+r()*r()*2.1,p=r()*TAU,v=.6+r()*2;g.globalAlpha=.35+.6*Math.abs(Math.sin(t*v+p));g.fillStyle=i%7?"#fff":"#ffe2b8";g.beginPath();g.arc(x,y,s,0,TAU);g.fill();}g.globalAlpha=1;}
const SCENES={
 mar(g,t){
  sky(g,[[0,"#1b1140"],[.22,"#5b2a6e"],[.4,"#d8557a"],[.52,"#ff9e6b"],[.58,"#ffd59a"],[1,"#ffd59a"]]);
  const hy=560,sx=W*.5;glow(g,sx,hy-46,330,"#ffd59a",.9);g.fillStyle="#fff3d6";g.beginPath();g.arc(sx,hy-46,54,0,TAU);g.fill();
  const r0=rnd(3);for(let i=0;i<7;i++){const y=230+r0()*250,x=((r0()*900+t*(5+r0()*7))%900)-180,w=150+r0()*220;g.globalAlpha=.2+r0()*.2;g.fillStyle=i%2?"#ffb59a":"#7a3a7c";g.beginPath();g.ellipse(x,y,w,5+r0()*8,0,0,TAU);g.fill();}g.globalAlpha=1;
  const z=g.createLinearGradient(0,hy,0,H);z.addColorStop(0,"#e8816e");z.addColorStop(.18,"#8c3d70");z.addColorStop(1,"#120c30");g.fillStyle=z;g.fillRect(-80,hy,W+160,H-hy+80);
  const r=rnd(11);for(let i=0;i<95;i++){const d=r()**1.7,y=hy+4+d*(H-hy),sp=24+d*190,x=sx+(r()-.5)*sp*1.7+Math.sin(t*1.5+i)*9,w=(9+d*62)*(.6+.5*Math.sin(t*2.3+i*1.9));g.globalAlpha=(.75-.55*d)*(.55+.45*Math.sin(t*3+i));g.fillStyle="#ffe3b0";g.fillRect(x-w/2,y,Math.max(0,w),1.4+d*3.2);}g.globalAlpha=1;
  for(let k=0;k<4;k++){const y=hy+90+k*88;g.fillStyle=["#6b2f6833","#4a225f55","#2d174c88","#170e34cc"][k];g.beginPath();g.moveTo(-90,H+90);for(let x=-90;x<=W+90;x+=12)g.lineTo(x,y+Math.sin(x*.012+t*(.9+k*.22)+k*2)*(7+k*4)+Math.sin(x*.03-t*1.2+k)*3);g.lineTo(W+90,H+90);g.fill();}
 },
 estrellas(g,t){
  sky(g,[[0,"#04061a"],[.45,"#121a4e"],[.72,"#3d2f7d"],[.86,"#8a4c8f"],[1,"#c96f8c"]]);
  g.save();g.translate(W*.55,H*.36);g.rotate(-.75);g.drawImage(layer("via",1000,560,(q,w,h)=>{const r=rnd(21);for(let i=0;i<150;i++){const x=90+r()*(w-180),y=h/2+(r()+r()+r()-1.5)*h*.24,s=30+r()*70,c=["#7f7bff","#c58bff","#6fb7ff","#ffb3d9"][i%4];const z=q.createRadialGradient(x,y,0,x,y,s);z.addColorStop(0,c+"20");z.addColorStop(1,c+"00");q.fillStyle=z;q.fillRect(x-s,y-s,s*2,s*2);}for(let i=0;i<900;i++){q.globalAlpha=r()*.75;q.fillStyle="#fff";q.fillRect(r()*w,h/2+(r()+r()+r()-1.5)*h*.24,1.2,1.2);}}),-500,-280);g.restore();
  stars(g,t,170,H*.8);const c=(t*.36)%1.6;if(c<.35){const p=c/.35,x=mix(480,120,p),y=mix(120,330,p),z=g.createLinearGradient(x,y,x+120,y-70);z.addColorStop(0,"#ffffff");z.addColorStop(1,"#ffffff00");g.strokeStyle=z;g.lineWidth=3;g.globalAlpha=Math.sin(p*Math.PI);g.beginPath();g.moveTo(x,y);g.lineTo(x+120,y-70);g.stroke();g.globalAlpha=1;}
  g.drawImage(ridge("e1",5,760,60,.9,"#3a2a66","#1b1440"),-120+Math.sin(t*.12)*14,0);g.drawImage(ridge("e2",9,845,48,.8,"#140f30","#070618"),-120-Math.sin(t*.12)*26,0);
 },
 montanas(g,t){
  sky(g,[[0,"#2b5a86"],[.3,"#7fa9bd"],[.5,"#ffd9a8"],[.62,"#ffb877"],[1,"#ffb877"]]);
  const sy=mix(520,440,clamp(t/6));glow(g,W*.64,sy,360,"#ffe9b8",1);g.fillStyle="#fffbe9";g.beginPath();g.arc(W*.64,sy,44,0,TAU);g.fill();
  [["m1",31,560,70,"#c99a94","#e9b98f",6],["m2",37,640,80,"#8d7690","#c9958c",14],["m3",41,730,75,"#4f5377","#8d7690",26],["m4",47,830,60,"#1e2a45","#101a2e",44]].forEach(([k,s,b,a,c1,c2,m],i)=>{g.drawImage(ridge(k,s,b,a,.85,c1,c2),-120+Math.sin(t*.16)*m,0);if(i<3){g.globalAlpha=.3;const z=g.createLinearGradient(0,b+30,0,b+150);z.addColorStop(0,"#ffe6c800");z.addColorStop(.5,"#ffe6c8");z.addColorStop(1,"#ffe6c800");g.fillStyle=z;g.fillRect(-80,b+30,W+160,120);g.globalAlpha=1;}});
  g.strokeStyle="#22304a";g.lineWidth=3;g.lineCap="round";for(let i=0;i<7;i++){const x=((i*47+t*34)%760)-110,y=330+Math.sin(i*1.7)*46-t*5,f=Math.sin(t*8+i)*7,s=9+i%3*3;g.beginPath();g.moveTo(x-s,y-f);g.quadraticCurveTo(x-s*.4,y-3,x,y);g.quadraticCurveTo(x+s*.4,y-3,x+s,y-f);g.stroke();}
 },
 ciudad(g,t){
  sky(g,[[0,"#0b1034"],[.35,"#3a2468"],[.6,"#c2517f"],[.75,"#ff9d6c"],[1,"#ff9d6c"]]);stars(g,t,50,300,4);glow(g,W*.3,690,380,"#ffb07a",.7);
  const row=(key,seed,base,min,max,color,lit)=>layer(key,W+240,H,(q,w,h)=>{const r=rnd(seed);for(let x=-10;x<w;){const bw=38+r()*62,bh=min+r()*(max-min),y=base-bh;q.fillStyle=color;q.fillRect(x,y,bw,h);if(r()>.6)q.fillRect(x+bw*.45,y-28,4,30);if(lit)for(let a=x+8;a<x+bw-9;a+=13)for(let b=y+12;b<base+140;b+=19)if(r()>.52){q.globalAlpha=.45+r()*.55;q.fillStyle=r()>.25?"#ffd78a":"#a8d8ff";q.fillRect(a,b,6,9);q.globalAlpha=1;}x+=bw+(r()>.7?10:1);}});
  g.drawImage(row("c1",61,800,150,330,"#6b3a72",false),-120+Math.sin(t*.2)*8,0);g.drawImage(row("c2",67,860,170,350,"#31205a",true),-120+Math.sin(t*.2)*20,0);g.drawImage(row("c3",71,960,120,300,"#110e30",true),-120+Math.sin(t*.2)*38,0);
  const r=rnd(8);for(let i=0;i<16;i++){const x=((r()*760+t*(12+r()*22)*(i%2?1:-1))%760+760)%760-110,y=700+r()*260,s=22+r()*46;glow(g,x,y,s,["#ffb35c","#ff6f91","#7fd6ff","#ffe08a"][i%4],.3+.22*Math.sin(t*1.4+i));}
 },
 camino(g,t){
  sky(g,[[0,"#173a5e"],[.3,"#4d7f95"],[.48,"#ffc58a"],[.56,"#ff9a68"],[1,"#ff9a68"]]);const hy=540,cx=W*.5;glow(g,cx,hy-20,330,"#ffe2a6",1);g.fillStyle="#fff6dc";g.beginPath();g.arc(cx,hy-24,40,0,TAU);g.fill();
  g.drawImage(ridge("k1",81,520,46,.9,"#7c5a78","#5b4263"),-120,0);let z=g.createLinearGradient(0,hy,0,H);z.addColorStop(0,"#5c4a4e");z.addColorStop(.3,"#37402f");z.addColorStop(1,"#12180f");g.fillStyle=z;g.fillRect(-80,hy,W+160,H);
  z=g.createLinearGradient(0,hy,0,H);z.addColorStop(0,"#d99a7a");z.addColorStop(.2,"#544a58");z.addColorStop(1,"#1d1c26");g.fillStyle=z;g.beginPath();g.moveTo(cx-5,hy);g.lineTo(cx+5,hy);g.lineTo(W+190,H+80);g.lineTo(-190,H+80);g.fill();
  const P=d=>hy+(H+60-hy)*d*d;for(let i=0;i<11;i++){const d=((i+t*2.1)%11)/11,e=Math.min(1,d+.045),y1=P(d),y2=P(e);g.globalAlpha=clamp(d*3);g.fillStyle="#ffe9bd";g.beginPath();g.moveTo(cx-1-9*d*d,y1);g.lineTo(cx+1+9*d*d,y1);g.lineTo(cx+1+9*e*e,y2);g.lineTo(cx-1-9*e*e,y2);g.fill();}
  for(let i=0;i<9;i++){const d=((i+t*1.1)%9)/9,y=P(d),s=d*d;for(const k of [-1,1]){const x=cx+k*(20+s*430),h=8+s*430,w=2+s*13;g.globalAlpha=clamp(d*4);g.fillStyle="#1a1f1c";g.fillRect(x-w/2,y-h*.4,w,h*.4);g.beginPath();g.ellipse(x,y-h*.68,h*.2,h*.38,0,0,TAU);g.fill();}}g.globalAlpha=1;
 },
 faroles(g,t){
  sky(g,[[0,"#0a0b26"],[.5,"#2b1a4d"],[.8,"#7a2f56"],[1,"#d0674f"]]);stars(g,t,80,500,15);
  const r=rnd(33);for(let i=0;i<30;i++){const d=.25+r()*.85,x0=r()*W,v=(16+34*d),y=((r()*1200-t*v)%1200+1200)%1200-110,x=x0+Math.sin(t*.5+i)*16*d,s=26*d;glow(g,x,y,s*3.6,"#ff9a4a",.55+.15*Math.sin(t*3+i));const z=g.createLinearGradient(0,y-s,0,y+s);z.addColorStop(0,"#ff8a3c");z.addColorStop(1,"#fff0b8");g.fillStyle=z;g.beginPath();g.moveTo(x-s*.5,y-s*.7);g.quadraticCurveTo(x,y-s*1.15,x+s*.5,y-s*.7);g.lineTo(x+s*.4,y+s*.6);g.lineTo(x-s*.4,y+s*.6);g.fill();}
  g.drawImage(ridge("f1",91,870,30,.9,"#1a0f2c","#0a0718"),-120,0);
 },
 lluvia(g,t){
  sky(g,[[0,"#0a1526"],[.5,"#17344a"],[1,"#24414a"]]);const r=rnd(52);for(let i=0;i<26;i++){const x=r()*W,y=300+r()*640,s=34+r()*78;glow(g,x+Math.sin(t*.3+i)*14,y,s,["#ffb35c","#ff7a6b","#7fd6ff","#ffe08a","#7dffcf"][i%5],.3+.18*Math.sin(t+i*2));}
  g.strokeStyle="#cfe9ff";for(let i=0;i<85;i++){const d=.3+r()*.9,x=r()*(W+120)-60,y=((r()*1150+t*820*d)%1150)-100;g.globalAlpha=.1+.24*d;g.lineWidth=.8+d;g.beginPath();g.moveTo(x,y);g.lineTo(x-5*d,y+36*d);g.stroke();}
  for(let i=0;i<34;i++){const x=r()*W,s=3+r()*6,y=((r()*1100+t*(i%5?4:46))%1100)-60;g.globalAlpha=.5;g.fillStyle="#d9f1ff";g.beginPath();g.ellipse(x,y,s*.8,s,0,0,TAU);g.fill();g.globalAlpha=.8;g.fillStyle="#fff";g.beginPath();g.arc(x-s*.25,y-s*.3,s*.22,0,TAU);g.fill();}g.globalAlpha=1;
 }
};
export const NAMES=Object.keys(SCENES);
const WORDS=[["mar",/\b(mar|oceano|playa|olas?|isla|agua|cuba|habana|malecon|orilla|barco|respira\w*|calma)\b/],["lluvia",/\b(lluvia|llora\w*|lagrimas?|triste\w*|dolor|duele\w*|llueve|extran\w*|soledad|(?:estas?|estoy|sentirte) sol[oa])\b/],["faroles",/\b(abrazos?|amor|amar|familia|hij[oa]s?|madre|padre|abuel[oa]s?|corazon|juntos|cerca|gente|pecho|quier[eo]\w*|deseos?|sentir|sientes)\b/],["camino",/\b(camin\w*|pasos?|avanz\w*|sigue|seguir|viaj\w*|emigra\w*|lejos|destino|meta|constancia|entren\w*|empez\w*)\b/],["montanas",/\b(manana|amanec\w*|sol|hoy|dia|dias|comienzo|nuev[oa]s?|libertad|montana\w*|logr\w*|progreso|oportunidad\w*)\b/],["estrellas",/\b(noche|estrellas?|suen\w*|universo|ciel[oa]s?|luna|luz|alma|interior|dentro|espiritu\w*|ovnis?|espacio|infinit\w*)\b/],["ciudad",/\b(ciudad|redes?|red|calles?|negocios?|trabajo|proyectos?|miras?|mundo|videos?|reels?|vend\w*|clientes?|tienda|crea\w*)\b/]];
const ORDER={ocean:["mar","estrellas","ciudad"],sunset:["mar","ciudad","faroles"],forest:["montanas","camino","lluvia"],rose:["faroles","mar","montanas"],night:["estrellas","ciudad","lluvia"],amber:["camino","montanas","faroles"]};
// Un paisaje por frase según sus palabras; nunca dos iguales seguidos.
export function planScenes(texts,theme="ocean"){
 const base=[...new Set([...(ORDER[theme]||ORDER.ocean),...NAMES])],used=new Map(),out=[];
 for(const text of texts){const n=norm(text),fits=WORDS.filter(([,rx])=>rx.test(n)).map(([k])=>k),prev=out.at(-1),order=[...fits,...base.filter(k=>!fits.includes(k)).sort((a,b)=>(used.get(a)||0)-(used.get(b)||0))];
  const pick=order.find(k=>k!==prev&&(!used.get(k)||fits.includes(k)&&used.get(k)<2))||order.find(k=>k!==prev);used.set(pick,(used.get(pick)||0)+1);out.push(pick);}
 return out;
}
// Palabra que se colorea: la más larga con significado.
export function keyWord(text){const skip=/^(tambien|cuando|donde|porque|todos?|todas?|nuestr\w+|entonces|mientras|siempre|tienes|puedes|desde|hasta|sobre|quien|estas|estan|saber|poder|hacer|tener|llevar|escribe|recuerda)$/;let best=-1,len=3;String(text).split(/\s+/).forEach((w,i)=>{const c=norm(w).replace(/[^a-z0-9]/g,""),v=c.length+(WORDS.some(([,rx])=>rx.test(c))?20:0);if(c.length>3&&v>len&&!skip.test(c)){len=v;best=i;}});return best;}
const ACCENT={mar:"#ffd98a",estrellas:"#b9a8ff",montanas:"#ffe08a",ciudad:"#ffb86b",camino:"#ffd27a",faroles:"#ffb45e",lluvia:"#8fe3ff"};
function text(g,str,local,slot,style,accent){
 const words=str.split(/\s+/).filter(Boolean),key=keyWord(str),fam=style.family==="sans-serif"?"'Inter Display',Inter,Roboto,system-ui,sans-serif":style.family,n=Array.from(str).length;
 let size=(n<18?84:n<34?72:n<60?58:46)*(style.size/48),lines;const maxW=W-76;
 for(;size>=24;size-=2){g.font=`900 ${size}px ${fam}`;lines=[[]];let x=0,wide=false;const sp=g.measureText(" ").width;words.forEach((w,i)=>{const mw=g.measureText(w).width;if(mw>maxW)wide=true;if(x&&x+sp+mw>maxW){lines.push([]);x=0;}lines.at(-1).push({w,i,x:x?x+sp:0,mw});x=(x?x+sp:0)+mw;});if(!wide&&lines.length<=5&&lines.length*size*1.08<430)break;}
 const lh=size*1.08,top=H*style.y-(lines.length-1)*lh/2,step=Math.min(.16,slot*.45/words.length),out=clamp((slot-local)/.22);
 g.textAlign="center";g.textBaseline="middle";g.lineJoin="round";
 lines.forEach((l,li)=>{const total=l.at(-1).x+l.at(-1).mw;for(const o of l){const p=style.motion==="still"?1:clamp((local-.12-o.i*step)/.3);if(p<=0)continue;const s=style.motion==="fade"?mix(.72,1,back(p)):1,dy=style.motion==="slide"?(1-ease(p))*46:(1-ease(p))*16,x=W/2-total/2+o.x+o.mw/2,y=top+li*lh+dy;
  g.save();g.translate(x,y);g.scale(s,s);g.globalAlpha=ease(p)*out;g.shadowColor="rgba(0,0,0,.55)";g.shadowBlur=18;g.shadowOffsetY=4;g.lineWidth=size*.09;g.strokeStyle="rgba(5,8,22,.5)";g.strokeText(o.w,0,0);g.shadowColor="transparent";g.fillStyle=o.i===key?accent:"#fff";g.fillText(o.w,0,0);g.restore();}});
}
function shot(g,i,t,slot,plan,photos){
 const p=clamp(t/slot),dir=i%2?1:-1,z=1.05+.09*(i%3===1?1-p:p);g.save();g.translate(W/2+dir*(p-.5)*22,H/2);g.scale(z,z);g.translate(-W/2,-H/2);
 if(photos.length){const im=photos[i%photos.length],w=im.naturalWidth||im.width,h=im.naturalHeight||im.height;if(w&&h){const k=Math.max(W/w,H/h);g.drawImage(im,(W-w*k)/2,(H-h*k)/2,w*k,h*k);}}
 else SCENES[plan[i]](g,t+i*3.7);
 g.restore();
}
let planKey="",planned=[];
// Dibuja un fotograma. Misma firma que paintCreatorFrame, para usarse en la vista previa, la portada y la grabación.
export function paint(canvas,scenes,elapsed,duration,theme,background=null,transition="fade",style={family:"sans-serif",size:48,y:.47,motion:"fade"},starts=null){
 const g=canvas.getContext("2d");g.setTransform(canvas.width/W,0,0,canvas.height/H,0,0);g.globalAlpha=1;g.globalCompositeOperation="source-over";
 const photos=(Array.isArray(background)?background:background?[background]:[]).filter(Boolean),k=theme+"|"+scenes.join("|");if(k!==planKey){planKey=k;planned=planScenes(scenes,theme);}
 elapsed=clamp(Number.isFinite(elapsed)?elapsed:0,0,duration);const at=starts?.length===scenes.length?starts:scenes.map((_,j)=>j*duration/scenes.length),len=j=>(at[j+1]??duration)-at[j];let i=0;while(i<scenes.length-1&&elapsed>=at[i+1])i++;const slot=len(i),t=elapsed-at[i],T=Math.min(.38,slot/3);
 if(i&&t<T&&transition!=="cut"){const p=ease(t/T);shot(g,i-1,len(i-1),len(i-1),planned,photos);g.save();g.globalAlpha=1;g.beginPath();g.rect(0,H*(1-p),W,H);g.clip();g.translate(0,(1-p)*90);shot(g,i,t,slot,planned,photos);g.restore();g.globalAlpha=(1-p)*.5;g.fillStyle="#fff";g.fillRect(0,H*(1-p)-3,W,6);g.globalAlpha=1;}
 else shot(g,i,t,slot,planned,photos);
 const y=H*style.y,z=g.createLinearGradient(0,y-330,0,y+330),a=photos.length?.42:.17;z.addColorStop(0,"rgba(4,6,20,0)");z.addColorStop(.5,`rgba(4,6,20,${a})`);z.addColorStop(1,"rgba(4,6,20,0)");g.fillStyle=z;g.fillRect(0,0,W,H);
 g.drawImage(layer("vig",W/2,H/2,(q,w,h)=>{const v=q.createRadialGradient(w/2,h/2,h*.28,w/2,h/2,h*.66);v.addColorStop(0,"rgba(0,0,0,0)");v.addColorStop(1,"rgba(0,0,0,.55)");q.fillStyle=v;q.fillRect(0,0,w,h);}),0,0,W,H);
 text(g,scenes[i],t,slot,style,photos.length?"#ffd98a":ACCENT[planned[i]]);
 const n=scenes.length,gap=5,bw=(W-48-gap*(n-1))/n;for(let j=0;j<n;j++){g.fillStyle="rgba(255,255,255,.28)";g.fillRect(24+j*(bw+gap),26,bw,4);g.fillStyle="#fff";g.fillRect(24+j*(bw+gap),26,bw*(j<i?1:j===i?clamp(t/slot):0),4);}
 g.font="800 20px Inter,Roboto,system-ui,sans-serif";g.textAlign="left";g.textBaseline="top";g.fillStyle="rgba(255,255,255,.85)";g.fillText("GYSTE",25,42);
}
// Música creada en el teléfono: acordes, bajo, melodía con eco y, en la dinámica, batería.
export function music(ac,out,style,start,duration){
 const bright=style==="bright",bpm=bright?104:76,beat=60/bpm,bar=beat*4,bus=ac.createGain(),lp=ac.createBiquadFilter(),echo=ac.createDelay(1),fb=ac.createGain(),wet=ac.createGain();
 bus.gain.setValueAtTime(.0001,start);bus.gain.exponentialRampToValueAtTime(bright?.75:1,start+.5);bus.gain.setValueAtTime(bright?.75:1,start+Math.max(.6,duration-1));bus.gain.linearRampToValueAtTime(.0001,start+duration);
 lp.type="lowpass";lp.frequency.value=bright?2600:1700;echo.delayTime.value=beat*.75;fb.gain.value=.34;wet.gain.value=.4;bus.connect(out);lp.connect(bus);echo.connect(fb).connect(echo);echo.connect(wet).connect(bus);
 const hz=m=>440*2**((m-69)/12),end=start+duration;
 const note=(m,t,len,type,vol,dest,attack=.02)=>{if(t>=end)return;const o=ac.createOscillator(),v=ac.createGain();o.type=type;o.frequency.value=hz(m);v.gain.setValueAtTime(.0001,t);v.gain.exponentialRampToValueAtTime(vol,t+attack);v.gain.exponentialRampToValueAtTime(.0001,t+len);o.connect(v).connect(dest);o.start(t);o.stop(t+len+.05);};
 const nb=ac.createBuffer(1,Math.floor(ac.sampleRate*.2),ac.sampleRate),nd=nb.getChannelData(0),nr=rnd(5);for(let i=0;i<nd.length;i++)nd[i]=nr()*2-1;
 const hit=(t,f,len,vol)=>{if(t>=end)return;const s=ac.createBufferSource(),q=ac.createBiquadFilter(),v=ac.createGain();s.buffer=nb;q.type="highpass";q.frequency.value=f;v.gain.setValueAtTime(vol,t);v.gain.exponentialRampToValueAtTime(.0001,t+len);s.connect(q).connect(v).connect(bus);s.start(t);s.stop(t+len);};
 const kick=t=>{if(t>=end)return;const o=ac.createOscillator(),v=ac.createGain();o.frequency.setValueAtTime(130,t);o.frequency.exponentialRampToValueAtTime(42,t+.14);v.gain.setValueAtTime(.85,t);v.gain.exponentialRampToValueAtTime(.0001,t+.28);o.connect(v).connect(bus);o.start(t);o.stop(t+.3);};
 const chords=bright?[[57,60,64,67],[53,57,60,64],[48,55,60,64],[55,59,62,67]]:[[53,57,60,64],[55,59,62,64],[52,55,59,62],[57,60,64,67]],mel=[2,3,1,2,3,2,1,0];
 for(let b=0;b*bar<duration;b++){const t=start+b*bar,c=chords[b%4];for(const m of c){note(m,t,bar*1.08,"triangle",.11,lp,.35);note(m+.07,t,bar*1.08,"sawtooth",.026,lp,.5);}
  note(c[0]-12,t,beat*1.8,"sine",.34,bus,.03);note(c[0]-12,t+beat*2.5,beat*1.3,"sine",.26,bus,.03);
  for(let k=0;k<8;k++){if(!bright&&k%2&&b%2===0)continue;const m=c[mel[(k+b*3)%8]]+12,tt=t+k*beat/2;note(m,tt,.55,"triangle",.13,bus,.008);note(m,tt,.4,"sine",.07,echo,.008);}
  if(bright||b>0)for(let k=0;k<4;k++){if(bright||k%2===0)kick(t+k*beat);if(k%2)hit(t+k*beat,1500,.16,bright?.3:.12);hit(t+(k+.5)*beat,7000,.05,bright?.16:.07);}}
}
// r219 · Portada cuadrada de una página: el mismo paisaje, quieto, recortado por el horizonte.
export function cover(canvas,name,t=2.1){const g=canvas.getContext("2d"),k=canvas.width/W;g.setTransform(k,0,0,k,0,-300*k);g.globalAlpha=1;(SCENES[name]||SCENES.mar)(g,t);g.setTransform(1,0,0,1,0,0);}
