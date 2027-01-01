-- GYSTE: inspect ONE consented call attempt, with three exact values.
-- Replace these NULLs only in the private operator session; never commit/share filled SQL.
-- Output has no IDs, job tokens, endpoint/headers, IPs, SDP, raw error text or times.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '4s';
WITH
params(call_id, expected_caller, expected_recipient) AS (VALUES
  (NULL::uuid, NULL::uuid, NULL::uuid)
),
ready AS (
  SELECT call_id, expected_caller, expected_recipient
  FROM params
  WHERE call_id IS NOT NULL AND expected_caller IS NOT NULL
    AND expected_recipient IS NOT NULL AND expected_caller <> expected_recipient
),
invite AS MATERIALIZED (
  SELECT i.notification_id, i.recipient_id, i.status, i.created_at, i.expires_at
  FROM ready p
  JOIN public.gyste_call_invites i ON i.call_id = p.call_id
    AND i.caller_id = p.expected_caller AND i.recipient_id = p.expected_recipient
),
jobs AS MATERIALIZED (
  SELECT j.token AS job FROM invite i
  JOIN gyste_private.push_jobs_v2 j ON j.notice_id = i.notification_id
  UNION
  SELECT d.job FROM invite i
  JOIN public.gyste_push_failed_deliveries d ON d.notification_id = i.notification_id
),
responses AS MATERIALIZED (
  SELECT r.status_code,
    CASE WHEN length(r.content) <= 65536 AND pg_input_is_valid(r.content, 'jsonb')
      THEN r.content::jsonb END AS payload
  FROM invite i
  JOIN net._http_response r ON r.created >= i.created_at - interval '3 seconds'
    AND r.created <= i.created_at + interval '5 minutes'
  WHERE EXISTS (SELECT 1 FROM jobs)
),
matched_http AS (
  SELECT count(*)::integer AS n,
    array_agg(DISTINCT r.status_code ORDER BY r.status_code)
      FILTER (WHERE r.status_code BETWEEN 100 AND 599) AS codes
  FROM responses r
  WHERE EXISTS (SELECT 1 FROM jobs j WHERE r.payload->>'job' = j.job::text)
),
dispatch AS (
  SELECT
    EXISTS (SELECT 1 FROM invite i JOIN gyste_private.push_jobs_v2 q
      ON q.notice_id = i.notification_id) AS unclaimed_job,
    EXISTS (SELECT 1 FROM invite i JOIN public.gyste_push_failed_deliveries d
      ON d.notification_id = i.notification_id) AS recorded_job
),
devices AS (
  SELECT count(DISTINCT s.device_id)::integer AS n
  FROM invite i JOIN public.gyste_push_subscriptions s ON s.user_id = i.recipient_id
  WHERE s.device_id IS NOT NULL
),
delivery AS (
  SELECT count(*)::integer AS n,
    count(*) FILTER (WHERE d.status = 'accepted')::integer AS accepted,
    count(*) FILTER (WHERE d.status = 'expired')::integer AS expired,
    count(*) FILTER (WHERE d.status = 'failed')::integer AS failed,
    count(*) FILTER (WHERE d.status = 'sending')::integer AS sending
  FROM invite i JOIN public.gyste_push_delivery_log d ON d.notification_id = i.notification_id
),
receipts AS (
  SELECT count(*) FILTER (WHERE r.received_at IS NOT NULL)::integer AS received,
    count(*) FILTER (WHERE r.opened_at IS NOT NULL)::integer AS opened,
    count(*) FILTER (WHERE r.received_at IS NOT NULL AND d.status = 'accepted')::integer
      AS received_same_device_as_provider_acceptance
  FROM invite i JOIN public.gyste_push_receipts r ON r.notice_id = i.notification_id
    AND r.user_id = i.recipient_id AND r.kind = 'call'
  LEFT JOIN public.gyste_push_delivery_log d ON d.notification_id = r.notice_id
    AND d.device_id = r.device_id
)
SELECT
  CASE WHEN NOT EXISTS (SELECT 1 FROM ready) THEN 'missing_or_invalid_test_parameters'
    WHEN i.notification_id IS NULL THEN 'no_matching_invite'
    ELSE 'invite_matched' END AS exact_match,
  i.status AS invite_status_at_query,
  CASE WHEN i.status = 'pending' THEN i.expires_at <= now() END AS pending_is_now_expired,
  CASE WHEN i.notification_id IS NOT NULL THEN devices.n END AS current_web_push_devices,
  CASE WHEN i.notification_id IS NULL THEN 'not_applicable'
    WHEN dispatch.recorded_job THEN 'edge_job_recorded'
    WHEN dispatch.unclaimed_job THEN 'unclaimed_job_present'
    ELSE 'no_retained_job' END AS dispatch_trace,
  CASE WHEN i.notification_id IS NULL THEN 'not_applicable'
    WHEN matched_http.n > 0 THEN 'response_matched_by_echoed_job'
    ELSE 'no_correlatable_http_response' END AS pg_net_trace,
  matched_http.codes AS exact_http_codes,
  CASE WHEN i.notification_id IS NOT NULL THEN delivery.n END AS retained_device_delivery_rows,
  CASE WHEN i.notification_id IS NOT NULL THEN delivery.accepted END AS provider_accepted_devices,
  CASE WHEN i.notification_id IS NOT NULL THEN delivery.expired END AS expired_delivery_devices,
  CASE WHEN i.notification_id IS NOT NULL THEN delivery.failed END AS failed_delivery_devices,
  CASE WHEN i.notification_id IS NOT NULL THEN delivery.sending END AS sending_devices,
  CASE WHEN i.notification_id IS NOT NULL THEN receipts.received END AS received_receipt_devices,
  CASE WHEN i.notification_id IS NOT NULL THEN receipts.opened END AS opened_receipt_devices,
  CASE WHEN i.notification_id IS NOT NULL THEN receipts.received_same_device_as_provider_acceptance END
    AS received_and_accepted_same_devices
FROM dispatch CROSS JOIN matched_http CROSS JOIN devices CROSS JOIN delivery CROSS JOIN receipts
LEFT JOIN invite i ON true;
ROLLBACK;
