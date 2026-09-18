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
 * AuthContext are inert once it is false).
 */

export const DEV_AUTH_BYPASS = true;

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
