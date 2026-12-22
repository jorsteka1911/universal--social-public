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
 host.children[0].children.find(n=>n.className==="gyste-seed-actions").children.find(n=>n.textContent==="Ocultar ejemplos").onclick();assert.match(host.children[0].textContent,/Volver a mostrar/);
 mountInlineSeed(host,{storage});assert.match(host.children[0].textContent,/Volver a mostrar/);
 host.children[0].onclick();assert.equal(host.children[0].tag,'article');
 assert.equal(mountInlineSeed(host,{storage,confirmedMembers:100}),true);assert.equal(host.children.length,0);
});

test('editorial and starter lessons are real static copy, outside demo identities',async()=>{
 const {editorialEntries,starterCourses}=await import('../gyste-contenido-inicial-v01.mjs');
 assert.equal(editorialEntries.length,4);
 assert.equal(starterCourses.length,5);
 assert.equal(starterCourses.reduce((s,c)=>s+c.lessons.length,0),9);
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

test('Home prioritizes genuine posts and a real inbox; examples are opt-in',async()=>{
 const {readFileSync}=await import('node:fs');const source=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const h=source.indexOf('id="gyste-starter-editorial"'),d=source.indexOf('id="gyste-example-disclosure"');
 assert.ok(h>0&&d>h);
 assert.ok(!source.includes('gysteDemoHomeStaticHTML'));
 assert.match(source,/\$\{navButton\("messages","Mensajes","✉"\)\}/); // r167: real inbox (with unread badge) lives in the bottom bar
 assert.match(source,/seedDetails\.addEventListener\("toggle"/);
 assert.match(source,/if\(!seedDetails.open\|\|seedSlot.dataset.mounted/);
});

test('original gallery artwork is plainly labeled and stored locally',async()=>{
 const {starterGallery}=await import('../gyste-contenido-inicial-v01.mjs');
 const {readFileSync}=await import('node:fs');
 assert.equal(starterGallery.length,2);
 for(const p of starterGallery){
  assert.match(p.label,/IA/);assert.match(p.image,/^\/galeria-gyste\/[a-z]+\.webp$/);
  const bytes=readFileSync(new URL('..'+p.image,import.meta.url));
  assert.equal(bytes.subarray(8,12).toString(),'WEBP');
 }
});

test('the leather lesson has four original diagrams and a local MP4',async()=>{
 const {leatherAngles,starterCourses}=await import('../gyste-contenido-inicial-v01.mjs');
 const {readFileSync}=await import('node:fs');
 assert.equal(leatherAngles.length,4);
 assert.equal(starterCourses.flatMap(c=>c.lessons).filter(l=>l.demo==='cuero-marcapaginas').length,1);
 for(const [name,view,step] of leatherAngles){
  assert.ok(view&&step);
  const bytes=readFileSync(new URL('../taller-gyste/cuero-'+name+'.svg',import.meta.url),'utf8');
  assert.match(bytes,/<svg\b/);assert.doesNotMatch(bytes,/<script\b/i);
 }
 const clip=readFileSync(new URL('../taller-gyste/cuero-marcapaginas.mp4',import.meta.url));
 assert.equal(clip.subarray(4,8).toString(),'ftyp');
});

test('Memoria del Mundo identifies the archival image separately from generated illustrations',async()=>{
 const {habanaAlbear,starterGallery}=await import('../gyste-contenido-inicial-v01.mjs');
 assert.equal(habanaAlbear.year,1903);
 assert.equal(habanaAlbear.location,'La Habana Vieja, Cuba');
 assert.equal(new URL(habanaAlbear.source).hostname,'www.loc.gov');
 assert.ok(habanaAlbear.source.endsWith(habanaAlbear.record+'/'));
 assert.equal(habanaAlbear.rights,'https://creativecommons.org/publicdomain/mark/1.0/');
 assert.ok(!starterGallery.some(x=>x.image===habanaAlbear.asset));
 const {readFile}=await import('node:fs/promises');
 const f=await readFile(new URL('..'+habanaAlbear.asset,import.meta.url));
 assert.equal(f.subarray(8,12).toString(),'WEBP');
 assert.ok(f.length<80000);
});

test('all eight workshop lessons have unique small local MP4s, and both drawing lessons have diagrams',async()=>{
 const {starterCourses,workshopVideoPath}=await import('../gyste-contenido-inicial-v01.mjs');
 const {readFile}=await import('node:fs/promises');
 const lessons=starterCourses.flatMap(c=>c.lessons).filter(l=>!l.film);
 assert.equal(lessons.length,8);
 assert.equal(new Set(lessons.map(l=>l.demo)).size,8);
 for(const l of lessons){
  const media=workshopVideoPath(l.demo);
  assert.match(media,/^\/taller-gyste\/[a-z-]+\.mp4$/);
  const bytes=await readFile(new URL('..'+media,import.meta.url));
  assert.equal(bytes.subarray(4,8).toString(),'ftyp');
  assert.ok(bytes.length<120000);
  assert.ok(bytes.indexOf('moov')>0&&bytes.indexOf('moov')<bytes.indexOf('mdat'));
  if(l.demo.startsWith('dibujo-')){
   const svg=await readFile(new URL('..'+media.replace('.mp4','.svg'),import.meta.url),'utf8');
   assert.match(svg,/<svg\b/);assert.doesNotMatch(svg,/<script\b/i);
  }
 }
 assert.equal(workshopVideoPath('../../other'),null);
});

test('the coastal editorial links to wave science, not a medical recommendation',async()=>{
 const {editorialEntries}=await import('../gyste-contenido-inicial-v01.mjs');
 assert.equal(editorialEntries[0].title,'¿Cómo nacen las olas del mar?');
 assert.equal(editorialEntries[0].href,'https://oceanservice.noaa.gov/facts/wavesinocean.html');
 assert.doesNotMatch(JSON.stringify(editorialEntries[0]),/deshidrat|beb[aei]|isotón/i);
});

test('the in-app ocean article distinguishes evidence, interviews and safe intended uses',async()=>{
 const {editorialEntries}=await import('../gyste-contenido-inicial-v01.mjs');
 const {readFile}=await import('node:fs/promises');
 const path=editorialEntries[0].readMore;
 assert.equal(path,'/ciencia-mar.html');
 const html=await readFile(new URL('..'+path,import.meta.url),'utf8');
 for(const id of ['diferencias','evidencia','historia','seguridad']){
  assert.ok(html.includes('id="'+id+'"'));
  assert.ok(html.includes('href="#'+id+'"'));
 }
 for(const source of ['PMC6449982','PMC11051008','María Teresa Ilari','Ángel Gracia','WHO','CDC']){
  assert.ok(html.toLowerCase().includes(source.toLowerCase()),source);
 }
 assert.match(html,/Diluirla reduce la concentración de sales, pero no la vuelve potable ni estéril/);
 assert.doesNotMatch(html,/<script\b|<iframe\b|<link[^>]+https?:/i);
});

test('Semilla exposes 100 distinct authored examples and keeps 278 archive entries attached to their own fictional profile',async()=>{
 const {seedProfiles,findSeedCharacter,remainingSeedProfiles}=await import('../gyste-semilla-feed-v01.mjs');
 assert.equal(new Set(seedProfiles.map(p=>p.text.trim())).size,100);
 assert.equal(seedProfiles.reduce((n,p)=>n+p.archive.length,0),278);
 assert.ok(seedProfiles.every(p=>p.archive.length>0&&p.bio&&p.topic));
 assert.equal(findSeedCharacter('JÚLIA FÉRRER').name,'Julia Ferrer');
 assert.equal(findSeedCharacter('no_coincide')??null,null);
 assert.equal(findSeedCharacter('Julia Ferrer',remainingSeedProfiles(99)),null);
});

test('both recovered Havana postcards are served locally with one source each',async()=>{
 const {readFile}=await import('node:fs/promises');
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
 const catalog=JSON.parse(html.match(/^const historicalImages=(\[.*?\]);$/m)[1]);
 for(const [name,source] of [['prado-1900','Habana_-_El_Prado_'],['malecon-1905','Habana_-_El_Malecon.jpg']]){
  const path='/galeria-gyste/'+name+'.webp',matches=catalog.filter(x=>x.local===path);
  assert.equal(matches.length,1);assert.ok(matches[0].source.includes(source));
  assert.match(matches[0].kind,/Postal fotomecánica/);
  const bytes=await readFile(new URL('..'+path,import.meta.url));
  assert.equal(bytes.subarray(8,12).toString(),'WEBP');
  assert.ok(bytes.length<85000);
 }
});

test("filmed leather practice uses its exact file without changing older paths",async()=>{
 const {starterCourses,workshopVideoPath}=await import('../gyste-contenido-inicial-v01.mjs');
 const {createHash}=await import('node:crypto');
 const {readFileSync}=await import("node:fs");
 const all=starterCourses.flatMap(c=>c.lessons), filmed=all.filter(l=>l.film);
 assert.equal(filmed.length,1);
 const l=filmed[0];assert.equal(l.film.transcript.length,7);assert.equal(l.film.sources.length,2);
 for(const old of all.filter(l=>!l.film))assert.equal(workshopVideoPath(old.demo),'/taller-gyste/'+old.demo+'.mp4');
 const path=workshopVideoPath(l.demo);assert.equal(path,'/taller-gyste/cuero-punzon-y-puntada-voz.mp4');
 const bytes=readFileSync(new URL('..'+path,import.meta.url));
 assert.equal(createHash('sha256').update(bytes).digest('hex'),'a70e81f3719d561944d99199e8687a6ff305eb3e1b6a13ae56567ec6e746cfd9');
 assert.equal(workshopVideoPath('does-not-exist'),null);
});
