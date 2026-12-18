-- Private Reel comment attachments. No existing data or policies are removed.
begin;
alter table public.gyste_comments add column attachment_path text;
alter table public.gyste_comments add constraint gyste_comment_attachment_path check (
  attachment_path is null or (
    attachment_path like user_id::text || '/' || post_id::text || '/%'
    and attachment_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|gif)$'
  )
);
-- Preserve existing nonblank text rule; this reserved readable marker is only for attachments.
alter table public.gyste_comments add constraint gyste_comment_media_placeholder check (
  attachment_path is not null or content <> '[Adjunto de GYSTE]'
) not valid;
create unique index gyste_comment_unique_attachment on public.gyste_comments(attachment_path) where attachment_path is not null;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('gyste-reel-comment-media','gyste-reel-comment-media',false,4194304,array['image/jpeg','image/png','image/webp','image/gif']);

-- Bypass comment RLS solely to tell an uploader whether their object is attached.
-- Never use this helper to grant access to an already attached object.
create function gyste_private.gyste_owns_pending_reel_media(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
 select split_part(p_name, '/', 1) = auth.uid()::text
    and not exists(select 1 from public.gyste_comments where attachment_path=p_name);
$$;
revoke all on function gyste_private.gyste_owns_pending_reel_media(text) from public;
grant execute on function gyste_private.gyste_owns_pending_reel_media(text) to authenticated;

create policy gyste_reel_media_read on storage.objects for select to authenticated using (
 bucket_id='gyste-reel-comment-media' and ((storage.allow_only_operation('storage.object.get_authenticated') and
  (exists(select 1 from public.gyste_comments c where c.attachment_path=objects.name) or
   (owner_id=auth.uid()::text and gyste_private.gyste_owns_pending_reel_media(name))))
 or (storage.allow_only_operation('storage.object.delete_many') and
     owner_id=auth.uid()::text and gyste_private.gyste_owns_pending_reel_media(name)))
);
-- Restrictive: existing permissive policies cannot allow signing, listing,
-- transforms, or any other operation in this feature-specific bucket.
create policy gyste_reel_media_select_logged_in on storage.objects as restrictive for select to public
 using (bucket_id<>'gyste-reel-comment-media' or auth.uid() is not null);
create policy gyste_reel_media_read_guard on storage.objects as restrictive for select to authenticated using (
 bucket_id<>'gyste-reel-comment-media' or (auth.uid() is not null and ((storage.allow_only_operation('storage.object.get_authenticated') and
  (exists(select 1 from public.gyste_comments c where c.attachment_path=objects.name) or
   (owner_id=auth.uid()::text and gyste_private.gyste_owns_pending_reel_media(name))))
 or (storage.allow_only_operation('storage.object.delete_many') and
     owner_id=auth.uid()::text and gyste_private.gyste_owns_pending_reel_media(name))))
);
create policy gyste_reel_media_insert on storage.objects for insert to authenticated with check (
 bucket_id='gyste-reel-comment-media' and storage.allow_only_operation('storage.object.upload') and owner_id=auth.uid()::text and
 split_part(name,'/',1)=auth.uid()::text and
 name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|gif)$' and
 exists(select 1 from public.posts p where p.id::text=split_part(objects.name,'/',2) and
 (p.media_type like 'video/%' or p.media_url like 'gyste-gallery-v1:%'))
);
create policy gyste_reel_media_insert_logged_in on storage.objects as restrictive for insert to public
 with check (bucket_id<>'gyste-reel-comment-media' or auth.uid() is not null);
create policy gyste_reel_media_insert_guard on storage.objects as restrictive for insert to authenticated with check (
 bucket_id<>'gyste-reel-comment-media' or (storage.allow_only_operation('storage.object.upload') and owner_id=auth.uid()::text and
 split_part(name,'/',1)=auth.uid()::text and
 name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[.](jpg|png|webp|gif)$' and
 exists(select 1 from public.posts p where p.id::text=split_part(objects.name,'/',2) and
 (p.media_type like 'video/%' or p.media_url like 'gyste-gallery-v1:%'))
));
create policy gyste_reel_media_update_guard on storage.objects as restrictive for update to public
 using(bucket_id<>'gyste-reel-comment-media') with check(bucket_id<>'gyste-reel-comment-media');
create policy gyste_reel_media_delete on storage.objects for delete to authenticated
 using(bucket_id='gyste-reel-comment-media' and owner_id=auth.uid()::text and gyste_private.gyste_owns_pending_reel_media(name));
create policy gyste_reel_media_delete_logged_in on storage.objects as restrictive for delete to public
 using (bucket_id<>'gyste-reel-comment-media' or auth.uid() is not null);
create policy gyste_reel_media_delete_guard on storage.objects as restrictive for delete to authenticated
 using(bucket_id<>'gyste-reel-comment-media' or (owner_id=auth.uid()::text and gyste_private.gyste_owns_pending_reel_media(name)));

-- A comment can only attach an uploaded object of its own author. Prevent a
-- different user linking a known path, or a stale draft becoming a dead comment.
create function gyste_private.gyste_validate_reel_comment_attachment()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.attachment_path is not null and not exists(
   select 1 from storage.objects o where o.bucket_id='gyste-reel-comment-media'
   and o.name=new.attachment_path and o.owner_id=new.user_id::text
 ) then
   raise exception 'Reel comment attachment missing' using errcode='23514';
 end if;
 return new;
end;
$$;
revoke all on function gyste_private.gyste_validate_reel_comment_attachment() from public;
create trigger gyste_validate_reel_comment_attachment
before insert or update of attachment_path on public.gyste_comments for each row
execute function gyste_private.gyste_validate_reel_comment_attachment();
commit;
