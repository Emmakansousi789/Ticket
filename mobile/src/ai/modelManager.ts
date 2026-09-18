import * as FileSystem from "expo-file-system";
import { errorMessage } from "../lib/errors";
import { LOCAL_MODEL } from "./modelConfig";

/**
 * Owns the on-device model file: download, progress, caching, and lifecycle.
 *
 * The .gguf lives in the app's document directory so it survives restarts and
 * is never re-downloaded unless the file is missing or was detected corrupt.
 */
export type ModelStatus =
  | "unavailable" // native runtime missing (e.g. Expo Go) — local inference disabled
  | "not_downloaded"
  | "downloading"
  | "ready"
  | "error";

export type ModelState = {
  status: ModelStatus;
  /** 0..1 download progress. */
  progress: number;
  error: string | null;
};

type Listener = (state: ModelState) => void;

let state: ModelState = { status: "not_downloaded", progress: 0, error: null };
const listeners = new Set<Listener>();

function emit(): void {
  const snapshot = { ...state };
  for (const l of listeners) l(snapshot);
}

export function getModelState(): ModelState {
  return { ...state };
}

export function subscribeModel(listener: Listener): () => void {
  listeners.add(listener);
  listener({ ...state });
  return () => listeners.delete(listener);
}

function modelDir(): string {
  return `${FileSystem.documentDirectory}${LOCAL_MODEL.dir}`;
}

export function modelPath(): string {
  return `${modelDir()}/${LOCAL_MODEL.filename}`;
}

async function fileExists(path: string): Promise<boolean> {
  const info = await FileSystem.getInfoAsync(path);
  return info.exists;
}

/**
 * Mark the model unavailable (e.g. running in Expo Go, where llama.rn's native
 * JSI bindings are not present). Local inference is disabled and callers fall
 * back to the server path.
 */
export function markUnavailable(reason: string): void {
  state = { status: "unavailable", progress: 0, error: reason };
  emit();
}

/**
 * Delete a corrupt model file so the next ensureModel() re-downloads it.
 */
export async function invalidateModel(): Promise<void> {
  try {
    const path = modelPath();
    if (await fileExists(path)) await FileSystem.deleteAsync(path, { idempotent: true });
  } catch {
    // best effort
  }
  state = { status: "not_downloaded", progress: 0, error: null };
  emit();
}

let downloadPromise: Promise<boolean> | null = null;

/**
 * Ensure the model is present, downloading it if necessary. Idempotent — a
 * concurrent caller joins the in-flight download rather than starting another.
 * Resolves true when the model is ready.
 */
export async function ensureModel(): Promise<boolean> {
  if (state.status === "ready") return true;
  if (downloadPromise) return downloadPromise;

  downloadPromise = (async () => {
    try {
      const path = modelPath();

      // A complete download from a previous session → already ready.
      const existing = await FileSystem.getInfoAsync(path);
      if (existing.exists && (existing.size ?? 0) >= LOCAL_MODEL.minBytes) {
        state = { status: "ready", progress: 1, error: null };
        emit();
        return true;
      }

      // Clear any partial file so a fresh, resumable download starts clean.
      if (existing.exists) {
        await FileSystem.deleteAsync(path, { idempotent: true });
      }

      await FileSystem.makeDirectoryAsync(modelDir(), { intermediates: true });

      state = { status: "downloading", progress: 0, error: null };
      emit();

      // HuggingFace `resolve/` URLs answer with a 302 to a signed CDN link that
      // expo-file-system's resumable download can stall on (observed: request
      // hangs at 0% forever). Resolve the redirect chain ourselves with fetch
      // (which follows redirects natively) and download from the final URL.
      let url: string = LOCAL_MODEL.url;
      try {
        const probe = await fetch(LOCAL_MODEL.url, {
          method: "GET",
          headers: { Range: "bytes=0-0" },
        });
        if (probe.ok && probe.url && probe.url !== LOCAL_MODEL.url) url = probe.url;
        await probe.body?.cancel();
      } catch {
        // Probe failed — fall back to the original URL and let the download
        // surface any real error.
      }

      // Stall watchdog: if no bytes arrive for 30s, abort so the UI flips to
      // its error/Retry state instead of an eternal 0% progress bar.
      let lastBytes = 0;
      let stalled = false;
      const startedAt = Date.now();
      const watchdog: ReturnType<typeof setInterval> = setInterval(() => {
        if (state.status !== "downloading") return;
        if (state.progress === 0 && Date.now() - startedAt > 30_000) stalled = true;
        else if (state.progress > 0 && state.progress <= lastBytes) stalled = true;
        else lastBytes = state.progress;
        if (stalled) {
          void FileSystem.deleteAsync(path, { idempotent: true }).catch(() => undefined);
          state = { status: "error", progress: 0, error: "Download stalled — tap Retry" };
          emit();
        }
      }, 10_000);

      const resumable = FileSystem.createDownloadResumable(url, path, {}, (p) => {
        const total = p.totalBytesExpectedToWrite;
        state = {
          status: "downloading",
          progress: total > 0 ? p.totalBytesWritten / total : 0,
          error: null,
        };
        emit();
      });

      const result = await resumable.downloadAsync();
      clearInterval(watchdog);
      const info = await FileSystem.getInfoAsync(path);
      const ok =
        !stalled &&
        (result == null || result.status === 200) &&
        info.exists &&
        (info.size ?? 0) >= LOCAL_MODEL.minBytes;

      if (!ok) {
        await FileSystem.deleteAsync(path, { idempotent: true }).catch(() => undefined);
        state = { status: "error", progress: 0, error: "Model download was incomplete" };
        emit();
        return false;
      }

      state = { status: "ready", progress: 1, error: null };
      emit();
      return true;
    } catch (err) {
      state = {
        status: "error",
        progress: 0,
        error: errorMessage(err, "Model download failed"),
      };
      emit();
      return false;
    } finally {
      downloadPromise = null;
    }
  })();

  return downloadPromise;
}
