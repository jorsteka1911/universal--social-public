// GYSTE r213 · «Sigue a 10 personas para llenar tu Inicio»: barra de 10 círculos que se van llenando.
// Idea vista en Bluesky, adaptada a GYSTE. No lee ni escribe en la base de datos: usa cuántas personas ya sigues.
export const GOAL=10;
export const hideKey=uid=>"gyste-sigue-diez-oculto-v1:"+uid;
export function shouldShow({count=0,hidden=false}={}){return !hidden&&Number(count)<GOAL;}
export function progressText(count){const n=Math.max(0,Math.min(GOAL,Number(count)||0)),f=GOAL-n;return n===0?"Aún no sigues a nadie. Sigue a 10 personas y tu Inicio se llenará de lo que te gusta.":f===1?"¡Te falta 1 persona!":`Sigues a ${n} de ${GOAL}. Te faltan ${f}.`;}
export const STYLE=`.gyste-sigue{position:relative;padding:12px 14px;border-radius:18px}
.gyste-sigue h3{margin:0 44px 6px 0;font-size:17px}.gyste-sigue p{margin:6px 0}
.gyste-sigue-dots{display:flex;gap:4px;flex-wrap:nowrap;margin:8px 0}
.gyste-sigue-dots span{flex:1;min-width:0;max-width:30px;aspect-ratio:1/1;border-radius:50%;border:2px solid var(--line,#36566b);display:grid;place-items:center;font-size:12px}
.gyste-sigue-dots span.on{background:linear-gradient(145deg,#4de3be,#25aacf);border-color:transparent;color:#062333;font-weight:800}
.gyste-sigue-x{position:absolute;top:8px;right:8px;width:32px;height:32px;border-radius:50%;padding:0}`;
export function mount(before,{uid,count=0,storage=globalThis.localStorage}={}){
 if(!before?.isConnected||!uid)return null;
 let hidden=false;try{hidden=!!storage?.getItem(hideKey(uid));}catch{}
 const d=before.ownerDocument;d.getElementById("gyste-sigue-diez")?.remove();
 if(!shouldShow({count,hidden}))return null;
 if(!d.getElementById("gyste-sigue-style")){const s=d.createElement("style");s.id="gyste-sigue-style";s.textContent=STYLE;d.head.appendChild(s);}
 const n=Math.max(0,Math.min(GOAL,Number(count)||0));
 const sec=d.createElement("section");sec.id="gyste-sigue-diez";sec.className="panel gyste-sigue";sec.setAttribute("aria-label","Sigue a 10 personas para empezar");
 const h=d.createElement("h3");h.textContent="👥 Sigue a 10 personas para empezar";
 const dots=d.createElement("div");dots.className="gyste-sigue-dots";dots.setAttribute("role","progressbar");dots.setAttribute("aria-valuemin","0");dots.setAttribute("aria-valuemax",String(GOAL));dots.setAttribute("aria-valuenow",String(n));
 for(let i=0;i<GOAL;i++){const s=d.createElement("span");if(i<n){s.className="on";s.textContent="✓";}dots.append(s);}
 const p=d.createElement("p");p.className="muted";p.textContent=progressText(n);
 const go=d.createElement("button");go.type="button";go.className="primary full";go.dataset.tab="explore";go.textContent="🔎 Buscar gente para seguir";
 const x=d.createElement("button");x.type="button";x.className="secondary gyste-sigue-x";x.textContent="✕";x.setAttribute("aria-label","Ocultar esta tarjeta");
 x.onclick=()=>{try{storage?.setItem(hideKey(uid),"1");}catch{}sec.remove();};
 sec.append(h,x,dots,p,go);before.before(sec);return sec;
}
