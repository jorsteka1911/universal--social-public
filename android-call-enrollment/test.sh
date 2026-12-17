#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
base=../android-call-transport/src/app/gyste/calltransport/IncomingCallReceiver.java
mapfile -d '' sources < <(find src tests -name '*.java' -print0)
if [[ -n "${PILOT_ECJ_JAR:-}" ]]; then
    java -jar "$PILOT_ECJ_JAR" -17 -encoding UTF-8 -d "$out" "$base" "${sources[@]}"
else
    javac --release 17 -encoding UTF-8 -d "$out" "$base" "${sources[@]}"
fi
java -cp "$out" app.gyste.callenrollment.EnrollmentTest
java -cp "$out" app.gyste.callenrollment.RegistryTest
