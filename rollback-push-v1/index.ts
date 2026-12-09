import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import webpush from 'npm:web-push@3.6.7';
const site='https://gyste-app.vercel.app';
const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
const uuid=(s:unknown):s is string=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
function endpointOK(s:unknown):s is string{if(typeof s!=='string'||s.length>2048)return false;try{const u=new URL(s);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&((u.hostname==='fcm.googleapis.com'&&/^\/(fcm\/send|wp)\//.test(u.pathname))||(u.hostname==='updates.push.services.mozilla.com'&&u.pathname.startsWith('/wpush/'))||(u.hostname==='web.push.apple.com'&&u.pathname.length>1));}catch{return false;}}
function keyOK(s:unknown,n:number,point=false){if(typeof s!=='string'||!/^[A-Za-z0-9_-]+$/.test(s)||s.length!==Math.ceil(n*4/3))return false;try{const b=atob(s.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(s.length/4)*4,'='));return b.length===n&&(!point||b.charCodeAt(0)===4);}catch{return false;}}
async function keys(){let r=await db.rpc('gyste_push_keys_v2',{});if(r.error)throw Error('KEY_LOOKUP');if(!r.data){const k=webpush.generateVAPIDKeys();r=await db.rpc('gyste_push_keys_v2',{proposed_public:k.publicKey,proposed_private:k.privateKey});}if(r.error||!r.data?.publicKey||!r.data?.privateKey)throw Error('KEY_SETUP');return r.data;}
type Sub={id:number,user_id:string,device_id:string,endpoint:string,p256dh:string,auth:string,preview:boolean};
async function send(s:Sub,data:{title:string,body:string,kind:string,noticeId?:string},k:{publicKey:string,privateKey:string}){if(!endpointOK(s.endpoint)||!keyOK(s.p256dh,65,true)||!keyOK(s.auth,16))return false;try{await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth}},JSON.stringify({...data,uid:s.user_id,deviceId:s.device_id}),{TTL:3600,urgency:'high',timeout:8000,vapidDetails:{subject:site,publicKey:k.publicKey,privateKey:k.privateKey}});return true;}catch(e){const status=(e as {statusCode?:number}).statusCode;if(status===404||status===410)await db.from('gyste_push_subscriptions').delete().eq('id',s.id).eq('device_id',s.device_id);console.warn('push rejected',status||'network');return false;}}
const cut=(s:unknown,n:number)=>Array.from(String(s??'')).slice(0,n).join('');
Deno.serve(async(req)=>{
 const origin=req.headers.get('origin')||'';
 const headers={'content-type':'application/json; charset=utf-8','cache-control':'no-store','vary':'Origin','access-control-allow-origin':site,'access-control-allow-headers':'authorization, apikey, content-type, x-client-info','access-control-allow-methods':'GET,POST,OPTIONS'};
 const reply=(v:unknown,status=200)=>new Response(JSON.stringify(v),{status,headers});
 if(origin&&origin!==site)return reply({error:'ORIGIN'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
 try{
 if(req.method==='GET'){const k=await keys();return reply({publicKey:k.publicKey});}
 if(req.method!=='POST')return reply({error:'METHOD'},405);
 const raw=await req.text();if(raw.length>10000)return reply({error:'SIZE'},413);
 let x;try{x=JSON.parse(raw);}catch{return reply({error:'JSON'},400);}if(!x||typeof x!=='object')return reply({error:'INPUT'},400);
 if(x.action==='deliver'){
  if(!uuid(x.job))return reply({error:'JOB'},403);
  const c=await db.rpc('gyste_push_claim_v2',{job_token:x.job});if(c.error||!c.data)return reply({error:'JOB'},403);
  const n=await db.from('gyste_notifications').select('id,user_id,actor_id,kind,message,message_id').eq('id',c.data).maybeSingle();if(n.error||!n.data)return reply({sent:0});const notice=n.data;
  if(notice.actor_id){const a=await db.from('gyste_blocks').select('blocker_id').eq('blocker_id',notice.user_id).eq('blocked_id',notice.actor_id).limit(1);const b=await db.from('gyste_blocks').select('blocker_id').eq('blocker_id',notice.actor_id).eq('blocked_id',notice.user_id).limit(1);if(a.error||b.error||a.data?.length||b.data?.length)return reply({sent:0});}
  const subs=await db.from('gyste_push_subscriptions').select('id,user_id,device_id,endpoint,p256dh,auth,preview').eq('user_id',notice.user_id).not('device_id','is',null).order('updated_at',{ascending:false}).limit(5);
  if(subs.error)throw Error('SUBSCRIPTIONS');if(!subs.data?.length)return reply({sent:0});
  let name='Una persona',detail='';
  if(subs.data.some(s=>s.preview)&&notice.actor_id){
    const p=await db.from('gyste_profiles').select('display_name,username').eq('user_id',notice.actor_id).maybeSingle();name=cut(p.data?.display_name||p.data?.username||name,70);
    if(notice.kind==='message'&&notice.message_id){const m=await db.from('gyste_messages').select('content,media_type').eq('id',notice.message_id).eq('recipient_id',notice.user_id).eq('sender_id',notice.actor_id).maybeSingle();if(m.data){const t=String(m.data.media_type||'');detail=cut(m.data.content|| (t.startsWith('audio/')?'Mensaje de voz':t.startsWith('image/')?'Fotografía':t.startsWith('video/')?'Vídeo':'Mensaje nuevo'),180);}}
  }
  const k=await keys();const results=await Promise.all(subs.data.map(s=>send(s,{title:s.preview?cut(name+' '+notice.message,110):'GYSTE',body:s.preview?(detail||'Toca para ver el aviso'):'Tienes actividad nueva. Abre GYSTE para consultarla.',kind:notice.kind,noticeId:notice.id},k)));return reply({sent:results.filter(Boolean).length,failed:results.filter(v=>!v).length});
 }
 const bearer=req.headers.get('authorization')||'';if(!bearer.startsWith('Bearer '))return reply({error:'LOGIN'},401);
 const u=await db.auth.getUser(bearer.slice(7));if(u.error||!u.data.user)return reply({error:'LOGIN'},401);const uid=u.data.user.id;
 if(!uuid(x.deviceId))return reply({error:'DEVICE'},400);
 if(x.action==='unsubscribe'){const r=await db.from('gyste_push_subscriptions').delete().eq('user_id',uid).eq('device_id',x.deviceId);return r.error?reply({error:'DELETE'},500):reply({ok:true});}
 if(x.action==='subscribe'){
   if(!endpointOK(x.endpoint)||!keyOK(x.p256dh,65,true)||!keyOK(x.auth,16)||typeof x.preview!=='boolean')return reply({error:'SUBSCRIPTION'},400);
   const k=await keys();const row={user_id:uid,device_id:x.deviceId,endpoint:x.endpoint,p256dh:x.p256dh,auth:x.auth,preview:x.preview,updated_at:new Date().toISOString()};
   const r=await db.from('gyste_push_subscriptions').upsert(row,{onConflict:'endpoint'}).select('id,user_id,device_id,endpoint,p256dh,auth,preview').single();if(r.error)throw Error('SUBSCRIBE');
   const old=await db.from('gyste_push_subscriptions').select('id').eq('user_id',uid).order('updated_at',{ascending:false}).range(5,99);if(!old.error&&old.data?.length)await db.from('gyste_push_subscriptions').delete().in('id',old.data.map(v=>v.id)).eq('user_id',uid);
   const accepted=await send(r.data,{title:'GYSTE',body:'Notificaciones activadas. Este es tu aviso de prueba.',kind:'test'},k);
   if(!accepted){await db.from('gyste_push_subscriptions').delete().eq('id',r.data.id).eq('device_id',x.deviceId);return reply({error:'PUSH_REJECTED'},502);}
   return reply({ok:true,accepted:true});
 }
 return reply({error:'ACTION'},400);
 }catch(e){console.error('push request failed',e instanceof Error?e.message.slice(0,40):'UNKNOWN');return reply({error:'SERVER'},503);}
});