import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const html=await readFile(new URL('../index.html',import.meta.url),'utf8');
test('r206: the following rail sits right after the main feed (posts first) and reuses the authenticated following set',()=>{
 const top=html.indexOf('${contentFirst?homeCircleHTML()');
 assert.ok(top>html.indexOf('${contentFirst?homeStoriesHTML()'));
 assert.ok(top>html.indexOf('<div id="feed">')&&top<html.indexOf('${contentFirst?homeFollowedPagesHTML()'));
 assert.match(html,/const ids=\[\.\.\.following\]\.filter\(id=>id!==uid\)\.slice\(0,24\)/);
 assert.match(html,/session\?\.user\?\.id===uid&&host\.isConnected/);
});
test('editing controls open the original pickers for exact media types, not new upload paths',()=>{
 assert.match(html,/<input id="media" class="gyste-native-picker" type="file" multiple hidden/);
 assert.match(html,/<input id="chatfile" class="gyste-native-picker" type="file" hidden/);
 assert.match(html,/#chatfile|id="chat-pick-audio"/);
 assert.match(html,/pickChatFile\("audio\/webm,audio\/mp4,audio\/ogg,audio\/mpeg,audio\/wav"\)/);
 assert.match(html,/gyste-native-picker\[hidden\]\{display:none!important\}/);
});
