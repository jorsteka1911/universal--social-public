import test from "node:test";
import assert from "node:assert/strict";
import { createEnrollmentHandler } from "../supabase/functions/gyste-native-enroll/route.mjs";

const A="10000000-0000-4000-8000-000000000001";
const S="10000000-0000-4000-8000-000000000002";
const D="10000000-0000-4000-8000-000000000003";
const T="token:".repeat(10);
const jwt=claims=>"test."+Buffer.from(JSON.stringify({role:"authenticated",...claims})).toString("base64url")+".signature";
const auth={ authorization:"Bearer "+jwt({sub:A,session_id:S}), "content-type":"application/json" };
const config={enabled:true,supabaseUrl:"https://stage.invalid",publicKey:"fake-public-key",serviceRoleKey:"fake-service-key"};
function req(body={action:"register",installation_id:D,token:T}, headers=auth, method="POST") {
  return new Request("https://project.invalid/functions/v1/gyste-native-enroll",{
    method, headers, ...(method==="POST"?{body:typeof body==="string"?body:JSON.stringify(body)}:{}),
  });
}

test("registration and revocation use a verified user before calling the service-only RPC", async()=>{
  const upstream=[];
  const h=createEnrollmentHandler({...config,fetchImpl:async(url, init)=>{
    upstream.push([url,init]);
    return Response.json(url.endsWith("/auth/v1/user") ? {id:A} : "changed");
  }});
  const registered=await h(req());
  assert.equal(registered.status,204);
  assert.equal(await registered.text(),"");
  assert.equal(registered.headers.get("cache-control"),"no-store");
  assert.equal(upstream[0][0],"https://stage.invalid/auth/v1/user");
  assert.equal(upstream[0][1].headers.authorization,auth.authorization);
  assert.equal(upstream[0][1].headers.apikey,config.publicKey);
  assert.equal(upstream[1][0],"https://stage.invalid/rest/v1/rpc/gyste_native_device_mutate_v1");
  assert.equal(upstream[1][1].headers.authorization,"Bearer "+config.serviceRoleKey);
  assert.deepEqual(JSON.parse(upstream[1][1].body),{
    p_action:"register",p_account_id:A,p_session_id:S,p_installation_id:D,p_token:T,
  });
  assert.equal((await h(req({action:"revoke",installation_id:D}))).status,204);
  assert.equal(JSON.parse(upstream[3][1].body).p_token,null);
  assert.ok(upstream.every(([, options])=>options.redirect==="error" && options.signal instanceof AbortSignal));
});

test("reject disabled, wrong target, method, media type, malformed or excessive bodies",async()=>{
  const fetchImpl=()=>assert.fail("no upstream");
  assert.equal((await createEnrollmentHandler({...config,enabled:false,fetchImpl})(req())).status,503);
  assert.equal((await createEnrollmentHandler({...config,supabaseUrl:"https://foo.invalid/redirect",fetchImpl})(req())).status,503);
  const h=createEnrollmentHandler({...config,fetchImpl});
  assert.equal((await h(req(undefined,auth,"GET"))).status,405);
  assert.equal((await h(req(undefined,{"content-type":"application/json"}))).status,401);
  assert.equal((await h(req(undefined,{authorization:auth.authorization}))).status,415);
  assert.equal((await h(req("{",auth))).status,400);
  assert.equal((await h(req("[]",auth))).status,400);
  assert.equal((await h(req("x".repeat(6501),auth))).status,413);
  assert.equal((await h(req(undefined,{...auth,"content-length":"6501"}))).status,413);
});

test("invalid origin user/JWT or withdrawn live session cannot enroll",async()=>{
  const cases=[
    [Response.json({error:"token invalid"},{status:401}),auth],
    [Response.json({id:"unrelated"}),auth],[Response.json({id:A,is_anonymous:true}),auth],
    [Response.json({id:A}),{...auth,authorization:"Bearer "+jwt({sub:A})}],
    [Response.json({id:A}),{...auth,authorization:"Bearer "+jwt({sub:A,session_id:S,role:"service_role"})}],
  ];
  for (const [response, headers] of cases){
    let attempts=0;
    const h=createEnrollmentHandler({...config,fetchImpl:async u=>{
      assert.match(u,/\/auth\/v1\/user$/);
      attempts++; return response;
    }});
    assert.equal((await h(req(undefined,headers))).status,401);
    assert.equal(attempts,1);
  }
  for(const [result,status] of [["inactive",401],["conflict",409],["unexpected response: "+T,503]]) {
    const h=createEnrollmentHandler({...config,fetchImpl:async url=>Response.json(url.endsWith("/user")?{id:A}:result)});
    const response=await h(req());
    assert.equal(response.status,status);
    assert.ok(!(await response.text()).includes(T));
  }
});

test("client cannot submit its own account/session or reflector; no service RPC on invalid input",async()=>{
  let authCalls=0;
  const h=createEnrollmentHandler({...config,fetchImpl:async url=>{
    assert.match(url,/\/auth\/v1\/user$/);
    authCalls++; return Response.json({id:A});
  }});
  assert.equal((await h(req({action:"register",installation_id:D,token:T,account_id:A}))).status,400);
  assert.equal((await h(req({action:"register",installation_id:D,token:T,session_id:S}))).status,400);
  assert.equal((await h(req({action:"revoke",installation_id:D,token:T}))).status,400);
  assert.equal(authCalls,3);
});
