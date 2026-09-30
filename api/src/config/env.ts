import dotenv from "dotenv";
import { z } from "zod";

// In development the checked-in .env wins over ambient shell vars (the host
// may leak junk like PORT=0). In production, real environment variables are
// authoritative and are not overridden.
dotenv.config({ override: process.env.NODE_ENV !== "production" });

const boolFromStr = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  // Comma-separated allowlist of browser origins. The permissive default is
  // safe here and is NOT a security boundary: CORS is enforced by browsers,
  // and native mobile clients (this app included) send no Origin header at
  // all, so a non-browser caller is unaffected by this value either way.
  // Real access control is the bearer-token auth middleware plus rate limiting.
  // A future web client should set this to its real origin(s).
  CORS_ORIGINS: z.string().default("*"),
  DATABASE_URL: z.string().min(1),
  // TLS mode for the database connection.
  //   "ca"       — encrypt + verify against the pinned Supabase CA
  //                (certs/prod-ca-2021.crt); the correct mode for the Supabase
  //                session pooler, whose chain is self-signed by that CA and
  //                therefore fails system-trust verification.
  //   "require"  — encrypt + verify against the system trust store (only
  //                useful for hosts with publicly trusted certs).
  //   "no-verify"— encrypt but skip verification (unauthenticated MITM window;
  //                kept only as an escape hatch).
  //   "off"      — plaintext; local docker Postgres only.
  DATABASE_SSL: z.enum(["off", "require", "ca", "no-verify"]).default("off"),

  // Supabase project config. The URL and publishable key are client-safe
  // (shipped in the mobile app), while the service_role key is server-only.
  // Optional for now — required once Supabase Auth/Storage is wired in.
  SUPABASE_URL: z.string().optional(),
  SUPABASE_PUBLISHABLE_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  // Storage bucket for user-uploaded profile photos (POST /auth/avatar).
  SUPABASE_STORAGE_BUCKET: z.string().default("avatars"),

  JWT_SECRET: z.string().min(32),
  DATA_ENCRYPTION_KEY: z.string().min(32),
  // Master key for encrypting per-user AI provider keys at rest (AES-256-GCM,
  // see lib/crypto.ts). Server-only; never shipped to clients.
  ENCRYPTION_KEY: z.string().min(32),

  // Signup email verification (6-digit code).
  // EMAIL_PROVIDER: "console" logs the code server-side (dev/test only);
  // "resend" sends it via the Resend HTTP API using RESEND_API_KEY;
  // "bird" sends it via the Bird (MessageBird) SDK using BIRD_API_KEY.
  EMAIL_PROVIDER: z.enum(["console", "resend", "bird"]).default("console"),
  RESEND_API_KEY: z.string().optional(),
  BIRD_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().default("Ticket <no-reply@ticket.app>"),
  OTP_TTL_MINUTES: z.coerce.number().int().positive().default(10),
  OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().positive().default(60),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),

  // Optional server-side Gemini key. With BYO-AI-key support each user supplies
  // their own provider key, so this is only a future fallback for a paid
  // "use ours" tier — the API never falls back to it by default.
  GEMINI_API_KEY: z.string().min(1).optional(),
  GEMINI_PARSE_MODEL: z.string().default("gemini-3.6-flash"),
  GEMINI_QUERY_MODEL: z.string().default("gemini-3.6-flash"),
  GEMINI_API_ENDPOINT: z.string().url().default("https://generativelanguage.googleapis.com/v1beta"),
  OPENAI_API_ENDPOINT: z.string().url().default("https://api.openai.com/v1"),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  ANTHROPIC_API_ENDPOINT: z.string().url().default("https://api.anthropic.com/v1"),
  ANTHROPIC_MODEL: z.string().default("claude-3-5-haiku-latest"),

  AI_MAX_TEXT_CHARS: z.coerce.number().int().positive().default(8000),
  AI_MAX_IMAGE_BYTES: z.coerce.number().int().positive().default(10_485_760),
  AI_MAX_AUDIO_BYTES: z.coerce.number().int().positive().default(15_728_640),
  AI_MIN_CONFIDENCE: z.coerce.number().min(0).max(1).default(0.6),
  // How far back the Ask tab's context reaches (days).
  AI_QUERY_HISTORY_DAYS: z.coerce.number().int().positive().max(3650).default(90),

  WHOOP_CLIENT_ID: z.string().optional(),
  WHOOP_CLIENT_SECRET: z.string().optional(),
  WHOOP_REDIRECT_URI: z.string().url().optional(),
  GARMIN_CLIENT_ID: z.string().optional(),
  GARMIN_CLIENT_SECRET: z.string().optional(),
  GARMIN_REDIRECT_URI: z.string().url().optional(),

  COACH_CODE_TTL_DAYS: z.coerce.number().int().positive().default(7),
  COACH_CODE_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  // Max accepted avatar upload size (bytes) for POST /auth/avatar.
  AVATAR_MAX_BYTES: z.coerce.number().int().positive().default(5_242_880),
  // A client is flagged "inactive" for their coach after this many days with
  // no new log entry.
  COACH_INACTIVE_THRESHOLD_DAYS: z.coerce.number().int().positive().default(3),

  // Global per-IP request ceiling applied to every route (DoS guardrail).
  GLOBAL_RATE_LIMIT_PER_MIN: z.coerce.number().int().positive().default(240),
  // Per-lambda Postgres pool size. Must stay well below the Supabase plan's
  // per-user+db connection ceiling because every Vercel instance runs its own
  // pool (see db/client.ts).
  DB_POOL_MAX: z.coerce.number().int().positive().default(3),
  // Fail a hung query instead of holding a lambda (and a pooler slot) open.
  DB_STATEMENT_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  _MOCK_GEMINI: boolFromStr,
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  throw new Error("Invalid environment configuration");
}

export const env = parsed.data;

export function isProd(): boolean {
  return env.NODE_ENV === "production";
}
