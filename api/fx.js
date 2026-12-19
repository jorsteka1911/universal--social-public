// GYSTE · Tipo de cambio oficial EUR→USD del Banco Central Europeo (referencia diaria).
// Fuente fija: no acepta URLs ni parámetros, no reenvía datos de usuarios y no inventa valores:
// si el BCE no responde, devuelve 503 y la app muestra el último cambio conocido con su fecha.
const ECB_URL="https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";

function parseEcb(xml){
 if(typeof xml!=="string"||xml.length>200000||/<!DOCTYPE|<!ENTITY/i.test(xml))return null;
 const date=(xml.match(/<Cube\s+time=['"](\d{4}-\d{2}-\d{2})['"]/)||[])[1];
 const usd=(xml.match(/<Cube\s+currency=['"]USD['"]\s+rate=['"]([0-9]+(?:\.[0-9]+)?)['"]/)||[])[1];
 if(!date||!usd)return null;
 const d=new Date(date+"T00:00:00Z"),rate=Number(usd);
 if(Number.isNaN(d.getTime())||d.toISOString().slice(0,10)!==date)return null;
 if(!(rate>0.5&&rate<2.5))return null;// fuera de cualquier valor histórico razonable: se rechaza
 return {base:"EUR",date,rates:{USD:usd},source:"Banco Central Europeo (tipo de referencia)",source_url:"https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.es.html"};
}

async function handler(req,res){
 if(req.method!=="GET"){res.setHeader("Allow","GET");return res.status(405).end();}
 try{
  const upstream=await fetch(ECB_URL,{redirect:"error",signal:AbortSignal.timeout(7000),headers:{Accept:"application/xml, text/xml"}});
  if(!upstream.ok)throw Error("upstream");
  const text=await upstream.text();
  const data=parseEcb(text);if(!data)throw Error("invalid");
  res.setHeader("Content-Type","application/json; charset=utf-8");
  res.setHeader("X-Content-Type-Options","nosniff");
  // El BCE publica una vez al día (hacia las 16:00 CET): 1 h en la caché de Vercel, y si el BCE falla se sirve la última hasta 2 días.
  res.setHeader("Cache-Control","public, max-age=300, s-maxage=3600, stale-while-revalidate=172800, stale-if-error=172800");
  return res.status(200).json({...data,fetched_at:new Date().toISOString()});
 }catch{
  res.setHeader("Cache-Control","no-store");
  return res.status(503).json({error:"Tipo de cambio temporalmente no disponible"});
 }
}
module.exports=handler;
module.exports.parseEcb=parseEcb;
