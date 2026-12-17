#!/usr/bin/env bash
# Builds the local-only APK with an explicitly provided free SDK and local test signer.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_PLATFORM_JAR:?set the Android 35 android.jar path}"
: "${ANDROID_BUILD_TOOLS:?set the Android build tools 35.0.0 directory}"
: "${PILOT_ECJ_JAR:?set the ECJ compiler 3.39.0 JAR path}"
: "${PILOT_TEST_KEYSTORE:?set a test-only signer path outside the repository}"
: "${PILOT_KEYSTORE_PASSWORD:?set the test signer password through the environment}"
out=build/sdk-pilot
mkdir -p "$out"/{res/raw,generated,classes,dex}
cp -R src/main/res/. "$out/res/"
cp ../audio-gyste/timbre-telefonico-r140.mp3 "$out/res/raw/gyste_ring.mp3"
cp ../audio-gyste/timbre-telefonico.LICENSE.txt "$out/res/raw/gyste_ring_license.txt"
"$ANDROID_BUILD_TOOLS/aapt2" compile --dir "$out/res" -o "$out/resources.zip"
sed '1s/<manifest /<manifest package="app.gyste.callpilot" /' src/main/AndroidManifest.xml > "$out/AndroidManifest.xml"
"$ANDROID_BUILD_TOOLS/aapt2" link -I "$ANDROID_PLATFORM_JAR" --manifest "$out/AndroidManifest.xml" \
    --rename-manifest-package app.gyste.callpilot --min-sdk-version 26 --target-sdk-version 35 \
    --version-code 1 --version-name 1.0-pilot --java "$out/generated" -o "$out/unsigned.apk" "$out/resources.zip"
readarray -d '' SOURCES < <(find src/main/java "$out/generated" -name '*.java' -print0)
java -jar "$PILOT_ECJ_JAR" -8 -encoding UTF-8 -bootclasspath "$(dirname "$ANDROID_PLATFORM_JAR")/core-for-system-modules.jar:$ANDROID_PLATFORM_JAR" -d "$out/classes" "${SOURCES[@]}"
readarray -d '' CLASSES < <(find "$out/classes" -name '*.class' -print0)
"$ANDROID_BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_PLATFORM_JAR" --output "$out/dex" "${CLASSES[@]}"
zip -qj "$out/unsigned.apk" "$out/dex/classes.dex"
"$ANDROID_BUILD_TOOLS/zipalign" -f -p 4 "$out/unsigned.apk" "$out/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" sign --ks "$PILOT_TEST_KEYSTORE" --ks-pass env:PILOT_KEYSTORE_PASSWORD \
    --out "$out/gyste-android-timbre-piloto.apk" "$out/aligned.apk"
"$ANDROID_BUILD_TOOLS/apksigner" verify --verbose --print-certs "$out/gyste-android-timbre-piloto.apk"
