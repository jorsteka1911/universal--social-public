import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const before = '7b5ca437845e5e2d8015379355e4126d31708ca4888fe5f488a8979b94d4da26';
const after = '0e9dbec47a3bfae11cc9a26c2f7ba0fe9f324c8851acf4f4a2b79fcd35ba270c';
const edits = [
  [
    ".select(\"id, device_id, endpoint, p256dh, auth, preview\")",
    ".select(\"id, device_id, endpoint, p256dh, auth, preview, updated_at\")"
  ],
  [
    "async function sendToSubscription(",
    "type PushRegistrationSnapshot = { id: string; updatedAt: string };\n\nfunction pushRegistrationSnapshot(row: Record<string, unknown> | null): PushRegistrationSnapshot | null {\n  const id = row?.id;\n  const updatedAt = row?.updated_at;\n  const rowId = typeof id === \"number\" && Number.isSafeInteger(id) && id > 0\n    ? String(id)\n    : typeof id === \"string\" && /^[1-9][0-9]*$/.test(id) ? id : null;\n  return rowId !== null && typeof updatedAt === \"string\" &&\n      Number.isFinite(Date.parse(updatedAt))\n    ? { id: rowId, updatedAt }\n    : null;\n}\n\nasync function readMatchingPushRegistration(\n  client: ServiceClient,\n  userId: string,\n  deviceId: string,\n  endpoint: string,\n  p256dh: string,\n  auth: string,\n): Promise<PushRegistrationSnapshot | null> {\n  try {\n    const { data, error } = await client.from(\"gyste_push_subscriptions\")\n      .select(\"id, updated_at, endpoint, p256dh, auth\")\n      .eq(\"user_id\", userId).eq(\"device_id\", deviceId).maybeSingle();\n    if (error || !data || data.endpoint !== endpoint || data.p256dh !== p256dh || data.auth !== auth) return null;\n    return pushRegistrationSnapshot(data);\n  } catch {\n    return null;\n  }\n}\n\nasync function sendToSubscription("
  ],
  [
    "  sub: { id: unknown; endpoint: string; p256dh: string; auth: string },",
    "  sub: { registration: PushRegistrationSnapshot | null; endpoint: string; p256dh: string; auth: string },"
  ],
  [
    "        if (sub.id !== null && sub.id !== undefined) {\n          await client.from(\"gyste_push_subscriptions\").delete().eq(\"id\", sub.id);\n        }",
    "        // A provider reply refers to the version we sent, not a renewal of the same row.\n        if (sub.registration) {\n          await client.from(\"gyste_push_subscriptions\").delete()\n            .eq(\"id\", sub.registration.id).eq(\"updated_at\", sub.registration.updatedAt);\n        }"
  ],
  [
    "      { id: sub.id, endpoint, p256dh, auth },",
    "      { registration: pushRegistrationSnapshot(sub), endpoint, p256dh, auth },"
  ],
  [
    "    let deviceKeyStored = false;\n    if (isValidDevicePublicKey(payload.devicePublicKey)) {",
    "    const registration = await readMatchingPushRegistration(\n      serviceClient, callerId, deviceId, endpoint, p256dh, auth,\n    );\n    let deviceKeyStored = false;\n    if (registration && isValidDevicePublicKey(payload.devicePublicKey)) {"
  ],
  [
    "      const { error: keyError } = await serviceClient\n        .from(\"gyste_push_subscriptions\")\n        .update({ device_public_key: payload.devicePublicKey })\n        .eq(\"user_id\", callerId)\n        .eq(\"device_id\", deviceId);",
    "      const { data: updatedKeyRows, error: keyError } = await serviceClient\n        .from(\"gyste_push_subscriptions\")\n        .update({ device_public_key: payload.devicePublicKey })\n        .eq(\"id\", registration.id)\n        .eq(\"updated_at\", registration.updatedAt)\n        .select(\"id\");"
  ],
  [
    "        deviceKeyStored = true;",
    "        deviceKeyStored = Array.isArray(updatedKeyRows) && updatedKeyRows.length === 1;"
  ],
  [
    "      { id: null, endpoint, p256dh, auth },",
    "      { registration, endpoint, p256dh, auth },"
  ],
  [
    "      await serviceClient\n        .from(\"gyste_push_subscriptions\")\n        .delete()\n        .eq(\"user_id\", callerId)\n        .eq(\"device_id\", deviceId);\n      return jsonResponse(req, 200, {\n        ok: false,\n        accepted: false,\n        code: \"subscription_expired\",",
    "      return jsonResponse(req, 200, {\n        ok: false,\n        accepted: false,\n        code: \"subscription_expired\","
  ]
];
const hash = source => createHash('sha256').update(source).digest('hex');
export function applyPreserveRenewals(source) {
  if (hash(source) !== before) throw new Error('Unexpected base SHA-256');
  for (const [from, to] of edits) {
    if (source.split(from).length !== 2) throw new Error('Unexpected patch context');
    source = source.replace(from, to);
  }
  if (hash(source) !== after) throw new Error('Unexpected candidate SHA-256');
  return source;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , input, output] = process.argv;
  if (!input || !output || process.argv.length !== 4) throw new Error('Pass BACKUP/index.ts NEW/index.ts');
  writeFileSync(output, applyPreserveRenewals(readFileSync(input,'utf8')), { flag:'wx', mode:0o600 });
  console.log(after);
}
