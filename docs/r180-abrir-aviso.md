# r180 · Abrir directamente desde el aviso del teléfono (19/12/2026)

## Qué cambia (solo app y service worker; sin tocar el servidor ni la base de datos)
- Al tocar un aviso del teléfono de **mención, publicación, comentario o reacción**, GYSTE abre **esa publicación**.
- Solicitud de amistad / amistad aceptada → abre el **perfil** de esa persona.
- Funciona con GYSTE cerrada (`/?abrir=<id del aviso>`) y abierta (mensaje del service worker).
- Seguridad: el service worker solo pasa un identificador validado (nunca una dirección del aviso). La app lee ese aviso
  filtrando por la propia cuenta (RLS: solo tus avisos). Si no es tuyo o no existe → lista de avisos.
- El aviso se marca como leído al abrirlo.

## Pruebas
- Unitarias 343/343 (nueva `tests/sw-abrir-aviso.test.mjs`, con prueba de romper: dirección falsa ignorada).
- Navegador: `tests/avisos-r179-browser.py` amplía r180 (app cerrada → publicación; solicitud → perfil; romper: aviso ajeno → lista; romper: basura en el enlace → se ignora).

## Base de datos (APLICADA el 19/12/2026 con autorización del fundador)
`supabase/migrations/20261219200000_gyste_avisos_privacidad_r180.sql` (reversión en `supabase/rollback/`), probada antes en PostgreSQL 16 local.
Copia previa `gyste_backup_20261219_r180` (4 funciones + 27 permisos). Verificado después: avisos 229 (ninguno borrado), 2 políticas sin cambios,
nadie puede insertar avisos, «marcar leído» sigue funcionando, asesor de seguridad sin hallazgos nuevos.
1. Menciones solo a quien **puede ver** la publicación (corrige: un comentario en una publicación privada avisaba a quien no podía verla).
2. Seguir/dejar de seguir repetido: como máximo 1 aviso cada 24 h por par.
3. Segunda cerradura de permisos en la tabla de avisos (las reglas RLS ya impedían crear avisos falsos).

## No verificado
- En un teléfono real. En Cuba los avisos del teléfono siguen sin llegar con la app cerrada (ver `docs/r180-cuba-avisos-sin-google.md`).
