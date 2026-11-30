import {readFileSync} from 'node:fs';
const s=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const checks=[['notification actor query',s.includes('created_at,actor_id')],['notification click handler',s.includes('b.dataset.noticeActor')],['photo navigation',s.includes('Foto "+(index+1)')],['remove selected files',s.includes('Quitar todos los archivos')],['individual photo reactions',/data-photo-react=/.test(s)],['upload aggregate limit removed',!s.includes('files.reduce((n,f)=>n+f.size,0)>MAX_POST_BYTES')]];
for(const [name,ok] of checks) console.log((ok?'PRESENT':'MISSING')+' '+name);
console.log('Static inventory only; not browser or security tests.');
if(checks.some(x=>!x[1]))process.exitCode=1;
