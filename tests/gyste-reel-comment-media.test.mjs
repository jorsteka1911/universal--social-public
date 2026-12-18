import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const part=html.slice(html.indexOf("const REEL_MEDIA_BUCKET="),html.indexOf("async function loadComments("));
const sandbox={crypto:globalThis.crypto,URL_DB:"https://stub.supabase.co",KEY_DB:"fixture"};
vm.createContext(sandbox);vm.runInContext(part,sandbox);
const buf=(signature,type)=>new Blob([new Uint8Array(signature)],{type});
assert.equal(await sandbox.checkReelMedia(buf([255,216,255,192,0,9,8,0,1,0,1,1,17,0],"image/jpeg"),"image"),"image/jpeg");
assert.equal(await sandbox.checkReelMedia(buf([71,73,70,56,57,97,1,0,1,0],"image/gif"),"gif"),"image/gif");
await assert.rejects(sandbox.checkReelMedia(buf([255,216,255,192,0,9,8,0,1,0,1,1,17,0],"image/gif"),"gif"));
await assert.rejects(sandbox.checkReelMedia(buf([71,73,70,56,57,97,1,0,1,0],"image/gif"),"image"));
await assert.rejects(sandbox.checkReelMedia(new Blob([new Uint8Array(4194305)],{type:"image/png"}),"image"));
await assert.rejects(sandbox.checkReelMedia(new Blob(["<svg />"],{type:"image/png"}),"image"));
await assert.rejects(sandbox.checkReelMedia(buf([71,73,70,56,57,97,1,16,1,0],"image/gif"),"gif"));
await assert.rejects(sandbox.getReelMedia("../../other"));
const file=buf([71,73,70,56,57,97,1,0,1,0],"image/gif");let calls=0;
sandbox.fetch=async(url,options)=>{
 assert.ok(url.startsWith("https://stub.supabase.co/storage/v1/object/authenticated/gyste-reel-comment-media/"));
 assert.equal(options.headers.Authorization,"Bearer temporary");assert.equal(options.redirect,"error");
 return new Response(file);
};
sandbox.db={auth:{getSession:()=>({data:{session:{access_token:"temporary"}}})},storage:{from(name){
 assert.equal(name,"gyste-reel-comment-media");
 return {upload(path,body,options){calls++;assert.ok(path.endsWith(".gif"));assert.equal(body,file);assert.equal(options.upsert,false);return {error:new Error("respuesta perdida")};},download(){return {data:file};}};
}}};
const draft={file,mime:"image/gif"};
const first=await sandbox.uploadReelCommentAttachment(draft,"11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222");
const retry=await sandbox.uploadReelCommentAttachment(draft,"11111111-1111-4111-8111-111111111111","22222222-2222-4222-8222-222222222222");
assert.equal(first.id,retry.id);assert.equal(first.attachment_path,retry.attachment_path);assert.equal(calls,1);
console.log("9 cases: JPEG, GIF, MIME spoof, picker mode, size, dimensions, SVG, unsafe path and duplicate-safe authenticated retry");

