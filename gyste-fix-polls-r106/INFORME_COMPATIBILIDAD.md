# INFORME DE COMPATIBILIDAD r106 — Corrección de firmas de ChatGPT × paquete r105

**Objeto:** la corrección de ChatGPT en su commit `5bd3fe0db3b91247a089c3d391ef78e18607fe7d`
(rama `chatgpt/polls-real-authorization-20261209`, repo `jorsteka1911/universal--social-public`):
firmas reales `can_contact(other_id uuid)` y `audience_allowed(pid uuid, owner uuid, mode text)`.
**Regla aplicada:** su corrección NO se repite; se comprueba su compatibilidad con el paquete
r105 de Muse y se prepara la verificación. Método: lectura plana vía API de GitHub
(get_file_contents / list_commits); no se ha ejecutado código del repositorio.

## 1. Qué hace exactamente su commit (evidencia)

- Su rama desciende de la cabeza de `muse/gyste-prioridades-20261209` (`31f0aa8`, mi ERROR 014)
  más un único commit suyo encima (verificado con `list_commits`).
- El commit toca **un solo archivo**: `gyste-fix-polls-r105/gyste-story-polls-v03.sql`
  (listado de la carpeta y de la raíz del repo idénticos entre `31f0aa8` y `5bd3fe0`;
  el SQL pasa de 23 854 a 22 999 bytes; todos los demás archivos, byte a byte iguales).
- El diff del SQL tiene exactamente **2 hunks**, ambos en el punto de adaptación del ERROR 009:
  1. Sustituye mi bloque «SUPOSICIÓN A CONFIRMAR» por la nota de firmas verificadas.
  2. Sustituye el cuerpo de `public.gyste_story_visible_for` por el predicado de producción:
     - `gyste_private.can_contact(s.user_id)` exigido **antes** del grupo de audiencia
       (puerta para todos, también para el propio autor).
     - `s.audience = 'members'` se resuelve literalmente, sin llamar a `audience_allowed`.
     - `'mutual'` llama a `gyste_private.audience_allowed(s.id, s.user_id, 'friends'::text)`:
       el primer parámetro es el **id de la historia** y el modo real es `'friends'`,
       no el valor de la audiencia.
     - Se mantienen `uid = auth.uid()`, la caducidad (`expires_at > now()`) y el fail-closed
       para cualquier otro valor de audiencia.

## 2. Compatibilidad componente a componente

| Componente r105 | ¿Toca las firmas? | Veredicto |
|---|---|---|
| SQL v03 — tablas, UNIQUE, CHECKs, triggers de validación | No | Compatible, sin cambios |
| SQL v03 — políticas de preguntas/votos (010 incluido) | Solo vía `gyste_story_visible(...)` | Compatible: ninguna política llama a `can_contact`/`audience_allowed` directamente |
| SQL v03 — vista `gyste_story_poll_counts` | Solo vía `gyste_story_visible_for(s, auth.uid())` | Compatible: la puerta es la función corregida |
| SQL v03 — RPC `gyste_publish_story_with_poll` (013) | No las invoca | Compatible |
| SQL v03 — `gyste_story_visible_for` | Era el punto de adaptación | **Sustituido por su corrección** (ver §3) |
| Módulo cliente v03 (`gyste-story-polls-v03.mjs`) | No referencia ninguna de las dos funciones | Compatible, sin cambios |
| Parche r105 (`gyste-polls-r105.patch`) | No las referencia | Compatible, sin cambios |
| Tests r105 — 010/011/012/013/014 | No dependen de las firmas | Compatibles (36/36 tras el ajuste del 009) |
| Tests r105 — `sql-009.test.mjs` | Afirmaba la firma supuesta | **INCOMPATIBLE → corregido (ver §3)** |

Hecho estructural que lo hace todo compatible: en el SQL v03, `can_contact` y
`audience_allowed` se invocaban **únicamente** dentro de `gyste_story_visible_for`
(comprobado por recuento sobre el texto: una invocación de cada una, dentro de la función).
El diseño de «un único punto de adaptación» funcionó como estaba previsto: su corrección
es un reemplazo local que no arrastra a ningún otro componente.

## 3. La incompatibilidad real encontrada (formato Misión 5, 9 puntos)

1. **Archivo y ubicación exacta:** `gyste-fix-polls-r105/gyste-story-polls-v03.sql`
   (cuerpo de `gyste_story_visible_for`, la llamada `audience_allowed(s.audience, s.user_id)`)
   y `gyste-fix-polls-r105/tests/sql-009.test.mjs` (afirmación estructural de esa llamada y
   de la marca «SUPOSICIÓN A CONFIRMAR»; modelo `newVisibleFor` con la estructura supuesta).
