import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { env } from "../../config/env.js";
import { Errors } from "../../lib/errors.js";
import { parseBody } from "../../lib/validate.js";
import { requireAuth } from "../../middleware/auth.js";
import { rateLimit } from "../../middleware/rateLimit.js";
import {
  answerQuestion,
  parseFreeform,
  parseImage,
  transcribeAndParse,
  type RawParsed,
} from "../../services/gemini.js";
import { buildHistoryContext } from "../../services/historyContext.js";
import { buildMovementResolver, movementVocabulary } from "../../services/movements.js";
import {
  normalizeParsed,
  parsedEntrySchema,
  type AiRejectCode,
  type ParsedEntry,
  type ParseResult,
} from "../../services/parser.js";
import { parseStrengthLine } from "../../services/strengthFastPath.js";
import { saveMacros, saveNote, saveWorkout } from "../../services/timeline.js";
import { categorizeLogInput, type StructuredCategories } from "../../services/structuredParse.js";

/**
 * The two save responses (/ai/log and /ai/confirm) differ only in the extras
 * they carry, and the three `in saved` guards were repeated verbatim in both —
 * one shape, one place, so a field added to `persist` cannot be forgotten in
 * whichever handler nobody is looking at.
 */
function savedPayload(
  entry: ParsedEntry,
  saved: Awaited<ReturnType<typeof persist>>,
  extra: Record<string, unknown>,
) {
  return {
    status: "saved",
    entry,
    saved,
    prs: "prs" in saved ? saved.prs : [],
    progressions: "progressions" in saved ? saved.progressions : [],
    goalHits: "goalHits" in saved ? saved.goalHits : [],
    ...extra,
  };
}

/**
 * Re-resolve movement ids on an entry the user edited before confirming, so a
 * hand-typed movement ("back squat") still lands on the canonical record.
 */
function resolveMovementIds(entry: ParsedEntry, resolve: (raw: string) => { id: string } | null) {
  if (entry.entryType !== "workout") return;
  for (const part of entry.parts) {
    for (const set of part.sets) {
      if (set.movementId) continue;
      const match = resolve(set.movement);
      if (match) set.movementId = match.id;
    }
  }
}

const IMAGE_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
const AUDIO_MIMES = new Set([
  "audio/wav",
  "audio/x-wav",
  "audio/mpeg",
  "audio/mp3",
  "audio/mp4",
  "audio/m4a",
  "audio/ogg",
  "audio/webm",
  "audio/flac",
  "audio/aac",
]);

const uploadSchema = z.object({
  mimeType: z.string().min(1).max(100),
  data: z.string().min(1),
});

const logSchema = z
  .object({
    text: z.string().max(env.AI_MAX_TEXT_CHARS).optional(),
    image: uploadSchema.optional(),
    audio: uploadSchema.optional(),
    clarifyingText: z.string().max(1000).optional(),
  })
  .refine((b) => b.text || b.image || b.audio, {
    message: "Provide text, image, or audio",
  });

const confirmSchema = z.object({
  entry: parsedEntrySchema,
  source: z.enum(["ai_chat", "ai_voice", "ai_image"]).default("ai_chat"),
  confidence: z.number().min(0).max(1).default(0.6),
});

const querySchema = z.object({
  question: z.string().trim().min(2).max(500),
});

function decodeBase64(data: string): Buffer {
  const buf = Buffer.from(data, "base64");
  if (buf.length === 0 && data.length > 0) {
    throw Errors.validation("Invalid base64 payload");
  }
  return buf;
}

/** Validate + decode one uploaded media part (image or audio). */
function decodeUpload(
  upload: { mimeType: string; data: string },
  allowedMimes: Set<string>,
  kind: "Image" | "Audio",
  maxBytes: number,
): { mimeType: string; data: string } {
  if (!allowedMimes.has(upload.mimeType)) {
    throw Errors.validation(`Unsupported ${kind.toLowerCase()} format`, {
      mimeType: upload.mimeType,
    });
  }
  if (decodeBase64(upload.data).length > maxBytes) {
    throw Errors.tooLarge(`${kind} too large`);
  }
  return upload;
}

function rejectToError(code: AiRejectCode, reason: string) {
  switch (code) {
    case "INVALID_MOVEMENT":
      return Errors.invalidMovement(reason);
    case "CONFLICTING_METRICS":
      return Errors.conflictingMetrics(reason);
    case "PARSE_FAILED":
      return Errors.aiParseFailed(reason);
    case "OUT_OF_DOMAIN":
      return Errors.outOfDomain();
    default:
      return Errors.ambiguous(reason);
  }
}

