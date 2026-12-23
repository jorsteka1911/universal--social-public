import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {SMART_TIERS,createSmartConnection,smartStats,smartStep,preferSmartOpus,smartShouldRecover} from '../gyste-smart-connection-v01.mjs';
import {planIceRecovery,planWatchdog} from '../gyste-call-reconnect-v01.mjs';

const rows=(t,{band=440000,rtt=.10,jitter=.005,lost=0,recv=90,id='in',freezeCount=0}={})=>new Map([
 ['transport',{id:'transport',type:'transport',selectedCandidatePairId:'chosen'}],
 ['distractor',{id:'distractor',type:'candidate-pair',state:'succeeded',nominated:true,currentRoundTripTime:3,availableOutgoingBitrate:0}],
 ['chosen',{id:'chosen',type:'candidate-pair',currentRoundTripTime:rtt,availableOutgoingBitrate:band,localCandidateId:'local',remoteCandidateId:'remote'}],
 ['local',{id:'local',type:'local-candidate',candidateType:'srflx',address:'192.0.2.3'}],
 ['remote',{id:'remote',type:'remote-candidate',candidateType:'relay'}],
 [id,{id,type:'inbound-rtp',kind:'audio',jitter,packetsLost:lost,packetsReceived:recv,timestamp:t}],
 ['video',{id:'video',type:'inbound-rtp',kind:'video',freezeCount,timestamp:t}],
]);

test('selected pair, RTP delta and freeze counter, without candidate addresses',()=>{
 const base=smartStats(rows(1));
 const s=smartStats(rows(3001,{lost:9,recv:181,freezeCount:1}),base.counters);
 assert.equal(s.audioLoss,.09);assert.equal(s.rtt,.10);assert.equal(s.bandwidth,440000);assert.equal(s.jitter,.005);
 assert.equal(s.local,'srflx');assert.equal(s.remote,'relay');assert.equal(s.videoFrozen,true);
 assert.ok(!JSON.stringify(s).includes('192.0.2.3'));
 assert.equal(smartStats(rows(4,{lost:0,recv:1}),s.counters).audioLoss,null);
 assert.equal(smartStats(rows(4,{id:'ssrc2'}),s.counters).audioLoss,null);
 assert.equal(smartStats(new Map()).bandwidth,null);
});

test('controlled weak link, minimum video fallback (never paused), recovery and no changes to audio',async()=>{
 const videoTrack={kind:'video',enabled:true,readyState:'live',stop(){throw Error('camera must not be stopped by policy');}};
 const audioTrack={kind:'audio',enabled:true,readyState:'live',stop(){throw Error('microphone must not be stopped');}};
 let report,p={encodings:[{active:true},{active:false}]},sets=0,t=0,loss=0,recv=0;
 const video={track:videoTrack,getParameters:()=>structuredClone(p),setParameters:async x=>{p=x;sets++;}};
 const audio={track:audioTrack,getParameters(){throw Error('do not write audio sender');}};
 const pc={connectionState:'connected',getStats:async()=>report,getSenders:()=>[audio,video]};
 const c=createSmartConnection(pc);
 const tick=async (band,rtt,jitter,drop=0)=>{t+=3000;loss+=drop;recv+=100-drop;report=rows(t,{band,rtt,jitter,lost:loss,recv});await c.check();return c.tier();};
 assert.equal(await tick(440000,.1,.005),0);
 assert.equal(await tick(120000,.65,.06,8),0);
 assert.equal(await tick(120000,.65,.06,8),1);
 assert.equal(p.encodings[0].maxFramerate,10);assert.equal(p.encodings[0].scaleResolutionDownBy,1.5);
 assert.equal(await tick(60000,1.3,.09,18),1);
 assert.equal(await tick(60000,1.3,.09,18),2);
 assert.equal(await tick(60000,1.3,.09,18),2);
 assert.equal(await tick(60000,1.3,.09,18),3);
 assert.equal(c.videoPaused(),false);
 assert.equal(p.encodings[0].active,true);assert.equal(p.encodings[0].maxFramerate,3);assert.equal(audioTrack.enabled,true);assert.equal(videoTrack.enabled,true);
 for(let i=0;i<5;i++)await tick(440000,.1,.005);
 assert.equal(c.tier(),2);assert.equal(p.encodings[0].active,true);assert.equal(p.encodings[1].active,false);
 for(let i=0;i<10;i++)await tick(440000,.1,.005);
 assert.equal(c.tier(),0);assert.equal(c.videoPaused(),false);
 const before=sets;videoTrack.enabled=false;await tick(40000,1.2,.09,18);await tick(40000,1.2,.09,18);assert.equal(sets,before);
 assert.equal(videoTrack.enabled,false);assert.equal(audioTrack.enabled,true);
 c.close();assert.equal(c.diagnostics(),null);assert.equal(await c.check(),false);
});

