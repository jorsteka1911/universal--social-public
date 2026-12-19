// GYSTE · Monedas (r163). Euro (EUR) por defecto; dólar estadounidense (USD) como alternativa. GYSTE no cobra en CUP.
// Los importes se guardan como enteros en céntimos con su moneda (sin decimales flotantes) y NUNCA se convierten al guardar:
// la conversión es solo para mostrar, con el tipo de referencia oficial del Banco Central Europeo y su fecha.
// Sin tipo disponible no se inventa nada: se muestra solo el importe original.

export const CURRENCIES={EUR:{code:"EUR",symbol:"€",name:"Euro"},USD:{code:"USD",symbol:"$",name:"Dólar estadounidense"}};
export const DEFAULT_CURRENCY="EUR";
export const FX_KEY="gyste-fx-v1",FX_URL="/api/fx",FRESH_MS=6*3600e3,MAX_MINOR=100000000000;// 1.000 millones
export const FEE_NOTE="Comisión de GYSTE: 0 €. GYSTE todavía no procesa pagos.";
export const isCurrency=c=>typeof c==="string"&&Object.hasOwn(CURRENCIES,c);
export const prefKey=uid=>"gyste-moneda-v1:"+(uid||"anon");

export function getPreference(storage,uid){try{const v=storage?.getItem(prefKey(uid));return isCurrency(v)?v:DEFAULT_CURRENCY;}catch{return DEFAULT_CURRENCY;}}
export function setPreference(storage,uid,code){if(!isCurrency(code))return false;try{storage.setItem(prefKey(uid),code);return true;}catch{return false;}}

// "12,50" / "12.5" / "1250" → céntimos (entero). Rechaza negativos, más de 2 decimales y separadores de miles ambiguos.
export function toMinor(v){
 const s=String(v??"").trim().replace(/\s/g,"");
 const m=s.match(/^(\d{1,9})(?:[.,](\d{1,2}))?$/);if(!m)return null;
 const minor=Number(m[1])*100+Number((m[2]||"0").padEnd(2,"0"));
 return Number.isSafeInteger(minor)&&minor<=MAX_MINOR?minor:null;
}

// Tipo como texto exacto ("1.0412") → entero escalado ×1e6 en BigInt, para no arrastrar errores de coma flotante.
const SCALE=1000000n;
export function parseRate(str){
 const m=String(str??"").match(/^(\d{1,3})(?:\.(\d{1,6}))?$/);if(!m)return null;
 const v=BigInt(m[1])*SCALE+BigInt((m[2]||"").padEnd(6,"0")||"0");
 return v>500000n&&v<2500000n?v:null;// 0,5–2,5 USD por euro
}
const divRound=(a,b)=>(a*2n+b)/(2n*b);// redondeo al céntimo más cercano (mitad hacia arriba, importes positivos)

export function cleanFx(o){
 if(!o||typeof o!=="object"||o.base!=="EUR"||!/^\d{4}-\d{2}-\d{2}$/.test(String(o.date)))return null;
 const usd=String(o.rates?.USD??o.usd??"");if(!parseRate(usd))return null;
 return {base:"EUR",date:o.date,usd,fetchedAt:Number.isFinite(+o.fetchedAt)?+o.fetchedAt:0,source:"Banco Central Europeo"};
}

// Convierte céntimos de una moneda a otra con el tipo del BCE. Devuelve null si no hay tipo válido.
export function convertMinor(minor,from,to,fx){
 if(!Number.isSafeInteger(minor)||minor<0||!isCurrency(from)||!isCurrency(to))return null;
 if(from===to)return minor;
 const r=parseRate(fx?.usd);if(!r)return null;
 const a=BigInt(minor);
 const out=from==="EUR"?divRound(a*r,SCALE):divRound(a*SCALE,r);
 return Number(out);
}