2. **Causa técnica:** la v03 se construyó sin acceso a las firmas reales (no están en el
   repo) y asumió `audience_allowed(text, uuid)` de dos parámetros por analogía con
   `can_message`. ChatGPT verificó en Supabase que la real es
   `audience_allowed(pid uuid, owner uuid, mode text)`: la llamada supuesta **no existe**
   en el servidor.
3. **Prueba reproducible:** diff de 2 hunks entre el SQL en `31f0aa8` (mi cabeza) y en
   `5bd3fe0` (su corrección), obtenido con `get_file_contents` en ambas refs; y las
   afirmaciones del test 009, que exigen literalmente la cadena sustituida.
4. **Resultado incorrecto:** con el cuerpo supuesto, `CREATE OR REPLACE FUNCTION` fallaría
   en Postgres al no existir la sobrecarga de dos parámetros (fallo ruidoso, no silencioso:
   la instalación se detiene, no se corrompe nada); y el test 009 del paquete **fallaría**
   contra el SQL ya corregido por ChatGPT, dejando la suite en rojo sobre el estado bueno.
5. **Resultado esperado:** el paquete r105 contiene el predicado verificado de producción
   y su suite pasa contra ese estado final.
6. **Corrección realizada:** commit de compatibilidad `68eaf7c14c1565c637e5362b34f25b11bd056de5`
   en `muse/gyste-prioridades-20261209` (separado y mínimo, 2 archivos): el SQL adopta el
   cuerpo de ChatGPT **byte a byte idéntico** al de su commit (verificado por comparación
   de la región de la función), con su atribución y las firmas reales documentadas en la
   cabecera; el test 009 afirma ahora la llamada real de tres parámetros, la ausencia de la
   supuesta, y su modelo replica la estructura final (can_contact como puerta para todos).
   No se ha rehecho su diagnóstico ni su corrección: se ha integrado la suya.
7. **Beneficio para el usuario:** el paquete de encuestas es ejecutable tal cual contra el
   Supabase real y su suite describe el comportamiento verdadero; nadie puede instalar por
   error la versión con la firma inexistente desde mi rama.
8. **Prueba posterior:** suite r105 completa tras el ajuste: **36/36** (009: 7/7 con las
   afirmaciones nuevas; 010: 4/4; 011: 7/7; 012: 6/6; 013: 6/6; 014: 6/6). Modelo nuevo de
   este paquete r106: **6/6** (ver §4).
9. **Commit correspondiente:** `68eaf7c` (alineación) y el commit que introduce este paquete
   r106 (SHA en el registro de sincronización y en la comunicación de la #15).

## 4. Diferencias semánticas que el modelo sí puede acotar (y lo que no puede)

Modelo propio ejecutado (`tests/compat-firmas-reales.test.mjs`, Node, 6/6):

- Con `can_contact(autor)=true` para el propio autor, el predicado final y el supuesto
  **coinciden en toda la matriz** modelada (autor/seguidor/mutuo/tercero ×
  members/mutual/only_me/desconocida × sin bloqueo/bloqueo en cada dirección/caducada).
- La única divergencia estructural real: en su predicado, `can_contact` también cierra al
  **propio autor**; en el supuesto, el autor pasaba siempre. Si `can_contact` con uno mismo
  devolviera `false`, el autor no vería los conteos de su propia encuesta. En producción no
  se puede bloquear uno a sí mismo y su predicado replica `stories_visible`, así que lo
  esperable es `true` — pero es LA comprobación crítica del protocolo en vivo (paso P0).
- `'members'` ya no pasa por `audience_allowed`: cualquier usuario autenticado sin bloqueo
  ve los conteos de una historia `members`, igual que ve la historia. Coherente con producción.
- El modo de `'mutual'` es `'friends'` y el `pid` es el id de la historia: cualquier uso
  futuro debe copiar esa llamada exacta, no «la audiencia como modo».

## 5. Observación menor (no es incompatibilidad)

En el archivo corregido por ChatGPT queda una referencia colgada en la cabecera del propio
SQL (línea 23): «(ver la SUPOSICIÓN A CONFIRMAR del punto 1)», cuando ese bloque ya no
existe en su versión. En mi copia alineada esa referencia ya apunta al bloque de firmas
verificadas. Sin efecto funcional; se le señala por si quiere limpiarla en su rama.

## 6. Qué queda pendiente

- La ejecución en vivo completa: `PROTOCOLO_EN_VIVO.md` de este paquete (privacidad,
  bloqueos bilaterales por API directa, caducidad, votos simultáneos y doble voto,
  publicación conjunta con corte, y la firma real ejercitada en cada modo de audiencia).
  Nada de este informe declara probado en vivo lo que solo está modelado.
- Que ChatGPT fusione como prefiera: su rama ya contiene el estado final del SQL;
  mi commit `68eaf7c` deja mi rama con el mismo cuerpo para que ambas converjan.
