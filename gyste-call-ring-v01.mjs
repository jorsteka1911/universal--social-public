// The tone uses the media output already selected by the device. It cannot change Android's system volume.
const incoming = { offsets: [0, .42, .84], sustain: .30, end: .35, tones: [[840, "square", .51], [1260, "sine", .43]] };
const outgoing = { offsets: [0, .56], sustain: .40, end: .46, tones: [[660, "square", .48], [1000, "sine", .46]] };
export const RING_REPEAT_MS = 1650;
export function playCallTone(ctx, nodes, isIncoming) {
  if (!ctx || ctx.state !== "running" || nodes.size) return false;
  const {offsets,sustain,end,tones} = isIncoming ? incoming : outgoing;
  for (const offset of offsets) for (const [hz,type,level] of tones) {
    const at = ctx.currentTime + offset, osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type; osc.frequency.value = hz; osc.connect(gain); gain.connect(ctx.destination);
    gain.gain.setValueAtTime(0,at); gain.gain.linearRampToValueAtTime(level,at+.025);
    gain.gain.setValueAtTime(level,at+sustain); gain.gain.linearRampToValueAtTime(0,at+end);
    nodes.add(osc);
    osc.onended = () => {nodes.delete(osc);osc.disconnect();gain.disconnect();};
    osc.start(at); osc.stop(at+end+.01);
  }
  return true;
}