export function formatMinor(minor,currency){
 if(!Number.isSafeInteger(minor)||!isCurrency(currency))return "";
 try{return new Intl.NumberFormat("es-ES",{style:"currency",currency,currencyDisplay:"narrowSymbol",minimumFractionDigits:2,maximumFractionDigits:2}).format(minor/100);}
 catch{return (minor/100).toFixed(2).replace(".",",")+" "+CURRENCIES[currency].symbol;}
}
export const formatRate=r=>String(r??"").replace(".",",");
export function formatDate(iso){const m=String(iso||"").match(/^(\d{4})-(\d{2})-(\d{2})$/);return m?`${m[3]}/${m[2]}/${m[1]}`:"";}

// Texto de precio guardado por la app: "12,50 €", "12,50 EUR", "$12.50", "12.50 USD". Formato estricto: si no encaja, no se convierte.
export function parsePriceText(text){
 const s=String(text??"").trim();if(!s||s.length>40)return null;
 let m=s.match(/^(?:(€|EUR|US\$|\$|USD)\s*)?((?:\d{1,3}(?:\.\d{3}){1,2},\d{2})|(?:\d{1,9}(?:[.,]\d{1,2})?))\s*(€|EUR|euros?|US\$|\$|USD|d[oó]lares?)?$/i);
 if(!m||(!m[1]===!m[3]))return null;// exactamente una marca de moneda
 const mark=(m[1]||m[3]).toUpperCase();
 const currency=/€|EUR/.test(mark)?"EUR":/\$|USD|D[OÓ]LAR/.test(mark)?"USD":null;
 const minor=toMinor(/^\d{1,3}(?:\.\d{3}){1,2},\d{2}$/.test(m[2])?m[2].replace(/\./g,""):m[2]);
 return currency&&minor!==null?{minor,currency}:null;
}
export const priceText=(minor,currency)=>formatMinor(minor,currency);

// Lo que se muestra: precio original del negocio + equivalente en la otra moneda, con fecha del cambio.
export function priceView(price,pref,fx){
 if(!price||!isCurrency(price.currency)||!Number.isSafeInteger(price.minor))return null;
 const original=formatMinor(price.minor,price.currency);
 const other=price.currency==="EUR"?"USD":"EUR";
 const conv=convertMinor(price.minor,price.currency,other,fx);
 const equivalent=conv===null?"":"≈ "+formatMinor(conv,other);
 const note=conv===null?"Sin tipo de cambio disponible: solo se muestra el precio original.":`Cambio de referencia del BCE del ${formatDate(fx.date)}: 1 € = ${formatRate(fx.usd)} $. Precio fijado por el negocio en ${price.currency}.`;
 const preferFirst=isCurrency(pref)&&pref===other&&conv!==null;
 return {original,equivalent,note,currency:price.currency,preferFirst,main:preferFirst?equivalent:original,secondary:preferFirst?original+" (precio del negocio)":equivalent};
}

// Carga del tipo: caché del teléfono (6 h), si no la red; si la red falla, último valor conocido marcado como antiguo.
let memo=null;
export async function loadFx({fetchImpl=globalThis.fetch,storage=globalThis.localStorage,now=Date.now()}={}){
 let cached=null;try{cached=cleanFx(JSON.parse(storage?.getItem(FX_KEY)||"null"));}catch{}
 if(memo&&now-memo.fetchedAt<FRESH_MS)return {fx:memo,stale:false};
 if(cached&&now-cached.fetchedAt<FRESH_MS){memo=cached;return {fx:cached,stale:false};}
 try{
  const r=await fetchImpl(FX_URL,{headers:{Accept:"application/json"},cache:"no-cache"});
  if(!r?.ok)throw Error("fx");
  const fx=cleanFx({...(await r.json()),fetchedAt:now});if(!fx)throw Error("fx");
  memo=fx;try{storage?.setItem(FX_KEY,JSON.stringify(fx));}catch{}
  return {fx,stale:false};
 }catch{return cached?{fx:cached,stale:true}:{fx:null,stale:true};}
}
export function resetMemo(){memo=null;}
