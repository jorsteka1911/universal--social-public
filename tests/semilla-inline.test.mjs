import {test} from 'node:test';
import assert from 'node:assert/strict';
import {seedPortraitStyle,remainingSeedProfiles,seedProfiles,mountInlineSeed} from '../gyste-semilla-feed-v01.mjs';
test('the 100 profiles retain their identity and portrait when examples are retired',()=>{
 const full=remainingSeedProfiles(0);
 assert.equal(full.length,100);assert.equal(new Set(full.map(x=>x.slot)).size,100);
 assert.equal(full.filter(p=>p.kind==='personal').length,88);
 assert.equal(remainingSeedProfiles(1).length,99);
 assert.equal(remainingSeedProfiles(100).length,0);
 assert.equal(seedProfiles.length,100);
 assert.equal(remainingSeedProfiles(-3).length,100);
 assert.equal(remainingSeedProfiles(null).length,100);
 assert.equal(seedPortraitStyle(99).position,'100% 100%');assert.equal(seedPortraitStyle(100),null);
 assert.equal(full.filter(p=>p.clip).length,3);
});
test('local hide preferences persist and removed mounts are never painted',()=>{
 const props=new Map();const storage={getItem:k=>props.get(k),setItem:(k,v)=>props.set(k,v)};
 const doc={createElement(tag){return {tag,style:{},children:[],textContent:'',append(...kids){this.children.push(...kids);},setAttribute(){}};}};
 const host={ownerDocument:doc,isConnected:true,children:[],replaceChildren(...kids){this.children=kids;},append(x){this.children.push(x);}};
 assert.equal(mountInlineSeed(host,{storage,valid:()=>false}),false);assert.equal(host.children.length,0);
 assert.equal(mountInlineSeed(host,{storage}),true);assert.equal(host.children[0].tag,'article');
 assert.match(host.children[0].children[0].children[1].children[1].textContent,/Personaje ficticio/);
 host.children[0].children.at(-1).children[1].onclick();assert.match(host.children[0].textContent,/Volver a mostrar/);
 mountInlineSeed(host,{storage});assert.match(host.children[0].textContent,/Volver a mostrar/);
 host.children[0].onclick();assert.equal(host.children[0].tag,'article');
 assert.equal(mountInlineSeed(host,{storage,confirmedMembers:100}),true);assert.equal(host.children.length,0);
});

test('editorial and starter lessons are real static copy, outside demo identities',async()=>{
 const {editorialEntries,starterCourses}=await import('../gyste-contenido-inicial-v01.mjs');
 assert.equal(editorialEntries.length,3);
 assert.equal(starterCourses.length,4);
 assert.equal(starterCourses.reduce((s,c)=>s+c.lessons.length,0),8);
 assert.ok(starterCourses.every(c=>c.lessons.every(l=>l.materials&&l.steps.length===3&&l.check)));
 assert.ok(editorialEntries.every(x=>!Object.hasOwn(x,'user_id')));
});

test('example friendships are reciprocal and never reveal hidden profiles',async()=>{
 const {seedStoryPeers}=await import('../gyste-semilla-feed-v01.mjs');
 for(const p of seedProfiles){
  const peers=seedStoryPeers(p.slot);
  assert.equal(new Set(peers.map(x=>x.slot)).size,4);
  assert.ok(peers.every(other=>other.slot!==p.slot&&seedStoryPeers(other.slot).some(x=>x.slot===p.slot)));
 }
 assert.ok(seedStoryPeers(0,remainingSeedProfiles(2)).every(x=>x.slot<98));
 assert.deepEqual(seedStoryPeers(99,remainingSeedProfiles(2)),[]);
});
