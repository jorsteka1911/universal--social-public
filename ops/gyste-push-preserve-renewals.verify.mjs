import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import test from 'node:test';
import { applyPreserveRenewals } from './gyste-push-preserve-renewals.mjs';

const original = readFileSync(process.env.GYSTE_PUSH_INDEX,'utf8');
const candidate = applyPreserveRenewals(original);
function extract(src, start) {
  const a = src.indexOf(start);
  const b = src.indexOf('\n}', src.indexOf('async function sendToSubscription(',a));
  assert(a >= 0 && b > a);
  return stripTypeScriptTypes(src.slice(a,b+2), {mode:'transform'});
}
function setup({ patched = true, status = 410, readError = false } = {}) {
  const old = {
    id:7, user_id:'synthetic-user', device_id:'synthetic-device',
    endpoint:'https://example.invalid/old', p256dh:'old-public-key', auth:'old-auth',
    updated_at:'2026-01-01T00:00:00.001001Z',
  };
  let row = {...old};
  const renew = changes => { row = {...old, updated_at:'2026-01-01T00:00:00.001002Z', ...changes}; };
  const filterColumns = [];
  const client = {
    from(table) {
      assert.equal(table, 'gyste_push_subscriptions');
      const filters = [];
      const match = () => row && filters.every(([key,val]) => String(row[key]) === String(val));
      let remove = false;
      const builder = {
        eq(key,val) { filterColumns.push(key); filters.push([key,val]); return builder; },
        delete() { remove=true; return builder; },
        select() { return builder; },
        maybeSingle() { return { data: match() ? {...row} : null, error:readError }; },
        then(resolve) { if (remove && match()) row=null; resolve({ error:null }); },
      };
      return builder;
    },
  };
  let settle;
  let entered = false;
  const webPush = {
    sendNotification() { entered=true; return new Promise((_,reject) => { settle=()=>reject({statusCode:status}); }); },
  };
  const src = patched
    ? extract(candidate,'type PushRegistrationSnapshot =')
    : extract(original,'async function sendToSubscription(');
  const api = new Function('webpush', src + '\nreturn {sendToSubscription' +
    (patched ? ',pushRegistrationSnapshot,readMatchingPushRegistration' : '') + '};')(webPush);
  const discover = () => api.readMatchingPushRegistration(client, old.user_id,old.device_id,old.endpoint,old.p256dh,old.auth);
  const send = async ({ explicit = false, beforeSend = null, afterSend = null, invalidTimestamp = false } = {}) => {
    beforeSend?.();
    const snapshot = patched
      ? explicit ? await discover() : api.pushRegistrationSnapshot({...old,...(invalidTimestamp ? {updated_at:null} : {})})
      : null;
    const pending = api.sendToSubscription(client, {
      id: explicit ? null : old.id, registration:snapshot, ...{endpoint:old.endpoint,p256dh:old.p256dh,auth:old.auth},
    }, {});
    assert(entered);
    afterSend?.();
    settle();
    const outcome = await pending;
    // The deployed subscribe-test action did this after a 404/410 result.
    if (!patched && explicit && outcome === 'expired') {
      await client.from('gyste_push_subscriptions').delete().eq('user_id',old.user_id).eq('device_id',old.device_id);
    }
    return { outcome, row, filterColumns };
  };
  return { send, renew };
}
for (const explicit of [false,true]) {
  const route=explicit ? 'subscribe-test' : 'queued delivery';
  test(route + ': deployed source reproduces deletion of an already renewed row', async () => {
    const s = setup({patched:false});
    const result = await s.send({explicit,afterSend:()=>s.renew({endpoint:'https://example.invalid/new'})});
    assert.equal(result.outcome,'expired');
    assert.equal(result.row,null);
  });
  test(route + ': patched source preserves renewal during old provider request', async () => {
    const s = setup();
    const result = await s.send({explicit,afterSend:()=>s.renew({endpoint:'https://example.invalid/new'})});
    assert.equal(result.outcome,'expired');
    assert.equal(result.row?.endpoint,'https://example.invalid/new');
    assert(result.filterColumns.every(x=>['id','updated_at','user_id','device_id'].includes(x)));
  });
  for (const status of [404,410]) {
    test(route + ': unchanged defunct registration is still deleted after '+status, async () => {
      const result = await setup({status}).send({explicit});
      assert.equal(result.outcome,'expired');
      assert.equal(result.row,null);
    });
  }
}
test('subscribe-test: key rotation before snapshot prevents deletion even with same endpoint', async () => {
  const s = setup();
  const result = await s.send({explicit:true,beforeSend:()=>s.renew({auth:'renewed-auth'})});
  assert.equal(result.row?.auth,'renewed-auth');
});
test('unavailable version metadata fails safe for both delivery routes', async () => {
  assert((await setup().send({invalidTimestamp:true})).row);
  assert((await setup({readError:true}).send({explicit:true})).row);
});
test('candidate wires both paths and supplemental update without credential filters', () => {
  assert.match(candidate,/registration: pushRegistrationSnapshot\(sub\)/);
  assert.match(candidate,/\{ registration, endpoint, p256dh, auth \}/);
  assert.match(candidate,/\.update\(\{ device_public_key: payload.devicePublicKey \}\)\s*\.eq\("id", registration.id\)\s*\.eq\("updated_at", registration.updatedAt\)/);
  assert.doesNotMatch(candidate.slice(candidate.indexOf('if (testResult === "expired")'),candidate.indexOf('if (testResult !== "sent")')),/\.delete\(/);
});
