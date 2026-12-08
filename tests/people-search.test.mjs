import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('async function search(append=false){',html.indexOf('async function exploreView(){'));
const end=html.indexOf('input.oninput=',start);
assert.ok(start>=0&&end>start);
async function run(value){
 const filters=[];let excluded;
 const query={select(){return this},neq(k,v){excluded=[k,v];return this},order(){return this},or(v){filters.push(v);return this},async range(){return {data:[],error:null}}};
 const context={input:{value},serial:0,offset:0,size:30,uid:'self',valid:()=>true,box:{replaceChildren(){}},profiles:[],more:{},status:{},db:{from:()=>query},peopleHTML:()=>'',bindPeople(){}};
 vm.createContext(context);
 await vm.runInContext(html.slice(start,end)+'\nsearch()',context);
 return {filters,excluded,status:context.status.textContent};
}
test('full name fragments are independently matched',async()=>{
 const r=await run('Roberto González');
 assert.deepEqual(r.filters,['display_name_plain.ilike.%Roberto%,username.ilike.%Roberto%','display_name_plain.ilike.%González%,username.ilike.%González%']);
 assert.deepEqual(r.excluded,['user_id','self']);
});
test('username underscore is literal',async()=>{
 const r=await run('@roberto_23');
 assert.deepEqual(r.filters,['display_name_plain.ilike.%roberto\\_23%,username.ilike.%roberto\\_23%']);
});
test('one character does not query',async()=>{
 const r=await run('R');assert.equal(r.filters.length,0);assert.equal(r.excluded,undefined);
});

// The production schema generates display_name_plain with NFKC normalization.
test('normalized names are queried without decomposed Unicode',async()=>{
 const r=await run('Gonza\u0301lez');
 assert.deepEqual(r.filters,['display_name_plain.ilike.%González%,username.ilike.%González%']);
});
test('name searches accept i/y spelling variants',async()=>{
 const r=await run('Yara');
 assert.deepEqual(r.filters,['display_name_plain.ilike.%Yara%,username.ilike.%Yara%,display_name_plain.ilike.%iara%,username.ilike.%iara%']);
});
