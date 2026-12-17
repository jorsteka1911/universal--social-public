#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
: "${GYSTE_ORG_JSON_JAR:?Provide the pinned org.json fixture JAR as documented}"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
base=../android-call-transport/src/app/gyste/calltransport/IncomingCallReceiver.java
mapfile -d '' sources < <(find src tests ../android-call-enrollment/src -name '*.java' -print0)
if [[ -n "${PILOT_ECJ_JAR:-}" ]]; then
    java -jar "$PILOT_ECJ_JAR" -17 -encoding UTF-8 -cp "$GYSTE_ORG_JSON_JAR" -d "$out" "$base" "${sources[@]}"
else
    javac --release 17 -encoding UTF-8 -cp "$GYSTE_ORG_JSON_JAR" -d "$out" "$base" "${sources[@]}"
fi
java -cp "$out:$GYSTE_ORG_JSON_JAR" app.gyste.callauth.AuthTest
