// Pure prototype; not wired into production.
export function photoKey(postId, item) {
 if(typeof postId!=="string"||!postId||!item||!/^image\//.test(item.type||"")||typeof item.path!=="string"||!item.path)return null;
 return JSON.stringify([postId,item.path]);
}
export function togglePhoto(state,postId,item,userId){
 const key=photoKey(postId,item);if(!key||!userId)return state;
 const next=new Map(state);const users=new Set(next.get(key)||[]);if(users.has(userId))users.delete(userId);else users.add(userId);next.set(key,users);return next;
}
