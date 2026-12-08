// Prueba de regresión de la recuperación de contraseña (r88).
// Comprobación estática de que el parche de recuperación está presente en
// index.html. NO simula un envío real de correo ni una sesión de Supabase:
// el flujo en vivo debe verificarse con dos cuentas de prueba y un correo
// real de recuperación, según la lista de comprobación de
// INSTRUCCIONES_CHATGPT.md. Si alguna aserción falla, el parche no se aplicó
// completo o se perdió en una fusión posterior.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const source=await readFile(new URL("../index.html",import.meta.url),"utf8");

test("la versión del parche es r88",()=>{
  assert.match(source,/content="2026-12-08-auth-recovery-r88"/);
});

test("el botón de recuperación abre un panel visible con estado propio",()=>{
  assert.match(source,/id="forgot"[^>]*aria-controls="reset-panel"/);
  assert.match(source,/id="reset-panel"/);
  assert.match(source,/id="send-reset"/);
  assert.match(source,/id="cancel-reset"/);
  assert.match(source,/id="reset-status"/);
  assert.match(source,/forgot\.onclick=\(\)=>\{if\(authBusy\)/);
});

test("enviar la recuperación informa en el panel y no solo en el aviso general",()=>{
  assert.match(source,/document\.getElementById\("send-reset"\)\.onclick=sendPasswordReset/);
  assert.match(source,/const report=\(message,error=false\)=>\{if\(status\.isConnected\)/);
  assert.match(source,/report\("Solicitud enviada\. Si existe una cuenta asociada/);
  assert.match(source,/report\(code\.includes\("rate_limit"\)\?"Demasiadas solicitudes/);
});

test("las acciones de autenticación bloquean también los botones del panel",()=>{
  assert.match(source,/"send-reset","cancel-reset"/);
});

test("la pantalla de recuperación sobrevive al arranque",()=>{
  assert.match(source,/let recoveryUserId=null;/);
  assert.match(source,/if\(event==="PASSWORD_RECOVERY"&&s\?\.user\?\.id\)\{/);
  assert.match(source,/recoveryUserId=s\.user\.id;bootEpoch\+\+;me=null;/);
  assert.match(source,/if\(!s\|\|s\.user\?\.id!==recoveryUserId\)recoveryUserId=null;/);
  assert.match(source,/if\(recoveryUserId&&recoveryUserId===session\?\.user\?\.id\)\{/);
  assert.match(source,/if\(!document\.getElementById\("savepassword"\)\)recoveryView\(\);/);
});

test("la decisión de recuperación ya no depende solo del fragmento de la URL",()=>{
  assert.doesNotMatch(source,/const recoveryLink=\/\(\?:\^\|\[&#\]\)type=recovery/);
  assert.doesNotMatch(source,/if\(recoveryLink&&session\)\{recoveryView\(\);\}/);
  assert.doesNotMatch(source,/document\.getElementById\("forgot"\)\.onclick=sendPasswordReset;/);
});
