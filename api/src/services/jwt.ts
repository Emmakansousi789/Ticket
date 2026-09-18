import { SignJWT, jwtVerify } from "jose";
import { env } from "../config/env.js";
import type { UnitPreference } from "../lib/units.js";

export type AccessTokenPayload = {
  sub: string; // user id
  role: "personal" | "coach";
  email: string;
  timezone: string;
  unitPreference: UnitPreference;
};

const secret = new TextEncoder().encode(env.JWT_SECRET);

export async function signAccessToken(payload: AccessTokenPayload): Promise<string> {
  return new SignJWT({
    role: payload.role,
    email: payload.email,
    timezone: payload.timezone,
    unitPreference: payload.unitPreference,
  })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(payload.sub)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(secret);
}

export async function verifyAccessToken(token: string): Promise<AccessTokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, secret, {
      algorithms: ["HS256"],
    });
    if (!payload.sub || !payload.role) return null;
    return {
      sub: payload.sub,
      role: payload.role as AccessTokenPayload["role"],
      email: String(payload.email ?? ""),
      timezone: String(payload.timezone ?? "UTC"),
      unitPreference: payload.unitPreference === "imperial" ? "imperial" : "metric",
    };
  } catch {
    return null;
  }
}
