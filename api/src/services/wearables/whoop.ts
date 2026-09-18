import { env } from "../../config/env.js";
import { Errors } from "../../lib/errors.js";
import { exchangeToken, generatePkce, signState, verifyState } from "./oauth.js";
import type { OAuthToken, OAuthWearableProvider, WearableBatch, WearableEntry } from "./types.js";

const AUTH_URL = "https://api.prod.whoop.com/oauth/oauth2/auth";
const TOKEN_URL = "https://api.prod.whoop.com/oauth/oauth2/token";
const API_BASE = "https://api.prod.whoop.com/developer/v1";
const SCOPES = "read:recovery read:sleep read:workout read:profile";

function required<T>(value: T | undefined, name: string): T {
  if (!value) throw Errors.internal(`Missing Whoop configuration: ${name}`);
  return value;
}

export const whoop: OAuthWearableProvider = {
  name: "whoop",

  async beginAuth(userId: string): Promise<string> {
    const pkce = generatePkce();
    const state = await signState({ userId, provider: "whoop", codeVerifier: pkce.verifier });
    const params = new URLSearchParams({
      response_type: "code",
      client_id: required(env.WHOOP_CLIENT_ID, "WHOOP_CLIENT_ID"),
      redirect_uri: required(env.WHOOP_REDIRECT_URI, "WHOOP_REDIRECT_URI"),
      scope: SCOPES,
      state,
      code_challenge: pkce.challenge,
      code_challenge_method: "S256",
    });
    return `${AUTH_URL}?${params.toString()}`;
  },

  async handleCallback(query: Record<string, string>) {
    if (!query.state) throw Errors.provider("Missing OAuth state");
    if (query.error) throw Errors.provider(`Whoop denied authorization: ${query.error}`);
    const state = await verifyState(query.state);
    if (state.provider !== "whoop") throw Errors.provider("State/ provider mismatch");
    if (!query.code) throw Errors.provider("Missing authorization code");

    const token = await exchangeCode(query.code, state.codeVerifier);
    return { token, userId: state.userId };
  },

  async refresh(refreshToken: string): Promise<OAuthToken> {
    const res = await exchangeToken({
      url: TOKEN_URL,
      body: {
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: required(env.WHOOP_CLIENT_ID, "WHOOP_CLIENT_ID"),
      },
    });
    return {
      accessToken: res.access_token,
      refreshToken: res.refresh_token ?? refreshToken,
      expiresAt: res.expires_in ? new Date(Date.now() + res.expires_in * 1000) : undefined,
    };
  },

  async fetchSince(token: OAuthToken, since?: Date, cursor?: string): Promise<WearableBatch> {
    const sinceIso = since?.toISOString() ?? new Date(Date.now() - 30 * 86_400_000).toISOString();
    const entries: WearableEntry[] = [];
    const MAX_PAGES = 50;

    const fetchList = async (
      path: string,
      map: (record: Record<string, unknown>) => WearableEntry | null,
    ) => {
      let nextToken: string | undefined;
      let page = 0;
      do {
        const params = new URLSearchParams({ start: sinceIso, limit: "100" });
        if (nextToken) params.set("nextToken", nextToken);
        const url = `${API_BASE}${path}?${params.toString()}`;
        const res = await fetch(url, {
          headers: { Authorization: `Bearer ${token.accessToken}` },
        });
        if (res.status === 401) throw new TokenExpiredError();
        if (!res.ok) {
          throw Errors.provider(`Whoop ${path} failed (${res.status})`);
        }
        const json = (await res.json()) as {
          records?: Array<Record<string, unknown>>;
          next_token?: string | null;
        };
        for (const record of json.records ?? []) {
          const entry = map(record);
          if (entry) entries.push(entry);
        }
        nextToken = json.next_token ?? undefined;
        page++;
      } while (nextToken && page < MAX_PAGES);
    };

    await fetchList("/v1/recovery", (r) => {
      const score = (r.score as { recovery_score?: number } | undefined)?.recovery_score;
      const created = r.created_at as string | undefined;
      if (created == null || score == null) return null;
      return {
        entryType: "recovery",
        entryDate: toDay(created),
        externalId: `whoop-recovery-${r.cycle_id ?? r.id}`,
        data: { recoveryScore: score, createdAt: created },
      };
    });
    await fetchList("/v1/cycle", (r) => {
      const created = r.created_at as string | undefined;
      if (created == null || r.strain == null) return null;
      return {
        entryType: "strain",
        entryDate: toDay(created),
        externalId: `whoop-strain-${r.id}`,
        data: { strain: r.strain, kilojoule: r.kilojoule, createdAt: created },
      };
    });
    await fetchList("/v1/sleep", (r) => {
      const created = r.created_at as string | undefined;
      if (created == null) return null;
      return {
        entryType: "sleep",
        entryDate: toDay(created),
        externalId: `whoop-sleep-${r.id}`,
        data: {
          createdAt: created,
          sleepPerformance: (r as Record<string, unknown>).sleep_performance,
          nap: (r as Record<string, unknown>).nap,
          score: (r as Record<string, unknown>).score,
        },
      };
    });
    await fetchList("/v1/workout", (r) => {
      const created = r.created_at as string | undefined;
      if (created == null) return null;
      return {
        entryType: "activity",
        entryDate: toDay(created),
        externalId: `whoop-activity-${r.id}`,
        data: { sportId: r.sport_id, createdAt: created, score: r.score },
      };
    });

    // Cursor = latest date seen; the dedupe index makes overlaps harmless.
    const dates = entries.map((e) => e.entryDate).sort();
    const nextCursor = dates[dates.length - 1] ?? cursor;
    return { entries, cursor: nextCursor };
  },
};

export class TokenExpiredError extends Error {
  constructor() {
    super("Access token expired");
    this.name = "TokenExpiredError";
  }
}

async function exchangeCode(code: string, codeVerifier: string): Promise<OAuthToken> {
  const res = await exchangeToken({
    url: TOKEN_URL,
    body: {
      grant_type: "authorization_code",
      code,
      client_id: required(env.WHOOP_CLIENT_ID, "WHOOP_CLIENT_ID"),
      code_verifier: codeVerifier,
      redirect_uri: required(env.WHOOP_REDIRECT_URI, "WHOOP_REDIRECT_URI"),
    },
  });
  return {
    accessToken: res.access_token,
    refreshToken: res.refresh_token,
    expiresAt: res.expires_in ? new Date(Date.now() + res.expires_in * 1000) : undefined,
    scopes: res.scope?.split(" ").filter(Boolean),
  };
}

function toDay(iso: string): string {
  return new Date(iso).toISOString().slice(0, 10);
}
