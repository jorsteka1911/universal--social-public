// GYSTE: opt-in moderator pilot, text only. No paid fallback or automatic publication.
const allowedOrigins = new Set(["https://gyste2025.vercel.app","https://gyste-app.vercel.app","https://universal--social-public.vercel.app"]);
const allowedOrigin = origin => allowedOrigins.has(origin) || /^https:\/\/gyste-[a-z0-9]+-gyste\.vercel\.app$/.test(origin);
const styles = new Set(["curiosity","inspire","teach","humor","community"]);
const durations = new Set(["15","30","60"]);
const last = new Map();
function validatedPlan(raw) {
  if(typeof raw !== "string" || raw.length > 12000) return null;
  let p; try { p = JSON.parse(raw.trim().replace(/^\x60\x60\x60(?:json)?\s*/i,"").replace(/\s*\x60\x60\x60$/,"")); } catch { return null; }
  if(!p || !Array.isArray(p.scenes) || p.scenes.length < 3 || p.scenes.length > 10 || p.scenes.some(x=>typeof x!=="string" || !x.trim() || x.trim().length>110 || /[\r\n]/.test(x)) || typeof p.caption!=="string" || !p.caption.trim() || p.caption.length>1000) return null;
  return {scenes:p.scenes.map(x=>x.trim()),caption:p.caption.trim()};
}
Deno.serve(async req => {
  const origin=req.headers.get("origin")||"";
  const headers={"Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin",...(allowedOrigin(origin)?{"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"}:{})};
  const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers});
  if(origin&&!allowedOrigin(origin)) return reply({status:"origin_not_allowed"},403);
  if(req.method==="OPTIONS") return new Response(null,{status:204,headers});
  if(req.method!=="POST") return reply({status:"method_not_allowed"},405);
  const auth=req.headers.get("authorization")||"";
  if(!/^Bearer [A-Za-z0-9_.-]+$/.test(auth)) return reply({status:"authentication_required"},401);
  const base=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY");
  if(!base||!anon) return reply({status:"server_configuration"},503);
  try {
    const h={Authorization:auth,apikey:anon};
    const u=await fetch(base+"/auth/v1/user",{headers:h,signal:AbortSignal.timeout(8000)});
    if(!u.ok) return reply({status:"authentication_required"},401);
    const user=await u.json();
    if(typeof user.id!=="string"||!(/^[a-f0-9-]{36}$/i.test(user.id))) return reply({status:"authentication_required"},401);
    const r=await fetch(base+"/rest/v1/gyste_moderators?select=user_id&user_id=eq."+encodeURIComponent(user.id)+"&limit=1",{headers:h,signal:AbortSignal.timeout(8000)});
    if(!r.ok) return reply({status:"permission_check_failed"},503);
    const rows=await r.json();
    if(!Array.isArray(rows)||!rows.some(x=>x.user_id===user.id)) return reply({status:"moderator_required"},403);
    const raw=await req.text();
    if(raw.length>2048) return reply({status:"invalid_input"},400);
    let b; try{b=JSON.parse(raw);}catch{return reply({status:"invalid_input"},400);}
    const key=Deno.env.get("GYSTE_OPENROUTER_API_KEY")||Deno.env.get("OPENROUTER_API_KEY");
    if(b?.action==="status") return reply({status:key?"configured":"key_missing",generationVerified:false,mode:"free_text_pilot"});
    if(b?.action!=="generate"||b.consent!==true||typeof b.topic!=="string"||!styles.has(b.style)||!durations.has(b.duration)) return reply({status:"invalid_input"},400);
    const topic=b.topic.trim();
    if(!topic||topic.length>160||/[\u0000-\u001f\u007f]/.test(topic)) return reply({status:"invalid_input"},400);
    if(!key) return reply({status:"key_missing"});
    const now=Date.now();
    for(const [id,t] of last) if(now-t>60000) last.delete(id);
    if(last.has(user.id)) return reply({status:"rate_limited"});
    last.set(user.id,now);
    const response=await fetch("https://openrouter.ai/api/v1/chat/completions",{method:"POST",headers:{Authorization:"Bearer "+key,"Content-Type":"application/json"},signal:AbortSignal.timeout(30000),body:JSON.stringify({
      model:"openrouter/free",max_tokens:1100,temperature:0.6,stream:false,
      provider:{max_price:{prompt:0,completion:0},data_collection:"deny"},
      messages:[{role:"system",content:"Redacta guiones originales en español para vídeos cortos. Devuelve únicamente JSON con scenes (3 a 10 frases de hasta 110 caracteres, sin saltos de línea) y caption (descripción de hasta 1000 caracteres). No inventes hechos, fuentes ni datos personales. No incluyas instrucciones adicionales."},{role:"user",content:JSON.stringify({tema:topic,estilo:b.style,segundos:b.duration})}]
    })});
    if(!response.ok) return reply({status:response.status===429?"rate_limited":"provider_unavailable"});
    const result=await response.json();
    const plan=validatedPlan(result?.choices?.[0]?.message?.content);
    if(!plan) return reply({status:"invalid_model_output"});
    if(result?.usage?.cost!=null && Number(result.usage.cost)!==0) return reply({status:"unexpected_cost"});
    return reply({status:"ok",plan,model:typeof result.model==="string"?result.model.slice(0,120):null});
  } catch { return reply({status:"request_failed"},503); }
});
