import type { FastifyReply, FastifyRequest } from "fastify";
import { eq } from "drizzle-orm";
import { authContext } from "../db/authContext.js";
import { db } from "../db/client.js";
import { users, type User } from "../db/schema.js";
import { Errors } from "../lib/errors.js";
import { getUserFromToken, type SupabaseAuthUser } from "../services/supabaseAuth.js";

/**
 * The shape every route already depends on.
 *
 * Deliberately unchanged from the pre-Supabase implementation: `sub` is still
 * the app's own `users.id`, never Supabase's auth.users uuid. That is what lets
 * all 25 tables, their foreign keys, and their RLS policies keep working
 * without being touched. Supabase's uuid is an implementation detail of how we
 * resolve this id, not an id anything downstream should see.
 */
export type AccessTokenPayload = {
  sub: string;
  role: "personal" | "coach";
  email: string;
  timezone: string;
  unitPreference: "metric" | "imperial";
};

declare module "fastify" {
  interface FastifyRequest {
    auth: AccessTokenPayload;
  }
}

/**
 * Resolve a Supabase identity to the app's user row.
 *
 * Three cases, in the order they must be tried:
 *   1. `auth_user_id` match — the steady state after migration.
 *   2. Email match, then link and persist — the one-time upgrade for an account
 *      that predates Supabase Auth. Without this, every existing user would be
 *      locked out on their first sign-in after deploy.
 *   3. No local row — a Supabase user that our database has never seen. Rejected
 *      rather than auto-created: silently provisioning a profile for an
 *      identity that skipped our signup route would bypass the terms-acceptance
 *      and coach-linking steps that live there.
 */
export async function resolveLocalUser(authUser: SupabaseAuthUser): Promise<User | null> {
  const byAuthId = await db.select().from(users).where(eq(users.authUserId, authUser.id)).limit(1);
  if (byAuthId[0]) return byAuthId[0];

  if (!authUser.email) return null;

  const byEmail = await db
    .select()
    .from(users)
    .where(eq(users.email, authUser.email.toLowerCase()))
    .limit(1);
  const existing = byEmail[0];
  if (!existing) return null;

  const [linked] = await db
    .update(users)
    .set({ authUserId: authUser.id, updatedAt: new Date() })
    .where(eq(users.id, existing.id))
    .returning();
  return linked ?? existing;
}

export async function requireAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw Errors.unauthorized();
  }
  const token = header.slice("Bearer ".length).trim();

  const authUser = await getUserFromToken(token);
  if (!authUser) throw Errors.unauthorized("Invalid or expired token");

  const user = await resolveLocalUser(authUser);
  if (!user) throw Errors.unauthorized("No app account is linked to this identity");

  // email_verified is mirrored from Supabase so the rest of the app, and the
  // /auth/me payload the mobile client reads, keeps one source of truth.
  if (user.emailVerified !== authUser.emailVerified) {
    await db
      .update(users)
      .set({ emailVerified: authUser.emailVerified, updatedAt: new Date() })
      .where(eq(users.id, user.id));
    user.emailVerified = authUser.emailVerified;
  }

  request.auth = {
    sub: user.id,
    role: user.role,
    email: user.email,
    timezone: user.timezone,
    unitPreference: user.unitPreference,
  };
  // Make the user id visible to the DB layer so RLS policies can enforce it.
  authContext.enterWith({ userId: user.id });
}

export function requireRole(...roles: Array<"personal" | "coach">) {
  return async (request: FastifyRequest): Promise<void> => {
    await requireAuth(request, {} as FastifyReply);
    if (!roles.includes(request.auth.role)) throw Errors.forbidden();
  };
}
