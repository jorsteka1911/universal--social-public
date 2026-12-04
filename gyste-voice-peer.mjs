// Transport-only WebRTC audio core. Signaling and authorization must be supplied by caller.
export class VoicePeer {
 constructor({send, onState=()=>{}, onAudio=()=>{}, iceServers=[], media=navigator.mediaDevices, Peer=RTCPeerConnection}){
 if(typeof send!=="function")throw new TypeError("Signaling required");
 Object.assign(this,{send,onState,onAudio,iceServers,media,Peer});this.closed=false;this.pending=[];this.pc=null;this.stream=null;
 }
 async start(){
 if(this.closed||this.pc||this.starting)throw Error("Invalid call state");
 this.starting=true;
 try{
 const stream=await this.media.getUserMedia({audio:true,video:false});
 if(this.closed){stream.getTracks().forEach(t=>t.stop());throw Error("Call closed");}
 this.stream=stream;const pc=this.pc=new this.Peer({iceServers:this.iceServers});
 stream.getTracks().forEach(t=>pc.addTrack(t,stream));
 pc.ontrack=e=>{if(!this.closed)this.onAudio(e.streams[0]);};
 pc.onicecandidate=e=>{if(!this.closed&&e.candidate)Promise.resolve().then(()=>this.send({type:"ice",candidate:e.candidate.toJSON()})).catch(()=>this.close());};
 pc.onconnectionstatechange=()=>{if(!this.closed){this.onState(pc.connectionState);if(pc.connectionState==="failed")this.close();}};
 }catch(e){this.close();throw e;}finally{this.starting=false;}
 }
 async offer(){try{await this.start();await this.pc.setLocalDescription(await this.pc.createOffer());await this.send({type:"offer",description:this.pc.localDescription.toJSON()});}catch(e){this.close();throw e;}}
 async receive(message){
 if(this.closed)return;
 try{
 if(message.type==="hangup"){this.close();return;}
 if(message.type==="ice"){if(!this.pc?.remoteDescription){if(this.pending.length>=128)throw Error("ICE limit");this.pending.push(message.candidate);}else await this.pc.addIceCandidate(message.candidate);return;}
 if(message.type==="offer"){await this.start();await this.pc.setRemoteDescription(message.description);await this.flush();await this.pc.setLocalDescription(await this.pc.createAnswer());await this.send({type:"answer",description:this.pc.localDescription.toJSON()});}
 else if(message.type==="answer"&&this.pc){await this.pc.setRemoteDescription(message.description);await this.flush();}
 else throw Error("Unexpected signal");
 }catch(e){this.close();throw e;}
 }
 async flush(){for(const candidate of this.pending.splice(0))await this.pc.addIceCandidate(candidate);}
 mute(value){for(const track of this.stream?.getAudioTracks()||[])track.enabled=!value;}
 async hangup(){try{if(!this.closed)await this.send({type:"hangup"});}finally{this.close();}}
 close(){if(this.closed)return;this.closed=true;this.pending=[];this.stream?.getTracks().forEach(t=>t.stop());this.pc?.close();this.onState("closed");}
}
