export const PHONE_BELL_URL="/audio-gyste/timbre-telefonico.mp3";
export const PHONE_BELL_REPEAT_MS=3200;
const byContext=new WeakMap();

// Preload only in a local AudioContext. No microphone, notifications or network call signaling.
export function preparePhoneBell(ctx,fetchAudio=globalThis.fetch){
 if(!ctx||ctx.state==="closed")return Promise.reject(new Error("Audio no disponible"));
 if(byContext.has(ctx))return byContext.get(ctx).promise;
 const state={buffer:null,promise:null};
 byContext.set(ctx,state);
 state.promise=Promise.resolve().then(async()=>{
  const response=await fetchAudio(PHONE_BELL_URL,{cache:"force-cache"});
  if(!response.ok)throw new Error("No se pudo cargar el timbre");
  const buffer=await ctx.decodeAudioData(await response.arrayBuffer());
  if(!Number.isFinite(buffer.duration)||buffer.duration<=.25||buffer.duration>=PHONE_BELL_REPEAT_MS/1000)throw new Error("Duración de audio inválida");
  state.buffer=buffer;return buffer;
 }).catch(error=>{if(byContext.get(ctx)===state)byContext.delete(ctx);throw error;});
 return state.promise;
}
export function playPhoneBell(ctx,nodes){
 const buffer=ctx&&byContext.get(ctx)?.buffer;
 if(!buffer||ctx.state!=="running"||nodes.size)return false;
 const source=ctx.createBufferSource();
 source.buffer=buffer;source.connect(ctx.destination);
 nodes.add(source);
 source.onended=()=>{nodes.delete(source);source.disconnect();};
 try{source.start();}catch(error){nodes.delete(source);source.disconnect();throw error;}
 return true;
}
