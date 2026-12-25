/**
 * Studio-warm zero-asset Web Audio sound engine for Twiggy Genie.
 * Master bus: soft DynamicsCompressor + subtle stereo room ConvolverNode reverb so every bell,
 * harp, marimba, singing bowl, shell crack, sizzle, and teacup clink sounds organic & tactile
 * — zero harsh sawtooth/square buzzers, zero external audio files, 0ms latency.
 */
export type SoundKind =
  | "select"
  | "add"
  | "save"
  | "order"
  | "remove"
  | "block"
  | "toggle_on"
  | "toggle_off"
  | "tick"
  | "chat_send"
  | "genie_question"
  | "genie_reply";

const STORAGE_KEY = "twiggy_sfx_enabled_v1";

let audioCtx: AudioContext | null = null;
let noiseBuf: AudioBuffer | null = null;
let masterBus: AudioNode | null = null;
let reverbBus: AudioNode | null = null;
let lastTickAt = 0;

export function isSfxEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(STORAGE_KEY) !== "false";
  } catch {
    return true;
  }
}

export function setSfxEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "true" : "false");
  } catch {
    // ignore storage errors
  }
}

function createRoomImpulse(ctx: AudioContext, durationSec = 0.65, decay = 3.1): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * durationSec);
  const impulse = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // Gentle pre-filtered warm velvet tail (no metallic hiss)
      const white = Math.random() * 2 - 1;
      lp = lp * 0.65 + white * 0.35;
      data[i] = lp * Math.pow(1 - t, decay);
    }
  }
  return impulse;
}

function getEngine(): { ctx: AudioContext; dry: AudioNode; wet: AudioNode } | null {
  if (typeof window === "undefined") return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();

    // Soft mastering limiter/compressor
    const comp = audioCtx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 18;
    comp.ratio.value = 3.5;
    comp.attack.value = 0.004;
    comp.release.value = 0.14;

    const masterGain = audioCtx.createGain();
    masterGain.gain.value = 0.92;
    comp.connect(masterGain);
    masterGain.connect(audioCtx.destination);

    // Subtle stereo warm room reverb send
    const convolver = audioCtx.createConvolver();
    convolver.buffer = createRoomImpulse(audioCtx, 0.72, 3.0);
    const wetGain = audioCtx.createGain();
    wetGain.gain.value = 0.24;
    convolver.connect(wetGain);
    wetGain.connect(comp);

    masterBus = comp;
    reverbBus = convolver;
  }
  if (audioCtx.state === "suspended") {
    void audioCtx.resume().catch(() => {});
  }
  return { ctx: audioCtx, dry: masterBus!, wet: reverbBus! };
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 0.8);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

function route(node: AudioNode, dry: AudioNode, wet: AudioNode, sendAmt = 0.25) {
  node.connect(dry);
  if (sendAmt > 0) {
    const s = node.context.createGain();
    s.gain.value = sendAmt;
    node.connect(s);
    s.connect(wet);
  }
}

/* ─────────────────────────── Instrument Primitives ─────────────────────────── */

/** Warm plucked string / kalimba / harp note with lowpass brightness decay */
function playPluck(
  ctx: AudioContext,
  dry: AudioNode,
  wet: AudioNode,
  freq: number,
  offset: number,
  dur: number,
  gain = 0.14,
  send = 0.35
) {
  const t = ctx.currentTime + offset;
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const g = ctx.createGain();

  osc1.type = "triangle";
  osc1.frequency.setValueAtTime(freq, t);
  osc2.type = "sine";
  osc2.frequency.setValueAtTime(freq * 2.0, t);

  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.28, t);
  g2.gain.exponentialRampToValueAtTime(0.001, t + dur * 0.45);

  lp.type = "lowpass";
  lp.frequency.setValueAtTime(Math.min(7200, freq * 6.5), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.6), t + dur);

  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  osc1.connect(lp);
  osc2.connect(g2);
  g2.connect(lp);
  lp.connect(g);
  route(g, dry, wet, send);

  osc1.start(t);
  osc2.start(t);
  osc1.stop(t + dur + 0.03);
  osc2.stop(t + dur + 0.03);
}

