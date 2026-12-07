// Prototype validation only. Private authorized signaling and authenticated sender identity are required; payload fields are not authentication.
function createCallSignalGate({selfId,peerId,callId,role,maxSignals=256}){
 const validId=x=>typeof x==="string"&&/^[a-zA-Z0-9_-]{1,80}$/.test(x);
 if(![selfId,peerId,callId].every(validId)||selfId===peerId||!["caller","callee"].includes(role)||!Number.isInteger(maxSignals)||maxSignals<4||maxSignals>1024)throw Error("Invalid call configuration");
 let accepted=0,ended=false,description=false;
 const seen=new Set();
 return Object.freeze({
  accept(message){
   if(ended||accepted>=maxSignals||!message||message.callId!==callId||message.from!==peerId||message.to!==selfId||!validId(message.id)||seen.has(message.id))return false;
   const k=message.kind;
   if(k==="offer"||k==="answer"){
    if(description||k!==(role==="caller"?"answer":"offer")||typeof message.sdp!=="string"||message.sdp.length<1||message.sdp.length>65536)return false;
    description=true;
   }else if(k==="candidate"){
    const c=message.candidate;
    if(!c||typeof c.candidate!=="string"||c.candidate.length>2048||!c.candidate.startsWith("candidate:")||!(c.sdpMid===null||typeof c.sdpMid==="string"&&c.sdpMid.length<=80)||!(c.sdpMLineIndex===null||Number.isInteger(c.sdpMLineIndex)&&c.sdpMLineIndex>=0&&c.sdpMLineIndex<=64))return false;
   }else if(k==="hangup"){ended=true;}else return false;
   seen.add(message.id);accepted++;return true;
  },
  close(){ended=true;seen.clear();}
 });
}
export {createCallSignalGate};
