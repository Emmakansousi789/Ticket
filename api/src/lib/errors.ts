export type ApiErrorCode =
  | "VALIDATION"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "RATE_LIMITED"
  | "AI_PARSE_FAILED"
  | "AMBIGUOUS_INPUT"
  | "INVALID_MOVEMENT"
  | "CONFLICTING_METRICS"
  | "OUT_OF_DOMAIN"
  | "EMAIL_NOT_VERIFIED"
  | "NO_AI_KEY"
  | "AI_KEY_INVALID"
  | "PROVIDER_ERROR"
  | "CONFLICT"
  | "PAYLOAD_TOO_LARGE"
  | "INTERNAL";

const STATUS: Record<ApiErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  AI_PARSE_FAILED: 422,
  AMBIGUOUS_INPUT: 422,
  INVALID_MOVEMENT: 422,
  CONFLICTING_METRICS: 422,
  OUT_OF_DOMAIN: 422,
  EMAIL_NOT_VERIFIED: 403,
  NO_AI_KEY: 428,
  AI_KEY_INVALID: 422,
  PROVIDER_ERROR: 502,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  INTERNAL: 500,
};

/**
 * Standardized refusal returned whenever a request falls outside the fitness
 * domain (off-topic chat, general knowledge, or prompt injection).
 */
export const TICKET_REFUSAL =
  "I am Ticket's training intelligence engine. I can only assist with your workouts, macros, wearable metrics, and athletic progression.";

export class ApiError extends Error {
  readonly code: ApiErrorCode;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: ApiErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = STATUS[code];
    this.details = details;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        details: this.details,
      },
    };
  }
}

export const Errors = {
  validation: (msg: string, details?: unknown) => new ApiError("VALIDATION", msg, details),
  unauthorized: (msg = "Authentication required") => new ApiError("UNAUTHORIZED", msg),
  forbidden: (msg = "Not allowed") => new ApiError("FORBIDDEN", msg),
  notFound: (msg = "Not found") => new ApiError("NOT_FOUND", msg),
  rateLimited: (msg = "Too many requests") => new ApiError("RATE_LIMITED", msg),
  aiParseFailed: (msg = "Could not parse input", details?: unknown) =>
    new ApiError("AI_PARSE_FAILED", msg, details),
  ambiguous: (msg = "Input is ambiguous", details?: unknown) =>
    new ApiError("AMBIGUOUS_INPUT", msg, details),
  invalidMovement: (msg = "Could not identify a movement", details?: unknown) =>
    new ApiError("INVALID_MOVEMENT", msg, details),
  conflictingMetrics: (msg = "Conflicting metrics detected", details?: unknown) =>
    new ApiError("CONFLICTING_METRICS", msg, details),
  outOfDomain: (msg = TICKET_REFUSAL) => new ApiError("OUT_OF_DOMAIN", msg),
  emailNotVerified: (msg = "Email not verified", details?: unknown) =>
    new ApiError("EMAIL_NOT_VERIFIED", msg, details),
  noAiKey: (msg = "Add your AI key to use this") => new ApiError("NO_AI_KEY", msg),
  invalidAiKey: (msg = "That AI key could not be verified", details?: unknown) =>
    new ApiError("AI_KEY_INVALID", msg, details),
  provider: (msg = "Wearable provider error", details?: unknown) =>
    new ApiError("PROVIDER_ERROR", msg, details),
  conflict: (msg: string) => new ApiError("CONFLICT", msg),
  tooLarge: (msg = "Payload too large") => new ApiError("PAYLOAD_TOO_LARGE", msg),
  internal: (msg = "Internal error") => new ApiError("INTERNAL", msg),
};

/**
 * Normalize any thrown value into a user-presentable message.
 *
 * The `err instanceof Error ? err.message : fallback` pattern was duplicated
 * across modules; this is the single shared implementation.
 */
export function errorMessage(err: unknown, fallback: string): string {
  return err instanceof Error && err.message ? err.message : fallback;
}
