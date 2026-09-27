import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { env } from "../config/env.js";
import { Errors } from "../lib/errors.js";

/**
 * Supabase Auth gateway.
 *
 * Supabase owns credentials now: password storage, hashing, email confirmation,
 * and token issuance. This module is the only place the API talks to it, so the
 * rest of the codebase never sees an auth provider SDK and can be tested
 * against a plain interface.
 *
 * Two clients, deliberately:
 *   - `admin` carries the service-role key and can create users, read any user
 *     by id, and confirm emails. It must never leave the server.
 *   - `public` carries the publishable key and is used only for operations the
 *     signed-in user could legitimately perform themselves.
 *
 * Both are created lazily so that importing this module does not throw at boot
 * when Supabase is not configured — several test suites import routes without
 * providing credentials.
 */

export type SupabaseAuthUser = {
  id: string;
  email: string | null;
  emailVerified: boolean;
  /** app_metadata survives user edits; user_metadata does not. Role lives here. */
  role: "personal" | "coach" | null;
  raw: Record<string, unknown>;
};

let adminClient: SupabaseClient | null = null;
let publicClient: SupabaseClient | null = null;

function requireConfig(): { url: string; serviceKey: string } {
  const url = env.SUPABASE_URL;
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw Errors.internal(
      "Supabase Auth is not configured — set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY",
    );
  }
  return { url, serviceKey };
}

