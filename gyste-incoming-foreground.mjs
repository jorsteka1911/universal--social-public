const MAX_CANDIDATES=5;
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function readIncomingInvite(db, uid, now, signal) {
  let query=db.from("gyste_call_invites")
    .select("call_id,caller_id,recipient_id,video,status,expires_at")
    .eq("recipient_id",uid).eq("status","pending")
    .gt("expires_at",new Date(now).toISOString())
    .order("created_at",{ascending:false}).limit(MAX_CANDIDATES);
  if(signal&&typeof query.abortSignal==="function")query=query.abortSignal(signal);
  const {data,error}=await query;
  if(error)throw error;
  return Array.isArray(data)?data:[];
}

export function createIncomingForeground({read,render,route,context,now=Date.now,
  setTimer=setTimeout,clearTimer=clearTimeout}) {
  let uid=null,epoch=0,active=null,inflight=null,expiry=null,shown=false;
  const dismissed=new Map();
  function paint(value){
    if(value){shown=true;render(value,()=>act(value,true),()=>act(value,false));}
    else if(shown){shown=false;render(null);}
  }
  function show(value){
    if(active===value)return;
    clearTimer(expiry);expiry=null;active=value;
    paint(value);
    if(value)expiry=setTimer(()=>{if(active===value)show(null);},Math.max(0,value.expiresAt-now()));
  }
  function sync(){
    const state=context(), next=UUID.test(state.uid??"")?state.uid:null;
    if(next!==uid){uid=next;epoch++;dismissed.clear();show(null);inflight?.abort();}
    if(!state.visible||!state.online){show(null);inflight?.abort();}
    else if(active&&(state.excludeCaller===active.from||active.expiresAt<=now()||state.busy))show(null);
    return state;
  }
  function act(value,open){
    const state=sync();
    if(active!==value||!uid||!state.visible||!state.online||state.busy||now()>=value.expiresAt)return;
    if(open&&route(value)===false)return;
    dismissed.set(value.callId,value.expiresAt);show(null);
  }
  async function poll(){
    const state=sync();
    if(!uid||!state.visible||!state.online||state.busy||inflight)return;
    const controller=new AbortController();inflight=controller;
    const owner=uid,version=epoch;
    try{
      const rows=await read(owner,now(),controller.signal);
      const latest=sync();
      if(controller.signal.aborted||uid!==owner||epoch!==version||
        !latest.visible||!latest.online||latest.busy)return;
      const time=now();
      for(const [id,expiry] of dismissed)if(expiry<=time)dismissed.delete(id);
      const data=(Array.isArray(rows)?rows:[]).slice(0,MAX_CANDIDATES).find(row=>
        row&&row.recipient_id===owner&&row.status==="pending"&&
        UUID.test(row.call_id??"")&&UUID.test(row.caller_id??"")&&
        row.caller_id!==owner&&row.caller_id!==latest.excludeCaller&&
        typeof row.video==="boolean"&&Date.parse(row.expires_at??"")>time&&!dismissed.has(row.call_id));
      if(!data){show(null);return;}
      const expiresAt=Date.parse(data.expires_at);
      if(active?.callId===data.call_id)return;
      show(Object.freeze({callId:data.call_id,from:data.caller_id,video:data.video,expiresAt,
        accept:false,reject:false}));
    }catch{/* Soft failure: the next foreground poll retries; the banner expires normally. */}
    finally{if(inflight===controller)inflight=null;}
  }
  return {poll,sync};
}
