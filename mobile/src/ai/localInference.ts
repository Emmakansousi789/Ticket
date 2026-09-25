import type { LlamaContext } from "llama.rn";
import { ensureModel, invalidateModel, modelPath, markUnavailable } from "./modelManager";
import { LOCAL_MODEL } from "./modelConfig";
import { buildLocalParsePrompt, PARSE_JSON_SCHEMA, type UnitPreference } from "./localPrompt";
import { extractJson, normalizeLocalParsed, type LocalParseOutcome } from "./localParser";
import { parseStrengthLine } from "./strengthFastPath";

/**
 * On-device inference backed by llama.rn. Loads the quantized model lazily,
 * offloads every layer to Metal (iOS) / OpenCL (Android) for near-instant
 * generation, and runs JSON-schema-constrained parsing.
 *
 * All callers join a single init promise — inputs sent while the model is
 * still downloading/initializing are gracefully queued on that promise and run
 * once it resolves (rather than being dropped).
 */

let context: LlamaContext | null = null;
let readyPromise: Promise<boolean> | null = null;

async function getContext(): Promise<LlamaContext | null> {
  if (context) return context;

  if (!readyPromise) {
    readyPromise = (async () => {
      const ready = await ensureModel();
      if (!ready) return false;
      const { initLlama } = await import("llama.rn");
      try {
        context = await initLlama(
          {
            model: modelPath(),
            n_ctx: LOCAL_MODEL.nCtx,
            n_gpu_layers: LOCAL_MODEL.nGpuLayers,
            use_mlock: LOCAL_MODEL.useMlock,
            n_batch: LOCAL_MODEL.nBatch,
            n_ubatch: LOCAL_MODEL.nUbatch,
            n_threads: LOCAL_MODEL.nThreads,
          },
          undefined,
        );
        return true;
      } catch (err) {
        // A corrupt model or an unsupported runtime (Expo Go has no native
        // bindings) disables local inference; the caller falls back to server.
        if (String(err).includes("JSI")) markUnavailable(String(err));
        else await invalidateModel();
        return false;
      }
    })();
    // Reset on failure so a later attempt can retry fresh.
    readyPromise.catch(() => {
      readyPromise = null;
    });
  }

  const ok = await readyPromise;
  return ok ? context : null;
}

/**
 * Parse a raw text log on-device. Resolves null when local inference cannot
 * run (model not downloaded, unsupported runtime, or an inference failure) —
 * callers should fall back to the server AI path in that case.
 */
export async function parseTextLocal(
  text: string,
  unitPreference: UnitPreference = "imperial",
): Promise<LocalParseOutcome | null> {
  // Deterministic strength lines ("back squat 6x3 130lbs", with or without
  // PR mentions) never need the model — parse them by regex first. This also
  // runs when the model isn't downloaded, so basic strength logging works
  // with zero setup.
  const fast = parseStrengthLine(text, unitPreference);
  if (fast) {
    return { status: "ok", entry: fast.entry, confidence: fast.confidence };
  }

  try {
    const ctx = await getContext();
    if (!ctx) return null;

    // Clear the KV cache between independent parses to avoid contamination.
    await ctx.clearCache(false).catch(() => undefined);

    let lastText = "";
    // Two attempts tolerate an occasional malformed output even with the
    // grammar constraint.
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await ctx.completion({
        messages: [
          { role: "system", content: buildLocalParsePrompt(unitPreference) },
          { role: "user", content: text.slice(0, 4000) },
        ],
        response_format: {
          type: "json_schema",
          json_schema: { strict: true, schema: PARSE_JSON_SCHEMA as unknown as object },
        },
        n_predict: LOCAL_MODEL.maxTokens,
        temperature: LOCAL_MODEL.temperature,
        top_k: LOCAL_MODEL.topK,
        top_p: LOCAL_MODEL.topP,
        stop: [...LOCAL_MODEL.stopWords],
      });

      lastText = result.content || result.text || "";
      const parsed = extractJson(lastText);
      if (parsed != null) {
        return normalizeLocalParsed(parsed);
      }
    }

    // The model produced nothing parseable — surface a typed failure.
    return normalizeLocalParsed({
      success: false,
      error: "PARSE_FAILED",
      reason: "The model returned an incomplete response",
    });
  } catch {
    // Any native/inference error → caller falls back to the server path.
    return null;
  }
}

/** Release the context (called on sign-out / app teardown if needed). */
export async function releaseLocalModel(): Promise<void> {
  try {
    if (context) {
      await context.release();
      context = null;
    }
  } catch {
    // best effort
  }
  readyPromise = null;
}
