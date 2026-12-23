begin;
create or replace function gyste_private.purge_account_v1(p_uid uuid, p_run uuid)
returns jsonb language plpgsql volatile security definer set search_path = '' as $f$
declare
v_req public.gyste_account_deletion_requests%rowtype;
v_hash text; v_n int; v_total int := 0; v_out jsonb := '{}'::jsonb; t text; c text; x text;
v_list text[] := array['public.gyste_post_tags:owner_id','public.gyste_products:owner_id','public.gyste_businesses:owner_id',
'public.gyste_story_poll_votes:user_id','public.gyste_story_polls:created_by','public.gyste_stories:user_id',
'public.reactions:user_id','public.photo_reactions:user_id','public.gyste_reel_comment_hearts:user_id',
'public.gyste_comments:user_id','public.gyste_editorial_comments:user_id','public.gyste_editorial_reactions:user_id',
'public.gyste_editorial_bookmarks:user_id','public.gyste_saved_posts:user_id','public.gyste_hidden_posts:hidden_by',
'public.gyste_post_audience:owner_id','public.posts:user_id','public.gyste_messages:sender_id',
'public.gyste_call_invites:caller_id','public.gyste_call_invites:recipient_id','public.gyste_follows:follower_id',
'public.gyste_follows:followed_id','public.gyste_blocks:blocker_id','public.gyste_blocks:blocked_id',
'public.gyste_notifications:user_id','public.gyste_push_subscriptions:user_id','public.gyste_push_receipts:user_id',
'public.gyste_push_subscribe_rate_limits:user_id','public.gyste_push_rate_limits:sender_id',
'public.gyste_push_failed_deliveries:sender_id','public.gyste_push_failed_deliveries:recipient_id',
'public.gyste_notice_prefs:user_id','public.gyste_privacy_settings:user_id','public.gyste_presence:user_id',
'public.gyste_reports:reporter_id','public.gyste_feedback:user_id','public.gyste_moderators:user_id',
'public.gyste_family_members:user_id','gyste_private.birth_dates:user_id',
'gyste_private.gyste_comments_backup_before_media_20261218:user_id',
'gyste_private.gyste_comments_backup_before_replies_20261218:user_id','public.perfiles:id','public.gyste_profiles:user_id'];
begin
if p_uid is null or p_run is null then raise exception 'fase2: faltan datos' using errcode = '22023'; end if;
perform pg_advisory_xact_lock(hashtextextended('gyste_purge:' || p_uid::text, 0));
if gyste_private.is_founder_v1(p_uid) then raise exception 'fase2: la cuenta del fundador está protegida' using errcode = '42501'; end if;
select * into v_req from public.gyste_account_deletion_requests where user_id = p_uid for update;
if not found or v_req.mode <> 'delete' or v_req.purge_after is null or v_req.purge_after > now()
or v_req.status not in ('pending','processing') then
raise exception 'fase2: esta cuenta no tiene una eliminación vencida' using errcode = '55000'; end if;
update public.gyste_account_deletion_requests set status = 'processing', updated_at = now() where user_id = p_uid;
v_hash := encode(extensions.digest('gyste-purge-v1:' || p_uid::text, 'sha256'), 'hex');
if to_regprocedure('gyste_private.family_handover_v1(uuid)') is not null then
execute 'select gyste_private.family_handover_v1($1)' using p_uid; end if;
update public.gyste_post_audience a set member_ids = array_remove(a.member_ids, p_uid)
where p_uid = any(a.member_ids) and a.owner_id <> p_uid;
get diagnostics v_n = row_count;
insert into gyste_private.account_purge_log(run_id, uid_hash, stage, n_rows) values (p_run, v_hash, 'audiencias_ajenas', v_n);
foreach x in array v_list loop
t := split_part(x, ':', 1); c := split_part(x, ':', 2);
continue when to_regclass(t) is null;
execute format('delete from %s where %I = $1', t, c) using p_uid;
get diagnostics v_n = row_count;
v_total := v_total + v_n;
if v_n > 0 then
v_out := v_out || jsonb_build_object(t || '.' || c, v_n);
insert into gyste_private.account_purge_log(run_id, uid_hash, stage, n_rows) values (p_run, v_hash, t || '.' || c, v_n);
end if;
end loop;
insert into gyste_private.account_purge_log(run_id, uid_hash, stage, n_rows) values (p_run, v_hash, 'datos_borrados', v_total);
return jsonb_build_object('ok', true, 'rows', v_total, 'detail', v_out, 'storage_prefix', p_uid::text || '/');
end $f$;
revoke all on function gyste_private.purge_account_v1(uuid, uuid) from public, anon, authenticated;
commit;
