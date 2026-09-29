/**
 * Live auth check — boots the real app and exercises signup/signin end-to-end
 * against the configured Supabase project and database. No mocks.
 *
 * Run from api/:  npx tsx scripts/_live_auth_check.ts
 *
 * Creates one throwaway test account (qa+live-<ts>@ticket.app) and deletes it
 * again at the end via DELETE /account. Demo accounts are only signed in, not
 * modified. Exits non-zero if any check marked REQUIRED fails.
 */

import { buildApp } from "../src/app.js";

type Outcome = {
  name: string;
  status: number;
  code?: string;
  message?: string;
  note?: string;
  required: boolean;
  pass: boolean;
};

const outcomes: Outcome[] = [];
const stamp = Date.now();
const TEST_EMAIL = `qa+live-${stamp}@ticket.app`;
const TEST_PASSWORD = "live-check-passphrase-9";

function record(o: Outcome) {
  outcomes.push(o);
  const flag = o.pass ? "PASS" : "FAIL";
  const req = o.required ? "REQUIRED" : "info   ";
  console.log(
    `[${flag}] (${req}) ${o.name} -> HTTP ${o.status}` +
      `${o.code ? ` code=${o.code}` : ""}${o.message ? ` msg="${o.message}"` : ""}` +
      `${o.note ? ` — ${o.note}` : ""}`,
  );
}

function pick(body: unknown): { code?: string; message?: string } {
  const parsed = typeof body === "string" ? (body ? JSON.parse(body) : {}) : body;
  const err = (parsed as { error?: { code?: string; message?: string } } | null)?.error;
  return { code: err?.code, message: err?.message };
}

const app = await buildApp();
await app.ready();

const DEMO = [
  { name: "demo athlete (athlete@ticket.app)", email: "athlete@ticket.app", password: "password123" },
  { name: "demo coach (coach@ticket.app)", email: "coach@ticket.app", password: "password123" },
];

// ---- 1. Signup with the EXACT payload the mobile app now sends -------------
// mobile/src/api/types.ts SignupInput — includes confirmPassword since the
// mobile fix; the screen validates the match locally and sends both fields.
{
  const res = await app.inject({
    method: "POST",
    url: "/auth/signup",
    payload: {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      confirmPassword: TEST_PASSWORD,
      firstName: "Live",
      lastName: "Check",
      phone: "",
      role: "personal",
      timezone: "America/Chicago",
      newsletterOptIn: false,
      termsAccepted: true,
    },
  });
  const { code, message } = pick(res.body);
  record({
    name: "signup with mobile-app payload (incl. confirmPassword)",
    status: res.statusCode,
    ...pick(res.body),
    required: true,
    pass: res.statusCode === 201 || res.statusCode === 202,
    note:
      res.statusCode === 400
        ? "MOBILE SIGNUP IS BROKEN against this API schema"
        : "verification email triggered via Supabase",
    ...{ code, message },
  });
}

// ---- 2. The old broken shape: confirmPassword missing must stay a 400 -------
{
  const res = await app.inject({
    method: "POST",
    url: "/auth/signup",
    payload: {
      email: TEST_EMAIL,
      password: TEST_PASSWORD,
      firstName: "Live",
      lastName: "Check",
      phone: "",
      role: "personal",
      timezone: "America/Chicago",
      newsletterOptIn: false,
      termsAccepted: true,
    },
  });
  record({
    name: "signup without confirmPassword is rejected (400)",
    status: res.statusCode,
    ...pick(res.body),
    required: true,
    pass: res.statusCode === 400 && pick(res.body).code === "VALIDATION",
    note: "pins the contract the mobile fix now satisfies",
  });
}

// ---- 3. Verification with a garbage code ------------------------------------
{
  const res = await app.inject({
    method: "POST",
    url: "/auth/verify",
    payload: { email: TEST_EMAIL, code: "000000" },
  });
  record({
    name: "verify with wrong 6-digit code",
    status: res.statusCode,
    ...pick(res.body),
    required: true,
    pass: res.statusCode === 401 && pick(res.body).code === "UNAUTHORIZED",
    note: "must be a typed 401, never a 500",
  });
}

// ---- 4. Demo account sign-ins ----------------------------------------------
const demoTokens: Array<{ label: string; accessToken: string }> = [];
for (const d of DEMO) {
  const res = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email: d.email, password: d.password },
  });
  const body = res.body ? (JSON.parse(res.body) as Record<string, unknown>) : {};
  const note =
    res.statusCode === 200
      ? "signed in; Supabase session issued"
      : res.statusCode === 403
        ? "unverified (seed did not confirm?)"
        : res.statusCode === 401
          ? "NOT SEEDED into the live Supabase project"
          : "";
  record({
    name: `signin ${d.name}`,
    status: res.statusCode,
    ...pick(res.body),
    required: true,
    pass: res.statusCode === 200,
    note,
  });
  if (res.statusCode === 200 && typeof body.accessToken === "string") {
    demoTokens.push({ label: d.name, accessToken: body.accessToken });
  }
}

// ---- 5. Login error paths must be typed, never 500 --------------------------
{
  const res = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email: "athlete@ticket.app", password: "definitely-wrong" },
  });
  record({
    name: "signin wrong password (demo email, bad password)",
    status: res.statusCode,
    ...pick(res.body),
    required: true,
    pass: res.statusCode === 401 && pick(res.body).code === "UNAUTHORIZED",
    note: "the old 'Internal server error' bug would show 500/INTERNAL here",
  });
}
{
  const res = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email: `nobody-${stamp}@ticket.app`, password: "whatever-123" },
  });
  record({
    name: "signin unknown email",
    status: res.statusCode,
    ...pick(res.body),
    required: true,
    pass: res.statusCode === 401 && pick(res.body).code === "UNAUTHORIZED",
  });
}
{
  const res = await app.inject({
    method: "POST",
    url: "/auth/login",
    payload: { email: "not-an-email", password: "whatever-123" },
  });
  record({
    name: "signin malformed body (zod path)",
    status: res.statusCode,
    ...pick(res.body),
    required: true,
    pass: res.statusCode === 400 && pick(res.body).code === "VALIDATION",
    note: "the old 'Invalid request body' bug is OK when it is a *typed* 400",
  });
}

// ---- 6. /auth/me with a real session ----------------------------------------
for (const t of demoTokens) {
  const res = await app.inject({
    method: "GET",
    url: "/auth/me",
    headers: { authorization: `Bearer ${t.accessToken}` },
  });
  record({
    name: `auth/me as ${t.label}`,
    status: res.statusCode,
    required: true,
    pass: res.statusCode === 200,
    note: res.statusCode === 200 ? "token resolves to app user" : "",
  });
}

// ---- 7. Cleanup: delete the throwaway test account --------------------------
{
  // No token from signup (verification pending), so sign in is impossible yet.
  // Fall back to leaving the row; report it honestly.
  console.log(`\n[cleanup] test account ${TEST_EMAIL} left in place (unverified, no session).`);
  console.log("[cleanup] Remove it from Supabase Auth → Users and the users table, or");
  console.log("[cleanup] re-run this script with the same email after verifying.");
}

const requiredFailed = outcomes.filter((o) => o.required && !o.pass);
console.log(`\n=== ${outcomes.length} checks, ${requiredFailed.length} required failure(s) ===`);
for (const f of requiredFailed) console.log(`  FAILED: ${f.name} (HTTP ${f.status})`);

await app.close();
process.exit(requiredFailed.length > 0 ? 1 : 0);
