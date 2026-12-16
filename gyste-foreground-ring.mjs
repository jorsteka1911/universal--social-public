// Foreground owns no audio device: it reuses the call context unlocked by a gesture.
export function createForegroundRing({context,prepare,play,vibrate,valid,repeatMs=3200,setTimer=setTimeout,clearTimer=clearTimeout}){
 let active=null,timer=null,vibrating=false;const nodes=new Set();
 function stop(){
  active=null;clearTimer(timer);timer=null;
  for(const node of nodes){try{node.stop();}catch{}}nodes.clear();
  if(vibrating){vibrating=false;try{vibrate(0);}catch{}}
 }
 function pulse(token){
  if(active!==token)return;
  if(!valid(token.value)){stop();return;}
  if(!nodes.size)try{vibrating=vibrate([440,120,440])===true||vibrating;}catch{}
  const ctx=context();
  if(ctx?.state==="running"&&!nodes.size)Promise.resolve().then(()=>prepare(ctx)).then(()=>{
   if(active===token&&valid(token.value)&&context()===ctx&&ctx.state==="running")play(ctx,nodes,true);
  }).catch(()=>{});
  timer=setTimer(()=>pulse(token),repeatMs);
 }
 function set(value){if(active?.value===value)return;stop();if(value){active={value};pulse(active);}}
 return {set,stop};
}
