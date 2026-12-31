begin;
create table if not exists gyste_private.account_purge_log (
id bigint generated always as identity primary key,
run_id uuid not null,
uid_hash text not null,
stage text not null,
n_rows integer not null default 0,
at timestamptz not null default now());
alter table gyste_private.account_purge_log enable row level security;
revoke all on gyste_private.account_purge_log from public, anon, authenticated;
create or replace function gyste_private.purge_due_v1()
returns setof uuid language sql stable security definer set search_path = '' as $f$
select r.user_id from public.gyste_account_deletion_requests r
where r.mode = 'delete' and r.purge_after <= now() and r.status in ('pending','processing')
and not gyste_private.is_founder_v1(r.user_id)
order by r.purge_after limit 20;
$f$;
revoke all on function gyste_private.purge_due_v1() from public, anon, authenticated;
commit;
