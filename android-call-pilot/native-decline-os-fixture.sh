#!/usr/bin/env bash
# Run only against the dedicated local API 35 emulator. The target contains no live config.
set -euo pipefail
export LC_ALL=C
apk="$1"
test_apk="$2"
pkg=app.gyste.callpilot.nativeqa
[[ "$(adb shell getprop ro.kernel.qemu | tr -d '\r')" == 1 ]] || { echo 'Refusing physical Android'; exit 1; }
[[ "$(adb shell getprop ro.build.version.sdk | tr -d '\r')" == 35 ]] || { echo 'Expected emulator API 35'; exit 1; }
timeout 30 adb install "$apk"
timeout 30 adb install -t "$test_apk"
adb shell pm grant "$pkg" android.permission.POST_NOTIFICATIONS
adb shell cmd notification set_dnd off
# Emulator-only lab setup, after verifying the QEMU guard above.
adb shell cmd appops set "$pkg" android:use_full_screen_intent allow
adb shell locksettings set-pin 8064 | grep -i 'pin set'
trap 'adb shell locksettings clear --old 8064 >/dev/null 2>&1 || true' EXIT
adb shell settings --user 0 put secure lock_screen_lock_after_timeout 0
adb shell input keyevent KEYCODE_SLEEP
until_sleep=$((SECONDS+8))
while [[ "$(adb shell dumpsys power || true)" != *"mWakefulness=Asleep"* ]]; do
  ((SECONDS < until_sleep)) || { echo 'Display stayed awake'; exit 1; }
  sleep .3
done
timeout 70 adb shell am instrument -w "$pkg.test/app.gyste.callpilot.NativeDeclineOsProbe" |    tee "$RUNNER_TEMP/gyste-native-decline-instrument.log"
grep -Fq 'GYSTE_NATIVE_DECLINE_OS_PROBE PASS:' "$RUNNER_TEMP/gyste-native-decline-instrument.log"
! grep -Fq 'GYSTE_NATIVE_DECLINE_OS_PROBE FAIL:' "$RUNNER_TEMP/gyste-native-decline-instrument.log"
