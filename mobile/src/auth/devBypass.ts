import type { User } from "../api/types";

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
 * TO REMOVE FOR LAUNCH: nothing to do for the auto-login — it is now gated on
 * __DEV__ and resolves to null in every release build. DEV_AUTH_BYPASS is
 * already false and the branches in AuthContext are inert while it stays so.
 */

export const DEV_AUTH_BYPASS = false;

export type DevAutoLoginCredentials = { email: string; password: string };

/**
 * Resolves the auto-login credentials for the current build.
 *
 * The credentials are a *parameter*, deliberately. They used to be a module
 * constant that this exported function returned: because the function is
 * exported, a minifier cannot prove the value is unreachable and the literal
 * survived into the shipped Hermes bundle even with __DEV__ false. Verified by
 * grepping an actual `expo export` artifact. Keeping the literal out of this
 * module is what guarantees it cannot ship.
 *
 * Fails closed: if `__DEV__` is somehow absent (a non-React-Native context, a
 * bundler quirk) this returns null rather than throwing, because the failure
 * mode we care about is "never ship a demo-account auto-login".
 */
export function resolveDevAutoLogin(
  isDevBuild: boolean,
  credentials: DevAutoLoginCredentials,
): DevAutoLoginCredentials | null {
  return isDevBuild ? credentials : null;
}

/** True in dev/debug builds; Metro strips these branches from release bundles. */
function isDevBuild(): boolean {
  return typeof __DEV__ !== "undefined" && __DEV__ === true;
}

/**
 * DEV AUTO-LOGIN: when set (and the bypass above is off), the app signs in
 * with these real credentials on cold start — real tokens, so every API call
 * works (coach roster, client detail, notes, …). Seeded demo account; the
 * simulator has no way to type into the sign-in screen, hence this hook.
 *
 * Gated on __DEV__, so it is null in any release build. Previously this was a
 * plain constant that had to be nulled by hand before shipping — a real
 * footgun, since a release build would silently auto-sign-in as the demo
 * coach account.
 */
export const DEV_AUTO_LOGIN: { email: string; password: string } | null = null;

/**
 * RESTORING AUTO-LOGIN FOR LOCAL TESTING — this file is the wrong place, and
 * that is the point. Put the credentials in an uncommitted local file, e.g.
 * `mobile/src/auth/devAutoLogin.local.ts` (already gitignored), exporting
 * `DEV_AUTO_LOGIN_CREDENTIALS`, then temporarily set:
 *
 *   import { DEV_AUTO_LOGIN_CREDENTIALS } from "./devAutoLogin.local";
 *   export const DEV_AUTO_LOGIN = resolveDevAutoLogin(
 *     isDevBuild(), DEV_AUTO_LOGIN_CREDENTIALS);
 *
 * Do NOT paste the credentials into this file. Anything referenced from an
 * exported binding lands in the release bundle: this was confirmed by finding
 * the demo account's email in an `expo export` artifact while the auto-login
 * was already `null`.
 */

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
    // Must be one of Role ("personal" | "coach"). "athlete" is the product
    // word for "personal" but is not a valid Role value — a cast here would
    // hide that from the compiler.
    role: "personal",
    timezone: "America/Los_Angeles",
    unitPreference: "imperial",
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
