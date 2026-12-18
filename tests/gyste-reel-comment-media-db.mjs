import assert from "node:assert/strict";
import {PGlite} from "@electric-sql/pglite";
import {readFileSync} from "node:fs";
const sql=readFileSync(new URL("../ops/gyste-reel-comment-media/20261218100000_gyste_reel_comment_media.sql",import.meta.url),"utf8");
const db=new PGlite();
const a="11111111-1111-4111-8111-111111111111",b="22222222-2222-4222-8222-222222222222",u="33333333-3333-4333-8333-333333333333",p="44444444-4444-4444-8444-444444444444",c="55555555-5555-4555-8555-555555555555";
const obj=a+"/"+p+"/"+c+".gif";
await db.exec(`
create role authenticated; create role anon;
create schema auth; create schema gyste_private; create schema storage;
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid;
$$;
create function storage.allow_only_operation(expected_operation text) returns boolean language sql stable as $$
 select current_setting('fixture.storage.operation',true)=expected_operation;
$$;
grant usage on schema auth,storage,gyste_private to authenticated,anon;
create table public.posts(id uuid primary key,media_type text,media_url text, readers uuid[]);
create table public.gyste_comments(id uuid primary key,post_id uuid references public.posts(id),user_id uuid,content text not null,
 constraint gyste_comments_content_check check (char_length(trim(content)) between 1 and 2000));
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(bucket_id text references storage.buckets(id),name text,owner_id text,unique(bucket_id,name));
grant select on posts to authenticated,anon;
grant select,insert,delete on gyste_comments to authenticated;
revoke execute on function storage.allow_only_operation(text) from public;
grant execute on function storage.allow_only_operation(text) to authenticated;
grant select,insert,update,delete on storage.objects to authenticated,anon;
alter table posts enable row level security; alter table gyste_comments enable row level security;
alter table storage.objects enable row level security;
create policy post_read on posts for select to authenticated using(auth.uid()=any(readers));
create policy comment_read on gyste_comments for select to authenticated using(exists(select 1 from posts where id=post_id));
create policy comment_write on gyste_comments for insert to authenticated with check(user_id=auth.uid() and exists(select 1 from posts where id=post_id));
create policy comment_delete on gyste_comments for delete to authenticated using(user_id=auth.uid());
-- Deliberately broad outer policies prove restrictive policies fail closed.
create policy unsafe_outer on storage.objects for all to public using(true) with check(true);
insert into posts values ('${p}','video/mp4','demo',array['${a}','${b}']::uuid[]);
`);
await db.exec(sql);
await db.exec("insert into storage.buckets(id,name,public) values ('legacy','legacy',true);insert into storage.objects(bucket_id,name,owner_id) values ('legacy','sample.jpg',null);");
const run=async(role,uid,fn,op='get_authenticated')=>{
 try {await db.exec(`set role ${role};select set_config('request.jwt.claim.sub','${uid}',false);select set_config('fixture.storage.operation','storage.object.${op}',false)`);return await fn();}
 finally{await db.exec('reset role');}
};
const read=()=>db.query("select name from storage.objects where name=$1",[obj]);
const upload=(id)=>db.query("insert into storage.objects values ('gyste-reel-comment-media',$1,$2)",[obj,id]);
assert.equal((await run("anon","",()=>db.query("select name from storage.objects where bucket_id='legacy'"))).rows.length,1);
await assert.rejects(run("authenticated",b,()=>upload(b),'upload'));
await assert.rejects(run("anon","",()=>upload(a),'upload'));
await assert.rejects(run("authenticated",a,()=>upload(a),'sign_upload_url'));
await run("authenticated",a,()=>upload(a),'upload');
assert.equal((await run("authenticated",a,read)).rows.length,1);
assert.equal((await run("authenticated",b,read)).rows.length,0);
await assert.rejects(run("authenticated",b,()=>db.query("insert into gyste_comments values($1,$2,$3,'[Adjunto de GYSTE]',$4)",[c,p,b,obj])));
await assert.rejects(run("authenticated",a,()=>db.query("insert into gyste_comments values($1,$2,$3,'',null)",[c,p,a])));
await assert.rejects(run("authenticated",a,()=>db.query("insert into gyste_comments values($1,$2,$3,'[Adjunto de GYSTE]',null)",[c,p,a])));
await run("authenticated",a,()=>db.query("insert into gyste_comments values($1,$2,$3,'[Adjunto de GYSTE]',$4)",[c,p,a,obj]));
assert.equal((await run("authenticated",b,read)).rows.length,1);
for(const operation of ['sign','sign_many','list']){
 assert.equal((await run("authenticated",b,read,operation)).rows.length,0);
}
assert.equal((await run("authenticated",u,read)).rows.length,0);
assert.equal((await run("anon","",read)).rows.length,0);
assert.equal((await run("authenticated",a,()=>db.query("delete from storage.objects where name=$1 returning name",[obj]),'delete_many')).rows.length,0);
await db.exec(`update posts set readers=array['${a}']::uuid[]`);
assert.equal((await run("authenticated",b,read)).rows.length,0);
await db.exec(`update posts set readers=array['${b}']::uuid[]`);
assert.equal((await run("authenticated",a,read)).rows.length,0);
await db.query("delete from gyste_comments where id=$1",[c]);
assert.equal((await run("authenticated",b,read)).rows.length,0);
assert.equal((await run("authenticated",a,()=>db.query("delete from storage.objects where name=$1 returning name",[obj]),'delete_many')).rows.length,1);
console.log("20 disposable PostgreSQL role and visibility assertions passed; fake records, no Storage API");
await db.close();
