import { env } from "../config/env.js";
import { Errors } from "../lib/errors.js";

/**
 * Pluggable mailer for the signup verification code. Dependency-free:
 * "resend" uses the Resend HTTP API via global fetch; "console" logs the code
 * server-side for local development and tests. The code is NEVER returned in
 * an API response — a console line is the dev-only delivery channel.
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

  const body = { from: env.EMAIL_FROM, to: [email], subject, text, html };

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
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      // Surface Resend's own message (invalid key, unverified domain, etc.)
      // so an operator can fix the cause without guessing at a bare HTTP code.
      let upstream = "";
      try {
        const parsed = (await res.json()) as { message?: string; name?: string };
        upstream = parsed?.message ?? parsed?.name ?? "";
      } catch {
        upstream = await res.text().catch(() => "");
      }
      throw Errors.provider(
        `Could not send verification email (HTTP ${res.status}${upstream ? `: ${upstream}` : ""})`,
      );
    }
    return;
  }

  // console provider: dev/test only. Logged server-side, never sent to the client.
  // eslint-disable-next-line no-console
  console.log(`[mailer] verification code for ${email}: ${code}`);
}
