// GYSTE r209 · Reels con columna de botones a la derecha, y «Seguir» sobre el vídeo (los emojis rápidos de comentarios ya existían).
// No crea funciones nuevas en el servidor: cada botón pulsa el botón que ya existía en la tarjeta del Reel.
export const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
export function compact(n){n=Number(n)||0;if(n<1000)return String(n);if(n<1e6)return (n/1000).toFixed(n<1e4?1:0).replace(".",",").replace(/,0$/,"")+" mil";return (n/1e6).toFixed(1).replace(".",",").replace(/,0$/,"")+" M";}
export function countFrom(text){const m=String(text||"").replace(/\./g,"").match(/\d+/);return m?Number(m[0]):0;}
export const ACTIONS=[
 {key:"like",icon:"❤️",label:"Me gusta",sel:'[data-react="like"]',count:true},
 {key:"comment",icon:"💬",label:"Comentarios",sel:"[data-reel-open-comments]"},
 {key:"send",icon:"✈️",label:"Enviar a una persona",sel:"[data-sendpost]"},
 {key:"save",icon:"🔖",label:"Guardar",sel:"[data-reel-save]",pressed:true},
 {key:"share",icon:"↗",label:"Compartir enlace",sel:"[data-sharepost]"}
];
export const STYLE=`.gyste-reel-wrap{position:relative}
.gyste-reel-rail{position:absolute;right:8px;bottom:64px;display:flex;flex-direction:column;gap:6px;z-index:3;max-height:calc(100% - 76px);overflow:hidden}
.gyste-reel-rail button{width:44px;min-height:44px;flex:0 0 auto;border-radius:50%;border:1px solid #ffd76a55;background:#07101acc;color:#fff;font-size:20px;line-height:1;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:4px;box-shadow:0 0 12px #ff9f4333;backdrop-filter:blur(4px)}
.gyste-reel-rail button small{font-size:11px;margin-top:2px;color:#ffe6a6}
.gyste-reel-rail button[aria-pressed=true]{border-color:#5de1c3;box-shadow:0 0 14px #5de1c388}
.gyste-reel-author{position:absolute;left:8px;bottom:64px;right:66px;display:flex;align-items:center;gap:8px;z-index:3;pointer-events:none}
.gyste-reel-author b{color:#fff;text-shadow:0 1px 4px #000;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:55%}
.gyste-reel-author button{pointer-events:auto;min-height:36px;border-radius:18px;border:1px solid #fff;background:#0009;color:#fff;padding:4px 12px;font-size:14px}
.reel-comments-view[open] .gyste-reel-rail,.reel-comments-view[open] .gyste-reel-author{display:none}
`;
export function railHTML(stage){
 return `<div class="gyste-reel-rail" role="group" aria-label="Acciones del Reel">${ACTIONS.map(a=>{const t=stage.querySelector(a.sel);if(!t)return "";const pressed=a.pressed?` aria-pressed="${t.getAttribute("aria-pressed")==="true"}"`:"";const c=a.count?`<small data-rail-count>${esc(compact(countFrom(stage.querySelector("[data-reactors]")?.textContent)))}</small>`:"";return `<button type="button" data-rail="${a.key}" aria-label="${esc(a.label)}" title="${esc(a.label)}"${pressed}><span aria-hidden="true">${a.icon}</span>${c}</button>`;}).join("")}</div>`;
}
export function mount(stage,{authorId,authorName,isMine,follow,label,following,doc=globalThis.document}={}){
 const media=stage?.querySelector(".reel-media"),video=media?.querySelector("video");if(!media||!video||media.dataset.gysteRail)return false;
 media.dataset.gysteRail="1";media.classList.add("gyste-reel-wrap");
 if(doc&&!doc.getElementById("gyste-reel-rail-style")){const s=doc.createElement("style");s.id="gyste-reel-rail-style";s.textContent=STYLE;doc.head.appendChild(s);}
 media.insertAdjacentHTML("beforeend",railHTML(stage));
 const rail=media.querySelector(".gyste-reel-rail");
 rail.addEventListener("click",e=>{const b=e.target.closest("[data-rail]");if(!b)return;const a=ACTIONS.find(x=>x.key===b.dataset.rail),t=a&&stage.querySelector(a.sel);if(!t||t.disabled)return;t.click();
  if(a.pressed)setTimeout(()=>b.setAttribute("aria-pressed",String(t.getAttribute("aria-pressed")==="true")),400);
  if(a.count)setTimeout(()=>{const c=b.querySelector("[data-rail-count]");if(c)c.textContent=compact(countFrom(stage.querySelector("[data-reactors]")?.textContent));},900);});
 if(authorId||authorName){
  const showFollow=!isMine&&authorId&&typeof follow==="function";
  media.insertAdjacentHTML("beforeend",`<div class="gyste-reel-author"><b>${esc(authorName||"GYSTE")}</b>${showFollow?`<button type="button" data-follow="${esc(authorId)}" aria-pressed="${!!following?.has?.(authorId)}">${esc(typeof label==="function"?label(authorId):"Seguir")}</button>`:""}</div>`);
  const fb=media.querySelector(".gyste-reel-author [data-follow]");if(fb)fb.onclick=()=>follow(authorId,fb);
 }
 return true;
}
