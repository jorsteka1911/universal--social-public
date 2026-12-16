import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
test('the public diagnostic uses the exact candidate tone and does not use any call or capture API',async()=>{
 const p=await readFile(new URL('../prueba-timbre.html',import.meta.url),'utf8');
 const home=await readFile(new URL('../index.html',import.meta.url),'utf8');
 assert.match(home,/href="\/prueba-timbre.html"/);
 assert.match(p,/playCallTone\(ctx,nodes,true\)/);
 assert.match(p,/no necesitas una cuenta/);
 assert.doesNotMatch(p,/getUserMedia|RTCPeerConnection|fetch\(|WebSocket|serviceWorker|Notification\.requestPermission|localStorage|<audio\b/i);
 assert.match(p,/id="start" disabled/);
});
