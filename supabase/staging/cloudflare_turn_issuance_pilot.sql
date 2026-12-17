-- Cloudflare issuance limits only. Not a byte/GB or billing cap.
-- Do not apply to production until a separate reviewed activation.
BEGIN;
CREATE SCHEMA IF NOT EXISTS gyste_private;

CREATE TABLE gyste_private.turn_cf_issuance_v1 (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id uuid NOT NULL,
  call_id uuid NOT NULL,
  issued_at timestamptz NOT NULL,
  lease_expires_at timestamptz NOT NULL
);
ALTER TABLE gyste_private.turn_cf_issuance_v1 ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE gyste_private.turn_cf_issuance_v1 FROM PUBLIC, anon, authenticated, service_role;
CREATE INDEX turn_cf_issuance_recent ON gyste_private.turn_cf_issuance_v1 (issued_at);
CREATE INDEX turn_cf_issuance_by_user ON gyste_private.turn_cf_issuance_v1 (account_id, issued_at);
CREATE INDEX turn_cf_issuance_by_call ON gyste_private.turn_cf_issuance_v1 (call_id, account_id, issued_at);
CREATE INDEX turn_cf_issuance_active ON gyste_private.turn_cf_issuance_v1 (lease_expires_at);

CREATE FUNCTION public.gyste_turn_cf_reserve_v1(p_account_id uuid, p_call_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $body$
DECLARE
  ts timestamptz;
BEGIN
  IF p_account_id IS NULL OR p_call_id IS NULL THEN RETURN false; END IF;
  -- Single lock across Edge processes and users. Fresh READ COMMITTED query
  -- snapshot after waiting means concurrent issuers count committed leases.
  -- Fail closed at stricter isolation to avoid reusing a stale snapshot.
  IF current_setting('transaction_isolation') <> 'read committed' THEN RETURN false; END IF;
  IF NOT pg_try_advisory_xact_lock(1689856021, 770348122) THEN RETURN false; END IF;
  ts := clock_timestamp();
  IF NOT EXISTS (
    SELECT 1 FROM public.gyste_call_invites AS c
      WHERE c.call_id = p_call_id AND p_account_id IN (c.caller_id, c.recipient_id)
        AND c.created_at <= ts
        AND ((c.status = 'pending' AND c.expires_at > ts)
          OR (c.status = 'accepted' AND c.created_at > ts - interval '30 minutes'))
  ) THEN RETURN false; END IF;
  IF (SELECT count(*) FROM gyste_private.turn_cf_issuance_v1 WHERE issued_at > ts - interval '24 hours') >= 12
     OR (SELECT count(*) FROM gyste_private.turn_cf_issuance_v1 WHERE lease_expires_at > ts) >= 4
     OR (SELECT count(*) FROM gyste_private.turn_cf_issuance_v1 WHERE account_id = p_account_id AND issued_at > ts - interval '1 minute') >= 2
     OR EXISTS (SELECT 1 FROM gyste_private.turn_cf_issuance_v1 WHERE call_id = p_call_id AND account_id = p_account_id AND issued_at > ts - interval '90 seconds')
  THEN RETURN false; END IF;
  -- Reserve before calling Cloudflare. No refund on failure/timeout since
  -- the provider might already have minted a credential despite the result.
  INSERT INTO gyste_private.turn_cf_issuance_v1(account_id, call_id, issued_at, lease_expires_at)
  VALUES (p_account_id, p_call_id, ts, ts + interval '6 minutes');
  RETURN true;
END;
$body$;
REVOKE ALL ON FUNCTION public.gyste_turn_cf_reserve_v1(uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.gyste_turn_cf_reserve_v1(uuid, uuid) TO service_role;
COMMIT;
