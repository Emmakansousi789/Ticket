import assert from "node:assert/strict";
import { test } from "node:test";

// Defaults first, so the file works in a clean checkout with no .env. In
// non-production, config/env.ts lets a checked-in .env OVERRIDE process.env, so
// these are only a floor — the real switch is patching the parsed `env` below.
process.env.DATABASE_URL ??= "postgres://user:pass@127.0.0.1:5432/db";
process.env.JWT_SECRET ??= "j".repeat(32);
process.env.DATA_ENCRYPTION_KEY ??= "e".repeat(32);

const { env } = await import("../src/config/env.js");
env.EMAIL_PROVIDER = "resend";
env.RESEND_API_KEY = "re_test_key";
env.EMAIL_FROM = "Ticket <no-reply@ticket.app>";

const { sendVerificationCode } = await import("../src/services/mailer.js");

type FetchCall = { url: string; init: RequestInit };
const realFetch = globalThis.fetch;

function mockFetch(response: { ok: boolean; status: number; body?: unknown }): FetchCall[] {
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    calls.push({ url: String(url), init });
    return {
      ok: response.ok,
      status: response.status,
      json: async () => response.body ?? {},
      text: async () => JSON.stringify(response.body ?? {}),
    } as unknown as Response;
  }) as typeof fetch;
  return calls;
}

test("resend provider posts the code with the API key attached", async () => {
  const calls = mockFetch({ ok: true, status: 200 });
  try {
    await sendVerificationCode("tester@example.com", "123456");
  } finally {
    globalThis.fetch = realFetch;
  }

  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, "https://api.resend.com/emails");
  assert.equal(call.init.method, "POST");
  assert.equal((call.init.headers as Record<string, string>).Authorization, "Bearer re_test_key");

  const body = JSON.parse(String(call.init.body));
  assert.deepEqual(body.to, ["tester@example.com"]);
  assert.equal(body.from, "Ticket <no-reply@ticket.app>");
  assert.match(body.subject, /Ticket/);
  // The code travels in the email body, never in an API response.
  assert.match(body.text, /123456/);
  assert.match(body.html, /123456/);
});

test("a missing API key fails loudly instead of dropping the code", async () => {
  env.RESEND_API_KEY = undefined;
  try {
    await assert.rejects(
      () => sendVerificationCode("tester@example.com", "123456"),
      /RESEND_API_KEY/,
    );
  } finally {
    env.RESEND_API_KEY = "re_test_key";
  }
});

test("an upstream rejection surfaces Resend's own reason", async () => {
  // An unverified sending domain is Resend's most common misconfiguration, and
  // it is invisible unless the provider's message is passed through.
  mockFetch({
    ok: false,
    status: 422,
    body: { name: "validation_error", message: "Domain is not verified" },
  });
  try {
    await assert.rejects(
      () => sendVerificationCode("tester@example.com", "123456"),
      /Domain is not verified/,
    );
  } finally {
    globalThis.fetch = realFetch;
  }
});

// ── Bird provider ──
const { BirdClient: _BirdClient } = await import("@messagebird/sdk");
env.BIRD_API_KEY = "bk_us1_test_key";

function mockBirdSdk(response: { ok: boolean; status: number; body?: unknown }): FetchCall[] {
  // The SDK posts a Request object with a stream body to Bird's messages
  // endpoint; unwrap it so assertions read the real wire format.
  const calls: FetchCall[] = [];
  globalThis.fetch = (async (url: string | Request, init?: RequestInit) => {
    const req = typeof url === "string" ? new Request(url, init) : url;
    const body = req.body ? await new Response(req.body).text() : "";
    calls.push({ url: req.url, init: { method: req.method, body } });
    return new Response(JSON.stringify(response.body ?? {}), {
      status: response.status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  return calls;
}

test("bird provider posts the message through the SDK to Bird's email endpoint", async () => {
  env.EMAIL_PROVIDER = "bird";
  const calls = mockBirdSdk({ ok: true, status: 200, body: { id: "em_test", status: "accepted" } });
  try {
    await sendVerificationCode("tester@example.com", "123456");
  } finally {
    globalThis.fetch = realFetch;
    env.EMAIL_PROVIDER = "resend";
  }

  assert.equal(calls.length, 1);
  const [call] = calls;
  assert.equal(call.url, "https://us1.platform.bird.com/v1/email/messages");
  assert.equal(call.init.method, "POST");

  // The SDK posts the payload verbatim; it must carry the recipient, the
  // code, and the bare address parsed out of the RFC 5322 EMAIL_FROM form.
  const wire = String(call.init.body);
  assert.match(wire, /tester@example\.com/);
  assert.match(wire, /123456/);
  assert.match(wire, /no-reply@ticket\.app/);
});

test("bird provider fails loudly when the API key is missing", async () => {
  env.EMAIL_PROVIDER = "bird";
  env.BIRD_API_KEY = undefined;
  try {
    await assert.rejects(
      () => sendVerificationCode("tester@example.com", "123456"),
      /BIRD_API_KEY/,
    );
  } finally {
    env.BIRD_API_KEY = "bk_us1_test_key";
    env.EMAIL_PROVIDER = "resend";
  }
});

test("bird provider surfaces Bird's own rejection reason", async () => {
  env.EMAIL_PROVIDER = "bird";
  mockBirdSdk({ ok: false, status: 400, body: { message: "Sender domain not verified" } });
  try {
    await assert.rejects(
      () => sendVerificationCode("tester@example.com", "123456"),
      /Sender domain not verified/,
    );
  } finally {
    globalThis.fetch = realFetch;
    env.EMAIL_PROVIDER = "resend";
  }
});
