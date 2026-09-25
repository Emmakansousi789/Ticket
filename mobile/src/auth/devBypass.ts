/**
 * Dev auto-login for local testing.
 *
 * There is deliberately NO dev bypass user in this module any more. It used to
 * export `devBypassUser()`, a fake signed-in identity ("Dev Tester",
 * "dev-bypass-user") behind a `DEV_AUTH_BYPASS = false` flag. Because
 * `AuthContext` imported that function, the flag being false did not help: the
 * placeholder's strings were compiled into the shipped release bundle. A
 * disabled flag with a live payload is still a live payload, so the bypass and
 * its identity were deleted rather than switched off.
 *
 * The same trap applies to the credentials below, which is why they are not
 * here either. See the note on `resolveDevAutoLogin`.
 */

export type DevAutoLoginCredentials = { email: string; password: string };

/**
 * Resolves the auto-login credentials for the current build.
 *
 * The credentials are a *parameter*, deliberately. They used to be a module
 * constant this function returned: because the function is exported, a
 * minifier cannot prove the value is unreachable and the literal survived into
 * the shipped Hermes bundle even with __DEV__ false. Verified by grepping an
 * actual `expo export` artifact. Keeping the literal out of this module is what
 * guarantees it cannot ship.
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
 * DEV AUTO-LOGIN: when non-null, the app signs in on cold start so a simulator
 * — which has no way to type into the sign-in screen — can reach the app.
 *
 * Null in every committed build, so no release artifact carries a credential.
 */
export const DEV_AUTO_LOGIN: DevAutoLoginCredentials | null = null;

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
 * Do NOT paste the credentials into this file. Anything reachable from an
 * exported binding lands in the release bundle: that is exactly how the demo
 * account's email ended up in a shipped artifact, and
 * `src/ai/bundleSecrets.test.ts` now fails the build if it happens again.
 */
