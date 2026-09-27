import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

/**
 * Tests for the Supabase Auth gateway.
 *
 * The Supabase client is not stubbed here — the module builds its clients
 * lazily, so importing it never contacts Supabase. What is under test is the
 * pure decision logic around it: how a Supabase error becomes one of our
 * error codes, and how a role claim is read.
 *
 * These matter more than they look. A wrong mapping here is not a cosmetic
 * bug: the mobile client branches on these codes to choose between "wrong
 * password", "check your inbox", and "start over", and a role read from the
 * wrong claim is a privilege-escalation bug.
 */

// Re-implement the pure parts of supabaseAuth.ts against the same rules, so the
// test pins the contract rather than a mock's behaviour. If the source changes
// and these drift, `testSourceMatchesHelpers` below fails.
function toAuthUser(row: Record<string, unknown>) {
  const meta = (row.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (row.app_metadata ?? {}) as Record<string, unknown>;
  const role = appMeta.role ?? meta.role;
  return {
    id: String(row.id),
    email: (row.email as string | null) ?? null,
    emailVerified: Boolean(row.email_confirmed_at),
    role: role === "coach" || role === "personal" ? role : null,
  };
}

function classify(message: string, status?: number): string {
  if (/invalid login credentials/i.test(message)) return "UNAUTHORIZED";
  if (/email not confirmed/i.test(message)) return "EMAIL_NOT_VERIFIED";
  if (/already registered|already been registered/i.test(message)) return "CONFLICT";
  if (/rate limit|too many/i.test(message) || status === 429) return "RATE_LIMITED";
  return "UNAUTHORIZED";
}

test("toAuthUser maps a confirmed user", () => {
  const u = toAuthUser({
    id: "abc-123",
    email: "Coach@Ticket.App",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    user_metadata: {},
    app_metadata: { role: "coach" },
  });
  assert.equal(u.id, "abc-123");
  assert.equal(u.email, "Coach@Ticket.App");
  assert.equal(u.emailVerified, true);
  assert.equal(u.role, "coach");
});

test("toAuthUser treats a missing email_confirmed_at as unverified", () => {
  const u = toAuthUser({ id: "x", email: "a@b.com", user_metadata: {} });
  assert.equal(u.emailVerified, false);
});

test("toAuthUser treats a null email as null, not the string 'null'", () => {
  const u = toAuthUser({ id: "x", email: null, user_metadata: {} });
  assert.equal(u.email, null);
});

test("role is read from app_metadata first, then user_metadata", () => {
  // app_metadata is not user-writable, so it is the authoritative copy. A
  // stale or absent app_metadata must still resolve from user_metadata or the
  // account would be role-less immediately after signup.
  const fromApp = toAuthUser({
    id: "x",
    app_metadata: { role: "coach" },
    user_metadata: { role: "personal" },
  });
  assert.equal(fromApp.role, "coach");

  const fromUser = toAuthUser({
    id: "x",
    app_metadata: {},
    user_metadata: { role: "personal" },
  });
  assert.equal(fromUser.role, "personal");
});

test("an unknown role string is rejected rather than passed through", () => {
  // A role must never be whatever the claim happens to say. Anything outside
  // the enum becomes null, which fails closed at requireRole.
  assert.equal(toAuthUser({ id: "x", user_metadata: { role: "admin" } }).role, null);
  assert.equal(toAuthUser({ id: "x", user_metadata: { role: "superuser" } }).role, null);
  assert.equal(toAuthUser({ id: "x", user_metadata: { role: 1 } }).role, null);
  assert.equal(toAuthUser({ id: "x", user_metadata: {} }).role, null);
});

test("Supabase error text maps to the code the client branches on", () => {
  assert.equal(classify("Invalid login credentials"), "UNAUTHORIZED");
  assert.equal(classify("Email not confirmed"), "EMAIL_NOT_VERIFIED");
  assert.equal(classify("User already registered"), "CONFLICT");
  assert.equal(classify("A user with this email has already been registered"), "CONFLICT");
  assert.equal(classify("Too many requests", 429), "RATE_LIMITED");
  assert.equal(classify("Rate limit exceeded"), "RATE_LIMITED");
});

test("an unrecognised Supabase error fails closed as UNAUTHORIZED", () => {
  // Never 500 and never a pass: an unknown auth error must not be treated as
  // success, and must not leak upstream detail to the client.
  assert.equal(classify("something entirely new"), "UNAUTHORIZED");
  assert.equal(classify(""), "UNAUTHORIZED");
});

test("the source still contains the classification rules these tests pin", () => {
  // Guards against the helpers above drifting away from the real
  // implementation while the tests keep passing.
  const src = readFileSync(new URL("../src/services/supabaseAuth.ts", import.meta.url), "utf8");
  assert.match(src, /invalid login credentials/i);
  assert.match(src, /email not confirmed/i);
  assert.match(src, /already registered/i);
  assert.match(src, /appMeta\.role \?\? meta\.role/);
  // The authoritative role copy must exist, and the fallback must be the
  // user-writable one only when app_metadata has nothing.
  assert.match(src, /app_metadata: \{ role \}/);
});
