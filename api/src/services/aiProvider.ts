import { eq } from "drizzle-orm";
import { env } from "../config/env.js";
import { db } from "../db/client.js";
import { userAiSettings, type AiProvider } from "../db/schema.js";
import { Errors, errorMessage } from "../lib/errors.js";
import { decrypt } from "../lib/crypto.js";

/**
 * Single AI-provider service. Every AI feature (log parsing, Ask tab, chat)
 * resolves the *current user's* own provider key here and calls the right
 * provider — the app never pays for the user's tokens.
 *
 * Providers are normalized to one internal interface:
 *
 *   generateCompletion(userId, { systemInstruction, parts, responseSchema, ... })
 *
 * `parts` is provider-agnostic: text and/or inline base64 media. Each provider
 * maps that to its own request shape (see the exported builders, which are pure
 * so they can be unit-tested without a network).
 */

export type AiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

export type GenerateArgs = {
  /** Gemini model (parse vs query differ); OpenAI/Anthropic use their env model. */
  model?: string;
  systemInstruction?: string;
  parts: AiPart[];
  responseSchema?: Record<string, unknown>;
  temperature?: number;
  maxOutputTokens?: number;
};

export type ProviderRequest = {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
};

export class AiUpstreamError extends Error {
  readonly status: number;
  readonly upstreamStatus?: string;
  constructor(status: number, message: string, upstreamStatus?: string) {
    super(message);
    this.name = "AiUpstreamError";
    this.status = status;
    this.upstreamStatus = upstreamStatus;
  }
}

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);

// ---------------------------------------------------------------------------
// Resolution: which provider + key does this user have?
// ---------------------------------------------------------------------------

export async function resolveUserKey(
  userId: string,
): Promise<{ provider: AiProvider; apiKey: string }> {
  const [row] = await db
    .select()
    .from(userAiSettings)
    .where(eq(userAiSettings.userId, userId))
    .limit(1);
  if (!row) throw Errors.noAiKey();
  return { provider: row.aiProvider, apiKey: decrypt(row.aiApiKeyEncrypted) };
}

// ---------------------------------------------------------------------------
// Masking (the only form of a key that ever reaches an API response)
// ---------------------------------------------------------------------------

export function maskKey(key: string): string {
  const k = key.trim();
  if (k.length <= 8) return "••••";
  return `${k.slice(0, 4)}…${k.slice(-4)}`;
}

// ---------------------------------------------------------------------------
// Pure request builders (exported for tests)
// ---------------------------------------------------------------------------

function schemaInstruction(schema: Record<string, unknown>): string {
  return (
    "\n\nRespond with a single JSON object only, matching this JSON Schema exactly:\n" +
    JSON.stringify(schema)
  );
}

function isInlinePart(p: AiPart): p is { inlineData: { mimeType: string; data: string } } {
  return "inlineData" in p && p.inlineData != null;
}

function geminiPart(p: AiPart): Record<string, unknown> {
  if (isInlinePart(p)) {
    return { inlineData: { mimeType: p.inlineData.mimeType, data: p.inlineData.data } };
  }
  return { text: p.text };
}

/**
 * Gemini's structured-output API rejects JSON-Schema union types like
 * `type: ["string", "null"]` — it only accepts a single type plus a separate
 * `nullable` flag. Recursively rewrite the shared schema so Gemini can use it
 * natively (OpenAI/Anthropic keep the original JSON Schema in the prompt).
 */
function toGeminiSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(schema)) {
    if (key === "type" && Array.isArray(value)) {
      const nonNull = value.filter((t) => t !== "null");
      if (nonNull.length > 0) out.type = nonNull[0];
      if (value.includes("null")) out.nullable = true;
    } else if (key === "properties" && value && typeof value === "object") {
      out.properties = Object.fromEntries(
        Object.entries(value as Record<string, unknown>).map(([k, v]) => [
          k,
          toGeminiSchema(v as Record<string, unknown>),
        ]),
      );
    } else if (key === "items" && value && typeof value === "object") {
      out.items = toGeminiSchema(value as Record<string, unknown>);
    } else {
      out[key] = value;
    }
  }
  return out;
}

