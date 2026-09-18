import { createHmac, randomBytes } from "node:crypto";
import { env } from "../../config/env.js";
import { Errors } from "../../lib/errors.js";
import type { OAuthToken, OAuthWearableProvider, WearableBatch, WearableEntry } from "./types.js";

/**
 * Garmin Health API uses a two-step OAuth 1.0a-style flow:
 *   request_token -> user authorizes -> access_token,
 * then data requests are signed with HMAC-SHA1 using the access token secret.
 * Garmin access tokens are long-lived (no standard refresh grant), so the
 * access_token_secret is carried in the `refreshToken` field of OAuthToken.
 */

const REQUEST_TOKEN_URL = "https://connectapi.garmin.com/oauth-service/oauth/request_token";
const ACCESS_TOKEN_URL = "https://connectapi.garmin.com/oauth-service/oauth/access_token";
const AUTHORIZE_URL = "https://connect.garmin.com/oauthConfirm";
const API_BASE = "https://apis.garmin.com/wellness-api/rest";

function consumerKey(): string {
  if (!env.GARMIN_CLIENT_ID) throw Errors.internal("Missing GARMIN_CLIENT_ID");
  return env.GARMIN_CLIENT_ID;
}
function consumerSecret(): string {
  if (!env.GARMIN_CLIENT_SECRET) throw Errors.internal("Missing GARMIN_CLIENT_SECRET");
  return env.GARMIN_CLIENT_SECRET;
}
function redirectUri(): string {
  if (!env.GARMIN_REDIRECT_URI) throw Errors.internal("Missing GARMIN_REDIRECT_URI");
  return env.GARMIN_REDIRECT_URI;
}

type PendingAuth = { userId: string; secret: string; expiresAt: number };
const pending = new Map<string, PendingAuth>();

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of pending) if (now > v.expiresAt) pending.delete(k);
}, 60_000).unref();

