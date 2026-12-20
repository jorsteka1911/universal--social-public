#!/bin/bash
# r183 v4 · [C6]+[v4-A/B/E] Prueba de solicitudes SIMULTÁNEAS en la base aislada (nunca en producción).
# Uso: bash tests/db/r183-concurrencia.sh <base_aislada_con_r183>   (crea datos ficticios que se quedan en esa copia)
set -u
DB=$1; D=/var/tmp/gystepg; P="psql -h $D -p 5499 -U postgres -d $DB -Atq"
# v4: unirse ya no lanza error en los fallos esperados; devuelve {"ok": false}. res() lo clasifica.
res(){ out=$($P -c "$1" 2>&1) && ! echo "$out" | grep -q '"ok": false' && echo "${2}ok" || echo "${2}rechazado"; }
as(){ echo "select set_config('request.jwt.claims', json_build_object('sub','$1','role','authenticated')::text, false); set role authenticated;"; }
# Datos: dueña O con un Patio de 29 miembros; 6 aspirantes; Z para crear; Q dueña sola.
$P <<'SQL' >/dev/null
create temp table t(i int);
insert into auth.users(id,email,aud,role,created_at,updated_at)
select ('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid, 'conc'||i||'@gyste.invalid','authenticated','authenticated',now(),now()
from generate_series(1,70) i on conflict do nothing;
SQL
O=00000000-0000-4000-8000-000000000001
CODE=$($P -c "$(as $O) select public.gyste_family_create('Concurrencia')->>'code';" | tail -1)
for i in $(seq 2 29); do U=00000000-0000-4000-8000-$(printf %012d $i); $P -c "$(as $U) select public.gyste_family_join('$CODE');" >/dev/null; done
echo "miembros antes: $($P -c "select count(*) from public.gyste_family_members m join public.gyste_family_groups g on g.id=m.group_id where g.invite_code='$CODE' and m.left_at is null")"
AT=$($P -c "select (clock_timestamp()+interval '2 seconds')::text")
for i in $(seq 30 35); do U=00000000-0000-4000-8000-$(printf %012d $i)
  ( res "$(as $U) select pg_sleep_until('$AT'); select public.gyste_family_join('$CODE');" "" ) &
done | sort | uniq -c
wait
echo "[C6a] miembros tras 6 uniones simultáneas (máximo 30): $($P -c "select count(*) from public.gyste_family_members m join public.gyste_family_groups g on g.id=m.group_id where g.invite_code='$CODE' and m.left_at is null")"
Z=00000000-0000-4000-8000-000000000040
AT=$($P -c "select (clock_timestamp()+interval '2 seconds')::text")
for k in 1 2 3 4 5 6; do ( $P -c "$(as $Z) select pg_sleep_until('$AT'); select public.gyste_family_create('Z$k');" >/dev/null 2>&1 && echo ok || echo rechazado ) & done | sort | uniq -c
wait
echo "[C6b] Patios de Z tras 6 creaciones simultáneas (máximo 3): $($P -c "select count(*) from public.gyste_family_groups where owner_id='$Z' and closed_at is null")"
# 10 grupos por persona: W intenta unirse a la vez a 12 Patios distintos
W=00000000-0000-4000-8000-000000000041
CODES=""; for k in $(seq 42 53); do U=00000000-0000-4000-8000-$(printf %012d $k); CODES="$CODES $($P -c "$(as $U) select public.gyste_family_create('G$k')->>'code';" | tail -1)"; done
AT=$($P -c "select (clock_timestamp()+interval '2 seconds')::text")
for c in $CODES; do ( res "$(as $W) select pg_sleep_until('$AT'); select public.gyste_family_join('$c');" "" ) & done | sort | uniq -c
wait
echo "[C6c] Patios de W tras 12 uniones simultáneas (máximo 10): $($P -c "select count(*) from public.gyste_family_members where user_id='$W' and left_at is null")"
# Cerrar y unirse a la vez: Q sola cierra mientras R se une
Q=00000000-0000-4000-8000-000000000054; R=00000000-0000-4000-8000-000000000055
J=$($P -c "$(as $Q) select public.gyste_family_create('Cierre')::text;" | tail -1); G=$(echo "$J" | sed 's/.*"id": "\([^"]*\)".*/\1/'); C=$(echo "$J" | sed 's/.*"code": "\([^"]*\)".*/\1/')
AT=$($P -c "select (clock_timestamp()+interval '2 seconds')::text")
( $P -c "$(as $Q) select pg_sleep_until('$AT'); select public.gyste_family_leave('$G');" >/dev/null 2>&1 && echo "cerrar ok" || echo "cerrar rechazado" ) &
( res "$(as $R) select pg_sleep_until('$AT'); select public.gyste_family_join('$C');" "unirse " ) &
wait
echo "[C6d] Patio cerrado con alguien activo dentro (esperado 0): $($P -c "select count(*) from public.gyste_family_groups g join public.gyste_family_members m on m.group_id=g.id and m.left_at is null where g.id='$G' and g.closed_at is not null")"
# Expulsar y unirse a la vez sobre la misma persona: el resultado final es coherente (expulsada => no activa)
S=00000000-0000-4000-8000-000000000056
$P -c "$(as $S) select public.gyste_family_join('$CODE');" >/dev/null 2>&1 || true
AT=$($P -c "select (clock_timestamp()+interval '2 seconds')::text")
GC=$($P -c "select id from public.gyste_family_groups where invite_code='$CODE'")
( $P -c "$(as $O) select pg_sleep_until('$AT'); select public.gyste_family_remove('$GC','00000000-0000-4000-8000-000000000002');" >/dev/null 2>&1 && echo "expulsar ok" || echo "expulsar rechazado" ) &
( res "$(as 00000000-0000-4000-8000-000000000002) select pg_sleep_until('$AT'); select public.gyste_family_join('$CODE');" "volver " ) &
wait
echo "[C6e] expulsada y a la vez activa (esperado 0): $($P -c "select count(*) from public.gyste_family_members where group_id='$GC' and user_id='00000000-0000-4000-8000-000000000002' and left_at is null and left_reason='removed'")"

# ===== v4 =====
# [v4-A] Los intentos fallidos se cuentan en transacciones SEPARADAS (cada psql es una transacción que termina bien).
V=00000000-0000-4000-8000-000000000057
for k in $(seq 1 22); do $P -c "$(as $V) select public.gyste_family_join('zzzzzzzzzz');" >/dev/null; done
echo "[v4-A] intentos anotados tras 22 fallos en 22 transacciones (esperado 22): $($P -c "select hits from gyste_private.family_rate where key='j:$V'")"
echo "[v4-A] intento 23 con un código BUENO (esperado DEMASIADOS): $($P -c "$(as $V) select public.gyste_family_join('$CODE')->>'error';" | tail -1)"
# [v4-B] Publicar en familia a la vez que alguien entra, sale o es expulsado: la audiencia termina coherente.
H=00000000-0000-4000-8000-000000000058
JH=$($P -c "$(as $H) select public.gyste_family_create('Audiencia')::text;" | tail -1); GH=$(echo "$JH" | sed 's/.*"id": "\([^"]*\)".*/\1/'); CH=$(echo "$JH" | sed 's/.*"code": "\([^"]*\)".*/\1/')
for k in 59 60; do $P -c "$(as 00000000-0000-4000-8000-0000000000$k) select public.gyste_family_join('$CH');" >/dev/null; done
for round in 1 2 3 4 5 6; do
  NEWU=00000000-0000-4000-8000-$(printf %012d $((100+round)))
  $P -c "insert into auth.users(id,email,aud,role,created_at,updated_at) values ('$NEWU','conc$((100+round))@gyste.invalid','authenticated','authenticated',now(),now()) on conflict do nothing" >/dev/null
  AT=$($P -c "select (clock_timestamp()+interval '1 second')::text")
  ( $P -c "$(as $H) select pg_sleep_until('$AT'); select public.gyste_family_publish('$GH', jsonb_build_object('id',gen_random_uuid(),'user_id','$H','content','v4 ronda $round','audience','selected'));" >/dev/null 2>&1 ) &
  ( $P -c "$(as $NEWU) select pg_sleep_until('$AT'); select public.gyste_family_join('$CH');" >/dev/null 2>&1 ) &
  if [ $round = 3 ]; then ( $P -c "$(as $H) select pg_sleep_until('$AT'); select public.gyste_family_remove('$GH','00000000-0000-4000-8000-000000000059');" >/dev/null 2>&1 ) & fi
  if [ $round = 5 ]; then ( $P -c "$(as 00000000-0000-4000-8000-000000000060) select pg_sleep_until('$AT'); select public.gyste_family_leave('$GH');" >/dev/null 2>&1 ) & fi
  wait
done
echo "[v4-B] publicaciones familiares creadas (esperado 6): $($P -c "select count(*) from public.gyste_family_posts where group_id='$GH'")"
echo "[v4-B] miembros ACTIVOS que faltan en la audiencia de alguna publicación (esperado 0): $($P -c "select count(*) from public.gyste_family_posts fp join public.gyste_post_audience a on a.post_id=fp.post_id join public.gyste_family_members m on m.group_id=fp.group_id and m.left_at is null and m.user_id<>a.owner_id where fp.group_id='$GH' and not (m.user_id = any(a.member_ids))")"
echo "[v4-B] personas que ya NO están y siguen en la audiencia (esperado 0): $($P -c "select count(*) from public.gyste_family_posts fp join public.gyste_post_audience a on a.post_id=fp.post_id cross join unnest(a.member_ids) u(id) where fp.group_id='$GH' and not exists (select 1 from public.gyste_family_members m where m.group_id=fp.group_id and m.user_id=u.id and m.left_at is null)")"
# [v4-E] Traspasar a T (que ya tiene 2 Patios) mientras T crea 2 más a la vez: T nunca pasa de 3.
T=00000000-0000-4000-8000-000000000061; OW=00000000-0000-4000-8000-000000000062
$P -c "$(as $T) select public.gyste_family_create('T1'); select public.gyste_family_create('T2');" >/dev/null
JT=$($P -c "$(as $OW) select public.gyste_family_create('Para T')::text;" | tail -1); GT=$(echo "$JT" | sed 's/.*"id": "\([^"]*\)".*/\1/'); CT=$(echo "$JT" | sed 's/.*"code": "\([^"]*\)".*/\1/')
$P -c "$(as $T) select public.gyste_family_join('$CT');" >/dev/null
AT=$($P -c "select (clock_timestamp()+interval '2 seconds')::text")
( $P -c "$(as $OW) select pg_sleep_until('$AT'); select public.gyste_family_transfer('$GT','$T');" >/dev/null 2>&1 && echo "traspaso ok" || echo "traspaso rechazado" ) &
for k in 3 4; do ( $P -c "$(as $T) select pg_sleep_until('$AT'); select public.gyste_family_create('T$k');" >/dev/null 2>&1 && echo "crear ok" || echo "crear rechazado" ) & done
wait
echo "[v4-E] Patios propios abiertos de T (máximo 3): $($P -c "select count(*) from public.gyste_family_groups where owner_id='$T' and closed_at is null")"
