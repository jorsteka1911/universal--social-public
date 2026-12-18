import {createTurnHandler} from "../../supabase/functions/gyste-turn-v1/core.mjs";
const [id,uid,port]=process.argv.slice(2);
const owner="11111111-1111-4111-8111-111111111111",callee="22222222-2222-4222-8222-222222222222";
const opts={GYSTE_TURN_ENABLED:"true",GYSTE_TURN_URLS:"turn:127.0.0.1:"+port+"?transport=udp",
 GYSTE_TURN_SHARED_SECRET:process.env.GYSTE_FIXTURE_SECRET,GYSTE_TURN_PILOT_UIDS:owner+","+callee,
 SUPABASE_URL:"https://fixture.invalid",SUPABASE_ANON_KEY:"fixture-project-key"};
const created=Date.now()-1;
const handle=createTurnHandler({getEnv:k=>opts[k],fetchFn:async url=> url.pathname==="/auth/v1/user" ?
 Response.json({id:uid,role:"authenticated"}) : Response.json([{call_id:id,caller_id:owner,recipient_id:callee,
 status:"accepted",created_at:new Date(created).toISOString(),expires_at:new Date(created+45000).toISOString()}])});
const r=await handle(new Request("https://fixture.invalid",{method:"POST",
 headers:{origin:"https://gyste-app.vercel.app",authorization:"Bearer fixture.header.token","content-type":"application/json"},
 body:JSON.stringify({callId:id})}));if(!r.ok)throw Error(r.status);
console.log(await r.text());
