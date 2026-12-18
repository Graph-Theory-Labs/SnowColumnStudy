// The sounds of the snow giving way, made on the spot with Web Audio (no recordings): the "whumpf" of a weak layer
// collapsing under a slab, and the hiss of a crack running. Started only from a click (the load test's button), as
// browsers ask. Off with ?sound=0.

let ctx: AudioContext | null = null;
const off = new URLSearchParams(location.search).get("sound") === "0";

function audio(): AudioContext | null {
  if (off || typeof AudioContext === "undefined") return null;
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Brown noise (a random walk), the body of a deep, soft sound. */
function brown(a: AudioContext, seconds: number): AudioBuffer {
  const n = Math.max(1, Math.floor(a.sampleRate * seconds));
  const b = a.createBuffer(1, n, a.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
    d[i] = last * 3.5;
  }
  return b;
}

/** A whumpf: a weak layer collapsing under the slab over a wide area. Deeper and longer for a bigger collapse
 * (`size` 0 to 1), heard `delay` seconds from now. */
export function whumpf(size = 0.6, delay = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const dur = 0.5 + 0.5 * size;
  const src = a.createBufferSource();
  src.buffer = brown(a, dur + 0.2);
  const lp = a.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.setValueAtTime(260, t);
  lp.frequency.exponentialRampToValueAtTime(70, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.9 * (0.5 + 0.5 * size), t + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(lp).connect(g).connect(a.destination);
  // the thump under it: a low tone dropping in pitch
  const o = a.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(70, t);
  o.frequency.exponentialRampToValueAtTime(35, t + 0.35);
  const og = a.createGain();
  og.gain.setValueAtTime(0.0001, t);
  og.gain.exponentialRampToValueAtTime(0.7 * (0.4 + 0.6 * size), t + 0.02);
  og.gain.exponentialRampToValueAtTime(0.0001, t + 0.45);
  o.connect(og).connect(a.destination);
  src.start(t);
  src.stop(t + dur + 0.2);
  o.start(t);
  o.stop(t + 0.5);
}

/** A crack running through the snow: a short, dry hiss, `seconds` long. */
export function crackHiss(seconds = 0.25, delay = 0) {
  const a = audio();
  if (!a) return;
  const t = a.currentTime + delay;
  const n = Math.floor(a.sampleRate * seconds);
  const b = a.createBuffer(1, n, a.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
  const src = a.createBufferSource();
  src.buffer = b;
  const bp = a.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 2400;
  bp.Q.value = 0.8;
  const g = a.createGain();
  g.gain.value = 0.18;
  src.connect(bp).connect(g).connect(a.destination);
  src.start(t);
}
