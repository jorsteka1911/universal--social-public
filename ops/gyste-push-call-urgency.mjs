import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const before = '3317bbc755f464333163801f1000d2718c211fe3e5b3f98c61bb12e9956de6cd';
export const after = '7b5ca437845e5e2d8015379355e4126d31708ca4888fe5f488a8979b94d4da26';
const edits = [
  [
    "  // v2.5: TTL del push en segundos. Por defecto, 24 h (el de siempre).\n  // Las invitaciones de llamada pasan el tiempo que queda hasta la\n  // caducidad de la invitación: un aviso de llamada entregado horas\n  // después no debe sonar como si la llamada siguiera viva.\n  ttlSeconds = 86400,",
    "  // Solo las invitaciones validadas traen una caducidad absoluta.\n  callExpiresAtMs?: number,"
  ],
  [
    "      await webpush.sendNotification(subscription, JSON.stringify(payload), {\n        TTL: Math.max(0, Math.floor(ttlSeconds)),\n      });",
    "      const isCall = callExpiresAtMs !== undefined;\n      const remainingMs = isCall ? callExpiresAtMs - Date.now() : 86400000;\n      // Mantener la caducidad también durante los reintentos del proveedor.\n      if (remainingMs <= 0) return \"failed\";\n      await webpush.sendNotification(subscription, JSON.stringify(payload), {\n        TTL: Math.floor(remainingMs / 1000),\n        ...(isCall ? { urgency: \"high\" as const } : {}),\n      });"
  ],
  [
    "    let ttlSeconds = 86400;\n",
    ""
  ],
  [
    "      ttlSeconds = Math.max(0, (callInvite.expiresAtMs - Date.now()) / 1000);\n",
    ""
  ],
  [
    "      payloadToSend,\n      ttlSeconds,\n",
    "      payloadToSend,\n      callFields?.expiresAt,\n"
  ]
];
const hash = source => createHash('sha256').update(source).digest('hex');

export function applyCallPushUrgency(source) {
  if (hash(source) !== before) throw new Error('Unexpected base SHA-256: refusing to change another Edge revision');
  for (const [oldText, nextText] of edits) {
    if (source.split(oldText).length !== 2) throw new Error('Expected exactly one occurrence of patch context');
    source = source.replace(oldText, nextText);
  }
  if (hash(source) !== after) throw new Error('Unexpected candidate SHA-256');
  return source;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , input, output] = process.argv;
  if (!input || !output || process.argv.length !== 4) {
    throw new Error('Usage: node ops/gyste-push-call-urgency.mjs BACKUP/index.ts NEW/index.ts');
  }
  // Never overwrite the backup or any existing output.
  writeFileSync(output, applyCallPushUrgency(readFileSync(input, 'utf8')), { flag: 'wx', mode: 0o600 });
  console.log('Expected candidate SHA-256: ' + after);
}
