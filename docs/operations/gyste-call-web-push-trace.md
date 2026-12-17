# Diagnose one consented GYSTE web call without exposing IDs

`gyste-call-web-push-trace.sql` is a read-only operator query, not a migration or user-facing endpoint. Run only in a private, already authorized operator session. Obtain the exact call UUID and both participant UUIDs through a private, authorized test channel; do not ask for endpoint, keys, push token, SDP, IP, or other activity. Keep the three filled placeholders private; share only the one-row summary. A timestamp or the newest global row is not a substitute for an exact match. Use a single test attempt, not multiple calls at once.

The full file starts a read-only transaction and rolls back. Run with an authorized PostgreSQL client that displays intermediate results; if an operator console only returns the last statement, select and execute the single `WITH … SELECT` portion on its own (that statement only reads). Values are `call_id`, expected caller UUID, expected recipient UUID, in that order. Never save/archive filled values in GitHub or issue comments.

| Result | What it shows | What it cannot prove |
|---|---|---|
| `no_matching_invite` | No retained invitation for that exact ID and direction | The specific failure code or that the RPC was sent; a wrong ID/pair or aged-out row looks the same |
| `current_web_push_devices = 0` | No current qualifying subscription for this recipient | Whether one existed at dispatch time |
| `unclaimed_job_present` | A job for this invitation is still in the queue table | That the network POST completed |
| `edge_job_recorded` | The delivery code recorded a claim for this notification | That any provider accepted it |
| `response_matched_by_echoed_job` | A response echoed the exact job; the summary gives only HTTP codes | A 2xx is not equivalent to provider acceptance |
| `no_correlatable_http_response` | Within the 5-minute response window, no retained response echoed a retained exact job token | It cannot distinguish an early error, timeout, non-JSON, missing/aged-out job, or no POST |
| `provider_accepted_devices` | Number of retained per-device records that say the provider accepted | Receipt, notification shown, sound, or audio |
| `received_receipt_devices` / `opened_receipt_devices` | Explicit confirmation records for this invite, if received by the server | Receipt logging/verification can fail or arrive late; receipt is not evidence that the speaker rang |
| `received_and_accepted_same_devices` | Receipt and provider acceptance matched on the same recorded device | Which physical Android this was if the recipient has several subscriptions |
| `invite_status_at_query = accepted` | Invitation row currently says accepted | Bidirectional audio/video or historical events overwritten before newer RPC behavior |

At production inspection, `gyste_private.queue_push_v2()` discarded the bigint returned by `net.http_post`. The Edge Function often echoes top-level `job` from the exact queue or claimed job record, which allows a partial correlation. No response payload is returned or printed. Do not query or share the latest global `net._http_response` rows, contents, raw errors or request URLs.

For complete future correlation (including timeouts), separately review a privacy-retained audit field mapping notification to `pg_net` request ID; no need to change the supplied operator query or enable a paid service now. A real speaker/audio check still requires the consenting phones; the SQL does not trigger a call or notification.

Reproducible fixture: run `node tests/sql/gyste-call-web-push-trace.mjs` with `embedded-postgres@17.12.0-beta.19` available locally. It starts and stops its own loopback-only disposable cluster and does not connect to Supabase.
