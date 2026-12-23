import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
import {youtubeId,compose,parse,SPORTS} from "../gyste-deportes-v01.mjs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8"),ID="abcDEF_-123";
test("reconoce los enlaces que copia YouTube y rechaza los demás",()=>{
 for(const u of ["https://www.youtube.com/watch?v="+ID+"&t=3","https://youtube.com/live/"+ID+"?si=x","https://youtu.be/"+ID+"?si=x","m.youtube.com/watch?app=m&v="+ID,"Mira https://www.youtube.com/shorts/"+ID+" ya"])assert.equal(youtubeId(u),ID,u);
 for(const u of ["","https://evil.test/watch?v="+ID,"https://youtube.com.evil.test/watch?v="+ID,"https://evil-youtube.com/watch?v="+ID,"https://www.youtube.com/@canal","https://youtu.be/corto","javascript:alert(1)"])assert.equal(youtubeId(u),"",u);
});
test("lo publicado se vuelve a leer igual",()=>{assert.deepEqual(parse(compose(SPORTS[0],"Final",ID)),{id:ID,sport:SPORTS[0],title:"Final"});assert.equal(parse("https://youtu.be/"+ID),null);});
test("el botón de las publicaciones solo admite un identificador de YouTube",()=>{
 const src=/function gysteYoutubeId\(text\)\{.*\}/.exec(html)[0],f=new Function(src+";return gysteYoutubeId;")();
 assert.equal(f(compose(SPORTS[1],"x",ID)),ID);assert.equal(f('https://evil.test/https://youtu.be/'+ID),"");assert.equal(f('https://youtu.be/"><img src=x'),"");
});
test("se guarda con audiencia limitada por defecto y hay acceso en Inicio y en el menú",()=>{
 const m=readFileSync(new URL("../gyste-deportes-v01.mjs",import.meta.url),"utf8");
 assert.ok(m.indexOf('"friends"')<m.indexOf('"public"'));assert.equal((html.match(/data-tab=\\?"deportes\\?"/g)||[]).length,3);
});