/** Resonant metallic / ceramic / temple bell using authentic overtone partials */
function playBell(
  ctx: AudioContext,
  dry: AudioNode,
  wet: AudioNode,
  baseFreq: number,
  offset: number,
  dur: number,
  gain = 0.12,
  partials: Array<[ratio: number, amp: number, decayMult: number]> = [
    [1, 1.0, 1.0],
    [2.0, 0.42, 0.65],
    [2.756, 0.28, 0.48],
    [4.07, 0.14, 0.3],
  ],
  send = 0.45
) {
  const t = ctx.currentTime + offset;
  const master = ctx.createGain();
  master.gain.value = gain;
  route(master, dry, wet, send);

  for (const [ratio, amp, dMult] of partials) {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(baseFreq * ratio, t);
    const pDur = Math.max(0.06, dur * dMult);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + pDur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + pDur + 0.03);
  }
}

/** Warm wooden marimba / xylophone bar (fundamental + 3.99x woody attack transient) */
function playMarimba(
  ctx: AudioContext,
  dry: AudioNode,
  wet: AudioNode,
  freq: number,
  offset: number,
  dur = 0.24,
  gain = 0.16,
  send = 0.25
) {
  const t = ctx.currentTime + offset;
  const fund = ctx.createOscillator();
  const over = ctx.createOscillator();
  const gf = ctx.createGain();
  const go = ctx.createGain();

  fund.type = "sine";
  fund.frequency.setValueAtTime(freq, t);
  over.type = "sine";
  over.frequency.setValueAtTime(freq * 3.99, t);

  gf.gain.setValueAtTime(0.0001, t);
  gf.gain.linearRampToValueAtTime(gain, t + 0.004);
  gf.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  go.gain.setValueAtTime(0.0001, t);
  go.gain.linearRampToValueAtTime(gain * 0.32, t + 0.002);
  go.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.065, dur * 0.25));

  fund.connect(gf);
  over.connect(go);
  route(gf, dry, wet, send);
  route(go, dry, wet, send * 0.5);

  fund.start(t);
  over.start(t);
  fund.stop(t + dur + 0.03);
  over.stop(t + 0.09);
}

/** Soft velvety Rhodes-style electric piano chord note (warm sine + faint 2nd harmonic) */
function playEPiano(
  ctx: AudioContext,
  dry: AudioNode,
  wet: AudioNode,
  freq: number,
  offset: number,
  dur: number,
  gain = 0.068,
  send = 0.38
) {
  const t = ctx.currentTime + offset;
  const osc = ctx.createOscillator();
  const tine = ctx.createOscillator();
  const gt = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  const g = ctx.createGain();

  osc.type = "sine";
  osc.frequency.setValueAtTime(freq, t);
  tine.type = "triangle";
  tine.frequency.setValueAtTime(freq * 2, t);

  gt.gain.setValueAtTime(0.18, t);
  gt.gain.exponentialRampToValueAtTime(0.001, t + 0.14);

  lp.type = "lowpass";
  lp.frequency.setValueAtTime(2200, t);

  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  osc.connect(lp);
  tine.connect(gt);
  gt.connect(lp);
  lp.connect(g);
  route(g, dry, wet, send);

  osc.start(t);
  tine.start(t);
  osc.stop(t + dur + 0.04);
  tine.stop(t + dur + 0.04);
}

/** Warm pitch-gliding sine voice (pops, bloops, cute cartoon glides, coin falls) */
function playGlide(
  ctx: AudioContext,
  dry: AudioNode,
  wet: AudioNode,
  fStart: number,
  fEnd: number,
  offset: number,
  dur: number,
  gain = 0.14,
  type: OscillatorType = "sine",
  send = 0.2
) {
  const t = ctx.currentTime + offset;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  osc.type = type;
  osc.frequency.setValueAtTime(Math.max(40, fStart), t);
  osc.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), t + dur);

  lp.type = "lowpass";
  lp.frequency.setValueAtTime(type === "sine" ? 6000 : 2400, t);

  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + Math.min(0.012, dur * 0.2));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  osc.connect(lp);
  lp.connect(g);
  route(g, dry, wet, send);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

/** Filtered noise texture (air whoosh, pour, sizzle, shake, snap) */
function playFilteredNoise(
  ctx: AudioContext,
  dry: AudioNode,
  wet: AudioNode,
  fStart: number,
  fEnd: number,
  offset: number,
  dur: number,
  gain = 0.09,
  filterType: BiquadFilterType = "bandpass",
  q = 2.0,
  attack = 0.005,
  send = 0.18
) {
  const t = ctx.currentTime + offset;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  // Start at a random offset so rapid cracks never sound identical
  const startPos = Math.random() * 0.35;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(Math.max(90, fStart), t);
  if (fEnd !== fStart) {
    filter.frequency.exponentialRampToValueAtTime(Math.max(90, fEnd), t + dur);
  }
  filter.Q.setValueAtTime(q, t);

  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);

  src.connect(filter);
  filter.connect(g);
  route(g, dry, wet, send);
  src.start(t, startPos, dur + 0.03);
  src.stop(t + dur + 0.04);
}

