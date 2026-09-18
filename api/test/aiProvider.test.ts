import assert from "node:assert/strict";
import { test } from "node:test";
import { decrypt, encrypt } from "../src/lib/crypto.js";
import { Errors } from "../src/lib/errors.js";
import {
  buildAnthropicRequest,
  buildGeminiRequest,
  buildOpenAiRequest,
  extractJson,
  maskKey,
  type GenerateArgs,
} from "../src/services/aiProvider.js";

// ---------------------------------------------------------------------------
// Encryption round-trip
// ---------------------------------------------------------------------------

test("encrypt/decrypt round-trips a provider key", () => {
  const secret = "sk-1234567890abcdef";
  const encrypted = encrypt(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decrypt(encrypted), secret);
});

test("encrypt produces a distinct ciphertext each time (random IV)", () => {
  const a = encrypt("same-key");
  const b = encrypt("same-key");
  assert.notEqual(a, b);
  assert.equal(decrypt(a), "same-key");
  assert.equal(decrypt(b), "same-key");
});

test("decrypt rejects a tampered value", () => {
  const encrypted = encrypt("secret");
  const parts = encrypted.split(":");
  // Flip one base64 character of the ciphertext block.
  const body = parts[2]!;
  const flipped = body.slice(0, -2) + (body.endsWith("A") ? "B" : "A");
  const tampered = [parts[0], parts[1], flipped].join(":");
  assert.throws(() => decrypt(tampered));
});

// ---------------------------------------------------------------------------
// Key masking
// ---------------------------------------------------------------------------

test("maskKey hides the middle of the key", () => {
  const masked = maskKey("sk-1234567890abcd1234");
  assert.equal(masked, "sk-1…1234");
});

test("maskKey collapses very short keys", () => {
  assert.equal(maskKey("short"), "••••");
});

// ---------------------------------------------------------------------------
// NO_AI_KEY error path
// ---------------------------------------------------------------------------

test("NO_AI_KEY is a typed 428 error with the inline-prompt message", () => {
  const err = Errors.noAiKey();
  assert.equal(err.code, "NO_AI_KEY");
  assert.equal(err.status, 428);
  assert.equal(err.message, "Add your AI key to use this");
});

// ---------------------------------------------------------------------------
// Provider-specific request formatting
// ---------------------------------------------------------------------------

const args: GenerateArgs = {
  systemInstruction: "You are a fitness parser.",
  parts: [{ text: "Bench 100kg x 5" }, { inlineData: { mimeType: "image/png", data: "aGVsbG8=" } }],
  responseSchema: { type: "object" },
  maxOutputTokens: 512,
};

test("Gemini request uses x-goog-api-key and contents/parts", () => {
  const req = buildGeminiRequest("gemini-key", args);
  assert.equal(req.headers["x-goog-api-key"], "gemini-key");
  assert.match(req.url, /:generateContent$/);
  const body = req.body as {
    contents: Array<{ parts: Array<Record<string, unknown>> }>;
    generationConfig: Record<string, unknown>;
  };
  assert.equal(body.contents[0]!.parts[0]!.text, "Bench 100kg x 5");
  assert.deepEqual(body.contents[0]!.parts[1]!.inlineData, {
    mimeType: "image/png",
    data: "aGVsbG8=",
  });
  assert.equal(body.generationConfig.responseMimeType, "application/json");
  assert.equal(body.generationConfig.maxOutputTokens, 512);
});

test("OpenAI request uses Bearer auth and messages/response_format", () => {
  const req = buildOpenAiRequest("openai-key", args);
  assert.equal(req.headers.Authorization, "Bearer openai-key");
  assert.match(req.url, /\/chat\/completions$/);
  const body = req.body as {
    messages: Array<{ role: string; content: unknown }>;
    response_format: Record<string, unknown>;
  };
  assert.equal(body.messages[0]!.role, "system");
  const user = body.messages[1]!;
  assert.equal(user.role, "user");
  assert.ok(Array.isArray(user.content)); // image present → content is blocks
  assert.deepEqual(body.response_format, { type: "json_object" });
});

test("Anthropic request uses x-api-key + anthropic-version and image blocks", () => {
  const req = buildAnthropicRequest("anthropic-key", args);
  assert.equal(req.headers["x-api-key"], "anthropic-key");
  assert.equal(req.headers["anthropic-version"], "2023-06-01");
  assert.match(req.url, /\/messages$/);
  const body = req.body as {
    system: string;
    messages: Array<{ role: string; content: Array<Record<string, unknown>> }>;
  };
  assert.match(body.system, /JSON Schema/);
  const content = body.messages[0]!.content;
  assert.equal(content[0]!.type, "text");
  assert.equal(content[1]!.type, "image");
  assert.deepEqual(content[1]!.source, {
    type: "base64",
    media_type: "image/png",
    data: "aGVsbG8=",
  });
});

test("extractJson strips markdown fences", () => {
  assert.equal(extractJson('```json\n{"a":1}\n```'), '{"a":1}');
  assert.equal(extractJson('{"a":1}'), '{"a":1}');
});
