import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile(new URL('../index.html',import.meta.url),'utf8');
const use=(a,b,globals={})=>{const code=source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)));vm.runInNewContext(code,globals);return globals;};
test('only an exact incoming message in the current account and conversation gets a direct link',()=>{
 const {noticeTargetMessage}=use('function noticeTargetMessage(','function notificationMarkup(');
 const n={kind:'message',actor_id:'a',message_id:'m'},msg={id:'m',sender_id:'a',recipient_id:'u'};
 assert.equal(noticeTargetMessage(n,msg,'u'),'m');
 assert.equal(noticeTargetMessage(n,msg,'other'),null);
 assert.equal(noticeTargetMessage(n,{...msg,sender_id:'other'},'u'),null);
 assert.equal(noticeTargetMessage({...n,kind:'follow'},msg,'u'),null);
 assert.equal(noticeTargetMessage(n,{...msg,id:'other'},'u'),null);
 assert.equal(noticeTargetMessage(n,null,'u'),null);
});
test('focuses and centers only the exact rendered message; absent message is a safe fallback',()=>{
 const calls=[];const {focusNoticeChatMessage}=use('function focusNoticeChatMessage(','const CHAT_TAIL_MARGIN=',{updateChatTailButton:()=>calls.push('tail')});
 const node={dataset:{chatMessageId:'m'},focus:o=>calls.push(o.preventScroll),scrollIntoView:o=>calls.push(o.block)};
 const list={querySelectorAll:()=>[node]};
 assert.equal(focusNoticeChatMessage(list,'missing'),false);assert.deepEqual(calls,[]);
 assert.equal(focusNoticeChatMessage(list,'m'),true);assert.equal(node.tabIndex,-1);
 assert.deepEqual(calls,[true,'center','tail']);
});
