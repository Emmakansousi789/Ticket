import { z } from "zod";
import { emailSchema, passwordSchema, timezoneSchema } from "../lib/validate.js";

/**
 * Registration validation. Pure so it can be unit-tested without a database.
 *
 * Role is "personal" (athlete) or "coach" — the same enum the rest of the
 * product already uses. Password confirmation is enforced here as well as on
 * the client so a mismatched confirm can never create an account.
 */
export const signupSchema = z
  .object({
    email: emailSchema,
    password: passwordSchema,
    confirmPassword: z.string().min(1, "Please confirm your password"),
    firstName: z.string().trim().min(1, "First name is required").max(80),
    lastName: z.string().trim().min(1, "Last name is required").max(80),
    phone: z.string().trim().max(40).optional(),
    role: z.enum(["personal", "coach"], {
      // The accepted wire values are "personal" and "coach". Say so plainly:
      // sending "athlete" is a common client mistake and a message that only
      // says "athlete" reads as if "athlete" were valid.
      errorMap: () => ({ message: 'Role must be "personal" or "coach"' }),
    }),
    timezone: timezoneSchema.optional(),
    newsletterOptIn: z.boolean().default(false),
    termsAccepted: z.boolean(),
    coachCode: z.string().trim().min(4).max(24).optional(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })
  .refine((v) => v.termsAccepted === true, {
    message: "You must accept the Terms of Service",
    path: ["termsAccepted"],
  });

export type SignupInput = z.infer<typeof signupSchema>;

/** Resolve the display name from the split first/last name fields. */
export function buildDisplayName(firstName: string, lastName: string): string {
  return `${firstName.trim()} ${lastName.trim()}`.trim();
}
