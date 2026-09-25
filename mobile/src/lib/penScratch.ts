/**
 * "Pen scratch" sound effect — synthesized at runtime as a tiny WAV so the
 * app ships no binary audio asset and the exact sound is reviewable as code.
 *
 * Pure: returns a base64 WAV string (no Buffer, no React Native APIs) so it
 * runs on device AND is unit-testable under Node.
 */

const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

function toBase64(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!;
    const b1 = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    out += B64[b0 >> 2];
    out += B64[((b0 & 3) << 4) | (b1 >> 4)];
    out += i + 1 < bytes.length ? B64[((b1 & 15) << 2) | (b2 >> 6)] : "=";
    out += i + 2 < bytes.length ? B64[b2 & 63] : "=";
  }
  return out;
}

/** Deterministic PRNG so the scratch sounds identical every launch. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
}

/**
 * Build the pen-scratch WAV as base64: 16-bit mono PCM, short noise burst
 * with a fast tremolo and decay envelope — sounds like a pen on paper.
 */
export function buildPenScratchWav(
  options: { sampleRate?: number; durationMs?: number; seed?: number } = {},
): string {
  const sampleRate = options.sampleRate ?? 22050;
  const durationMs = options.durationMs ?? 180;
  const rand = mulberry32(options.seed ?? 7);

  const sampleCount = Math.max(1, Math.floor((sampleRate * durationMs) / 1000));
  const dataBytes = sampleCount * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  // RIFF header
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeAscii(view, 36, "data");
  view.setUint32(40, dataBytes, true);

  // Samples: white noise, one-pole high-passed (paper rasp), amplitude-modulated
  // at ~48 Hz (the "scratch" flutter), with a fast attack / soft decay.
  let prev = 0;
  for (let i = 0; i < sampleCount; i++) {
    const t = i / sampleRate;
    const progress = i / sampleCount;
    const noise = rand() * 2 - 1;
    const high = noise - prev * 0.82; // gentle high-pass
    prev = noise;
    const flutter = 0.55 + 0.45 * Math.abs(Math.sin(2 * Math.PI * 48 * t));
    const attack = Math.min(1, progress / 0.06);
    const decay = Math.pow(1 - progress, 1.6);
    const sample = Math.max(-1, Math.min(1, high * flutter * attack * decay * 0.55));
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true);
  }

  return toBase64(new Uint8Array(buffer));
}

/** Default scratch, cached by the caller. */
export const PEN_SCRATCH_WAV_BASE64 = buildPenScratchWav();
