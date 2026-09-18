export type LegalDocument = "terms" | "privacy";

// ──────────────────────────────────────────────────────────────────────
// ⚠️  BLOCKS APP STORE / GOOGLE PLAY SUBMISSION
//
// These are PLACEHOLDER values. They resolve to pages that do not yet
// exist. Before you can submit to either store you MUST:
//
// 1. Write a real Privacy Policy and host it at a public HTTPS URL.
//    Cover: what data is collected, why, retention period, deletion
//    process, third-party providers (AI, wearables, Supabase), and
//    coach-client data sharing.
//
// 2. Write real Terms of Use and host them at a public HTTPS URL.
//    Include: health/medical disclaimer, acceptable use, coach/client
//    sharing rules, account-deletion terms.
//
// 3. Set up a monitored support email address.
//
// 4. Replace the three constants below with the real URLs/email.
//
// Apple will reject the app if these link to non-existent pages.
// ──────────────────────────────────────────────────────────────────────
export const SUPPORT_EMAIL = "support@ticket.app";
export const PRIVACY_POLICY_URL = "https://ticket.app/privacy";
export const TERMS_URL = "https://ticket.app/terms";
