# GYSTE Smart Connection v1

The existing call engine keeps signaling, camera control and bounded ICE recovery. This module adds per-peer adaptation. No runtime package, relay service, external request or database change.

- Every three seconds during an active call, examine the selected ICE pair and supported RTP stats. Loss uses positive per-stream deltas, not lifetime ratios; missing counters or resets are not zero loss.
- After two consecutive adverse samples, lower outgoing video bitrate, frame rate and resolution. A sustained critical link can pause video transmission while leaving the microphone, mute control and audio sender untouched. After five healthy samples with available bandwidth and RTT evidence, restore one level.
- Prefer Opus where the browser exposes codec preferences, retain all other codecs, and preserve native negotiation of resilience options; do not rewrite SDP.
- Online and connection-change events are hints only. Reuse existing ICE restart role, delay and retry bounds for unhealthy links. Do not restart a healthy connection merely because the network hint changed.
- Browser freeze statistics remain diagnostic. The existing camera watchdog ignores intentional video suspensions so it does not reacquire the camera during audio-only degradation. This is not a guarantee against freezes.
- The current service uses STUN, not TURN. The module can display/use candidate types without recording IP addresses. A relay must be scoped, authorized and tested separately before any infrastructure change.

## Test evidence for the candidate

Run `node --test tests/*.test.mjs` and `node --test tests/smart-connection.test.mjs`. Controlled test reports cover bandwidth (120/60 kbps), RTT (650/1300 ms), jitter (60/90 ms), packet loss (8/18%), recovery, stats resets, bounded ICE planning, rejection of parameter writes and prevention of accidental microphone changes.

A local mobile-sized Chromium run supplied controlled reports to a real browser RTP sender: the sender entered video-paused mode and reduced its parameters, restored afterward, and left the audio track enabled and live. Opus was present in the generated SDP. This does not transmit RTP through an impaired link. To release as a verified network improvement, test audio delivery and continuity between two endpoints under real packet impairment and at least one device handoff. No claim is made about Spain–Cuba, background Android or TURN coverage.

References: [W3C RTP statistics](https://www.w3.org/TR/webrtc-stats/), [W3C WebRTC API](https://www.w3.org/TR/webrtc/), [WebRTC TURN overview](https://webrtc.org/getting-started/turn-server), [Opus RTP format and negotiation](https://www.rfc-editor.org/rfc/rfc7587.html).