test('hysteresis, rejected write and concurrent sample do not lie about applied mode',async()=>{
 let s={tier:0,bad:0,healthy:0};
 for(let i=0;i<16;i++)s=smartStep(s,i%2?{bandwidth:99000,rtt:.6,jitter:.06}:{bandwidth:400000,rtt:.1},{legs:1});
 assert.equal(s.tier,0);
 let resolve,reads=0,sets=0;
 const sender={track:{kind:'video',enabled:true},getParameters:()=>({encodings:[{}]}),setParameters:async()=>{sets++;throw Error('unsupported');}};
 const pc={connectionState:'connected',getSenders:()=>[sender],getStats:()=>{reads++;return new Promise(r=>{resolve=r;});}};
 const c=createSmartConnection(pc),pending=c.check({dataSaver:true});
 assert.equal(await c.check(),false);assert.equal(reads,1);
 resolve(rows(1));assert.equal(await pending,false);assert.equal(c.tier(),0);assert.equal(sets,1);
 const closing=c.check();c.close();resolve(rows(2));assert.equal(await closing,false);assert.equal(sets,1);
});

test('Opus preferred without dropping alternative codecs or editing SDP',()=>{
 const opus={mimeType:'audio/opus',sdpFmtpLine:'minptime=10;useinbandfec=1'},pcmu={mimeType:'audio/PCMU'};
 let seen;
 const pc={getTransceivers:()=>[{sender:{track:{kind:'audio'}},setCodecPreferences:c=>{seen=c;}},{sender:{track:{kind:'video'}},setCodecPreferences(){throw Error('not audio');}}]};
 assert.equal(preferSmartOpus(pc,{getCapabilities:()=>({codecs:[pcmu,opus]})}),true);
 assert.deepEqual(seen,[opus,pcmu]);assert.match(seen[0].sdpFmtpLine,/useinbandfec=1/);
 assert.equal(preferSmartOpus(pc,{getCapabilities:()=>null}),false);
});

test('network hints reuse bounded recovery, do not restart healthy or offline legs',()=>{
 const engine=readFileSync(new URL('../gyste-calls-v02.mjs',import.meta.url),'utf8');
 const start=engine.indexOf('const onNetwork='),
  end=engine.indexOf('const networkInfo=',start);
 assert.ok(start>=0&&end>start);
 let recover=0,checks=0;
 const pc={connectionState:'connected',iceConnectionState:'connected'};
 const context={navigator:{onLine:true},call:{legs:new Map([['peer',{pc}]])},smartShouldRecover,
 scheduleRecovery(){recover++;},checkSmart(){checks++;}};
 runInNewContext(engine.slice(start,end)+';this.handle=onNetwork;',context);
 context.handle();assert.equal(recover,0);assert.equal(checks,1);
 pc.connectionState='disconnected';context.navigator.onLine=false;context.handle();assert.equal(recover,0);
 context.navigator.onLine=true;context.handle();assert.equal(recover,1);
 assert.deepEqual([0,1,2].map(restarts=>planIceRecovery({selfId:'a',peerId:'b',restarts}).delayMs),[2500,5000,10000]);
 assert.equal(planIceRecovery({selfId:'b',peerId:'a'}).action,'wait');
 assert.equal(planIceRecovery({selfId:'a',peerId:'b',restarts:3}).action,'giveup');
 assert.equal(planWatchdog({connectionState:'connected',offerer:true,restarts:2}).action,'stop');
});

