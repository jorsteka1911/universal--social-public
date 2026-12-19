// r163 · Reacciones por foto: la base de datos solo permite cambiar reaction_type (permiso por columna),
// así que la app nunca debe usar upsert (que reescribe post_id/photo_path/user_id y da «permission denied»).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const html=readFileSync(new URL("../index.html",import.meta.url),"utf8");
test("reacción por foto: insertar, cambiar solo el tipo o quitar; nunca upsert",()=>{
 assert.doesNotMatch(html,/photo_reactions"\)\.upsert\(/);
 assert.match(html,/db\.from\("photo_reactions"\)\.update\(\{reaction_type:kind\}\)\.eq\("post_id",id\)\.eq\("photo_path",path\)\.eq\("user_id",uid\)/);
 assert.match(html,/db\.from\("photo_reactions"\)\.insert\(\{post_id:id,photo_path:path,user_id:uid,reaction_type:kind\}\)/);
 assert.match(html,/String\(r\?\.error\?\.code\)==="23505"\?setType\(\):r/);
 assert.match(html,/if\(mine===kind\)return db\.from\("photo_reactions"\)\.delete\(\)/);
});
test("comentarios de reels: la altura del panel nunca supera la pantalla visible, también al girar",()=>{
 assert.match(html,/\.reel-comments-view\[open\]\{[^}]*height:min\(var\(--reel-visible-height,100dvh\),100dvh\);[^}]*max-height:100dvh/);
 assert.match(html,/window\.addEventListener\("resize",viewport\);window\.addEventListener\("orientationchange",viewport\);added=true;/);
 assert.match(html,/window\.removeEventListener\("resize",viewport\);window\.removeEventListener\("orientationchange",viewport\);\};/);
});
