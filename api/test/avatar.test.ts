import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { avatarObjectPath, sniffImageType, processAvatar } from "../src/services/avatarStorage.js";

test("sniffs JPEG / PNG / WebP / GIF magic bytes", () => {
  assert.deepEqual(sniffImageType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10])), {
    mime: "image/jpeg",
    ext: "jpg",
  });

  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  assert.deepEqual(sniffImageType(png), { mime: "image/png", ext: "png" });

  const webp = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP")]);
  assert.deepEqual(sniffImageType(webp), { mime: "image/webp", ext: "webp" });

  const gif = Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
  assert.deepEqual(sniffImageType(gif), { mime: "image/gif", ext: "gif" });
});

test("avatarObjectPath uses the stable per-user JPEG object name", () => {
  assert.equal(avatarObjectPath("user-123"), "user-123.jpg");
});

test("rejects non-image payloads", () => {
  assert.equal(sniffImageType(Buffer.from("hello world")), null);
  assert.equal(sniffImageType(Buffer.alloc(0)), null);
});

test("processAvatar resizes and re-encodes to JPEG", async () => {
  const png = await sharp({
    create: { width: 800, height: 400, channels: 3, background: { r: 180, g: 60, b: 60 } },
  })
    .png()
    .toBuffer();

  const out = await processAvatar(png);
  // JPEG signature.
  assert.equal(out[0], 0xff);
  assert.equal(out[1], 0xd8);
  assert.equal(out[2], 0xff);

  const meta = await sharp(out).metadata();
  assert.ok(meta.width! <= 512 && meta.height! <= 512);
  assert.equal(meta.format, "jpeg");
});
