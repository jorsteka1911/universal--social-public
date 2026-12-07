"use strict";
function rankGystePage(rows, following, options={}) {
 const norm=v=>String(v??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
 const interests=new Set(norm(String(options.topic??"").slice(0,100)).filter(w=>w.length>=3));
 const friends=new Set(following||[]), mix=Number.isFinite(options.socialWeight)?Math.max(0,Math.min(1,options.socialWeight)):.5;
 const pending=rows.map((post,i)=>{
  const words=new Set(norm(String(post.content??"").slice(0,4000)));
  const matches=[...interests].filter(w=>words.has(w));
  const social=friends.has(post.user_id);
  const own=post.user_id===options.userId;
  const score=(social?mix:0)+(interests.size?matches.length/interests.size*(1-mix):0)+.1*(1-i/Math.max(1,rows.length));
  return {post,i,score,reason:social&&matches.length?"Sigues a esta persona y coincide con tu tema.":social?"Sigues a esta persona.":matches.length?"Coincide con el tema que elegiste.":own?"Es una publicación tuya.":"Publicación reciente de esta página."};
 });
 const counts=new Map(),result=[];
 while(pending.length){
  let best=0;
  const adjusted=x=>x.score-.15*(counts.get(x.post.user_id)||0);
  for(let i=1;i<pending.length;i++)if(adjusted(pending[i])>adjusted(pending[best]))best=i;
  const [x]=pending.splice(best,1);counts.set(x.post.user_id,(counts.get(x.post.user_id)||0)+1);result.push(x);
 }
 // Optional discovery among already authorized posts; no fabricated impression counts.
 if(options.discovery===true&&mix<1&&result.length>=4){
  const eligible=x=>x.post.audience==="public"&&!x.post.repost_of&&typeof x.post.user_id==="string"&&x.post.user_id!==options.userId&&!friends.has(x.post.user_id)&&Number.isSafeInteger(x.post.likes)&&x.post.likes>=0&&x.post.likes<=2;
  if(!result.slice(0,4).some(eligible)){
   const topAuthors=new Set(result.slice(0,3).map(x=>x.post.user_id));
   const idx=result.findIndex((x,i)=>i>=4&&eligible(x)&&!topAuthors.has(x.post.user_id));
   if(idx>=4){const [x]=result.splice(idx,1);result.splice(3,0,{...x,reason:"Descubrimiento: publicación pública con pocas reacciones de alguien que no sigues.",discovery:true});}
  }
 }
 return result;
}
if(typeof module!=="undefined"&&module.exports)module.exports={rankGystePage};
if(typeof window!=="undefined")window.rankGystePage=rankGystePage;
