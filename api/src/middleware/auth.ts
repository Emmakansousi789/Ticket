import type { FastifyReply, FastifyRequest } from "fastify";
import { authContext } from "../db/authContext.js";
import { Errors } from "../lib/errors.js";
import { verifyAccessToken, type AccessTokenPayload } from "../services/jwt.js";

declare module "fastify" {
  interface FastifyRequest {
    auth: AccessTokenPayload;
  }
}

export async function requireAuth(request: FastifyRequest, _reply: FastifyReply): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw Errors.unauthorized();
  }
  const token = header.slice("Bearer ".length).trim();
  const payload = await verifyAccessToken(token);
  if (!payload) throw Errors.unauthorized("Invalid or expired token");
  request.auth = payload;
  // Make the user id visible to the DB layer so RLS policies can enforce it.
  authContext.enterWith({ userId: payload.sub });
}

export function requireRole(...roles: Array<"personal" | "coach">) {
  return async (request: FastifyRequest): Promise<void> => {
    await requireAuth(request, {} as FastifyReply);
    if (!roles.includes(request.auth.role)) throw Errors.forbidden();
  };
}
