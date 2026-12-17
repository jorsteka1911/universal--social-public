# Preserve renewed GYSTE Web Push registrations

An old provider request can return 404/410 after the same row has been renewed. Edge v3 deleted by row ID, or by user/device after its explicit test, so it could delete the replacement. The existing registration RPC sets `updated_at` on write. The candidate snapshots the exact row version and makes deletion conditional on ID + timestamp. The explicit test matches the snapshot's endpoint and keys in application memory; the values are never used as PostgREST URL filters. Missing or invalid version metadata prevents deletion. The supplemental public key update uses the same guard.

No SQL, Firebase, Android, WebRTC, notification urgency or TTL changes. Existing provider outcomes and caller-facing responses are retained. The change prevents loss of a renewed registration; it does not prove a specific missed call was caused by this bug or prove delivery to an Android device.

Original Edge v3 SHA-256: `7b5ca437845e5e2d8015379355e4126d31708ca4888fe5f488a8979b94d4da26`  
Candidate SHA-256: `0e9dbec47a3bfae11cc9a26c2f7ba0fe9f324c8851acf4f4a2b79fcd35ba270c`

Use the original bundle from a private backup; do not check it in. After confirming the exact active version and configuration, reproduce with Node 24:
```sh
GYSTE_PUSH_INDEX=BACKUP/index.ts node --test ops/gyste-push-preserve-renewals.verify.mjs
node ops/gyste-push-preserve-renewals.mjs BACKUP/index.ts NEW/index.ts
```
The tests exercise the original and modified send helpers with in-memory synthetic data and a deferred provider response. They do not connect to Supabase or a provider. The script refuses drift and does not overwrite existing files. Keep the original `validators.ts`, `deno.json`, JWT setting, entrypoint and import-map settings unchanged. Before an authorized rollout, independently validate the exact candidate; after deployment, download and compare hashes. To roll back, restore the original complete bundle and configuration, then verify checksums. No production deployment by this patch.