/** Realistic multi-micro-impulse acoustic crack/crunch texture */
function playCrackSequence(
  ctx: AudioContext,
  dry: AudioNode,
  wet: AudioNode,
  hits: Array<{ t: number; f: number; dur: number; g: number; q?: number; bodyF?: number }>
) {
  for (const h of hits) {
    playFilteredNoise(ctx, dry, wet, h.f, h.f * 0.55, h.t, h.dur, h.g, "bandpass", h.q ?? 3.2, 0.002, 0.12);
    if (h.bodyF) {
      playGlide(ctx, dry, wet, h.bodyF, h.bodyF * 0.58, h.t, Math.max(0.025, h.dur * 1.4), h.g * 0.28, "triangle", 0.08);
    }
  }
}

/* ─────────────────────────── Core UI & Chat Mood Sounds ─────────────────────────── */

export function playSound(kind: SoundKind): void {
  if (!isSfxEnabled()) return;
  const eng = getEngine();
  if (!eng) return;
  const { ctx, dry, wet } = eng;

  switch (kind) {
    case "select":
      // Warm soft wooden marimba tap
      playMarimba(ctx, dry, wet, 587.33, 0, 0.11, 0.11, 0.18);
      break;
    case "tick": {
      const nowMs = Date.now();
      if (nowMs - lastTickAt < 75) return;
      lastTickAt = nowMs;
      playMarimba(ctx, dry, wet, 784, 0, 0.055, 0.065, 0.1);
      break;
    }
    case "add":
      // Appetizing cheerful bubble pop + warm ascending marimba
      playGlide(ctx, dry, wet, 340, 740, 0, 0.075, 0.11, "sine", 0.15);
      playMarimba(ctx, dry, wet, 523.25, 0.02, 0.18, 0.11, 0.25);
      playMarimba(ctx, dry, wet, 659.25, 0.075, 0.2, 0.12, 0.28);
      playPluck(ctx, dry, wet, 783.99, 0.13, 0.26, 0.1, 0.35);
      break;
    case "save":
      // Confident sunlit Gmaj7 resolution chime
      playEPiano(ctx, dry, wet, 392.0, 0, 0.42, 0.08, 0.35);
      playEPiano(ctx, dry, wet, 493.88, 0.05, 0.4, 0.075, 0.35);
      playEPiano(ctx, dry, wet, 587.33, 0.1, 0.42, 0.075, 0.38);
      playBell(ctx, dry, wet, 783.99, 0.14, 0.5, 0.08, [[1, 1, 1], [2, 0.3, 0.5]], 0.45);
      break;
    case "order":
      // Joyful celebration fanfare (warm celesta + marimba swell, never harsh!)
      playMarimba(ctx, dry, wet, 523.25, 0, 0.22, 0.12, 0.3);
      playMarimba(ctx, dry, wet, 659.25, 0.075, 0.24, 0.12, 0.32);
      playMarimba(ctx, dry, wet, 783.99, 0.15, 0.26, 0.12, 0.35);
      playPluck(ctx, dry, wet, 1046.5, 0.22, 0.52, 0.12, 0.48);
      playBell(ctx, dry, wet, 1318.5, 0.28, 0.55, 0.07, [[1, 1, 1], [2, 0.25, 0.5]], 0.55);
      break;
    case "remove":
      // Soft descending wooden thock
      playMarimba(ctx, dry, wet, 392, 0, 0.1, 0.1, 0.14);
      playGlide(ctx, dry, wet, 310, 190, 0.04, 0.1, 0.09, "sine", 0.1);
      break;
    case "block":
      // Firm, polite muted double wooden knock (protective shield — zero harsh buzz!)
      playMarimba(ctx, dry, wet, 210, 0, 0.12, 0.16, 0.14);
      playMarimba(ctx, dry, wet, 168, 0.11, 0.16, 0.15, 0.16);
      playFilteredNoise(ctx, dry, wet, 650, 320, 0, 0.045, 0.06, "bandpass", 1.8, 0.002, 0.08);
      break;
    case "toggle_on":
      playFilteredNoise(ctx, dry, wet, 2400, 1400, 0, 0.025, 0.055, "bandpass", 2.5, 0.001, 0.08);
      playPluck(ctx, dry, wet, 659.25, 0.015, 0.18, 0.09, 0.28);
      break;
    case "toggle_off":
      playFilteredNoise(ctx, dry, wet, 1500, 800, 0, 0.025, 0.05, "bandpass", 2.5, 0.001, 0.08);
      playPluck(ctx, dry, wet, 440, 0.015, 0.16, 0.085, 0.22);
      break;
    case "chat_send":
      // Joyful Genie lamp whoosh + airy rising sparkle celesta!
      playFilteredNoise(ctx, dry, wet, 550, 3400, 0, 0.24, 0.045, "bandpass", 1.6, 0.03, 0.35);
      playPluck(ctx, dry, wet, 523.25, 0.02, 0.24, 0.08, 0.4);
      playPluck(ctx, dry, wet, 659.25, 0.065, 0.26, 0.085, 0.42);
      playPluck(ctx, dry, wet, 783.99, 0.11, 0.3, 0.09, 0.45);
      playBell(ctx, dry, wet, 1046.5, 0.155, 0.42, 0.075, [[1, 1, 1], [2.0, 0.3, 0.5]], 0.52);
      break;
    case "genie_question":
      // Warm friendly curious "Tell me?" rising 2-note celesta tilt
      playPluck(ctx, dry, wet, 493.88, 0, 0.2, 0.1, 0.35);
      playGlide(ctx, dry, wet, 622.25, 740, 0.09, 0.22, 0.1, "sine", 0.38);
      playBell(ctx, dry, wet, 740, 0.11, 0.28, 0.04, [[1, 1, 1], [2, 0.2, 0.4]], 0.4);
      break;
    case "genie_reply":
      // Cozy gentle harp reply shimmer
      playPluck(ctx, dry, wet, 587.33, 0, 0.28, 0.085, 0.4);
      playPluck(ctx, dry, wet, 880.0, 0.07, 0.34, 0.08, 0.45);
      break;
  }
}

