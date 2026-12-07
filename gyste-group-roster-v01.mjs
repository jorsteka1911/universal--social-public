// Local group roster model, not server authorization. All current participants and invited guest must consent. Host only invites, max three.
function createGroupRoster(hostId,initialPeer){
 const id=x=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x);
 if(!id(hostId)||!id(initialPeer)||hostId===initialPeer)throw Error("Invalid participants");
 const members=new Set([hostId,initialPeer]);let pending=null,closed=false;
 return Object.freeze({
  propose(actor,guest){if(closed||actor!==hostId||pending||members.size>=3||!id(guest)||members.has(guest))return false;pending={guest,approved:new Set([hostId])};return true;},
  consent(actor,allow){if(closed||!pending||!members.has(actor)&&actor!==pending.guest||actor===hostId||typeof allow!=="boolean")return false;if(!allow){pending=null;return true;}pending.approved.add(actor);if([...members,pending.guest].every(x=>pending.approved.has(x))){members.add(pending.guest);pending=null;}return true;},
  remove(actor){if(!members.has(actor))return false;if(actor===hostId){closed=true;members.clear();}else members.delete(actor);pending=null;return true;},
  snapshot(){return {hostId,members:[...members],pending:pending?{guest:pending.guest,approved:[...pending.approved]}:null,closed};}
 });
}
export {createGroupRoster};
