/**
 * Manual Resend smoke test. Sends one verification-code email through the real
 * mailer path so you can confirm Resend delivery + template WITHOUT touching
 * the live signup flow.
 *
 * Usage (only after you have a real Resend API key + verified domain):
 *
 *   1. In api/.env set:
 *        EMAIL_PROVIDER=resend
 *        RESEND_API_KEY=<your key>
 *        EMAIL_FROM=Ticket <no-reply@yourdomain.com>   # a domain verified in Resend
 *   2. Run:  npx tsx scripts/test-email.ts you@example.com
 *
 * This sends a FIXED sample code (123456) — it does not create a user or
 * touch the database, so it is safe to run repeatedly against yourself.
 */
import { config } from "dotenv";
import { join } from "node:path";

config({ path: join(process.cwd(), ".env") });

// Import after dotenv so the mailer reads the resolved env.
const { env } = await import("../src/config/env.js");
const { sendVerificationCode } = await import("../src/services/mailer.js");

const to = process.argv[2];

if (!to || !to.includes("@")) {
  console.error("Usage: npx tsx scripts/test-email.ts <recipient@example.com>");
  process.exit(1);
}

if (env.EMAIL_PROVIDER !== "resend") {
  console.error(
    `EMAIL_PROVIDER is "${env.EMAIL_PROVIDER}", not "resend". ` +
      "Set EMAIL_PROVIDER=resend (and RESEND_API_KEY, EMAIL_FROM) in api/.env first.",
  );
  process.exit(1);
}

if (!env.RESEND_API_KEY) {
  console.error("RESEND_API_KEY is empty. Add your Resend API key to api/.env.");
  process.exit(1);
}

console.log(`Sending a test verification email to ${to} via Resend…`);
await sendVerificationCode(to, "123456");
console.log("Sent. Check the inbox (and spam) for a Ticket verification code.");
