/**
 * Legal pages served over HTTPS for the mobile app's Privacy Policy / Terms
 * links (mobile/src/legal.ts points at these URLs).
 *
 * The text is the adopted copy from docs/PRIVACY_POLICY.md and
 * docs/TERMS_OF_SERVICE.md (Texas jurisdiction, TDPSA rights). If the schema
 * changes what data is collected, update BOTH the docs/ file and the content
 * here — docs/DATA_INVENTORY.md is the source of truth for the data claims.
 *
 * The renderer is intentionally tiny (headings, italic lines, bullet lists,
 * paragraphs — nothing else). It escapes every interpolated value so the copy
 * can be edited freely without becoming an injection vector.
 */

export type LegalDoc = "privacy" | "terms";

export const LEGAL_ROUTES: Record<LegalDoc, string> = {
  privacy: "/legal/privacy",
  terms: "/legal/terms",
};

/** HTML-escape a value for interpolation into element text. */
export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

const PRIVACY_POLICY: string = `# Privacy Policy — Ticket

*Effective Date: September 18, 2026*
*Governing Law: State of Texas, United States*

## 1. Overview
Ticket ("we," "our," or "us") respects your privacy. This Privacy Policy details how we collect, use, and protect your information when you use the Ticket mobile application and related services. By using Ticket, you agree to the practices described in this policy.

## 2. Information We Collect
We collect information that is strictly necessary to provide our functional fitness journaling, wearable synchronization, and coaching features:
* Account Information: Email address, hashed credentials, display name, and optional profile data provided during signup.
* Health & Wearable Telemetry: Data synced from authorized third-party integrations (such as Whoop and Garmin) or native device health platforms (Apple Health and Google Health Connect), including sleep performance, recovery percentages, stress indicators, heart rate metrics, and workout logs.
* Fitness & Nutrition Logs: User-generated logs, text reflections, voice notes, images, and parsed MyFitnessPal macro screenshots processed to track your daily goals and workout progression.
* Coaching & Moderation Data: Connection links with coaches, shared private notes, account blocks, and safety reports submitted through our moderation workflows.

## 3. How Data is Processed and Stored
* Text Logs: Text entries are processed primarily on-device via a quantized Llama model, ensuring your text data remains private and local to your device.
* Media & Cloud Transit: Voice and image inputs (including macro screenshots) are transmitted securely to trusted cloud processors (such as hosted Gemini APIs) solely for real-time transcription and vision parsing; we do not store raw media files post-parsing.
* Database & Persistence: Structured records, user profiles, and encrypted tokens are stored securely in a PostgreSQL database under strict row-level security (RLS).

## 4. Texas Data Privacy and Security Act (TDPSA) Rights
If you are a resident of Texas, the Texas Data Privacy and Security Act provides you with specific rights regarding your personal data:
* Right to Access: Confirm whether we are processing your personal data and access that data.
* Right to Correct: Request correction of inaccuracies in your personal data.
* Right to Delete: Request deletion of personal data provided by or obtained about you.
* Right to Portability: Obtain a copy of your personal data in a portable and readily usable format.
* Appeals: If we decline to take action on a consumer rights request, you may submit an appeal by contacting us. If your appeal is denied, you may contact the Texas Attorney General.

To exercise these rights, or to initiate an immediate and permanent account deletion directly from your app settings (satisfying Apple App Store and Google Play standards), navigate to your **Account Settings** within the app.

## 5. Contact Information
For privacy questions, legal requests, or support inquiries, please contact us at:
* Support Email: support@ticket.app
`;

const TERMS_OF_SERVICE: string = `# Terms of Service — Ticket

*Effective Date: September 18, 2026*

## 1. Acceptance of Terms
By accessing or using the Ticket mobile application, you agree to be bound by these Terms of Service. If you do not agree to these terms, do not use the application.

## 2. Description of Service
Ticket provides a minimalist fitness tracking and journaling platform tailored for CrossFit and HYROX athletes, featuring on-device text parsing, wearable integrations, performance statistics, and an optional coach portal.

## 3. Account Creation & Security
You must safeguard your account credentials and ensure all registration details provided are accurate. You are responsible for all activities that occur under your account. You may permanently delete your account at any time directly through the app settings.

## 4. User-Generated Content & Safety
* You retain ownership of your workout logs, notes, and media.
* You agree not to upload harmful, abusive, or unauthorized content. Ticket provides blocking and reporting mechanisms to address safety or behavioral concerns between connected accounts.

## 5. Governing Law and Jurisdiction
These Terms shall be governed by and construed in accordance with the laws of the **State of Texas, United States**, without regard to its conflict of law principles. Any legal action or proceeding arising under these Terms shall be brought exclusively in the state or federal courts located in Texas, and you consent to the personal jurisdiction of such courts.

## 6. Changes to Terms
We reserve the right to modify these terms at any time. Continued use of the application following any modifications constitutes your acceptance of the updated terms.

## 7. Contact
For questions regarding these Terms, please reach out to:
* Support Email: support@ticket.app
`;

const CONTENT: Record<LegalDoc, string> = {
  privacy: PRIVACY_POLICY,
  terms: TERMS_OF_SERVICE,
};

const TITLES: Record<LegalDoc, string> = {
  privacy: "Privacy Policy — Ticket",
  terms: "Terms of Service — Ticket",
};

/** Render one line of the markdown-ish source into an HTML fragment. */
function renderLine(line: string): string {
  const escaped = escapeHtml(line.trim());
  if (escaped.startsWith("### ")) return `<h3>${escaped.slice(4)}</h3>`;
  if (escaped.startsWith("## ")) return `<h2>${escaped.slice(3)}</h2>`;
  if (escaped.startsWith("# ")) return `<h1>${escaped.slice(2)}</h1>`;
  if (escaped.startsWith("* ")) return `<li>${escaped.slice(2)}</li>`;
  if (escaped.startsWith("*") && escaped.endsWith("*") && escaped.length > 2) {
    return `<p class="meta"><em>${escaped.slice(1, -1)}</em></p>`;
  }
  if (escaped === "") return "";
  return `<p>${escaped}</p>`;
}

/** Render a full standalone HTML document for one legal document. */
export function renderLegalHtml(doc: LegalDoc): string {
  const body = CONTENT[doc]
    .split("\n")
    .map(renderLine)
    .filter((fragment) => fragment !== "")
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(TITLES[doc])}</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; color: #1c1917; background: #fafaf9; margin: 0; }
  main { max-width: 42rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; line-height: 1.65; }
  h1 { font-size: 1.75rem; line-height: 1.2; }
  h2 { font-size: 1.15rem; margin-top: 2rem; }
  h3 { font-size: 1rem; }
  p.meta { color: #57534e; font-size: 0.95rem; }
  ul { padding-left: 1.25rem; }
  li { margin: 0.35rem 0; }
  a { color: #bc6b4f; }
</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>
`;
}
