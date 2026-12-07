create function gyste_private.call_topic_allowed(topic text) returns boolean language sql stable security invoker set search_path = '' as $$
 select case when auth.uid() is not null and topic ~ '^gyste-call:v1:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 then case when split_part(topic,':',3)<split_part(topic,':',4)
 then case when auth.uid()::text=split_part(topic,':',3) then gyste_private.can_message(split_part(topic,':',4)::uuid)
 when auth.uid()::text=split_part(topic,':',4) then gyste_private.can_message(split_part(topic,':',3)::uuid)
 else false end else false end else false end;
$$;
revoke all on function gyste_private.call_topic_allowed(text) from public, anon;
grant execute on function gyste_private.call_topic_allowed(text) to authenticated;
create policy gyste_call_v1_receive on realtime.messages for select to authenticated using (extension='broadcast' and gyste_private.call_topic_allowed((select realtime.topic())));
create policy gyste_call_v1_send on realtime.messages for insert to authenticated with check (extension='broadcast' and gyste_private.call_topic_allowed((select realtime.topic())));