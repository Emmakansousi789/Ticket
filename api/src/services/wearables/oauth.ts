import { createHash, randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { env } from "../../config/env.js";
import { Errors } from "../../lib/errors.js";
import type { WearableProviderName } from "./types.js";

export function generatePkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

const secret = new TextEncoder().encode(env.JWT_SECRET);

export type OAuthState = {
  userId: string;
  provider: WearableProviderName;
  codeVerifier: string;
};

/** Stateless OAuth state: signed so the callback can trust user + verifier. */
export async function signState(state: OAuthState): Promise<string> {
  return new SignJWT({
    provider: state.provider,
    codeVerifier: state.codeVerifier,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(state.userId)
    .setIssuedAt()
    .setExpirationTime("10m")
    .sign(secret);
}

export async function verifyState(state: string): Promise<OAuthState> {
  try {
    const { payload } = await jwtVerify(state, secret, { algorithms: ["HS256"] });
    if (!payload.sub || !payload.codeVerifier || !payload.provider) {
      throw Errors.unauthorized("Invalid OAuth state");
    }
    return {
      userId: payload.sub,
      provider: payload.provider as WearableProviderName,
      codeVerifier: String(payload.codeVerifier),
    };
  } catch {
    throw Errors.unauthorized("Invalid or expired OAuth state");
  }
}

export async function exchangeToken(params: {
  url: string;
  body: Record<string, string>;
  basicAuth?: { username: string; password: string };
}): Promise<{
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  user_id?: string;
}> {
  const headers: Record<string, string> = {
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (params.basicAuth) {
    headers.Authorization =
      "Basic " +
      Buffer.from(`${params.basicAuth.username}:${params.basicAuth.password}`).toString("base64");
  }
  const res = await fetch(params.url, {
    method: "POST",
    headers,
    body: new URLSearchParams(params.body).toString(),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw Errors.provider(`Token exchange failed (${res.status})`, { detail: text });
  }
  return (await res.json()) as Awaited<ReturnType<typeof exchangeToken>>;
}
