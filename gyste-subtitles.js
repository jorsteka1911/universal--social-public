"use strict";
function buildGysteSrt(chunks){
 if(!Array.isArray(chunks)||chunks.length>10000)throw Error("Lista de subtítulos no válida.");
 const stamp=ms=>{const h=Math.floor(ms/3600000),m=Math.floor(ms/60000)%60,s=Math.floor(ms/1000)%60;return [h,m,s].map(x=>String(x).padStart(2,"0")).join(":")+","+String(ms%1000).padStart(3,"0");};
 let previous=0;const out=[];
 for(const c of chunks){
  if(!c||!Array.isArray(c.timestamp)||c.timestamp.length!==2||!c.timestamp.every(v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=86400)||typeof c.text!=="string"||c.text.length>10000)throw Error("Subtítulo sin texto o tiempo válido.");
  const [a,b]=c.timestamp.map(v=>Math.round(v*1000));
  const text=c.text.replace(/[\u0000-\u001f\u007f]/g," ").replace(/\s+/g," ").trim().replace(/</g,"＜").replace(/>/g,"＞");
  if(b<=a||a<previous)throw Error("Intervalo de subtítulo inválido o solapado.");
  previous=b;if(text)out.push(`${out.length+1}\n${stamp(a)} --> ${stamp(b)}\n${text}`);
 }
 return out.length?out.join("\n\n")+"\n":"";
}
function gysteSceneSrt(scenes,duration){
 if(!Array.isArray(scenes)||!scenes.length||scenes.length>20||!Number.isFinite(duration)||duration<=0||duration>60)throw Error("Escenas o duración no válidas.");
 return buildGysteSrt(scenes.map((text,i)=>({text,timestamp:[i*duration/scenes.length,(i+1)*duration/scenes.length]})));
}
if(typeof module!=="undefined"&&module.exports)module.exports={buildGysteSrt,gysteSceneSrt};
if(typeof window!=="undefined")window.gysteSceneSrt=gysteSceneSrt;
