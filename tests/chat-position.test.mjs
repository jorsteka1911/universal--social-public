import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const start=html.indexOf('const CHAT_TAIL_MARGIN');
const end=html.indexOf('const chatRefreshLocks',start);
const button={hidden:false};
const cx=vm.createContext({document:{getElementById:()=>button}});
vm.runInContext(html.slice(start,end),cx);
function fixture(rows,top=400,clientHeight=400){
 const list={scrollTop:top,scrollHeight:1600,clientHeight,clientTop:0,getBoundingClientRect:()=>({top:100})};
 list.querySelectorAll=()=>rows.map(([id,y,h])=>({dataset:{chatMessageId:id},getBoundingClientRect:()=>({top:100+y-list.scrollTop,bottom:100+y+h-list.scrollTop})}));
 list.querySelector=()=>list.querySelectorAll()[0]; return list;
}
test('first render and users near the end follow new messages',()=>{
 const list=fixture([['a',1300,50]],1150);
 const p=cx.captureChatPosition(list);assert.equal(p.follow,true);list.scrollHeight=1800;cx.restoreChatPosition(list,p);assert.equal(list.scrollTop,1800);
 assert.equal(cx.captureChatPosition(fixture([])).follow,true);
});
test('stays on the same visible message if the list grows or shifts above it',()=>{
 const list=fixture([['a',280,80],['b',360,95],['c',455,150]]);
 const p=cx.captureChatPosition(list);assert.equal(p.anchor,'b');assert.equal(p.offset,-40);
 const shifted=fixture([['b',540,95],['c',635,150]],400);
 cx.restoreChatPosition(shifted,p);assert.equal(shifted.scrollTop,580);
});
test('a removed anchor falls back to the prior scroll offset; latest button reflects position',()=>{
 const prior=fixture([['a',380,50]]);const p=cx.captureChatPosition(prior);
 const list=fixture([['b',600,60]],70);cx.restoreChatPosition(list,p);assert.equal(list.scrollTop,400);
 cx.updateChatTailButton(list);assert.equal(button.hidden,false);
 list.scrollTop=1200;cx.updateChatTailButton(list);assert.equal(button.hidden,true);
});
test('refresh captures before replacing DOM and binds the accessible jump button',()=>{
 assert.match(html,/captureChatPosition\(list\);list\.innerHTML=chatMarkup\(ordered\)/);
 assert.match(html,/id="chat-tail" aria-controls="chatlist" hidden/);
 assert.match(html,/tail\.onclick=.*chatList\.focus\(\{preventScroll:true\}\);chatList\.scrollTop=chatList\.scrollHeight/);
});
