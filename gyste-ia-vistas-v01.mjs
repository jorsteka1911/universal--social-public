// GYSTE r210 · Etiqueta «🤖 Contenido de IA» y visualizaciones de Reels.
// La etiqueta solo se muestra si la puso el autor de la publicación. Las visualizaciones cuentan una vez por persona
// (sin contar las propias) y solo se muestran totales: nadie ve quién vio qué.
import {compact} from "./gyste-reel-rail-v01.mjs?v=r209";
export const BADGE='<p class="gyste-ia-badge" role="note">🤖 Contenido de IA</p>';
export const STYLE=`.gyste-ia-badge{display:inline-block;margin:6px 0 0;padding:3px 10px;border-radius:12px;font-size:13px;background:#1b2b3a;color:#ffe6a6;border:1px solid #ffd76a55}
.gyste-reel-views{color:#fff;text-shadow:0 1px 4px #000;font-size:13px;white-space:nowrap}
.gyste-reel-ia{position:absolute;left:8px;top:8px;z-index:3;padding:3px 10px;border-radius:12px;font-size:13px;background:#000a;color:#ffe6a6;border:1px solid #ffd76a77}`;
export function viewsLabel(n){n=Number(n)||0;return n===1?"👁 1 visualización":`👁 ${compact(n)} visualizaciones`;}
export function aiPostsFrom(rows,authors){const s=new Set();for(const r of rows||[])if(r&&r.ai!==false&&authors.get(r.post_id)===r.owner_id)s.add(r.post_id);return s;}
function style(doc){if(doc&&!doc.getElementById("gyste-ia-style")){const s=doc.createElement("style");s.id="gyste-ia-style";s.textContent=STYLE;doc.head.appendChild(s);}}
const seen=new Map();
export async function decorate(root,db,doc=globalThis.document){
 if(!root||!db)return 0;style(doc);
 const cards=[...root.querySelectorAll("article[data-post-card]")].filter(a=>!a.dataset.gysteIa);
 if(!cards.length)return 0;
 const authors=new Map();for(const a of cards){a.dataset.gysteIa="1";const id=a.dataset.postCard,au=a.querySelector("[data-author-id]")?.dataset.authorId;if(id&&au)authors.set(id,au);}
 const ask=[...authors.keys()].filter(id=>!seen.has(id)).slice(0,100);
 if(ask.length){const r=await db.from("gyste_post_labels").select("post_id,owner_id,ai").in("post_id",ask);if(r.error)return 0;const yes=aiPostsFrom(r.data,authors);for(const id of ask)seen.set(id,yes.has(id));}
 let n=0;for(const a of cards){if(seen.get(a.dataset.postCard)&&!a.querySelector(".gyste-ia-badge")){(a.querySelector(".posthead")||a.firstElementChild)?.insertAdjacentHTML("afterend",BADGE);n++;}}
 return n;
}
export function watch(root,db,doc=globalThis.document){
 if(!root||!db||root.dataset.gysteIaWatch)return;root.dataset.gysteIaWatch="1";let t=null;
 const run=()=>{t=null;decorate(root,db,doc).catch(()=>{});};
 new MutationObserver(()=>{if(!t)t=setTimeout(run,350);}).observe(root,{childList:true,subtree:true});run();
}
// Reel: etiqueta de IA sobre el vídeo, total de visualizaciones y registro de la vista tras 2 s de reproducción.
export async function reel(stage,{db,postId,authorId,isMine,doc=globalThis.document,minSeconds=2}={}){
 const media=stage?.querySelector(".reel-media"),video=media?.querySelector("video");if(!media||!video||!db||!postId)return;style(doc);
 if(seen.get(postId)===undefined){const r=await db.from("gyste_post_labels").select("post_id,owner_id,ai").eq("post_id",postId);if(!r.error)seen.set(postId,aiPostsFrom(r.data,new Map([[postId,authorId]])).has(postId));}
 if(seen.get(postId)&&!media.querySelector(".gyste-reel-ia"))media.insertAdjacentHTML("beforeend",'<span class="gyste-reel-ia" role="note">🤖 Contenido de IA</span>');
 const show=n=>{let el=media.querySelector(".gyste-reel-views");if(!el){el=doc.createElement("small");el.className="gyste-reel-views";(media.querySelector(".gyste-reel-author")||media).appendChild(el);}el.textContent=viewsLabel(n);};
 const load=async()=>{const r=await db.rpc("gyste_post_view_counts_v1",{p_ids:[postId]});if(!r.error){const row=(r.data||[]).find(x=>x.post_id===postId);show(row?Number(row.views):0);}};
 await load().catch(()=>{});
 if(isMine)return;let done=false;
 const tick=()=>{if(done||!(video.currentTime>=minSeconds))return;done=true;video.removeEventListener("timeupdate",tick);db.rpc("gyste_register_view_v1",{p_post:postId}).then(r=>{if(!r.error&&r.data===true)load();}).catch(()=>{});};
 video.addEventListener("timeupdate",tick);
}
