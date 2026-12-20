#!/bin/bash
# r183 v3 · [C6] Prueba de solicitudes SIMULTÁNEAS en la base aislada (nunca en producción).
# Uso: bash tests/db/r183-concurrencia.sh <base_aislada_con_r183>   (crea datos ficticios que se quedan en esa copia)
set -u
DB=$1; D=/var/tmp/gystepg; P="psql -h $D -p 5499 -U postgres -d $DB -Atq"
as(){ echo "select set_config('request.jwt.claims', json_build_object('sub','$1','role','authenticated')::text, false); set role authenticated;"; }
# Datos: dueña O con un Patio de 29 miembros; 6 aspirantes; Z para crear; Q dueña sola.
$P <<'SQL' >/dev/null
create temp table t(i int);
insert into auth.users(id,email,aud,role,created_at,updated_at)
select ('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid, 'conc'||i||'@gyste.invalid','authenticated','authenticated',now(),now()
from generate_series(1,60) i on conflict do nothing;
SQL
O=00000000-0000-4000-8000-000000000001
CODE=$($P -c "$(as $O) select public.gyste_family_create('Concurrencia')->>'code';" | tail -1)
for i in $(seq 2 29); do U=00000000-0000-4000-8000-$(printf %012d $i); $P -c "$(as $U) select public.gyste_family_join('$CODE');" >/dev/null; done
echo "miembros antes: $($P -c "select count(*) from public.gyste_family_members m join public.gyste_family_groups g on g.id=m.group_id where g.invite_code='$CODE' and m.left_at is null")"
AT=$($P -c "select (clock_timestamp()+interval '2 seconds')::text")
for i in $(seq 30 35); do U=00000000-0000-4000-8000-$(printf %012d $i)
  ( $P -c "$(as $U) select pg_sleep_until('$AT'); select public.gyste_family_join('$CODE');" >/dev/null 2>&1 && echo ok || echo rechazado ) &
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
for c in $CODES; do ( $P -c "$(as $W) select pg_sleep_until('$AT'); select public.gyste_family_join('$c');" >/dev/null 2>&1 && echo ok || echo rechazado ) & done | sort | uniq -c
wait
echo "[C6c] Patios de W tras 12 uniones simultáneas (máximo 10): $($P -c "select count(*) from public.gyste_family_members where user_id='$W' and left_at is null")"
# Cerrar y unirse a la vez: Q sola cierra mientras R se une
Q=00000000-0000-4000-8000-000000000054; R=00000000-0000-4000-8000-000000000055
J=$($P -c "$(as $Q) select public.gyste_family_create('Cierre')::text;" | tail -1); G=$(echo "$J" | sed 's/.*"id": "\([^"]*\)".*/\1/'); C=$(echo "$J" | sed 's/.*"code": "\([^"]*\)".*/\1/')
AT=$($P -c "select (clock_timestamp()+interval '2 seconds')::text")
( $P -c "$(as $Q) select pg_sleep_until('$AT'); select public.gyste_family_leave('$G');" >/dev/null 2>&1 && echo "cerrar ok" || echo "cerrar rechazado" ) &
( $P -c "$(as $R) select pg_sleep_until('$AT'); select public.gyste_family_join('$C');" >/dev/null 2>&1 && echo "unirse ok" || echo "unirse rechazado" ) &
wait
echo "[C6d] Patio cerrado con alguien activo dentro (esperado 0): $($P -c "select count(*) from public.gyste_family_groups g join public.gyste_family_members m on m.group_id=g.id and m.left_at is null where g.id='$G' and g.closed_at is not null")"
# Expulsar y unirse a la vez sobre la misma persona: el resultado final es coherente (expulsada => no activa)
S=00000000-0000-4000-8000-000000000056
$P -c "$(as $S) select public.gyste_family_join('$CODE');" >/dev/null 2>&1 || true
AT=$($P -c "select (clock_timestamp()+interval '2 seconds')::text")
GC=$($P -c "select id from public.gyste_family_groups where invite_code='$CODE'")
( $P -c "$(as $O) select pg_sleep_until('$AT'); select public.gyste_family_remove('$GC','00000000-0000-4000-8000-000000000002');" >/dev/null 2>&1 && echo "expulsar ok" || echo "expulsar rechazado" ) &
( $P -c "$(as 00000000-0000-4000-8000-000000000002) select pg_sleep_until('$AT'); select public.gyste_family_join('$CODE');" >/dev/null 2>&1 && echo "volver ok" || echo "volver rechazado" ) &
wait
echo "[C6e] expulsada y a la vez activa (esperado 0): $($P -c "select count(*) from public.gyste_family_members where group_id='$GC' and user_id='00000000-0000-4000-8000-000000000002' and left_at is null and left_reason='removed'")"
