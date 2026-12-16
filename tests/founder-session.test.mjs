import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../fundador.html',import.meta.url),'utf8').match(/<script>("use strict";[\s\S]+?)<\/script>/)[1];
const flush=async()=>{for(let i=0;i<12;i++)await Promise.resolve();};

function fixture(initialId='founder',delayedSession=false){
 const el=()=>({hidden:true,disabled:true,children:[],textContent:'',append(...kids){this.children.push(...kids);},replaceChildren(){this.children=[];}});
 const nodes=new Map();
 const document={getElementById(id){if(!nodes.has(id))nodes.set(id,el());return nodes.get(id);},createElement:el};
 const by=id=>document.getElementById(id);
 let current=initialId,listener,releases=[];
 const response=id=>({data:{session:id?{user:{id}}:null}});
 const pending=[];
 const db={auth:{getSession:()=>delayedSession?new Promise(resolve=>releases.push(()=>resolve(response(current)))):Promise.resolve(response(current)),onAuthStateChange(fn){listener=fn;}},rpc:()=>new Promise(resolve=>pending.push(resolve))};
 runInNewContext(source,{document,window:{supabase:{createClient:()=>db}},localStorage:{}});
 const keys=['accounts','confirmed','new_24h','login_24h','login_7d','posts','posts_24h','messages_24h','reactions_24h','feedback','reports'];
 const sample={...Object.fromEntries(keys.map(k=>[k,1])),recent:[{display_name:'Synthetic record'}]};
 return {by,pending,sample,resolveSession(){releases.shift()();},event(event,id){current=id;listener(event,response(id).data.session);}};
}
test('founder dashboard hides denied responses and does not request while signed out',async()=>{
 const out=fixture(null);await flush();
 assert.equal(out.pending.length,0);assert.equal(out.by('dashboard').hidden,true);
 const f=fixture();await flush();
 f.pending.shift()({error:{code:'42501'}});await flush();
 assert.match(f.by('status').textContent,/permiso/);assert.equal(f.by('dashboard').hidden,true);
});
test('founder dashboard preserves current view on same-user session refresh, not on account change',async()=>{
 const f=fixture();await flush();
 f.pending.shift()({data:f.sample});await flush();
 assert.equal(f.by('dashboard').hidden,false);
 f.event('TOKEN_REFRESHED','founder');
 assert.equal(f.by('dashboard').hidden,false);
 f.event('SIGNED_IN','different');
 assert.equal(f.by('dashboard').hidden,true);assert.equal(f.by('members').children.length,0);
});
test('pending founder response cannot render or unlock refresh for a newer request',async()=>{
 const f=fixture();await flush();
 f.event('SIGNED_IN','different');
 const second=f.by('refresh').onclick();await flush();
 assert.equal(f.pending.length,2);
 f.pending.shift()({data:f.sample});await flush();
 assert.equal(f.by('dashboard').hidden,true);assert.equal(f.by('refresh').disabled,true);
 f.pending.shift()({error:{code:'42501'}});await second;
 assert.equal(f.by('dashboard').hidden,true);assert.equal(f.by('refresh').disabled,false);
});
test('signout invalidates an outstanding authorization response and keeps refresh disabled',async()=>{
 const f=fixture();await flush();
 f.event('SIGNED_OUT',null);
 f.pending.shift()({data:f.sample});await flush();
 assert.equal(f.by('dashboard').hidden,true);assert.equal(f.by('refresh').disabled,true);assert.equal(f.by('members').children.length,0);
});
test('signout clears an already displayed dashboard',async()=>{
 const f=fixture();await flush();
 f.pending.shift()({data:f.sample});await flush();
 assert.equal(f.by('members').children.length,1);
 f.event('SIGNED_OUT',null);
 assert.equal(f.by('dashboard').hidden,true);assert.equal(f.by('members').children.length,0);assert.equal(f.by('refresh').disabled,true);
});
