// r173: timbre original de GYSTE (melodía tipo marimba, 2,9 s). El anterior se conserva en audio-gyste/.
export const PHONE_BELL_URL="/audio-gyste/timbre-gyste-r173.mp3";
// r173: timbre continuo: el MP3 dura 2,9 s y se repite cada 3 s.
export const PHONE_BELL_REPEAT_MS=3000;
export const PHONE_RINGBACK_LEVEL=.75;
// r172: refuerzo de volumen SOLO para la llamada entrante; el compresor evita la distorsión.
export const PHONE_BELL_BOOST=2.2;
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
export function playPhoneBell(ctx,nodes,incoming=true){
 const buffer=ctx&&byContext.get(ctx)?.buffer;
 if(!buffer||ctx.state!=="running"||nodes.size)return false;
 const source=ctx.createBufferSource();
 source.buffer=buffer;
 const out=incoming?null:ctx.createGain();
 let boost=null,limiter=null;
 if(out){out.gain.value=PHONE_RINGBACK_LEVEL;source.connect(out);out.connect(ctx.destination);}
 else if(typeof ctx.createGain==="function"&&typeof ctx.createDynamicsCompressor==="function"){
  try{
   boost=ctx.createGain();boost.gain.value=PHONE_BELL_BOOST;
   limiter=ctx.createDynamicsCompressor();
   limiter.threshold.value=-12;limiter.knee.value=6;limiter.ratio.value=12;limiter.attack.value=.003;limiter.release.value=.12;
   source.connect(boost);boost.connect(limiter);limiter.connect(ctx.destination);
  }catch{try{boost?.disconnect();limiter?.disconnect();}catch{}boost=limiter=null;source.connect(ctx.destination);}
 }
 else source.connect(ctx.destination);
 nodes.add(source);
 const cleanup=()=>{nodes.delete(source);source.disconnect();out?.disconnect();boost?.disconnect();limiter?.disconnect();};
 source.onended=cleanup;
 try{source.start();}catch(error){cleanup();throw error;}
 return true;
}
