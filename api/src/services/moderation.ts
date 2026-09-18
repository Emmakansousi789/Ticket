import { sanitizeText } from "../lib/sanitize.js";
import { Errors } from "../lib/errors.js";

/**
 * Baseline safety filter for user-authored shared text. Private training notes
 * remain private, but content still passes through this guard before storage.
 * Production deployments can extend this list through a dedicated moderation
 * provider without changing route contracts.
 */
const BLOCKED_PHRASES = [
  "<script",
  "javascript:",
  "i will hurt you",
  "i am going to hurt you",
  "sexually explicit",
];

export const REPORT_REASONS = [
  "harassment",
  "threat",
  "sexual_content",
  "hate_or_abuse",
  "spam",
  "other",
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

export function moderateUserText(value: string, maxLength = 5000): string {
  const clean = sanitizeText(value, maxLength);
  const normalized = clean.toLowerCase();
  if (BLOCKED_PHRASES.some((phrase) => normalized.includes(phrase))) {
    throw Errors.validation("This content cannot be posted");
  }
  return clean;
}

export function isReportReason(value: string): value is ReportReason {
  return (REPORT_REASONS as readonly string[]).includes(value);
}