{
const code=html.slice(html.indexOf("async function sendComment(e)"),html.indexOf("function spaceTile(s)"));
const uid="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",postId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",parent="cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const uploadId="dddddddd-dddd-4ddd-8ddd-dddddddddddd",path=uid+"/"+postId+"/"+uploadId+".gif";
let draft={path,id:uploadId},state={draft,render(){}};
let input={value:""},button={},status={},events=[],inserts=[],uploads=0,reloads=0,error=null,confirm=false;
const form={isConnected:true,dataset:{commentForm:postId,replyTo:parent},querySelector(s){return {input,button,"[data-comment-status]":status}[s]},dispatchEvent(e){events.push(e.type)}};
const locks=new Set();
const sandbox={Event,me:{id:uid},commentSendLocks:locks,REEL_MEDIA_ONLY:"[Adjunto de GYSTE]",reelMediaDrafts:new WeakMap([[form,Object.assign(state,{postId})]]),
 uploadReelCommentAttachment:async()=>{uploads++;return {id:uploadId,attachment_path:path}},
 confirmReelCommentAttachment:async()=>confirm,
 loadComments:async id=>{assert.equal(id,postId);reloads++;},
 db:{from(){return {insert(body){inserts.push(body);return {error}}};}}
};
vm.createContext(sandbox);vm.runInContext(code,sandbox);
const event={preventDefault(){},currentTarget:form};
error={code:"offline"};
await sandbox.sendComment(event);
assert.equal(inserts[0].content,"[Adjunto de GYSTE]");assert.equal(inserts[0].parent_comment_id,parent);assert.equal(inserts[0].attachment_path,path);assert.equal(inserts[0].id,uploadId);
assert.equal(state.draft,draft);assert.match(status.textContent,/Conservamos/);
assert.equal(locks.size,0);assert.equal(input.disabled,false);
confirm=true;
await sandbox.sendComment(event);
assert.equal(inserts[0].id,inserts[1].id);assert.equal(state.draft,null);assert.equal(reloads,1);assert.deepEqual(events,["gyste-reel-reply-sent"]);
assert.equal(form.dataset.replyTo,undefined);assert.equal(uploads,2);
input.value="Comentario normal";error=null;
await sandbox.sendComment(event);
assert.equal(inserts[2].content,"Comentario normal");assert.equal(inserts[2].attachment_path,undefined);
console.log("16 exact blended composer assertions passed");

}

{
const code=html.slice(html.indexOf("async function loadComments("),html.indexOf("async function sendComment(e)"));
const u="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222",c="33333333-3333-4333-8333-333333333333";
const path=u+"/"+id+"/"+c+".gif";
let rendered=0,markerId,list,hasMediaSchema=true,rows,attempts=[];
const table={
 select(s){attempts.push(s);return {...this,columns:s};},
 eq(){return this;},
 order(){return this;},
 limit(){return this;},
 then(cb){return cb(this.columns.includes("attachment_path")&&!hasMediaSchema?{data:null,error:{code:"42703",message:"attachment_path does not exist"}}:{data:rows,error:null});}
};
const sandbox={me:{id:u},commentLoads:new WeakMap(),document:{getElementById(s){return list}},
 clearReelMediaDisplay(){},bindReelMediaDisplay(){rendered++},reelMediaMarkup(row){return row.attachment_path?'OPEN '+row.attachment_path:'';},
 reelMediaCaption(c){return c.attachment_path&&c.content==="[Adjunto de GYSTE]"?"":c.content;},
 avatarContent(){return ""},esc(s){return s},time(){return ''},db:{from(t){return t==="gyste_comments"?table:{select(){return this},in(){return {data:[]}}}}}};
vm.createContext(sandbox);vm.runInContext(code,sandbox);
list={hasAttribute(){return false},isConnected:true,innerHTML:"",dataset:{}};
rows=[{user_id:u,id:c,content:"[Adjunto de GYSTE]",attachment_path:path}];
await sandbox.loadComments(id);
assert.match(list.innerHTML,/OPEN /);assert.ok(!list.innerHTML.includes("[Adjunto de GYSTE]"));assert.ok(list.innerHTML.includes(path));assert.equal(rendered,1);
hasMediaSchema=false;rows=[{user_id:u,id:c,content:"Antes de la migración"}];
await sandbox.loadComments(id);
assert.ok(list.innerHTML.includes("Antes de la migración"));assert.equal(list.dataset.commentMediaUnsupported,"true");assert.equal(rendered,1);
assert.ok(attempts.at(-2).includes("attachment_path"));assert.ok(!attempts.at(-1).includes("attachment_path"));
console.log("9 exact ordinary comments assertions passed (inline media visible, old schema fallback)");

}