/** Service-role client. Never expose the result of this to a client. */
export function supabaseAdmin(): SupabaseClient {
  if (!adminClient) {
    const { url, serviceKey } = requireConfig();
    adminClient = createClient(url, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return adminClient;
}

function supabasePublic(): SupabaseClient {
  if (!publicClient) {
    const { url } = requireConfig();
    const key = env.SUPABASE_PUBLISHABLE_KEY ?? env.SUPABASE_SERVICE_ROLE_KEY!;
    publicClient = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return publicClient;
}

function toAuthUser(row: Record<string, unknown>): SupabaseAuthUser {
  const meta = (row.user_metadata ?? {}) as Record<string, unknown>;
  const appMeta = (row.app_metadata ?? {}) as Record<string, unknown>;
  const role = appMeta.role ?? meta.role;
  return {
    id: String(row.id),
    email: (row.email as string | null) ?? null,
    emailVerified: Boolean(row.email_confirmed_at),
    role: role === "coach" || role === "personal" ? role : null,
    raw: row,
  };
}

/**
 * Translate a Supabase auth error into one of our own error types.
 *
 * The mapping matters more than it looks: the mobile app branches on these
 * codes to decide between "wrong password", "check your inbox", and "start
 * over", so a generic 500 here would strand a tester on a dead screen.
 */
function authError(err: { message: string; status?: number } | null): never {
  const message = err?.message ?? "Authentication failed";
  if (/invalid login credentials/i.test(message)) {
    throw Errors.unauthorized("Invalid email or password");
  }
  if (/email not confirmed/i.test(message)) {
    throw Errors.emailNotVerified("Please verify your email before signing in");
  }
  if (/already registered|already been registered/i.test(message)) {
    throw Errors.conflict("An account with this email already exists");
  }
  if (/rate limit|too many/i.test(message) || err?.status === 429) {
    throw Errors.rateLimited("Too many attempts, please wait");
  }
  throw Errors.unauthorized(message);
}

export type CreateUserInput = {
  email: string;
  password: string;
  role: "personal" | "coach";
  /** Display name and first/last are mirrored into user_metadata for the client. */
  displayName: string;
  firstName: string;
  lastName: string;
};

/**
 * Create a Supabase user with email confirmation required.
 *
 * `email_confirm: false` is the point of the whole exercise: Supabase sends the
 * verification email and owns whether the address is confirmed, which is what
 * replaces the hand-rolled 6-digit code flow.
 */
export async function createAuthUser(input: CreateUserInput): Promise<SupabaseAuthUser> {
  const { data, error } = await supabaseAdmin().auth.admin.createUser({
    email: input.email,
    password: input.password,
    email_confirm: false,
    user_metadata: {
      display_name: input.displayName,
      first_name: input.firstName,
      last_name: input.lastName,
      role: input.role,
    },
    // app_metadata is not writable through the admin API, so role is promoted
    // to it immediately after creation. Until that succeeds the role is still
    // readable from user_metadata, so nothing breaks in between.
  });
  if (error || !data.user) authError(error);

  const user = toAuthUser(data.user as unknown as Record<string, unknown>);
  await setRole(user.id, input.role);
  return { ...user, role: input.role };
}

/**
 * Promote a role into app_metadata, where the client cannot change it.
 *
 * user_metadata is user-writable through Supabase by default, so a role read
 * from there would let anyone promote themselves to coach. This writes the
 * authoritative copy.
 */
export async function setRole(userId: string, role: "personal" | "coach"): Promise<void> {
  const { error } = await supabaseAdmin().auth.admin.updateUserById(userId, {
    app_metadata: { role },
  });
  if (error) throw Errors.internal(`Failed to set role: ${error.message}`);
}

export async function getAuthUserById(id: string): Promise<SupabaseAuthUser | null> {
  const { data, error } = await supabaseAdmin().auth.admin.getUserById(id);
  if (error) {
    if (/not found/i.test(error.message)) return null;
    throw Errors.internal(`Failed to read user: ${error.message}`);
  }
  if (!data.user) return null;
  return toAuthUser(data.user as unknown as Record<string, unknown>);
}

export async function getAuthUserByEmail(email: string): Promise<SupabaseAuthUser | null> {
  // listUsers is paginated and filters server-side; scanning for one exact
  // address is the only way the admin API offers, so this stays correct but is
  // not something to call in a hot path.
  const admin = supabaseAdmin();
  for (let page = 1; page <= 10; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw Errors.internal(`Failed to search users: ${error.message}`);
    const hit = data.users.find((u) => (u.email ?? "").toLowerCase() === email.toLowerCase());
    if (hit) return toAuthUser(hit as unknown as Record<string, unknown>);
    if (data.users.length < 1000) return null;
  }
  return null;
}

/**
 * Exchange credentials for a session.
 *
 * Returns null when the address exists but is unconfirmed, so the caller can
 * answer 401 with the right code rather than a generic failure. Supabase's
 * error text is the only signal available here, which is why the distinction is
 * made before the error is rethrown.
 */
export async function signInWithPassword(
  email: string,
  password: string,
): Promise<{ accessToken: string; refreshToken: string; user: SupabaseAuthUser } | null> {
  const { data, error } = await supabasePublic().auth.signInWithPassword({ email, password });
  if (error) {
    if (/email not confirmed/i.test(error.message)) return null;
    authError(error);
  }
  if (!data.session || !data.user) throw Errors.unauthorized("Invalid email or password");
  return {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
    user: toAuthUser(data.user as unknown as Record<string, unknown>),
  };
}

/** Re-issue a session from a refresh token. */
export async function refreshSession(
  refreshToken: string,
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const { data, error } = await supabasePublic().auth.refreshSession({
    refresh_token: refreshToken,
  });
  if (error || !data.session) return null;
  return {
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
  };
}

/**
 * Resolve a bearer token to its user.
 *
 * Deliberately does NOT decode the JWT locally. Verifying the signature would
 * mean handling Supabase's key rotation and algorithm changes by hand, and a
 * subtly wrong check is an auth bypass. One network round-trip is not worth
 * that risk, and the alternative — trusting an unverified `sub` — is exactly
 * the bug this avoids.
 */
export async function getUserFromToken(accessToken: string): Promise<SupabaseAuthUser | null> {
  const { data, error } = await supabasePublic().auth.getUser(accessToken);
  if (error || !data.user) return null;
  return toAuthUser(data.user as unknown as Record<string, unknown>);
}

/** Sign a user out everywhere and revoke their sessions. */
export async function signOut(userId: string): Promise<void> {
  await supabaseAdmin().auth.admin.signOut(userId, "global");
}

/**
 * Permanently remove a Supabase identity.
 *
 * Used on account deletion. Revoking sessions alone is not enough: the address
 * would stay taken, so the person could not sign up again with it.
 */
export async function deleteAuthUser(userId: string): Promise<void> {
  const { error } = await supabaseAdmin().auth.admin.deleteUser(userId);
  if (error) throw Errors.internal(`Failed to delete identity: ${error.message}`);
}

/** Trigger Supabase's own verification email for an unconfirmed address. */
export async function resendVerification(email: string): Promise<void> {
  await supabasePublic().auth.resend({ type: "signup", email });
}

/**
 * Confirm an email address and return the resulting session.
 *
 * Supabase supports two shapes for the same flow: a 6-digit code the user types
 * (the `email` OTP type) and a magic link (the `signup` type). The app's
 * verify screen asks for a code, so `email` is tried first and `signup` second —
 * a project configured for link-based templates would otherwise fail with a
 * confusing "invalid code" for a link the user actually followed correctly.
 *
 * Returns null rather than throwing: the caller answers 401, and a wrong code
 * is an ordinary outcome here, not an exceptional one.
 */
export async function verifyEmailCode(
  email: string,
  code: string,
): Promise<{ accessToken: string; refreshToken: string } | null> {
  const attempts = [
    { type: "email" as const, token: code },
    { type: "signup" as const, token: code },
  ];

  let lastError: { message: string } | null = null;
  for (const attempt of attempts) {
    const { data, error } = await supabasePublic().auth.verifyOtp({
      email,
      token: attempt.token,
      type: attempt.type,
    });
    if (!error && data.session) {
      return {
        accessToken: data.session.access_token,
        refreshToken: data.session.refresh_token,
      };
    }
    lastError = error;
  }
  if (lastError && !/invalid|expired|token/i.test(lastError.message)) {
    throw Errors.internal(`Verification failed: ${lastError.message}`);
  }
  return null;
}
