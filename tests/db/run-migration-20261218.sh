#!/usr/bin/env bash
# Prueba aislada de la migración 20261218230000 en un PostgreSQL local (nunca toca producción).
# Uso: PGHOST=<socket> PGPORT=<puerto> PGUSER=postgres bash tests/db/run-migration-20261218.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
M=supabase/migrations/20261218230000_gyste_fk_indexes_search_path.sql
R=supabase/rollback/20261218230000_gyste_fk_indexes_search_path.down.sql
OUT=$(mktemp -d)
CAT="select string_agg(indexrelid::regclass::text,',' order by indexrelid::regclass::text) from pg_index i join pg_class c on c.oid=i.indrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','gyste_private') union all select string_agg(proname||'='||coalesce(array_to_string(proconfig,';'),'-'),',' order by proname) from pg_proc where pronamespace='public'::regnamespace"
COUNTS="select string_agg(relname||'='||n_live_tup,',' order by relname) from pg_stat_user_tables"
ROWS="select (select count(*) from gyste_notifications)||','||(select count(*) from gyste_messages)||','||(select count(*) from gyste_follows)||','||(select count(*) from reactions)||','||(select count(*) from gyste_push_subscriptions)"
fresh(){ dropdb --if-exists "$1"; createdb "$1"; psql -q -v ON_ERROR_STOP=1 -d "$1" -f tests/db/replica-20261218.sql >/dev/null; }
q(){ psql -X -tA -v ON_ERROR_STOP=1 -d "$1" -c "$2"; }

fresh mig_a; q mig_a "$CAT" > $OUT/cat_a; psql -X -q -d mig_a -f tests/db/behaviour-20261218.sql > $OUT/a.txt

fresh mig_b; before=$(q mig_b "$ROWS")
start=$(date +%s%N); psql -X -q -1 -v ON_ERROR_STOP=1 -d mig_b -f $M; ms=$(( ($(date +%s%N)-start)/1000000 ))
after=$(q mig_b "$ROWS"); q mig_b "$CAT" > $OUT/cat_b
psql -X -q -1 -v ON_ERROR_STOP=1 -d mig_b -f $M   # segunda vez: debe ser inocua (idempotente)
psql -X -q -d mig_b -f tests/db/behaviour-20261218.sql > $OUT/b.txt

fresh mig_c; psql -X -q -1 -v ON_ERROR_STOP=1 -d mig_c -f $M; psql -X -q -1 -v ON_ERROR_STOP=1 -d mig_c -f $R
q mig_c "$CAT" > $OUT/cat_c; psql -X -q -d mig_c -f tests/db/behaviour-20261218.sql > $OUT/c.txt

# bloqueo: otra sesión ocupa gyste_messages; la migración debe abandonar en ~3 s sin aplicar nada
fresh mig_d
psql -X -q -d mig_d -c "begin; lock table gyste_messages in access exclusive mode; select pg_sleep(12); commit;" & holder=$!
sleep 1; start=$(date +%s%N)
if psql -X -q -1 -v ON_ERROR_STOP=1 -d mig_d -f $M 2>$OUT/lock.err; then lock="NO abandonó"; else lock="abandonó: $(grep -o 'lock timeout' $OUT/lock.err | head -1)"; fi
lockms=$(( ($(date +%s%N)-start)/1000000 )); wait $holder
lockcat=$(q mig_d "$CAT" | head -1)

echo "== casos de comportamiento: $(wc -l < $OUT/a.txt)"
diff -u $OUT/a.txt $OUT/b.txt >/dev/null && echo "PASA antes = después de migrar" || { echo "FALLA antes != después"; diff -u $OUT/a.txt $OUT/b.txt; exit 1; }
diff -u $OUT/a.txt $OUT/c.txt >/dev/null && echo "PASA antes = después de revertir" || { echo "FALLA tras revertir"; exit 1; }
[ "$before" = "$after" ] && echo "PASA filas intactas ($before)" || { echo "FALLA filas $before -> $after"; exit 1; }
diff -q $OUT/cat_a $OUT/cat_c >/dev/null && echo "PASA reversión deja el catálogo exactamente como estaba" || { echo "FALLA catálogo tras revertir"; diff $OUT/cat_a $OUT/cat_c; exit 1; }
[ "$lockcat" = "$(head -1 $OUT/cat_a)" ] && echo "PASA con tabla ocupada: $lock en ${lockms} ms, sin cambios parciales" || { echo "FALLA bloqueo: $lock"; exit 1; }
echo "INFO duración de la migración: ${ms} ms"
grep -c "_idx" <<<"$(head -1 $OUT/cat_b | tr ',' '\n')" | sed 's/^/INFO índices *_idx tras migrar: /'
sed -n 2p $OUT/cat_b | tr ',' '\n' | grep gyste_ | sed 's/^/INFO /'
echo "--- salida de los casos (idéntica en las tres fases) ---"; cat $OUT/a.txt