/* ─────────────────────────── Budget Slider Tier Sounds ─────────────────────────── */

export function playBudgetTierSound(tier: "low" | "mid" | "high"): void {
  if (!isSfxEnabled()) return;
  const eng = getEngine();
  if (!eng) return;
  const { ctx, dry, wet } = eng;

  if (tier === "low") {
    // Light cute piggy-bank coin plink (< ₹500)
    playBell(ctx, dry, wet, 987.77, 0, 0.24, 0.08, [[1, 1, 1], [2.5, 0.3, 0.35]], 0.3);
    playMarimba(ctx, dry, wet, 493.88, 0.02, 0.14, 0.08, 0.2);
  } else if (tier === "mid") {
    // Balanced warm comfortable chime (₹500–₹1,999)
    playMarimba(ctx, dry, wet, 523.25, 0, 0.2, 0.11, 0.28);
    playMarimba(ctx, dry, wet, 783.99, 0.06, 0.25, 0.11, 0.32);
  } else {
    // Lush golden treasure shimmer chord (≥ ₹2,000)
    [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, idx) =>
      playBell(ctx, dry, wet, f, idx * 0.042, 0.5, 0.055, [[1, 1, 1], [2.0, 0.28, 0.45]], 0.5)
    );
  }
}

/* ─────────────────────────── 10 Character Avatar Sounds ─────────────────────────── */

