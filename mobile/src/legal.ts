export type LegalDocument = "terms" | "privacy";

// ──────────────────────────────────────────────────────────────────────
// Live legal pages, served from the API deployment:
//   https://ticket-api-phi.vercel.app/api/legal/privacy
//   https://ticket-api-phi.vercel.app/api/legal/terms
// (rendered by api/src/modules/legal/ — update the copy in BOTH places:
//  docs/PRIVACY_POLICY.md + docs/TERMS_OF_SERVICE.md, and
//  api/src/modules/legal/legalPages.ts.)
//
// SUPPORT_EMAIL is a monitored inbox (check it before store submission).
// ──────────────────────────────────────────────────────────────────────
export const SUPPORT_EMAIL = "support@ticket.app";
export const PRIVACY_POLICY_URL = "https://ticket-api-phi.vercel.app/api/legal/privacy";
export const TERMS_URL = "https://ticket-api-phi.vercel.app/api/legal/terms";
