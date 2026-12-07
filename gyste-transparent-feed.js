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
 return result;
}
if(typeof module!=="undefined"&&module.exports)module.exports={rankGystePage};
if(typeof window!=="undefined")window.rankGystePage=rankGystePage;
