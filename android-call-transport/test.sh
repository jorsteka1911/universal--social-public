#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
mapfile -d '' sources < <(find src tests -name '*.java' -print0)
if [[ -n "${PILOT_ECJ_JAR:-}" ]]; then
    java -jar "$PILOT_ECJ_JAR" -17 -encoding UTF-8 -d "$out" "${sources[@]}"
else
    javac --release 17 -encoding UTF-8 -d "$out" "${sources[@]}"
fi
java -cp "$out" app.gyste.calltransport.ReceiverTest
java -cp "$out" app.gyste.calltransport.SupabaseQueryTest
