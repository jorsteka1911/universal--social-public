import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { applyCallPushUrgency } from '../ops/gyste-push-call-urgency.mjs';

const original = readFileSync(process.env.GYSTE_PUSH_INDEX, 'utf8');
const candidate = applyCallPushUrgency(original);
function moduleSyntax(source) {
  const result = spawnSync(process.execPath, ['--input-type=module', '--check'], {
    input: stripTypeScriptTypes(source, { mode: 'transform' }),
  });
  assert.equal(result.status, 0, 'transformed TypeScript module parses');
}

const start = candidate.indexOf('async function sendToSubscription(');
const end = candidate.indexOf('\n}', start) + 2;
assert(start >= 0 && end > start);
const extracted = stripTypeScriptTypes(candidate.slice(start, end), { mode: 'transform' });
const providerPath = process.env.GYSTE_WEB_PUSH_PACKAGE;
const require = createRequire(import.meta.url);
const webPushModule = providerPath ? require(providerPath) : null;

function setup({ transient = [], realHeaders = false } = {}) {
  const headers = [], removed = [];
  let now = 1000;
  let index = 0;
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  const sub = {
    id: 'synthetic-id', endpoint: 'https://example.invalid/synthetic-web-push',
    p256dh: ecdh.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url'),
  };
  const provider = {
    async sendNotification(subscription, payload, options) {
      // Generate headers with the pinned library, never send any network request.
      headers.push(realHeaders
        ? webPushModule.generateRequestDetails(subscription, payload, options).headers
        : options);
      if (transient[index]) throw { statusCode: transient[index++] };
    },
  };
  const fn = new Function(
    'webpush', 'Date', 'setTimeout', 'console',
    extracted + '\nreturn sendToSubscription;',
  )(provider, { now: () => now }, (resolve, ms) => { now += ms; resolve(); }, { error() {} });
  const client = { from: () => ({ delete: () => ({ eq: (_, id) => removed.push(id) }) }) };
  return { headers, removed, send: deadline => fn(client, sub, { kind: 'synthetic' }, deadline) };
}

test('guard rejects even one-byte drift; both index revisions parse', () => {
  assert.throws(() => applyCallPushUrgency(original + '\n'), /unexpected base/i);
  moduleSyntax(original);
  moduleSyntax(candidate);
});
test('fixed source passes deadline only from callFields; original stop gates remain', () => {
  assert.match(candidate, /payloadToSend,\s+callFields\?\.expiresAt,/);
  assert.match(candidate, /callInvite && callInvite\.expiresAtMs <= Date\.now\(\)/);
  assert.match(candidate, /callInvite && callInvite\.status !== "pending"/);
});
test('ordinary and own test sends keep their defaults', async () => {
  const probe = setup();
  assert.equal(await probe.send(), 'sent');
  assert.deepEqual(probe.headers, [{ TTL: 86400 }]);
});
test('valid live invitation gets high urgency and remaining TTL', async () => {
  const probe = setup();
  assert.equal(await probe.send(42001), 'sent');
  assert.deepEqual(probe.headers, [{ TTL: 41, urgency: 'high' }]);
});
test('expired deadline sends nothing; expiry during backoff stops retry', async () => {
  const before = setup();
  assert.equal(await before.send(998), 'failed');
  assert.equal(before.headers.length, 0);
  const during = setup({ transient: [503] });
  assert.equal(await during.send(1300), 'failed');
  assert.equal(during.headers.length, 1);
});
test('transient retries recompute TTL, retaining the urgency', async () => {
  const probe = setup({ transient: [503, 503] });
  assert.equal(await probe.send(42001), 'sent');
  assert.deepEqual(probe.headers.map(option => option.TTL), [41, 40, 39]);
  assert(probe.headers.every(option => option.urgency === 'high'));
});
test('provider 404 or 410 retains subscription cleanup', async () => {
  for (const status of [404, 410]) {
    const probe = setup({ transient: [status] });
    assert.equal(await probe.send(42001), 'expired');
    assert.deepEqual(probe.removed, ['synthetic-id']);
    assert.equal(probe.headers.length, 1);
  }
});
test('web-push 3.6.7 produces protocol Urgency headers locally', {
  skip: !webPushModule,
}, async () => {
  assert.equal(require(providerPath + '/package.json').version, '3.6.7');
  const probe = setup({ realHeaders: true });
  await probe.send();
  await probe.send(42001);
  const header = (object, key) => Object.entries(object).find(([name]) => name.toLowerCase() === key)?.[1];
  assert.equal(header(probe.headers[0], 'urgency'), 'normal');
  assert.equal(header(probe.headers[1], 'urgency'), 'high');
  assert.equal(String(header(probe.headers[1], 'ttl')), '41');
});
