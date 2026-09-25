import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPenScratchWav } from "./penScratch";

function decode(b64: string): Buffer {
  return Buffer.from(b64, "base64");
}

test("produces a valid RIFF/WAVE PCM header", () => {
  const buf = decode(buildPenScratchWav());
  assert.equal(buf.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(buf.subarray(8, 12).toString("ascii"), "WAVE");
  assert.equal(buf.subarray(12, 16).toString("ascii"), "fmt ");
  // PCM (1), mono (1), 16-bit
  assert.equal(buf.readUInt16LE(20), 1);
  assert.equal(buf.readUInt16LE(22), 1);
  assert.equal(buf.readUInt16LE(34), 16);
  assert.equal(buf.subarray(36, 40).toString("ascii"), "data");
});

test("chunk sizes are self-consistent", () => {
  const sampleRate = 22050;
  const durationMs = 100;
  const buf = decode(buildPenScratchWav({ sampleRate, durationMs }));
  const dataBytes = sampleRate * (durationMs / 1000) * 2;
  assert.equal(buf.readUInt32LE(40), dataBytes);
  assert.equal(buf.readUInt32LE(4), 36 + dataBytes);
  assert.equal(buf.length, 44 + dataBytes);
});

test("is deterministic for the same seed and differs across seeds", () => {
  assert.equal(buildPenScratchWav({ seed: 3 }), buildPenScratchWav({ seed: 3 }));
  assert.notEqual(buildPenScratchWav({ seed: 3 }), buildPenScratchWav({ seed: 4 }));
});

test("samples stay within 16-bit bounds and include audio", () => {
  const buf = decode(buildPenScratchWav());
  let nonZero = 0;
  for (let i = 44; i + 1 < buf.length; i += 2) {
    const v = buf.readInt16LE(i);
    assert.ok(v >= -32768 && v <= 32767);
    if (v !== 0) nonZero++;
  }
  assert.ok(nonZero > buf.length / 4, "scratch should contain audible samples");
});
