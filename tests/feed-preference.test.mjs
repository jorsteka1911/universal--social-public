import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');

test('only explicit main feed choices are remembered per account',()=>{
 const a=html.indexOf('function readHomeFeedPreference('),b=html.indexOf('\nlet sharedPostId',a);
 assert.ok(a>=0&&b>a);
 const map=new Map(),storage={getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)},context={localStorage:storage};
 runInNewContext(html.slice(a,b),context);
 assert.equal(context.readHomeFeedPreference('a'),'all');
 context.saveHomeFeedPreference('a','following');
 assert.equal(context.readHomeFeedPreference('a'),'following');
 assert.equal(context.readHomeFeedPreference('b'),'all');
 context.saveHomeFeedPreference('a','mine');
 assert.equal(context.readHomeFeedPreference('a'),'following');
 map.set('gyste-home-feed-v1:b','unexpected');
 assert.equal(context.readHomeFeedPreference('b'),'all');
 assert.equal(context.readHomeFeedPreference(null),'all');
 storage.getItem=()=>{throw Error('disabled');}; storage.setItem=()=>{throw Error('disabled');};
 assert.equal(context.readHomeFeedPreference('a'),'all');
 assert.doesNotThrow(()=>context.saveHomeFeedPreference('a','following'));
 assert.match(html,/if\(next==="feed"\).*homeFilter=readHomeFeedPreference\(me\?\.id===session\?\.user\?\.id\?me\?\.id:null\)/);
 assert.match(html,/saveHomeFeedPreference\(me\?\.id===session\?\.user\?\.id\?me\?\.id:null,requested\)/);
 assert.match(html,/else if\(tab==="feed"&&!sharedPostId&&!selectedSpaceId\)homeFilter=readHomeFeedPreference\(user\.id\)/);
});