export function playAvatarSound(avatarId: string): void {
  if (!isSfxEnabled()) return;
  const eng = getEngine();
  if (!eng) return;
  const { ctx, dry, wet } = eng;

  switch (avatarId) {
    case "adventurer_peach":
      // Chef — authentic brass kitchen service bell ("Order Up!") + soft wooden pass tap
      playFilteredNoise(ctx, dry, wet, 900, 420, 0, 0.03, 0.08, "bandpass", 2.0, 0.002, 0.1);
      playBell(
        ctx,
        dry,
        wet,
        1567.98,
        0.015,
        0.58,
        0.1,
        [
          [1, 1.0, 1.0],
          [2.02, 0.35, 0.58],
          [3.12, 0.22, 0.38],
        ],
        0.48
      );
      break;

    case "adventurer_rose":
      // Spice — playful fiery pan sizzle flare + rhythmic double spice-shaker!
      playFilteredNoise(ctx, dry, wet, 2600, 5400, 0, 0.26, 0.06, "highpass", 1.1, 0.025, 0.2);
      playCrackSequence(ctx, dry, wet, [
        { t: 0.04, f: 4200, dur: 0.018, g: 0.065, q: 2.2 },
        { t: 0.09, f: 4800, dur: 0.015, g: 0.06, q: 2.6 },
        { t: 0.15, f: 3900, dur: 0.02, g: 0.07, q: 2.0 },
      ]);
      // Energetic warm Latin/Bollywood flourish (E5 -> G5 -> B5)
      playPluck(ctx, dry, wet, 659.25, 0.05, 0.16, 0.085, 0.28);
      playPluck(ctx, dry, wet, 783.99, 0.11, 0.16, 0.09, 0.28);
      playPluck(ctx, dry, wet, 987.77, 0.17, 0.28, 0.1, 0.36);
      break;

    case "big_smile":
      // Foodie — joyful bouncy marimba grin (C5 -> E5 -> G5 -> C6) + cute fork clink
      playMarimba(ctx, dry, wet, 523.25, 0, 0.16, 0.13, 0.22);
      playMarimba(ctx, dry, wet, 659.25, 0.06, 0.16, 0.13, 0.22);
      playMarimba(ctx, dry, wet, 783.99, 0.12, 0.18, 0.13, 0.25);
      playMarimba(ctx, dry, wet, 1046.5, 0.185, 0.26, 0.11, 0.35);
      break;

    case "lorelei":
      // Sunny — warm golden acoustic harp strum (Fmaj7 ascending arpeggio)
      [349.23, 440.0, 523.25, 659.25, 880.0].forEach((f, idx) =>
        playPluck(ctx, dry, wet, f, idx * 0.048, 0.56, 0.085, 0.52)
      );
      break;

    case "micah":
      // Chai — cozy ceramic cup & saucer "tink-tink!" + gentle warm chai pour
      playBell(
        ctx,
        dry,
        wet,
        2420,
        0,
        0.16,
        0.055,
        [
          [1, 1.0, 1.0],
          [2.32, 0.4, 0.55],
        ],
        0.3
      );
      playBell(
        ctx,
        dry,
        wet,
        2590,
        0.095,
        0.2,
        0.05,
        [
          [1, 1.0, 1.0],
          [2.28, 0.35, 0.5],
        ],
        0.32
      );
      playFilteredNoise(ctx, dry, wet, 1200, 680, 0.06, 0.32, 0.045, "bandpass", 1.3, 0.05, 0.22);
      playGlide(ctx, dry, wet, 290, 460, 0.16, 0.1, 0.045, "sine", 0.2);
      break;

    case "bottts":
      // Genie — signature magical lamp swirl + golden celesta pentatonic cascade
      playFilteredNoise(ctx, dry, wet, 420, 2900, 0, 0.32, 0.05, "bandpass", 1.5, 0.05, 0.42);
      [587.33, 739.99, 880.0, 1108.73, 1318.51, 1479.98].forEach((f, idx) =>
        playBell(ctx, dry, wet, f, 0.03 + idx * 0.042, 0.48, 0.048, [[1, 1, 1], [2, 0.25, 0.4]], 0.56)
      );
      break;

    case "avataaars":
      // Cool — smooth neo-soul Rhodes minor-9th chord + crisp finger snap!
      [220.0, 261.63, 329.63, 392.0, 493.88].forEach((f, idx) =>
        playEPiano(ctx, dry, wet, f, idx * 0.018, 0.58, 0.055, 0.42)
      );
      // Realistic crisp finger snap on the offbeat
      playFilteredNoise(ctx, dry, wet, 2200, 1150, 0.16, 0.042, 0.14, "bandpass", 2.8, 0.002, 0.22);
      playGlide(ctx, dry, wet, 1450, 520, 0.16, 0.028, 0.05, "sine", 0.12);
      break;

    case "pixel":
      // Pixel — charming cozy retro power-up (warm filtered triangle-ish arpeggio, zero harshness!)
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) =>
        playGlide(ctx, dry, wet, f, f * 1.01, idx * 0.055, 0.11, 0.095, "triangle", 0.18)
      );
      playBell(ctx, dry, wet, 1567.98, 0.22, 0.24, 0.05, [[1, 1, 1]], 0.28);
      break;

    case "fun_emoji":
      // Yum — playful cheeky cartoon lip-pop + bouncy happy whistle-up!
      playGlide(ctx, dry, wet, 260, 620, 0, 0.075, 0.13, "sine", 0.2);
      playGlide(ctx, dry, wet, 420, 880, 0.085, 0.11, 0.11, "sine", 0.22);
      playMarimba(ctx, dry, wet, 1046.5, 0.18, 0.22, 0.1, 0.3);
      break;

    case "thumbs":
      // Vibe — chill lo-fi Rhodes major-9th lounge swell (immaculate 10/10 vibe!)
      [261.63, 329.63, 392.0, 493.88, 587.33].forEach((f, idx) =>
        playEPiano(ctx, dry, wet, f, idx * 0.026, 0.68, 0.052, 0.5)
      );
      break;

    default:
      playSound("select");
  }
}

