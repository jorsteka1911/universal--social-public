// Independent read-only checks only. Mandatory checks always run first. Not an antivirus.
function createBraidedDefense({checks,mandatory=[],maxChecks=10}={}){
 if(!Array.isArray(checks)||checks.length<1||checks.length>maxChecks||maxChecks>10||!Array.isArray(mandatory))throw Error("Invalid defense registry");
 const map=new Map();
 for(const c of checks){if(!c||!Number.isInteger(c.id)||c.id<1||c.id>10||map.has(c.id)||typeof c.run!=="function")throw Error("Invalid defense");map.set(c.id,c.run);}
 if(new Set(mandatory).size!==mandatory.length||mandatory.some(id=>!map.has(id)))throw Error("Missing mandatory defense");
 const base=[...map.keys()].sort((a,b)=>a-b);
 const plans={direct:base,reverse:[...base].reverse(),interleaved:base.flatMap((id,i)=>i%2===0?[base[i/2]]:[base[base.length-1-(i-1)/2]]),crossed:[...base.filter((_,i)=>i%2===0),...base.filter((_,i)=>i%2===1).reverse()]};
 return Object.freeze({async inspect(context,{mode="direct",deep=false}={}){
  if(!Object.prototype.hasOwnProperty.call(plans,mode))throw Error("Unknown defense mode");
  const order=[...new Set([...mandatory,...plans[mode]])];const report=[];
  for(const id of order){let result;try{result=await map.get(id)(context,{deep});}catch{result={status:"unknown",reason:"check_error"};}
   const status=["pass","block","unknown"].includes(result?.status)?result.status:"unknown";
   report.push({id,status,reason:typeof result?.reason==="string"?result.reason.slice(0,120):""});
   if(status!=="pass")return {decision:status==="block"?"block":"review",mode,report,autoRepair:false};
  }
  return {decision:"allow",mode,report,autoRepair:false};
 }});
}
if(typeof window!=="undefined")window.createBraidedDefense=createBraidedDefense;
if(typeof module!=="undefined"&&module.exports)module.exports={createBraidedDefense};
