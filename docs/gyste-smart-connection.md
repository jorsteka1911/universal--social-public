# GYSTE Smart Connection v1

The existing call engine keeps signaling, camera control and bounded ICE recovery. This module adds per-peer adaptation. No runtime package, relay service, external request or database change.

- Every 2.5 seconds during an active call, examine the selected ICE pair and supported RTP stats. Loss uses positive per-stream deltas, not lifetime ratios. Fresh remote-inbound RTCP reports measure upstream audio at the receiver; use their bounded interval loss when cumulative counts are not reported. Missing, stale or reset counters are not evidence of zero loss.
- After two consecutive adverse samples, lower outgoing video bitrate, frame rate and resolution. A sustained critical link can pause video transmission while leaving the microphone, mute control and audio sender untouched. After four healthy samples with sufficient bandwidth and RTT, restore one level. In audio-only mode, five measured clean audio intervals allow a low-video probe even when the bandwidth estimate is absent or stale. Hold the low video level while audio stays clean instead of bouncing back to audio-only merely because that estimate is low.
- Prefer Opus where the browser exposes codec preferences, retain all other codecs, and preserve native negotiation of resilience options; do not rewrite SDP.
- Online and connection-change events are hints only. Reuse existing ICE restart role, delay and retry bounds for unhealthy links. Do not restart a healthy connection merely because the network hint changed.
- Browser freeze statistics remain diagnostic. The existing camera watchdog ignores intentional video suspensions so it does not reacquire the camera during audio-only degradation. This is not a guarantee against freezes.
- The current service uses STUN, not TURN. The module can display/use candidate types without recording IP addresses. A relay must be scoped, authorized and tested separately before any infrastructure change.

## Test evidence for the candidate

Run `node --test tests/*.test.mjs` and `node --test tests/smart-connection.test.mjs`. Controlled test reports cover bandwidth (120/60 kbps), RTT (650/1300 ms), jitter (60/90 ms), packet loss (8/18%), recovery, stats resets, bounded ICE planning, rejection of parameter writes and prevention of accidental microphone changes.

A local mobile-sized Chromium run supplied controlled reports to a real browser RTP sender: the sender entered video-paused mode and reduced its parameters, restored afterward, and left the audio track enabled and live. Opus was present in the generated SDP. The synthetic sender check alone does not transmit RTP through an impaired link.

## Local packets under impairment

`qa/smart-connection-network.cjs` uses real Chromium RTCPeerConnections, synthetic audio/video, a mocked app signaling backend, and a loopback UDP proxy that actually delays, limits and discards encrypted media packets. It never uses the production server or a real account. Run from repo root with Playwright and @sparticuz/chromium installed in an isolated QA checkout:

- `node qa/smart-connection-network.cjs` (both directions)
- `NET_MODE=asym node qa/smart-connection-network.cjs` (one direction)
- `NET_MODE=disconnect node qa/smart-connection-network.cjs` (10-second total blackout)
- `NET_MODE=camera node qa/smart-connection-network.cjs` (turn video off, swap camera, turn it on)
- Baseline: `git show e560cfb:gyste-calls-v02.mjs > engine-original.mjs`, then `CASES='[[0,"chat"]]' node qa/smart-connection-network.cjs`. Remove the temporary baseline file after the check.

In one matched ~18-second symmetric case (80 kbps queue cap per direction, 360 ms added one-way, one in seven media packets dropped plus overflow), r122 received 757 and 756 audio packets; this candidate received 757 and 762. Both had incoming audio in every sampled interval. This is **similar audio continuity under this test**, not evidence of better sound quality. Decoded video fell from 233/233 frames (r122) to 87/79 as the candidate protected audio. Both pictures resumed in low video mode about 21 seconds after clearing the impairment. In the one-way case the receiving side recorded 139 lost audio packets while its peer recorded zero local losses; both sides had incoming audio through each sampled interval, and moving pictures returned about 18 seconds after the impairment cleared. Times are sampled, not guarantees.

After a ten-second blackout the existing ICE mechanism issued one restart and real receive counters advanced at both ends again. This is a controlled link interruption, not an actual Android Wi-Fi/4G/5G switch. Camera smoke: turning video off, flipping and turning it on changed the camera track, preserved the microphone track, and resumed received video frames. Do not equate packet counters with absence of audible dropouts. Physical Android, Spain–Cuba and relay coverage remain unverified.

## TURN and incoming ring

coturn can be tested on a disposable existing computer for no service spend; production hosting and traffic are not free by definition. A hosted free allowance is not a guaranteed spend cap. Do not activate a meter or deploy static browser credentials. Require authorized, short-lived credentials and verify the selected relay candidate in a relay-only laboratory test before discussing a production fallback.

The incoming seven-pulse in-app ringtone is a separate QA change and is not included in this branch. Web autoplay and Android system notifications are independent: no portable custom continuous ringtone on the lock screen is promised.

References: [W3C RTP statistics](https://www.w3.org/TR/webrtc-stats/), [W3C WebRTC API](https://www.w3.org/TR/webrtc/), [WebRTC TURN overview](https://webrtc.org/getting-started/turn-server), [Opus RTP format and negotiation](https://www.rfc-editor.org/rfc/rfc7587.html).
