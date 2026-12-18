import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const src=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const section=src.slice(src.indexOf('function homePageDiscoveryHTML'),src.indexOf('function bindPageFollows'));
const pages=Array.from({length:8},(_,i)=>['id'+i,'+',i===1?'<Cuenta>':'Pág. '+i,'',i===7?'https://example.test/':null,'pages']);
const c=vm.createContext({GYSTE_PAGES:pages,esc:s=>String(s).replaceAll('<','&lt;').replaceAll('>','&gt;'),pageFollows:()=>new Set(['id0'])});
vm.runInContext(section,c);
test('first home shelf links internally to max five pages not followed, with escaped title',()=>{
 const html=c.homePageDiscoveryHTML();
 assert.equal([...html.matchAll(/data-open-page=/g)].length,5);
 assert.doesNotMatch(html,/data-open-page="id0"|data-open-page="id6"|data-open-page="id7"|<Cuenta>|<video|<img|https?:/);
 assert.match(html,/&lt;Cuenta&gt;/);
 assert.match(html,/data-tab="pages"/);
});
test('returns no suggestions when all available pages are followed',()=>{
 c.pageFollows=()=>new Set(pages.map(p=>p[0]));assert.equal(c.homePageDiscoveryHTML(),'');
});
test('discovery sits after first real community card, without duplicating the followed-page rail',()=>{
 // A new section may sit between these blocks; order and audience gates remain.
 const feedLine=src.split("\n").find(line=>line.startsWith('<div id="feed">'))||"";
 const firstPost=feedLine.indexOf('${communityCards[0]||""}');
 const pages=feedLine.indexOf('${contentFirst&&page===0&&homeFilter==="all"?homePageDiscoveryHTML():""}');
 const remainingPosts=feedLine.indexOf('${communityCards.slice(1).join("")}');
 assert.ok(firstPost>=0&&firstPost<pages&&pages<remainingPosts,"pages must follow the first member post, before the remainder");
 assert.match(src,/contentFirst&&page===0&&homeFilter!=="all"\?pageShelf\(homeFilter\)/);
 assert.match(src,/contentFirst\?homeFollowedPagesHTML\(\)/);
});
