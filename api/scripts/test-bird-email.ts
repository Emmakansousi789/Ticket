/**
 * Manual Bird (MessageBird) email smoke test. Sends one sample email through
 * the raw SDK so you can confirm the API key + sender + delivery BEFORE
 * touching the live signup flow.
 *
 * Usage:
 *
 *   1. In api/.env set:
 *        BIRD_API_KEY=<your key from the Bird dashboard>
 *   2. Run:  npx tsx scripts/test-bird-email.ts <recipient@example.com> [from@sender.tld]
 *
 * The default sender is Bird's shared sandbox domain (messagebird.dev), which
 * only delivers to YOUR OWN account email — use a domain verified in Bird for
 * arbitrary recipients. This sends a FIXED sample message; it does not create
 * a user or touch the database, so it is safe to run repeatedly.
 */
import { config } from "dotenv";
import { join } from "node:path";

config({ path: join(process.cwd(), ".env") });

const to = process.argv[2];
const from = process.argv[3] ?? "onboarding@messagebird.dev";

if (!to || !to.includes("@")) {
  console.error(
    "Usage: npx tsx scripts/test-bird-email.ts <recipient@example.com> [from@sender.tld]",
  );
  process.exit(1);
}

const apiKey = process.env.BIRD_API_KEY;
if (!apiKey) {
  console.error("BIRD_API_KEY is empty. Add your Bird API key to api/.env first.");
  process.exit(1);
}

const { BirdClient } = await import("@messagebird/sdk");
const bird = new BirdClient({ apiKey });

console.log(`Sending a test email to ${to} from ${from} via Bird…`);
try {
  const msg = await bird.email.send({
    from: { email: from, name: "Ticket" },
    to: [to],
    subject: "Ticket email test",
    html: "<p>Ticket can send email through Bird. If you can read this, delivery works.</p>",
    text: "Ticket can send email through Bird. If you can read this, delivery works.",
  });
  console.log(`Sent. id=${msg.id} status=${msg.status}`);
  console.log(
    "Check the inbox (and spam). If nothing arrives, check the Bird dashboard activity log.",
  );
} catch (err) {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Send FAILED: ${message}`);
  if (/sender|from/i.test(message)) {
    console.error(
      "The sender address was likely rejected. Verify your domain in the Bird dashboard and pass it as the second argument.",
    );
  }
  process.exit(1);
}
