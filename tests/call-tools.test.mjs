import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {CALL_LOOKS,cleanLook,paintLook,clampMini} from '../gyste-call-tools-v01.mjs';
test('un filtro recibido solo puede ser uno de la lista',()=>{
 for(const x of ['url(https://x.test)','__proto__','constructor',null,3,{}])assert.equal(cleanLook(x),'normal');
 const el={style:{}};paintLook(el,'bn');assert.match(el.style.filter,/grayscale/);paintLook(el,'url(x)');assert.equal(el.style.filter,'');
 for(const [,css] of Object.values(CALL_LOOKS))assert.doesNotMatch(css,/url/);
});
test('la ventana pequeña no se sale de la pantalla',()=>{
 assert.deepEqual(clampMini(-50,9999,132,190,360,800),{x:8,y:602});
});
test('la señal de filtro se admite solo de participantes de la llamada',()=>{
 const s=fs.readFileSync(new URL('../gyste-calls-v02.mjs',import.meta.url),'utf8');
 assert.ok(s.indexOf('if(!c.allowed.has(other)||!c.stream')<s.indexOf('if(p.kind==="look")'));
});

import {FILTROS,COLORES} from '../gyste-camara-v01.mjs';
test('la cámara y la videollamada comparten los nuevos efectos y los dos respetan la lista cerrada',()=>{
 for(const name of ["amanecer","mar","rosa","vintage","noche","neon"]){
  const item=FILTROS.find(f=>f.key===name);assert.ok(item);assert.equal(COLORES[item.color],CALL_LOOKS[name][1]);assert.equal(cleanLook(name),name);const el={style:{}};paintLook(el,name);assert.equal(el.style.filter,COLORES[item.color]);
 }
 assert.equal(CALL_LOOKS.cine[1],COLORES.cine);assert.equal(cleanLook('url(https://evil.example)'), 'normal');
});