/* ─────────────────────────── 9 Allergen Ingredient Sounds ─────────────────────────── */

export function playAllergenSound(allergenKey: string): void {
  if (!isSfxEnabled()) return;
  const eng = getEngine();
  if (!eng) return;
  const { ctx, dry, wet } = eng;

  switch (allergenKey) {
    case "peanut":
      // Dry roasted peanut shell squeeze -> hollow crisp double-crack!
      playCrackSequence(ctx, dry, wet, [
        { t: 0.0, f: 1650, dur: 0.032, g: 0.12, q: 2.2, bodyF: 540 },
        { t: 0.038, f: 2400, dur: 0.024, g: 0.13, q: 3.0, bodyF: 720 },
        { t: 0.078, f: 1950, dur: 0.038, g: 0.16, q: 2.8, bodyF: 610 },
        { t: 0.112, f: 2900, dur: 0.022, g: 0.09, q: 3.4 },
      ]);
      break;

    case "tree_nut":
      // Dense woody walnut / badam shell crack + heavy crunch cascade
      playCrackSequence(ctx, dry, wet, [
        { t: 0.0, f: 880, dur: 0.045, g: 0.16, q: 1.8, bodyF: 310 },
        { t: 0.052, f: 1350, dur: 0.036, g: 0.15, q: 2.2, bodyF: 430 },
        { t: 0.095, f: 1080, dur: 0.03, g: 0.11, q: 2.4, bodyF: 360 },
        { t: 0.132, f: 1750, dur: 0.025, g: 0.08, q: 2.8 },
      ]);
      break;

    case "dairy":
      // Soft velvety milk glug / creamy bubble plop + gentle pour
      playFilteredNoise(ctx, dry, wet, 580, 1250, 0, 0.2, 0.04, "lowpass", 1.1, 0.03, 0.25);
      playGlide(ctx, dry, wet, 250, 560, 0.02, 0.11, 0.12, "sine", 0.3);
      playGlide(ctx, dry, wet, 340, 720, 0.11, 0.1, 0.1, "sine", 0.32);
      break;

    case "gluten":
      // Crispy toasted bread-crust / biscuit snap & flaky crumbles!
      playCrackSequence(ctx, dry, wet, [
        { t: 0.0, f: 3100, dur: 0.03, g: 0.13, q: 1.6, bodyF: 680 },
        { t: 0.032, f: 4200, dur: 0.024, g: 0.11, q: 1.8 },
        { t: 0.068, f: 2650, dur: 0.032, g: 0.12, q: 1.7 },
        { t: 0.105, f: 3800, dur: 0.02, g: 0.075, q: 2.2 },
        { t: 0.132, f: 4500, dur: 0.018, g: 0.055, q: 2.4 },
      ]);
      break;

    case "egg":
      // Authentic crisp eggshell rim tap -> hairline crack -> soft yolk drop!
      playCrackSequence(ctx, dry, wet, [
        { t: 0.0, f: 3400, dur: 0.018, g: 0.14, q: 4.5, bodyF: 1180 },
        { t: 0.095, f: 3850, dur: 0.024, g: 0.16, q: 4.2, bodyF: 1020 },
        { t: 0.122, f: 2950, dur: 0.03, g: 0.11, q: 3.5 },
      ]);
      playGlide(ctx, dry, wet, 420, 260, 0.15, 0.075, 0.065, "sine", 0.2);
      break;

    case "soy":
      // Dry soy bean pod wooden rattle (6 tiny crisp hollow clicks)
      playCrackSequence(ctx, dry, wet, [
        { t: 0.0, f: 2150, dur: 0.022, g: 0.095, q: 3.6, bodyF: 690 },
        { t: 0.035, f: 2600, dur: 0.018, g: 0.085, q: 3.8, bodyF: 780 },
        { t: 0.072, f: 2050, dur: 0.022, g: 0.09, q: 3.5, bodyF: 660 },
        { t: 0.112, f: 2450, dur: 0.018, g: 0.08, q: 3.9 },
        { t: 0.148, f: 2250, dur: 0.02, g: 0.07, q: 3.6 },
        { t: 0.184, f: 2700, dur: 0.016, g: 0.055, q: 4.0 },
      ]);
      break;

    case "shellfish":
      // Crisp hollow prawn/crab claw snap + light watery echo
      playCrackSequence(ctx, dry, wet, [
        { t: 0.0, f: 2750, dur: 0.024, g: 0.16, q: 4.8, bodyF: 940 },
        { t: 0.042, f: 3400, dur: 0.022, g: 0.12, q: 4.2, bodyF: 760 },
      ]);
      playGlide(ctx, dry, wet, 540, 310, 0.06, 0.08, 0.06, "sine", 0.28);
      break;

    case "fish":
      // Sparkling water splash + authentic dual rising bubble bloop!
      playFilteredNoise(ctx, dry, wet, 850, 2900, 0, 0.24, 0.065, "bandpass", 1.3, 0.012, 0.35);
      playGlide(ctx, dry, wet, 420, 890, 0.03, 0.1, 0.1, "sine", 0.32);
      playGlide(ctx, dry, wet, 540, 1180, 0.11, 0.11, 0.085, "sine", 0.35);
      break;

    case "sesame":
      // Delicate toasted sesame seeds sprinkling onto ceramic plate
      [0, 0.024, 0.046, 0.068, 0.092, 0.115, 0.138, 0.164, 0.19].forEach((offset, i) => {
        playFilteredNoise(
          ctx,
          dry,
          wet,
          3800 + (i % 4) * 520,
          3100,
          offset,
          0.018,
          0.055 + (i % 3) * 0.014,
          "highpass",
          2.1,
          0.001,
          0.25
        );
      });
      playPluck(ctx, dry, wet, 1318.5, 0.04, 0.18, 0.035, 0.35);
      break;

    default:
      playSound("select");
  }
}

