import type { Role, UnitPreference, User } from "../api/types";

/**
 * Dev auth bypass — lets you test the app without hitting the sign-in /
 * sign-up screens. The real auth flow is untouched; this only short-circuits
 * the session-restore gate in AuthContext.
 *
 * HOW IT WORKS: when enabled, AuthProvider reports a fake signed-in user
 * instead of `signedOut`, so the app boots straight into the main tabs.
 * API calls still go to the local server unauthenticated — anything needing
 * a real session will 401, and `onUnauthorized` disables the bypass
 * automatically (see disableAuthBypass) so you land back on the real
 * sign-in screen.
 *
 * TO REMOVE FOR LAUNCH: set DEV_AUTH_BYPASS = false (the branches in
 * AuthContext are inert once it is false) and DEV_AUTO_LOGIN = null.
 */

export const DEV_AUTH_BYPASS = false;

/**
 * DEV AUTO-LOGIN: when set (and the bypass above is off), the app signs in
 * with these real credentials on cold start — real tokens, so every API call
 * works (coach roster, client detail, notes, …). Seeded demo account; the
 * simulator has no way to type into the sign-in screen, hence this hook.
 * Set to null for launch.
 */
export const DEV_AUTO_LOGIN: { email: string; password: string } | null = {
  email: "coach@ticket.app",
  password: "password123",
};

let active = DEV_AUTH_BYPASS;

export function isAuthBypassActive(): boolean {
  return active;
}

export function disableAuthBypass(): void {
  active = false;
}

/** The placeholder identity the app runs as while the bypass is active. */
export function devBypassUser(): User {
  return {
    id: "dev-bypass-user",
    email: "dev@ticket.local",
    displayName: "Dev Tester",
    firstName: "Dev",
    lastName: "Tester",
    phone: null,
    role: "athlete" as Role,
    timezone: "America/Los_Angeles",
    unitPreference: "imperial" as UnitPreference,
    emailVerified: true,
    newsletterOptIn: false,
    heightCm: 178,
    weightKg: null,
    coachingDetails: null,
    healthConsentAgreedAt: null,
    avatarUrl: null,
    macroGoals: null,
    createdAt: new Date().toISOString(),
  };
}
