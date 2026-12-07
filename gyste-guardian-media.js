"use strict";
// File header screening, not an antivirus. Server validation still required.
async function inspectGysteMedia(file){
 const bad=reason=>({ok:false,reason});
 if(!file||!Number.isSafeInteger(file.size)||file.size<12||file.size>50*1024*1024||typeof file.slice!=="function")return bad("size");
 const type=String(file.type||"").toLowerCase().split(";")[0];
 let b;try{b=new Uint8Array(await file.slice(0,512).arrayBuffer());}catch{return bad("unreadable");}
 const at=(offset,seq)=>seq.every((v,i)=>b[offset+i]===v);
 const str=(offset,t)=>at(offset,[...t].map(c=>c.charCodeAt(0)));
 const iso=str(4,"ftyp")&&b.length>=16;
 const ebml=at(0,[0x1a,0x45,0xdf,0xa3]);
 const riff=str(0,"RIFF");
 const checks={"image/jpeg":()=>at(0,[255,216,255]),"image/png":()=>at(0,[137,80,78,71,13,10,26,10]),"image/webp":()=>riff&&str(8,"WEBP"),"video/mp4":()=>iso,"audio/mp4":()=>iso,"video/webm":()=>ebml,"audio/webm":()=>ebml,"audio/ogg":()=>str(0,"OggS"),"audio/wav":()=>riff&&str(8,"WAVE"),"audio/mpeg":()=>str(0,"ID3")||(b[0]===255&&(b[1]&224)===224)};
 if(!Object.prototype.hasOwnProperty.call(checks,type))return bad("unsupported_type");
 if(!checks[type]())return bad("header_mismatch");
 return {ok:true,type,scope:"header_only_not_malware_scan"};
}
if(typeof window!=="undefined")window.inspectGysteMedia=inspectGysteMedia;
if(typeof module!=="undefined"&&module.exports)module.exports={inspectGysteMedia};
