// Temporary end-to-end BYO-AI-key verification (live Supabase + live Gemini).
// Run manually with: npx tsx scripts/_verify_byo_flow.ts (from api/).
// NOTE: this script is intentionally excluded from the production build
// (tsconfig only compiles src/) and must never ship.
import { config } from "dotenv";
import { join } from "node:path";

// Capture the real server Gemini key from .env BEFORE we mask it below.
const parsed = config({ path: join(process.cwd(), ".env") }).parsed ?? {};
const SERVER_KEY = parsed.GEMINI_API_KEY ?? "";

// Prove there is no silent server-key fallback: run the whole test with the
// server's GEMINI_API_KEY replaced by a bogus value. The BYO path must ignore
// it and use the account's own stored key instead.
process.env.NODE_ENV = "production";
process.env.PORT = "4000";
process.env.GEMINI_API_KEY = "AIzaSyBOGUS_MUST_NOT_BE_USED";

const { buildApp } = await import("../src/app.js");
const { db } = await import("../src/db/client.js");
const { userAiSettings } = await import("../src/db/schema.js");
const { decrypt } = await import("../src/lib/crypto.js");
const { env } = await import("../src/config/env.js");
const { eq } = await import("drizzle-orm");

let failures = 0;
function check(name: string, cond: boolean, extra = "") {
  console.log(`${cond ? "PASS" : "FAIL"} - ${name}${extra ? " :: " + extra : ""}`);
  if (!cond) failures++;
}

console.log(
  "server_key_in_process =",
  env.GEMINI_API_KEY === "AIzaSyBOGUS_MUST_NOT_BE_USED"
    ? "bogus (as intended)"
    : "UNEXPECTED=" + env.GEMINI_API_KEY,
);

const app = await buildApp();

async function call(
  method: "GET" | "POST" | "DELETE",
  url: string,
  token: string,
  payload?: unknown,
) {
  const r = await app.inject({
    method,
    url,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    payload: payload as never,
  });
  let body: any = {};
  try {
    body = r.json();
  } catch {
    body = {};
  }
  return { status: r.statusCode, body };
}

// 1. Login the demo athlete.
const login = await call("POST", "/auth/login", "", {
  email: "athlete@ticket.app",
  password: "password123",
});
check("login athlete@ticket.app", login.status === 200, `status=${login.status}`);
const token: string = login.body.accessToken ?? "";
const userId: string = login.body.user?.id ?? "";

// 2. Clean baseline: remove any previously stored key.
await db.delete(userAiSettings).where(eq(userAiSettings.userId, userId));

// 3. Baseline GET.
const g0 = await call("GET", "/account/ai-key", token);
check("GET ai-key baseline hasKey=false", g0.body.hasKey === false, JSON.stringify(g0.body));

// 4. No-key AI log must return NO_AI_KEY (428).
const nk = await call("POST", "/ai/log", token, { text: "back squat 5x5 at 225" });
check(
  "no-key /ai/log -> NO_AI_KEY (428)",
  nk.status === 428 && nk.body.error?.code === "NO_AI_KEY",
  `status=${nk.status} code=${nk.body.error?.code}`,
);

// 5. Manual (non-AI) logging still works without a key.
const manual = await call("POST", "/workouts", token, {
  entryDate: "2026-08-18",
  title: "Manual test",
  parts: [
    {
      name: "Strength",
      type: "strength",
      rounds: null,
      timeCapSeconds: null,
      durationSeconds: null,
      result: null,
      notes: null,
      sets: [
        {
          movement: "Push Press",
          movementId: null,
          reps: 5,
          weightKg: 50,
          distanceM: null,
          durationSeconds: null,
          rounds: null,
          notes: null,
        },
      ],
    },
  ],
});
check("manual /workouts works without key", manual.status === 201, `status=${manual.status}`);

// 6. Add the key (real live test call to Gemini).
const set = await call("POST", "/account/ai-key", token, {
  provider: "gemini",
  apiKey: SERVER_KEY,
});
check(
  "POST ai-key verified:true via live call",
  set.status === 201 && set.body.verified === true,
  `status=${set.status} body=${JSON.stringify(set.body).slice(0, 140)}`,
);

// 7. Masked GET (never the raw key).
const g1 = await call("GET", "/account/ai-key", token);
const masked = g1.body.maskedKey ?? "";
check(
  "GET ai-key masked (not raw)",
  g1.body.hasKey === true &&
    masked.length > 0 &&
    masked !== SERVER_KEY &&
    !masked.includes(SERVER_KEY),
  JSON.stringify(g1.body),
);

// 8. DB stores ciphertext; decrypt round-trips.
const rows = await db
  .select()
  .from(userAiSettings)
  .where(eq(userAiSettings.userId, userId))
  .limit(1);
const enc = rows[0]?.aiApiKeyEncrypted ?? "";
check(
  "DB stores ciphertext (not plaintext)",
  enc.length > 0 && !enc.includes(SERVER_KEY),
  `preview=${enc.slice(0, 18)}...`,
);
check("DB ciphertext decrypts to original", rows[0] ? decrypt(enc) === SERVER_KEY : false);

// 9. AI parse now uses the user's stored key (server key is bogus in-process).
// Space the live provider calls out so the per-minute quota isn't tripped.
await new Promise((r) => setTimeout(r, 25_000));
const parse = await call("POST", "/ai/log", token, { text: "back squat 5x5 at 225" });
const parseOk = (parse.status === 200 || parse.status === 201) && !parse.body.error;
check(
  "AI parse uses user key (no server fallback)",
  parseOk,
  `status=${parse.status} body=${JSON.stringify(parse.body).slice(0, 180)}`,
);

// 10. Ask tab.
await new Promise((r) => setTimeout(r, 25_000));
const ask = await call("POST", "/ai/query", token, { question: "what's my PR on back squat" });
check(
  "Ask tab answers with user key",
  ask.status === 200 && typeof ask.body.answer === "string" && ask.body.answer.length > 0,
  `status=${ask.status} ans=${JSON.stringify(ask.body.answer ?? ask.body.error).slice(0, 140)}`,
);

// 11. Cleanup: remove the stored test key + close.
await call("DELETE", "/account/ai-key", token);
console.log("\nRESULT:", failures === 0 ? "ALL PASS" : `${failures} FAILURE(S)`);
await app.close();
process.exit(failures === 0 ? 0 : 1);
