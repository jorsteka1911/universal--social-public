const fs = require('node:fs');
const assert = require('node:assert/strict');
const html = fs.readFileSync(require('node:path').join(__dirname,'..','index.html'),'utf8');
const required = ['authView','recoveryView','feedView','profileView','memberProfileView','messagesView','sendMessage','reelsView','storiesView','bindPhotoReactions','loadReactionRows','gysteCreateCallInvite','bindPhonePush','learnView','creatorStudioView','moderationView'];
for (const name of required) {
  assert.match(html,new RegExp('\\bfunction\\s+'+name+'\\s*\\('),'Missing baseline function: '+name);
}
assert.match(html,/<meta name="gyste-build"[^>]+>/);
console.log('PASS: '+required.length+' function declarations and build marker present.');
console.log('INFO: static demo home present:',html.includes('gysteDemoHomeStaticHTML'));
console.log('LIMIT: structural checks only; no browser, database or call tests.');