test('audio-only link probes video after measured improvement even without a useful bandwidth estimate',()=>{
 for(const bandwidth of [null,52000]){
  let s={tier:3,bad:0,healthy:0};
  for(let i=0;i<8;i++)s=smartStep(s,{rtt:.08,jitter:null,audioLoss:null,bandwidth});
  assert.equal(s.tier,3);
  for(let i=0;i<4;i++)s=smartStep(s,{rtt:.08,jitter:.01,audioLoss:0,bandwidth});
  assert.equal(s.tier,3);
  s=smartStep(s,{rtt:.08,jitter:.01,audioLoss:0,bandwidth});
  assert.equal(s.tier,2);
  for(let i=0;i<8;i++)s=smartStep(s,{rtt:.08,jitter:.01,audioLoss:0,bandwidth});
  assert.equal(s.tier,2);
  s=smartStep(s,{rtt:.8,jitter:.06,audioLoss:.2,bandwidth});
  s=smartStep(s,{rtt:.8,jitter:.06,audioLoss:.2,bandwidth});
  assert.equal(s.tier,3);
 }
});

test('fresh remote-inbound RTCP detects asymmetric audio loss while local inbound is clean',()=>{
 const make=(t,loss)=>{const a=rows(t,{recv:t*100});a.set('out-a',{id:'out-a',type:'outbound-rtp',kind:'audio'});a.set('remote-a',{id:'remote-a',type:'remote-inbound-rtp',localId:'out-a',timestamp:t,fractionLost:loss,jitter:.04,roundTripTime:.6});return a;};
 const first=smartStats(make(1,.17));
 assert.equal(first.outgoingAudioLoss,null);
 const next=smartStats(make(2,.17),first.counters);
 assert.equal(next.incomingAudioLoss,0);assert.equal(next.outgoingAudioLoss,.17);assert.equal(next.audioLoss,.17);
 assert.equal(next.rtt,.6);
 assert.equal(smartStats(make(2,.17),next.counters).outgoingAudioLoss,null);
 let state={tier:0,bad:0,healthy:0};state=smartStep(state,next);state=smartStep(state,next);assert.equal(state.tier,2);
});

test('r226: Spain-Cuba delay recovers after a bad patch and video is never switched off',()=>{
 let s={tier:0,bad:0,healthy:0},worst=0;
 for(let i=0;i<40;i++){const bad=i>=8&&i<13;s=smartStep(s,bad?{rtt:.9,jitter:.09,audioLoss:.14,bandwidth:70000}:{rtt:.28,jitter:.03,audioLoss:.01,bandwidth:s.tier===3?70000:250000});worst=Math.max(worst,s.tier);assert.equal(SMART_TIERS[s.tier].active,true);}
 assert.equal(worst,3);assert.ok(s.tier<=1);
});
test('r226: a still remote image is told apart from a silent link',()=>{
 const make=(t,frames,recv)=>{const r=rows(t,{recv});r.get('video').framesDecoded=frames;return r;};
 const a=smartStats(make(1,50,100)),b=smartStats(make(2501,50,200),a.counters);
 assert.equal(a.videoStill,null);assert.equal(b.videoStill,true);assert.equal(b.audioFlowing,true);
 const c=smartStats(make(5001,50,200),b.counters);assert.equal(c.audioFlowing,false);
 assert.equal(smartStats(make(7501,60,300),c.counters).videoStill,false);
});
