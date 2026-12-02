// Bounded fallback search for GYSTE. No network or production side effects.
export async function boundedSearch({fetchPage,score,term,isCurrent=()=>true,pageSize=200,maxPages=3,maxResults=30}){
 if(typeof fetchPage!=="function"||typeof score!=="function"||typeof term!=="string"||!Number.isInteger(pageSize)||pageSize<1||pageSize>200||!Number.isInteger(maxPages)||maxPages<1||maxPages>5||!Number.isInteger(maxResults)||maxResults<1||maxResults>100)throw new TypeError("Invalid search options");
 const found=new Map();let exhausted=false,pages=0;
 while(pages<maxPages&&!exhausted){
  if(!isCurrent())return {cancelled:true,results:[],complete:false,pages};
  const rows=await fetchPage(pages*pageSize,pageSize);pages++;
  if(!isCurrent())return {cancelled:true,results:[],complete:false,pages};
  if(!Array.isArray(rows)||rows.length>pageSize)throw new Error("Invalid page");
  for(const p of rows){const n=score(p,term);if(p.user_id&&Number.isFinite(n)&&n>0)found.set(p.user_id,{p,n});}
  exhausted=rows.length<pageSize;
 }
 const ranked=[...found.values()].sort((a,b)=>b.n-a.n||String(a.p.user_id).localeCompare(String(b.p.user_id)));
 return {cancelled:false,results:ranked.slice(0,maxResults).map(x=>x.p),complete:exhausted&&ranked.length<=maxResults,pages};
}