/* ─────────────────────────── 4 Diet Comedy Character Sounds ─────────────────────────── */

export function playDietSound(diet: string): void {
  if (!isSfxEnabled()) return;
  const eng = getEngine();
  if (!eng) return;
  const { ctx, dry, wet } = eng;

  switch (diet) {
    case "jain":
      // Meditating lotus guru — authentic serene Tibetan singing bowl / bronze temple bell!
      playBell(
        ctx,
        dry,
        wet,
        432.0,
        0,
        1.15,
        0.11,
        [
          [1.0, 1.0, 1.0],
          [1.006, 0.35, 0.92], // gentle shimmering bowl beating!
          [2.71, 0.28, 0.55],
          [4.98, 0.1, 0.3],
        ],
        0.6
      );
      break;

    case "veg":
      // Cheerful broccoli/leaf hero — breezy fresh garden kalimba chime!
      playFilteredNoise(ctx, dry, wet, 1400, 2600, 0, 0.14, 0.024, "bandpass", 1.8, 0.02, 0.25);
      playMarimba(ctx, dry, wet, 587.33, 0, 0.2, 0.11, 0.3);
      playMarimba(ctx, dry, wet, 739.99, 0.06, 0.22, 0.11, 0.32);
      playPluck(ctx, dry, wet, 880.0, 0.12, 0.34, 0.1, 0.4);
      break;

    case "eggetarian":
      // Goofy sunny-side-up egg buddy — crisp shell tap-crack + cheerful sunny morning chirp!
      playCrackSequence(ctx, dry, wet, [
        { t: 0.0, f: 3450, dur: 0.018, g: 0.13, q: 4.4, bodyF: 1120 },
        { t: 0.062, f: 3800, dur: 0.022, g: 0.13, q: 4.0, bodyF: 980 },
      ]);
      playGlide(ctx, dry, wet, 587.33, 880.0, 0.09, 0.14, 0.11, "sine", 0.32);
      playMarimba(ctx, dry, wet, 1046.5, 0.17, 0.24, 0.1, 0.34);
      break;

    case "nonveg":
      // Sassy drumstick boss with shades — juicy hot-oil grill sizzle + cool swagger bass + finger snap!
      playFilteredNoise(ctx, dry, wet, 2100, 4800, 0, 0.3, 0.065, "highpass", 1.0, 0.025, 0.2);
      playCrackSequence(ctx, dry, wet, [
        { t: 0.05, f: 4200, dur: 0.012, g: 0.06, q: 2.2 },
        { t: 0.13, f: 3700, dur: 0.014, g: 0.055, q: 2.4 },
        { t: 0.2, f: 4500, dur: 0.012, g: 0.05, q: 2.2 },
      ]);
      // Confident deep acoustic thump + swagger snap
      playGlide(ctx, dry, wet, 145, 78, 0.0, 0.18, 0.18, "sine", 0.15);
      playEPiano(ctx, dry, wet, 293.66, 0.02, 0.34, 0.075, 0.3);
      playFilteredNoise(ctx, dry, wet, 2200, 1200, 0.16, 0.04, 0.13, "bandpass", 2.8, 0.002, 0.2);
      break;

    default:
      playSound("select");
  }
}

