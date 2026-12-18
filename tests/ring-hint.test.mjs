import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
const block=html.match(/const GYSTE_RING_HINT_KEY=[\s\S]*?(?=async function bindPhonePush\(uid\)\{)/)?.[0];

test("chat thread offers phone alerts right after mounting the call panel",()=>{
 assert.ok(block,"ring hint helpers must exist");
 assert.match(html,/const callPanel=document\.getElementById\("gyste-chat-calls"\);\n void gysteShowRingHint\(callPanel,uid\);/);
});
test("the hint never asks permission or subscribes on its own",()=>{
 assert.doesNotMatch(block,/requestPermission|pushManager\.subscribe|pushAPI\(/);
 assert.match(block,/goTab\("notifications",null,true\)/);
 assert.match(block,/confirmNavigationDraft\(\)/);
});
test("snooze is per account and lasts seven days",()=>{
 assert.match(block,/GYSTE_RING_HINT_KEY\+uid,String\(Date\.now\(\)\+7\*864e5\)/);
});
test("a live subscription for the same account on this device hides the hint",()=>{
 assert.match(block,/state\?\.uid!==uid\|\|Notification\.permission!=="granted"/);
 assert.match(block,/return !\(await reg\?\.pushManager\.getSubscription\(\)\);/);
});
