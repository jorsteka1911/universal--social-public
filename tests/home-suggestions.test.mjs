import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const first=source.indexOf("function homeSuggestionsHTML()");
const last=source.indexOf("async function loadHomeStories",first);
assert(first>=0&&last>first);
const actual=source.slice(first,last).replace('await import("/gyste-sugerencias-v01.mjs")','await getModule()');
const loadCode=new Function("document","me","session","following","db","getModule","IntersectionObserver","openMemberProfile","avatarContent",actual+";return {prepareHomeSuggestions,homeSuggestionsHTML};");
function node(){
 return {isConnected:true,children:[],textContent:"",attributes:{},hidden:false,append(...x){this.children.push(...x)},replaceChildren(x){this.children=x.children},setAttribute(k,v){this.attributes[k]=v}};
}
const user={id:"me"};
const sourceProfiles=[{user_id:"me"},{user_id:"follows"},{user_id:"new",display_name:"<Nombre>"}];
const wait=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({getResult=async()=>({receivedBlocksAvailable:true,profiles:sourceProfiles})}={}){
 const panel=node(),list=node(),status=node(),retry=node(),session={user},calls=[],opened=[];
 panel.querySelector=k=>({".home-suggestion-rail":list,"[role=status]":status,"[data-home-suggest-retry]":retry}[k]);
 const d={getElementById:name=>name==="gyste-home-suggestions"?panel:null,createElement:node,createDocumentFragment:node};
 let observeCallback,disconnected=false,valid=true;
 class Observer{constructor(cb,opts){observeCallback=cb;assert.equal(opts.rootMargin,"80px 0px")}observe(e){assert.equal(e,panel)}disconnect(){disconnected=true}}
 const handlers=loadCode(d,user,session,new Set(["follows"]),{},async()=>({loadSuggestions:async(_db,uid,opts)=>{calls.push([uid,opts]);return getResult();}}),Observer,id=>opened.push(id),()=> "A");
 handlers.prepareHomeSuggestions(()=>valid);
 return {list,status,retry,calls,opened,session,html:handlers.homeSuggestionsHTML(),
  visible(flag=true){observeCallback([{isIntersecting:flag}])},get disconnected(){return disconnected},navigate(){valid=false;}};
}
test("reuses bounded suggestions only when near view; real profile buttons omit self and already followed",async()=>{
 const x=fixture();x.visible(false);assert.equal(x.calls.length,0);assert.equal(x.disconnected,false);
 x.visible();await wait();assert.deepEqual(x.calls,[["me",{limit:6}]]);
 assert.equal(x.disconnected,true);assert.equal(x.list.children.length,1);
 const item=x.list.children[0],card=item.children[0],copy=card.children.find(node=>node.className==="home-suggestion-copy");
 assert.equal(item.className,"home-suggestion-card");
 assert.equal(copy?.children[0]?.textContent,"<Nombre>");assert.equal(card.attributes["aria-label"],"Ver perfil de <Nombre>");card.onclick();assert.deepEqual(x.opened,["new"]);
 // r178: botón «Agregar amigo» (seguimiento = solicitud) y «Quitar»
 const add=item.children[1],drop=item.children[2];
 assert.equal(add.attributes["data-follow"],"new");assert.equal(add.textContent,"👋 Agregar amigo");assert.equal(drop.textContent,"Quitar");
 x.navigate();card.onclick();assert.deepEqual(x.opened,["new"]);
});
test("no cards when block lookup fails; explicit retry only",async()=>{
 let safe=false;const x=fixture({getResult:async()=>({receivedBlocksAvailable:safe,profiles:sourceProfiles})});
 x.visible();await wait();assert.equal(x.list.children.length,0);assert.equal(x.retry.hidden,false);
 safe=true;await x.retry.onclick();assert.equal(x.list.children.length,1);assert.equal(x.retry.hidden,true);
});
test("late result after account switch cannot render another account's suggestions",async()=>{
 let finish;const x=fixture({getResult:()=>new Promise(r=>finish=r)});
 x.visible();await wait();x.session.user={id:"different"};finish({receivedBlocksAvailable:true,profiles:sourceProfiles});
 await wait();assert.equal(x.list.children.length,0);
});
test("empty real suggestions are explained, not replaced with sample accounts",async()=>{
 const x=fixture({getResult:async()=>({receivedBlocksAvailable:true,profiles:[]})});
 x.visible();await wait();assert.equal(x.list.children.length,0);assert.match(x.status.textContent,/no hay sugerencias/);
});
test("Inicio retains Seguidos, filters and Reels; discovery stays outside shared posts and on first general page",()=>{
 assert.match(source,/data-filter="following">Ver sus publicaciones/);
 assert.match(source,/data-tab="reels"[^<]*>[^\n]*Reels/);
 assert.match(source,/general&&page===0&&homeFilter==="all"\?homeSuggestionsHTML\(\):""\}\$\{homeDiscoverFolderHTML\(/,"r178: suggestions visible between posts, outside «Descubre más»");
 assert.match(source,/const general=!sharedPostId&&!selectedSpaceId/);
});
