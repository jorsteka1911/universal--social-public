-- DRAFT FOR REVIEW AND ISOLATED TESTS ONLY. NOT DEPLOYED.
-- Preserve ordinary registration; only admin-authenticated app metadata plus
-- an exact staged record can classify a new identity as an explicitly labelled virtual character.
-- Never use raw_user_meta_data, email suffix alone, or a duplicate error as proof.
BEGIN;
CREATE OR REPLACE FUNCTION public.gyste_create_profile()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $function$
DECLARE
  seed_payload jsonb;
BEGIN
  IF new.raw_app_meta_data->>'gyste_seed' = 'true' THEN
    SELECT s.payload INTO seed_payload
      FROM gyste_private.seed_import_stage AS s
      WHERE s.kind = 'profile'
        AND s.seed_id::text = new.raw_app_meta_data->>'gyste_seed_id'
        AND s.payload->>'is_demo' = 'true';
    IF seed_payload IS NULL OR seed_payload->>'username' IS NULL
       OR seed_payload->>'display_name' IS NULL
       OR seed_payload->>'tipo' IS NULL
       OR seed_payload->>'tipo' NOT IN ('oficial','personal')
       OR lower(coalesce(new.email,'')) <> lower(seed_payload->>'username') || '@demo.gyste.local'
    THEN
      RAISE EXCEPTION 'Invalid virtual profile attribution';
    END IF;
    INSERT INTO public.gyste_profiles(user_id, username, display_name, bio, is_demo)
    VALUES (
      new.id,
      seed_payload->>'username',
      CASE WHEN seed_payload->>'tipo' = 'personal'
        THEN regexp_replace(seed_payload->>'display_name',' · Virtual$','') || ' · Virtual'
        ELSE seed_payload->>'display_name' END,
      CASE WHEN seed_payload->>'tipo' = 'personal'
        THEN 'Personaje virtual de GYSTE. ' || regexp_replace(coalesce(seed_payload->>'biografia',''), '^Personaje virtual de GYSTE\. ', '')
        ELSE 'Cuenta temática de GYSTE. ' || regexp_replace(coalesce(seed_payload->>'biografia',''), '^Cuenta temática de GYSTE\. ', '') END,
      true
    );
  ELSE
    -- Exact original behavior for normal sign-ups.
    INSERT INTO public.gyste_profiles(user_id,username,display_name)
    VALUES(new.id,'gyste_'||substr(replace(new.id::text,'-',''),1,24),'Miembro de Gyste '||substr(new.id::text,1,6))
    ON CONFLICT (user_id) DO NOTHING;
  END IF;
  RETURN new;
END;
$function$;
COMMIT;
-- Before considering deployment: verify function owner/ACL, admin-only app metadata,
-- stage access, ordinary registration, hostile user_metadata, collisions and rollback
-- on a separate test environment. The importer must also be revised and validated.
-- Do not invoke bulk account creation from this draft.