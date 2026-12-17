#!/usr/bin/env bash
# API 35 disposable AOSP emulator only. Never run against a physical device.
set -euo pipefail
export LC_ALL=C
apk="$1"
pkg=app.gyste.callpilot
channel=gyste_incoming_pilot_v1
temp=$(mktemp -d)
fail() { printf 'FAIL: %s\n' "$*" >&2; exit 1; }
d() { timeout 12 adb shell "$@"; }
finish() {
  local result=$?
  if ((result != 0)); then
    d dumpsys notification >"$temp/notification.log" || true
    grep -E 'mSoundNotificationKey|gyste.callpilot|gyste_incoming_pilot' "$temp/notification.log" | tail -28 || true
    d dumpsys power | grep -E 'mWakefulness=|Display Power:' || true
    d dumpsys alarm | grep -F -A3 "$pkg" | tail -16 || true
    d logcat -d -t 200 -v brief AndroidRuntime:E NotificationService:V Ringtone:V '*:S' | tail -35 || true
  fi
  rm -rf "$temp"
}
trap finish EXIT

[[ "$(d getprop ro.kernel.qemu | tr -d '\r')" == 1 ]] || fail 'Refusing a non-emulator target'
[[ "$(d getprop ro.build.version.sdk | tr -d '\r')" == 35 ]] || fail 'Expected API 35 emulator'
timeout 30 adb install --no-incremental "$apk"
d pm grant "$pkg" android.permission.POST_NOTIFICATIONS
d cmd statusbar collapse
d cmd notification set_dnd off
d input keyevent KEYCODE_WAKEUP
d wm dismiss-keyguard
d wm size 480x900
d wm density 160
d am start -W -n "$pkg/.MainActivity"