async function persist(
  userId: string,
  entry: ParsedEntry,
  source: "ai_chat" | "ai_voice" | "ai_image",
  confidence: number,
  categories?: StructuredCategories | null,
) {
  if (entry.entryType === "workout") {
    return saveWorkout(userId, entry, source, confidence, new Date(), categories);
  }
  if (entry.entryType === "macros") {
    return saveMacros(userId, entry, source, confidence, categories);
  }
  return saveNote(userId, entry, source, confidence, categories);
}

export async function aiRoutes(app: FastifyInstance): Promise<void> {
  // Per-user limits (keyed on req.auth.sub by the middleware) so a single
  // account cannot spam the model or drain tokens.
  const aiWriteLimit = rateLimit({ windowMs: 60_000, max: 20 });
  // RAG is the most expensive call (context build + generation), so it's tighter.
  const aiQueryLimit = rateLimit({ windowMs: 60_000, max: 10 });

  app.post("/ai/log", { preHandler: [requireAuth, aiWriteLimit] }, async (req, reply) => {
    const body = parseBody(logSchema, req.body);
    const resolve = await buildMovementResolver();
    const vocab = await movementVocabulary();

    // Deterministic strength lines ("back squat 6x3 130lbs", with or without
    // PR mentions) skip the model entirely — regex fast path first.
    const fast =
      !body.audio && !body.image && body.text
        ? parseStrengthLine(body.text, req.auth.unitPreference, req.auth.timezone ?? "UTC")
        : null;

    let raw: RawParsed | null = null;
    let transcript: string | undefined;

    if (body.audio) {
      const audio = decodeUpload(body.audio, AUDIO_MIMES, "Audio", env.AI_MAX_AUDIO_BYTES);
      const result = await transcribeAndParse(
        req.auth.sub,
        audio.data,
        audio.mimeType,
        vocab,
        req.auth.unitPreference,
      );
      raw = result.entry;
      transcript = result.transcript;
    } else if (body.image) {
      const image = decodeUpload(body.image, IMAGE_MIMES, "Image", env.AI_MAX_IMAGE_BYTES);
      raw = await parseImage(
        req.auth.sub,
        image.data,
        image.mimeType,
        body.clarifyingText,
        vocab,
        req.auth.unitPreference,
      );
    } else if (!fast) {
      raw = await parseFreeform(req.auth.sub, body.text!, vocab, req.auth.unitPreference);
    }

    const result: ParseResult = fast
      ? { status: "ok", entry: fast.entry, confidence: fast.confidence }
      : normalizeParsed(raw!, resolve, req.auth.timezone ?? "UTC");

    if (result.status === "rejected") {
      throw rejectToError(result.code, result.reason);
    }

    if (result.status === "ambiguous") {
      throw Errors.ambiguous("Could not interpret that input", result.reasons);
    }

    const source = body.audio ? "ai_voice" : body.image ? "ai_image" : "ai_chat";
    const categories = categorizeLogInput(body.text ?? transcript ?? body.clarifyingText);

    if (result.status === "needs_confirmation") {
      return reply.send({
        status: "needs_confirmation",
        entry: result.entry,
        confidence: result.confidence,
        reasons: result.reasons,
        categories,
        transcript,
      });
    }

    const saved = await persist(req.auth.sub, result.entry, source, result.confidence, categories);
    return reply.code(201).send(savedPayload(result.entry, saved, { categories, transcript }));
  });

  app.post("/ai/confirm", { preHandler: [requireAuth, aiWriteLimit] }, async (req, reply) => {
    const body = parseBody(confirmSchema, req.body);
    const resolve = await buildMovementResolver();
    const entry: ParsedEntry = body.entry;

    resolveMovementIds(entry, resolve);

    const saved = await persist(req.auth.sub, entry, body.source, body.confidence);
    return reply.code(201).send(savedPayload(entry, saved, {}));
  });

  app.post("/ai/query", { preHandler: [requireAuth, aiQueryLimit] }, async (req) => {
    const body = parseBody(querySchema, req.body);
    const { context, sourceEntryIds, sources } = await buildHistoryContext(
      req.auth.sub,
      req.auth.unitPreference,
    );
    const answer = await answerQuestion(
      req.auth.sub,
      body.question,
      context,
      req.auth.unitPreference,
      sources,
    );
    return {
      answer,
      sources: sourceEntryIds,
      sourcesSummary: sources,
      aiGenerated: true,
    };
  });
}