/* ─────────────────────────── 6 Unique City Sounds ─────────────────────────── */

export function playCitySound(city: string): void {
  if (!isSfxEnabled()) return;
  const eng = getEngine();
  if (!eng) return;
  const { ctx, dry, wet } = eng;

  switch (city) {
    case "Chennai":
      // Marina Beach rolling ocean surf + warm coastal temple bell
      playFilteredNoise(ctx, dry, wet, 360, 1400, 0, 0.42, 0.055, "bandpass", 1.1, 0.14, 0.45);
      playFilteredNoise(ctx, dry, wet, 1400, 420, 0.24, 0.38, 0.045, "bandpass", 1.1, 0.08, 0.45);
      playBell(ctx, dry, wet, 523.25, 0.04, 0.72, 0.08, [[1, 1, 1], [2.756, 0.25, 0.5]], 0.55);
      playPluck(ctx, dry, wet, 783.99, 0.16, 0.38, 0.075, 0.42);
      break;

    case "Bengaluru":
      // Garden City breeze + bright crisp modern marimba triad
      playFilteredNoise(ctx, dry, wet, 1200, 2600, 0, 0.22, 0.025, "bandpass", 1.7, 0.04, 0.28);
      playMarimba(ctx, dry, wet, 523.25, 0.0, 0.18, 0.12, 0.25);
      playMarimba(ctx, dry, wet, 659.25, 0.065, 0.18, 0.12, 0.28);
      playMarimba(ctx, dry, wet, 987.77, 0.13, 0.28, 0.11, 0.35);
      break;

    case "Mumbai":
      // Marine Drive sunset surf + upbeat warm coastal Rhodes major-7th swell
      playFilteredNoise(ctx, dry, wet, 500, 1600, 0, 0.36, 0.045, "bandpass", 1.2, 0.1, 0.4);
      [293.66, 369.99, 440.0, 554.37].forEach((f, idx) =>
        playEPiano(ctx, dry, wet, f, 0.03 + idx * 0.028, 0.55, 0.06, 0.46)
      );
      break;

    case "Delhi":
      // Grand India Gate warm brassy harmonic chime + resonant fifth
      playBell(
        ctx,
        dry,
        wet,
        293.66,
        0,
        0.78,
        0.095,
        [
          [1, 1.0, 1.0],
          [2.0, 0.4, 0.65],
          [3.0, 0.22, 0.42],
        ],
        0.52
      );
      playEPiano(ctx, dry, wet, 440.0, 0.08, 0.56, 0.075, 0.45);
      break;

    case "Hyderabad":
      // Royal Charminar twilight pearl shimmer + plucked D-major/royal raga notes
      playPluck(ctx, dry, wet, 293.66, 0, 0.6, 0.1, 0.5);
      playPluck(ctx, dry, wet, 440.0, 0.07, 0.5, 0.09, 0.48);
      playBell(ctx, dry, wet, 587.33, 0.14, 0.52, 0.065, [[1, 1, 1], [2, 0.3, 0.5]], 0.52);
      playBell(ctx, dry, wet, 1174.66, 0.21, 0.48, 0.045, [[1, 1, 1]], 0.55);
      break;

    case "Pune":
      // Misty Sahyadri morning breeze + serene kalimba/flute-like ascending arpeggio
      playFilteredNoise(ctx, dry, wet, 950, 2100, 0, 0.28, 0.024, "bandpass", 1.8, 0.06, 0.38);
      [392.0, 493.88, 587.33, 739.99].forEach((f, idx) =>
        playPluck(ctx, dry, wet, f, idx * 0.065, 0.42, 0.085, 0.45)
      );
      break;

    default:
      playSound("select");
  }
}