export const garmin: OAuthWearableProvider = {
  name: "garmin",

  async beginAuth(userId: string): Promise<string> {
    const res = await fetch(REQUEST_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: basic(consumerKey(), consumerSecret()),
        "Content-Type": "application/x-www-form-urlencoded",
      },
    });
    if (!res.ok) {
      throw Errors.provider(`Garmin request_token failed (${res.status})`);
    }
    const body = new URLSearchParams(await res.text());
    const oauthToken = body.get("oauth_token");
    const oauthTokenSecret = body.get("oauth_token_secret");
    if (!oauthToken || !oauthTokenSecret) {
      throw Errors.provider("Garmin request_token response was incomplete");
    }

    pending.set(oauthToken, {
      userId,
      secret: oauthTokenSecret,
      expiresAt: Date.now() + 10 * 60_000,
    });

    const params = new URLSearchParams({
      oauth_token: oauthToken,
      oauth_callback: redirectUri(),
    });
    return `${AUTHORIZE_URL}?${params.toString()}`;
  },

  async handleCallback(query: Record<string, string>) {
    const oauthToken = query.oauth_token;
    const verifier = query.oauth_verifier;
    if (!oauthToken || !verifier) throw Errors.provider("Garmin callback missing parameters");

    const pendingAuth = pending.get(oauthToken);
    if (!pendingAuth) throw Errors.provider("Unknown or expired Garmin authorization");
    pending.delete(oauthToken);

    const res = await fetch(ACCESS_TOKEN_URL, {
      method: "POST",
      headers: {
        Authorization: basic(consumerKey(), consumerSecret()),
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        oauth_token: oauthToken,
        oauth_token_secret: pendingAuth.secret,
        oauth_verifier: verifier,
      }).toString(),
    });
    if (!res.ok) {
      throw Errors.provider(`Garmin access_token failed (${res.status})`);
    }
    const body = new URLSearchParams(await res.text());
    const accessToken = body.get("access_token");
    const accessTokenSecret = body.get("access_token_secret");
    if (!accessToken || !accessTokenSecret) {
      throw Errors.provider("Garmin access_token response was incomplete");
    }

    return {
      token: { accessToken, refreshToken: accessTokenSecret },
      userId: pendingAuth.userId,
    };
  },

  async refresh(refreshToken: string): Promise<OAuthToken> {
    // Garmin tokens are long-lived; there is no standard refresh grant.
    return { accessToken: "", refreshToken };
  },

  async fetchSince(token: OAuthToken, since?: Date): Promise<WearableBatch> {
    const startSec = Math.floor((since?.getTime() ?? Date.now() - 30 * 86_400_000) / 1000);
    const endSec = Math.floor(Date.now() / 1000);
    const secret = token.refreshToken;
    if (!secret) throw Errors.provider("Garmin token secret missing");

    const entries: WearableEntry[] = [];
    const collect = (
      kind: WearableEntry["entryType"],
      rows: unknown[],
      idOf: (r: any) => unknown,
    ) => {
      for (const r of rows as Array<Record<string, unknown>>) {
        const created = r.calendarDate ?? r.summaryId ?? r.startTimeInSeconds;
        if (created == null) continue;
        entries.push({
          entryType: kind,
          entryDate: garminDay(created),
          externalId: `garmin-${kind}-${idOf(r)}`,
          data: r,
        });
      }
    };

    // Garmin Wellness API pages results via offset/limit with a `paging` block.
    const getPages = async (path: string, arrayKey: string): Promise<unknown[]> => {
      let offset = 0;
      const limit = 100;
      const all: unknown[] = [];
      const MAX_PAGES = 50;
      for (let page = 0; page < MAX_PAGES; page++) {
        const sep = path.includes("?") ? "&" : "?";
        const url = `${API_BASE}${path}${sep}offset=${offset}&limit=${limit}`;
        const res = await fetch(url, {
          headers: {
            Authorization: oauth1Header("GET", url, token.accessToken, secret),
          },
        });
        if (!res.ok) throw Errors.provider(`Garmin ${path} failed (${res.status})`);
        const json = (await res.json()) as Record<string, unknown>;
        const arr = (json[arrayKey] as unknown[] | undefined) ?? [];
        all.push(...arr);
        const paging = json.paging as
          { offset?: number; limit?: number; total?: number } | undefined;
        const total = paging?.total ?? 0;
        if (arr.length < limit || (total > 0 && offset + arr.length >= total)) break;
        offset += arr.length;
      }
      return all;
    };

    const sleeps = await getPages(
      `/sleeps?uploadStartTimeInSeconds=${startSec}&uploadEndTimeInSeconds=${endSec}`,
      "sleeps",
    );
    collect("sleep", sleeps, (r) => r.summaryId ?? r.id);

    const stress = await getPages(
      `/stressDetails?uploadStartTimeInSeconds=${startSec}&uploadEndTimeInSeconds=${endSec}`,
      "stressDetails",
    );
    collect("stress", stress, (r) => r.summaryId ?? r.id);

    const activities = await getPages(
      `/activities?uploadStartTimeInSeconds=${startSec}&uploadEndTimeInSeconds=${endSec}`,
      "activities",
    );
    collect("activity", activities, (r) => r.summaryId ?? r.id);

    const dates = entries.map((e) => e.entryDate).sort();
    return { entries, cursor: dates[dates.length - 1] };
  },
};

function basic(user: string, pass: string): string {
  return "Basic " + Buffer.from(`${user}:${pass}`).toString("base64");
}

function garminDay(v: unknown): string {
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const n = Number(v);
  const d = new Date(n > 1e12 ? n : n * 1000);
  return d.toISOString().slice(0, 10);
}

/** Minimal HMAC-SHA1 OAuth 1.0a Authorization header for Garmin Wellness API. */
function oauth1Header(
  method: string,
  url: string,
  accessToken: string,
  tokenSecret: string,
): string {
  const params: Record<string, string> = {
    oauth_consumer_key: consumerKey(),
    oauth_nonce: randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: accessToken,
    oauth_version: "1.0",
  };
  const base = Object.keys(params)
    .sort()
    .map((k) => `${pct(k)}=${pct(params[k]!)}`)
    .join("&");
  const baseString = `${method.toUpperCase()}&${pct(url)}&${pct(base)}`;
  const key = `${pct(consumerSecret())}&${pct(tokenSecret)}`;
  const signature = createHmac("sha1", key).update(baseString).digest("base64");
  return (
    "OAuth " +
    Object.keys(params)
      .sort()
      .map((k) => `${pct(k)}="${pct(params[k]!)}"`)
      .join(", ") +
    `, oauth_signature="${pct(signature)}"`
  );
}

function pct(s: string): string {
  return encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase(),
  );
}