export function buildGeminiRequest(apiKey: string, args: GenerateArgs): ProviderRequest {
  const model = args.model ?? env.GEMINI_PARSE_MODEL;
  const generationConfig: Record<string, unknown> = {
    temperature: args.temperature ?? 0.2,
    maxOutputTokens: args.maxOutputTokens ?? 1024,
  };
  if (args.responseSchema) {
    generationConfig.responseMimeType = "application/json";
    generationConfig.responseSchema = toGeminiSchema(args.responseSchema);
  }
  return {
    url: `${env.GEMINI_API_ENDPOINT}/models/${model}:generateContent`,
    headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
    body: {
      systemInstruction: args.systemInstruction
        ? { parts: [{ text: args.systemInstruction }] }
        : undefined,
      contents: [{ role: "user", parts: args.parts.map(geminiPart) }],
      generationConfig,
    },
  };
}

function openAiContent(parts: AiPart[]): string | Array<Record<string, unknown>> {
  if (parts.every((p) => !isInlinePart(p))) {
    return parts.map((p) => (p as { text: string }).text).join("\n");
  }
  return parts.map((p) => {
    if (isInlinePart(p)) {
      return {
        type: "image_url",
        image_url: { url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}` },
      };
    }
    return { type: "text", text: p.text };
  });
}

export function buildOpenAiRequest(apiKey: string, args: GenerateArgs): ProviderRequest {
  const system = args.responseSchema
    ? `${args.systemInstruction ?? ""}${schemaInstruction(args.responseSchema)}`
    : args.systemInstruction;
  const body: Record<string, unknown> = {
    model: env.OPENAI_MODEL,
    messages: [
      ...(system ? [{ role: "system", content: system }] : []),
      { role: "user", content: openAiContent(args.parts) },
    ],
    temperature: args.temperature ?? 0.2,
    max_tokens: args.maxOutputTokens ?? 1024,
  };
  if (args.responseSchema) {
    body.response_format = { type: "json_object" };
  }
  return {
    url: `${env.OPENAI_API_ENDPOINT}/chat/completions`,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body,
  };
}

function anthropicContent(parts: AiPart[]): Array<Record<string, unknown>> {
  return parts.map((p) => {
    if (isInlinePart(p)) {
      return {
        type: "image",
        source: {
          type: "base64",
          media_type: p.inlineData.mimeType,
          data: p.inlineData.data,
        },
      };
    }
    return { type: "text", text: p.text };
  });
}

export function buildAnthropicRequest(apiKey: string, args: GenerateArgs): ProviderRequest {
  const system = args.responseSchema
    ? `${args.systemInstruction ?? ""}${schemaInstruction(args.responseSchema)}`
    : args.systemInstruction;
  return {
    url: `${env.ANTHROPIC_API_ENDPOINT}/messages`,
    headers: {
      "Content-Type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body: {
      model: env.ANTHROPIC_MODEL,
      max_tokens: args.maxOutputTokens ?? 1024,
      temperature: args.temperature ?? 0.2,
      ...(system ? { system } : {}),
      messages: [{ role: "user", content: anthropicContent(args.parts) }],
    },
  };
}

// ---------------------------------------------------------------------------
// Low-level call (no retry): dispatch to the right provider
// ---------------------------------------------------------------------------

function parseText(response: unknown, provider: AiProvider): string {
  if (provider === "gemini") {
    const json = response as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = json.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
    if (!text) throw Errors.aiParseFailed("Gemini returned no text");
    return text;
  }
  if (provider === "openai") {
    const json = response as { choices?: Array<{ message?: { content?: string } }> };
    const text = json.choices?.[0]?.message?.content;
    if (!text) throw Errors.aiParseFailed("OpenAI returned no text");
    return text;
  }
  const json = response as { content?: Array<{ text?: string }> };
  const text = json.content?.map((b) => b.text ?? "").join("") ?? "";
  if (!text) throw Errors.aiParseFailed("Anthropic returned no text");
  return text;
}

function buildRequest(provider: AiProvider, apiKey: string, args: GenerateArgs): ProviderRequest {
  return provider === "gemini"
    ? buildGeminiRequest(apiKey, args)
    : provider === "openai"
      ? buildOpenAiRequest(apiKey, args)
      : buildAnthropicRequest(apiKey, args);
}

async function callProvider(
  provider: AiProvider,
  apiKey: string,
  args: GenerateArgs,
): Promise<string> {
  const req = buildRequest(provider, apiKey, args);

  const res = await fetch(req.url, {
    method: "POST",
    headers: req.headers,
    body: JSON.stringify(req.body),
  });

  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as {
      error?: { message?: string; status?: string };
    };
    const message = body.error?.message ?? `${provider} HTTP ${res.status}`;
    throw new AiUpstreamError(res.status, message, body.error?.status);
  }

  const json = (await res.json()) as unknown;
  return parseText(json, provider);
}

// ---------------------------------------------------------------------------
// Public entry points
// ---------------------------------------------------------------------------

/** One provider call using the user's own key. */
export async function generateCompletion(userId: string, args: GenerateArgs): Promise<string> {
  const { provider, apiKey } = await resolveUserKey(userId);
  return callProvider(provider, apiKey, args);
}

/** Retry with exponential backoff + jitter for transient failures. */
export async function generateWithRetry(
  userId: string,
  args: GenerateArgs,
  opts: { maxAttempts?: number } = {},
): Promise<string> {
  const { provider, apiKey } = await resolveUserKey(userId);
  const maxAttempts = opts.maxAttempts ?? 3;
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await callProvider(provider, apiKey, args);
    } catch (err) {
      lastErr = err;
      const retryable = err instanceof AiUpstreamError && RETRYABLE.has(err.status);
      if (!retryable || attempt === maxAttempts) throw err;
      const base = 250 * 2 ** (attempt - 1);
      const jitter = Math.random() * 250;
      await new Promise((r) => setTimeout(r, base + jitter));
    }
  }
  throw lastErr;
}

/**
 * Validate a candidate key with a minimal 1-token call to the provider. Throws
 * AI_KEY_INVALID on any failure (bad key, wrong scope, network to the provider).
 */
function isAuthError(status: number, body: unknown): boolean {
  if (status === 401 || status === 403) return true;
  const err = (body as { error?: { status?: string; details?: Array<{ reason?: string }> } }).error;
  if (!err) return false;
  if (err.status === "UNAUTHENTICATED" || err.status === "PERMISSION_DENIED") return true;
  // Gemini rejects bad keys with HTTP 400 + INVALID_ARGUMENT + API_KEY_INVALID.
  if (err.status === "INVALID_ARGUMENT") {
    return err.details?.some((d) => d.reason === "API_KEY_INVALID") ?? false;
  }
  return false;
}

export async function testKey(provider: AiProvider, apiKey: string): Promise<{ ok: true }> {
  // A minimal round-trip. We reject only on an *explicit auth failure* (bad key
  // or wrong scope). A 200, quota (429), model-not-found, or 5xx all prove the
  // credential was accepted — they are environmental, not key-validity, errors.
  const req = buildRequest(provider, apiKey, {
    parts: [{ text: "Say hello" }],
    maxOutputTokens: 8,
    temperature: 0,
  });

  let res: Response;
  try {
    res = await fetch(req.url, {
      method: "POST",
      headers: req.headers,
      body: JSON.stringify(req.body),
    });
  } catch (err) {
    const message = errorMessage(err, "unknown network error");
    throw Errors.invalidAiKey(`Could not verify this ${provider} key: ${message}`);
  }

  const body = (await res.json().catch(() => ({}))) as unknown;
  if (isAuthError(res.status, body)) {
    const message =
      (body as { error?: { message?: string } }).error?.message ?? `${provider} HTTP ${res.status}`;
    throw Errors.invalidAiKey(`Could not verify this ${provider} key: ${message}`);
  }
  return { ok: true };
}

/** Strip markdown fences so non-Gemini providers can return fenced JSON. */
export function extractJson(text: string): string {
  const cleaned = text.trim();
  const fenced = cleaned.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/);
  return (fenced?.[1] ?? cleaned).trim();
}
