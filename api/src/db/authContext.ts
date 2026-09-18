import { AsyncLocalStorage } from "node:async_hooks";

/**
 * Carries the authenticated user id for the duration of a request so the
 * database layer can stamp `app.current_user_id` on each connection and let
 * Postgres Row-Level Security restrict rows to the authenticated user.
 *
 * `null` means "unauthenticated" (public routes) — RLS then denies all
 * tenant-owned rows.
 */
export const authContext = new AsyncLocalStorage<{ userId: string | null }>();
