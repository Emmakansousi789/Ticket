import { env } from "../config/env.js";
import { Errors } from "../lib/errors.js";

/**
 * Pluggable mailer for the signup verification code. Dependency-light:
 * "resend" and "bird" use HTTP APIs via global fetch (the Bird SDK is loaded
 * lazily so tests and non-bird configurations never instantiate it); "console"
 * logs the code server-side for local development and tests. The code is NEVER
 * returned in an API response — a console line is the dev-only delivery
 * channel.
 *
 * Note: since the Supabase Auth migration, the live signup flow delegates its
 * verification email to Supabase (whose SMTP is configured in the Supabase
 * dashboard, not here). These providers cover any email the API itself sends.
 */
export async function sendVerificationCode(email: string, code: string): Promise<void> {
  const subject = "Your Ticket verification code";
  const text =
    `Your Ticket verification code is ${code}. ` +
    `It expires in ${env.OTP_TTL_MINUTES} minutes. ` +
    `If you didn't request this, you can safely ignore it.`;

  // Basic branded HTML — deliberate plain markup, no design polish needed yet.
  const html =
    `<div style="font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#1a1a1a">` +
    `<h1 style="font-size:20px;margin:0 0 12px">Ticket</h1>` +
    `<p style="margin:0 0 16px">Your verification code is:</p>` +
    `<p style="font-size:28px;font-weight:700;letter-spacing:6px;margin:0 0 16px">${code}</p>` +
    `<p style="margin:0 0 8px;color:#555">This code expires in ${env.OTP_TTL_MINUTES} minutes.</p>` +
    `<p style="margin:0;color:#888">If you didn't request this, you can safely ignore it.</p>` +
    `</div>`;

  if (env.EMAIL_PROVIDER === "resend") {
    if (!env.RESEND_API_KEY) {
      throw Errors.internal("EMAIL_PROVIDER is 'resend' but RESEND_API_KEY is not set");
    }
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
      },
      body: JSON.stringify({ from: env.EMAIL_FROM, to: [email], subject, text, html }),
    });
    if (!res.ok) {
      throw await providerError(res, "Resend");
    }
    return;
  }

  if (env.EMAIL_PROVIDER === "bird") {
    if (!env.BIRD_API_KEY) {
      throw Errors.internal("EMAIL_PROVIDER is 'bird' but BIRD_API_KEY is not set");
    }
    const { BirdClient } = await import("@messagebird/sdk");
    const bird = new BirdClient({ apiKey: env.BIRD_API_KEY });
    try {
      await bird.email.send({
        from: parseFrom(env.EMAIL_FROM),
        to: [email],
        subject,
        html,
        text,
      });
    } catch (err) {
      // Surface Bird's own reason (unverified sender domain, bad key, …) so an
      // operator can fix the cause without guessing at a bare failure.
      throw Errors.provider(
        `Could not send verification email via Bird: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
    return;
  }

  // console provider: dev/test only. Logged server-side, never sent to the client.
  // eslint-disable-next-line no-console
  console.log(`[mailer] verification code for ${email}: ${code}`);
}

/** Unwrap an HTTP error response into a typed provider error with its reason. */
async function providerError(res: Response, provider: string): Promise<never> {
  let upstream = "";
  try {
    const parsed = (await res.json()) as { message?: string; name?: string };
    upstream = parsed?.message ?? parsed?.name ?? "";
  } catch {
    upstream = await res.text().catch(() => "");
  }
  throw Errors.provider(
    `Could not send verification email via ${provider} (HTTP ${res.status}${upstream ? `: ${upstream}` : ""})`,
  );
}

/**
 * EMAIL_FROM may be a bare address ("no-reply@ticket.app") or the RFC 5322
 * display form ("Ticket <no-reply@ticket.app>"). Bird's SDK wants the two
 * halves separately, so split them; bare addresses get no display name.
 */
function parseFrom(emailFrom: string): { email: string; name?: string } {
  const match = emailFrom.match(/^(.*?)\s*<([^>]+)>$/);
  if (match) {
    const name = match[1]?.trim();
    return { email: match[2]!.trim(), name: name || undefined };
  }
  return { email: emailFrom.trim() };
}