function tap_label() {
  local label="$1" bounds
  d uiautomator dump /data/local/tmp/gyste-qa.xml >/dev/null
  d cat /data/local/tmp/gyste-qa.xml >"$temp/ui.xml"
  bounds=$(python3 - "$temp/ui.xml" "$pkg" "$label" <<'PY'
import re,sys,xml.etree.ElementTree as ET
path,pkg,label=sys.argv[1:]
for node in ET.parse(path).iter('node'):
    attrs=node.attrib
    if attrs.get('package')==pkg and attrs.get('text','').casefold()==label.casefold():
        x1,y1,x2,y2=map(int,re.findall(r'\d+',attrs['bounds']))
        if x1<x2 and y1<y2:
            print((x1+x2)//2,(y1+y2)//2)
            break
else:
    raise SystemExit('Button missing: '+label)
PY
  ) || fail "Could not locate: $label"
  read -r x y <<<"$bounds"
  d input tap "$x" "$y"
}

schedule_verified() {
  local elapsed
  tap_label 'Simular llamada en 10 segundos'
  elapsed=$((SECONDS+5))
  while ((SECONDS < elapsed)); do
    d uiautomator dump /data/local/tmp/gyste-qa.xml >/dev/null
    d cat /data/local/tmp/gyste-qa.xml >"$temp/after-schedule.xml"
    if grep -Fq 'Pulsa Inicio o bloquea la pantalla. La prueba se prepara en 10 segundos' "$temp/after-schedule.xml"; then
      printf 'PASS: pilot UI confirmed its scheduled invitation before leaving foreground\n'
      return 0
    fi
    sleep .25
  done
  fail 'The test button did not schedule an invitation'
}
snapshot() { d dumpsys notification --noredact >"$temp/notification.log"; }
active_pilot_records() {
  awk '/Notification List:/{active=1; next} active && /^  [^ ]/ && !/NotificationRecord/{exit} active && /NotificationRecord.*pkg=app[.]gyste[.]callpilot/{print}' "$temp/notification.log"
}
capture_audio_evidence() {
  # Android's notification service submits a ringtone; this secondary snapshot
  # looks for a live audio playback record rather than a declared audio attribute.
  d dumpsys audio >"$temp/audio.log"
  if grep -Ei 'state:started.*USAGE_NOTIFICATION_RINGTONE|USAGE_NOTIFICATION_RINGTONE.*state:started' "$temp/audio.log"; then
    printf 'EVIDENCE: Android reports a started ringtone player (emulated audio, not physical)\n'
  else
    printf 'EVIDENCE NOT AVAILABLE: no started ringtone player in Android audio snapshot\n'
  fi
}
sound_key() {
  sed -n 's/^[[:space:]]*mSoundNotificationKey=//p' "$temp/notification.log" | tr -d '\r'
}
capture_pcm() {
  local mode="$1" offset=0
  [[ -n "${GYSTE_VIRTUAL_WAV:-}" ]] || return 0
  [[ ! -f "$GYSTE_VIRTUAL_WAV" ]] || offset=$(stat -c '%s' "$GYSTE_VIRTUAL_WAV")
  sleep 3
  python3 - "$GYSTE_VIRTUAL_WAV" "$offset" "$mode" <<'PY'
import array, math, pathlib, struct, sys
file, offset, mode = pathlib.Path(sys.argv[1]), int(sys.argv[2]), sys.argv[3]
data = file.read_bytes() if file.exists() else b''
if not data and mode == 'silence':
    print('CONTROL: no WAV output while idle (not measured acoustic silence)')
    raise SystemExit(0)
assert len(data)>=44 and data[:4]==b'RIFF' and data[8:16]==b'WAVEfmt ', 'Expected QEMU PCM WAV'
pcm_format, channels, hz = struct.unpack_from('<HHI', data, 20)
bits, = struct.unpack_from('<H', data, 34)
assert pcm_format==1 and bits==16 and channels in (1, 2), 'Unexpected QEMU PCM format'
assert data[36:40]==b'data', 'Expected canonical QEMU WAV stream'
samples=array.array('h')
start=max(44, offset)
samples.frombytes(data[start:start+((len(data)-start)//2*2)])
if not samples and mode == 'silence':
    print('CONTROL: no new PCM while idle (not measured acoustic silence)')
    raise SystemExit(0)
assert len(samples) >= hz*channels//2, f'Incomplete capture: {len(samples)} samples'
rms=math.sqrt(sum(x*x for x in samples)/len(samples))
if mode=='silence':
    assert rms<=16, f'Quiet control unexpectedly played audio: RMS {rms:.1f}'
else:
    assert rms>=64, f'No ringtone PCM reached the virtual sink: RMS {rms:.1f}'
print(f'PASS: virtual output {mode}, {len(samples)} samples, RMS {rms:.1f} (no physical speaker)')
PY
}
wait_for_home() {
  local until=$((SECONDS+5)) resumed
  while ((SECONDS < until)); do
    resumed=$(d dumpsys activity activities | sed -n '/topResumedActivity=/p')
    [[ -n "$resumed" && "$resumed" != *"$pkg"* ]] && return 0
    sleep .2
  done
  fail 'The emulator did not reach Launcher after Home'
}
wait_for_sleep() {
  local until=$((SECONDS+5))
  while ((SECONDS < until)); do
    d dumpsys power >"$temp/power.log"
    grep -q 'mWakefulness=Asleep' "$temp/power.log" && return 0
    sleep .2
  done
  fail 'Display did not go to sleep before the alert'
}
wait_for_ring() {
  local key end=$((SECONDS+22))
  while ((SECONDS < end)); do
    if ! snapshot; then sleep 1; continue; fi
    key=$(sound_key)
    if [[ "$key" == *"|$pkg|"* ]]; then
      printf '%s\n' "$key"
      return 0
    fi
    sleep .5
  done
  fail 'Android never reported this pilot as the current sound notification'
}

assert_ring() {
  local key="$1"
  awk -v key="$key" 'index($0,key) && /NotificationRecord/{found=1} END{exit !found}' "$temp/notification.log" ||
    fail 'The sound notification key has no corresponding NotificationRecord'
  grep -Fq 'android.resource://app.gyste.callpilot/raw/gyste_ring' "$temp/notification.log" ||
    fail 'The expected bundled ringtone URI is absent'
  grep -Fq "$channel" "$temp/notification.log" || fail 'The pilot channel is absent'
}

wait_for_ring_stop() {
  local limit="$1"
  local end=$((SECONDS+limit))
  while ((SECONDS < end)); do
    if ! snapshot; then sleep 1; continue; fi
    if [[ "$(sound_key)" != *"|$pkg|"* ]] &&
       [[ -z "$(active_pilot_records)" ]]; then
      return 0
    fi
    sleep .5
  done
  fail 'Android still owns a sound/notification for the pilot'
}

snapshot
[[ "$(sound_key)" != *"|$pkg|"* ]] || fail 'Unexpected existing sound'
capture_pcm silence
d am start -W -n "$pkg/.MainActivity"
schedule_verified
d input keyevent KEYCODE_HOME
wait_for_home
background_key=$(wait_for_ring)
assert_ring "$background_key"
capture_pcm background
capture_audio_evidence
printf 'PASS: Android reported pilot sound in background; key=%s\n' "$background_key"
wait_for_ring_stop 38
printf 'PASS: Android cleared the background alert at its deadline\n'

d input keyevent KEYCODE_WAKEUP
d wm dismiss-keyguard
d am start -W -n "$pkg/.MainActivity"
schedule_verified
d input keyevent KEYCODE_HOME
d input keyevent KEYCODE_SLEEP
wait_for_sleep
locked_key=$(wait_for_ring)
[[ "$locked_key" != "$background_key" ]] || fail 'Reused previous alert identity'
assert_ring "$locked_key"
capture_pcm display-off
capture_audio_evidence
printf 'PASS: Android reported the new pilot sound after display sleep; key=%s\n' "$locked_key"
wait_for_ring_stop 38
printf 'PASS: Android cleared the display-off alert at its deadline\n'
printf 'Device scope: emulated Android; local scheduled invitation; activity backgrounded, not force-stopped. No physical speaker, FCM, or remote call.\n'
