// GYSTE debe arrancar sin CDN externos: bibliotecas con versión fija servidas desde el propio dominio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
const pages=['index.html','fundador.html','index_nuevo.html'];
test('las páginas no cargan scripts desde cdn.jsdelivr.net',()=>{
  for(const p of pages)assert.doesNotMatch(readFileSync(p,'utf8'),/cdn\.jsdelivr\.net/,p);
});
test('supabase-js y tus-js-client locales existen y están referenciados',()=>{
  const html=readFileSync('index.html','utf8');
  for(const f of ['vendor/supabase-js-2.120.1.js','vendor/tus-js-client-4.3.1.min.js']){
    assert.ok(existsSync(f),f);
    assert.ok(html.includes('/'+f),f);
  }
  assert.match(readFileSync('vendor/supabase-js-2.120.1.js','utf8').slice(0,40),/^var supabase=/);
  assert.match(readFileSync('vendor/tus-js-client-4.3.1.min.js','utf8'),/Upload/);
});
