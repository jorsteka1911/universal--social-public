// Run: node tests/photo-reaction-write-20261206.mjs
import fs from 'node:fs';
import vm from 'node:vm';
const src=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const a=src.indexOf('function photoReactionWrite('),b=src.indexOf('function loadPhotoReactionRows(',a);
if(a<0||b<0)throw Error('Missing function');
const write=vm.runInNewContext('('+src.slice(a,b).trim()+')');
async function runPhotoWriteTests(write){
 let rows=new Map(),calls=[],deny=false,miss=false;const key=(a,b,c)=>JSON.stringify([a,b,c]);
 const db={from(name){if(name!=="photo_reactions")throw Error("table");return {
 async insert(row){calls.push(["insert",row]);if(deny)return {error:{code:"42501"}};const k=key(row.post_id,row.photo_path,row.user_id);if(rows.has(k))return {error:{code:"23505"}};rows.set(k,row.reaction_type);return {error:null};},
 update(obj){calls.push(["update",obj]);return builder("update",obj);},delete(){calls.push(["delete"]);return builder("delete");}};}};
 function builder(op,obj){const f={};const q={eq(k,v){f[k]=v;return q;},select(){return q;},async maybeSingle(){if(miss)return {data:null,error:null};const k=key(f.post_id,f.photo_path,f.user_id);if(!rows.has(k))return {data:null,error:null};rows.set(k,obj.reaction_type);return {data:{reaction_type:obj.reaction_type},error:null};},then(resolve){rows.delete(key(f.post_id,f.photo_path,f.user_id));return Promise.resolve({error:null}).then(resolve);}};return q;}
 let results=[];const check=(n,ok)=>{if(!ok)throw Error(n);results.push(n);};
 await write(db,"p","a","u","like",null);check("insert",rows.get(key("p","a","u"))==="like");
 await write(db,"p","a","u","love","like");check("update only reaction_type",JSON.stringify(calls.at(-1))===JSON.stringify(["update",{reaction_type:"love"}]));
 await write(db,"p","a","u","love",null);check("duplicate idempotent",rows.size===1);
 await write(db,"p","b","u","haha",null);check("photo isolation",rows.get(key("p","a","u"))==="love"&&rows.get(key("p","b","u"))==="haha");
 await write(db,"p","a","v","like",null);check("user isolation",rows.size===3);
 await write(db,"p","a","u","love","love");check("remove own only",!rows.has(key("p","a","u"))&&rows.size===2);
 deny=true;let rejected=false;const before=calls.length;try{await write(db,"p","a","u","love",null);}catch(e){rejected=e.code==="42501";}check("permission failure no fallback",rejected&&calls.length===before+1);deny=false;
 miss=true;rejected=false;try{await write(db,"p","b","u","love","haha");}catch(e){rejected=true;}check("unconfirmed update rejected",rejected);miss=false;
 await Promise.all([write(db,"p","c","u","like",null),write(db,"p","c","u","like",null)]);check("concurrent duplicate",rows.get(key("p","c","u"))==="like"&&rows.size===3);
 return results;
}
const results=await runPhotoWriteTests(write);console.log(results.join('\n'), '\n'+results.length+' tests passed (mock database, not RLS or browser)');
