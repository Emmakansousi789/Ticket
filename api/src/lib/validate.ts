import { z, type ZodType } from "zod";
import { Errors } from "./errors.js";

/**
 * Parse a request body with a Zod schema, stripping unknown keys by default
 * and throwing a typed VALIDATION error on failure.
 */
export function parseBody<T extends ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw Errors.validation("Invalid request body", result.error.flatten());
  }
  return result.data;
}

/** Strictly validate AI-parsed output before it ever touches the database. */
export function parseAiOutput<T extends ZodType>(schema: T, output: unknown): z.infer<T> {
  const result = schema.safeParse(output);
  if (!result.success) {
    throw Errors.aiParseFailed("AI returned an invalid structure", result.error.flatten());
  }
  return result.data;
}

/** Validate path parameters (:id, :clientId, etc.) as strictly as bodies. */
export function parseParams<T extends ZodType>(schema: T, params: unknown): z.infer<T> {
  const result = schema.safeParse(params);
  if (!result.success) {
    throw Errors.validation("Invalid path parameters", result.error.flatten());
  }
  return result.data;
}

export const emailSchema = z.string().trim().toLowerCase().email("Invalid email address").max(320);

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(128, "Password must be at most 128 characters");

export const uuidSchema = z.string().uuid("Invalid id");

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export const timezoneSchema = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .refine(isValidTimeZone, "Invalid IANA timezone");
