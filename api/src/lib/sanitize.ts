/**
 * Guardrails for AI-generated text before it is stored or returned to clients.
 *
 * The model output is never rendered as HTML anywhere in this app (React
 * Native renders plain text), but sanitizing server-side is the authoritative
 * defense against control characters, log/console injection, and runaway
 * output length. It also normalizes line endings so a transcript can't inject
 * control sequences into logs or downstream tooling.
 */

// C0 control characters (except \t) and DEL. Keeps \n as the only structural
// whitespace so embedded escape sequences / ANSI are stripped.
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function sanitizeText(input: string, maxLength = 5000): string {
  return input
    .replace(CONTROL_CHARS, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLength);
}

/** Sanitize a nullable field, returning null when empty after cleaning. */
export function sanitizeNullable(
  value: string | null | undefined,
  maxLength = 2000,
): string | null {
  if (value == null) return null;
  const cleaned = sanitizeText(value, maxLength);
  return cleaned.length === 0 ? null : cleaned;
}
