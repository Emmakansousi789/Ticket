import { Platform } from "react-native";
import { missingApiUrlWarning, resolveApiUrl } from "../lib/apiUrl";

/**
 * Base URL. iOS simulator and macOS reach the host via localhost; the Android
 * emulator reaches it via 10.0.2.2. That fallback is for local development
 * only — every EAS build profile sets EXPO_PUBLIC_API_URL explicitly, so a
 * shipped build talks to the deployed API (see eas.json).
 */
const LOCAL_API_URL = Platform.select({
  android: "http://10.0.2.2:4000",
  default: "http://localhost:4000",
});

const configuredApiUrl = process.env.EXPO_PUBLIC_API_URL;

export const API_URL = resolveApiUrl(configuredApiUrl, LOCAL_API_URL);

if (__DEV__) {
  const warning = missingApiUrlWarning(configuredApiUrl);
  if (warning) console.warn(`[api] ${warning}`);
}

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly details?: unknown;

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

let accessToken: string | null = null;
let refreshToken: string | null = null;
let persist: ((access: string, refresh: string) => Promise<void>) | null = null;
let onUnauthorized: (() => void) | null = null;
let refreshing: Promise<boolean> | null = null;

export function configureAuth(opts: {
  persist: (access: string, refresh: string) => Promise<void>;
  onUnauthorized: () => void;
}): void {
  persist = opts.persist;
  onUnauthorized = opts.onUnauthorized;
}

export function setSession(access: string | null, refresh: string | null): void {
  accessToken = access;
  refreshToken = refresh;
}

async function doRefresh(): Promise<boolean> {
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return false;
    const data = (await res.json()) as { accessToken: string; refreshToken: string };
    accessToken = data.accessToken;
    refreshToken = data.refreshToken;
    await persist?.(data.accessToken, data.refreshToken);
    return true;
  } catch {
    return false;
  }
}

type RequestOpts = {
  method?: "GET" | "POST" | "DELETE" | "PATCH" | "PUT";
  body?: unknown;
  headers?: Record<string, string>;
};

export async function api<T>(path: string, opts: RequestOpts = {}): Promise<T> {
  const run = () =>
    fetch(`${API_URL}${path}`, {
      method: opts.method ?? "GET",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(opts.headers ?? {}),
      },
      body: opts.body == null ? undefined : JSON.stringify(opts.body),
    });

  let res = await run();

  if (res.status === 401 && refreshToken) {
    refreshing =
      refreshing ??
      doRefresh().finally(() => {
        refreshing = null;
      });
    const ok = await refreshing;
    if (ok) {
      res = await run();
    } else {
      onUnauthorized?.();
    }
  }

  if (!res.ok) {
    let code = "INTERNAL";
    let message = "Something went wrong";
    let details: unknown;
    try {
      const body = (await res.json()) as {
        error?: { code?: string; message?: string; details?: unknown };
      };
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
      details = body.error?.details;
    } catch {
      // non-JSON error body
    }
    throw new ApiError(code, message, res.status, details);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/**
 * Upload multipart form-data (e.g. a profile avatar photo) with the auth
 * token. Content-Type is left unset so fetch sets the multipart boundary.
 */
export async function apiUpload<T>(path: string, formData: FormData): Promise<T> {
  const run = () =>
    fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: {
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: formData,
    });

  let res = await run();

  if (res.status === 401 && refreshToken) {
    refreshing =
      refreshing ??
      doRefresh().finally(() => {
        refreshing = null;
      });
    const ok = await refreshing;
    if (ok) {
      res = await run();
    } else {
      onUnauthorized?.();
    }
  }

  if (!res.ok) {
    let code = "INTERNAL";
    let message = "Something went wrong";
    let details: unknown;
    try {
      const body = (await res.json()) as {
        error?: { code?: string; message?: string; details?: unknown };
      };
      code = body.error?.code ?? code;
      message = body.error?.message ?? message;
      details = body.error?.details;
    } catch {
      // non-JSON error body
    }
    throw new ApiError(code, message, res.status, details);
  }

  return (await res.json()) as T;
}
