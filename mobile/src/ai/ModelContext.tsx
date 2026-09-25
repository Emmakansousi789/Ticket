import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { ensureModel, getModelState, subscribeModel, type ModelState } from "./modelManager";
import type { LocalParseOutcome } from "./localParser";
import type { UnitPreference } from "./localPrompt";

/**
 * Exposes the on-device model lifecycle (download/status) and a local parse
 * entry point. The model is fetched in the background on first sign-in after
 * onboarding so text logging can run fully offline.
 */

type ModelContextValue = ModelState & {
  /** Begin (or join an in-flight) model download. Idempotent. */
  startDownload: () => void;
  /**
   * Parse raw text locally. Resolves null when local inference is unavailable
   * (model still downloading, unsupported runtime, or a failure) — callers
   * should fall back to the server AI path.
   */
  parseText: (text: string, unitPreference?: UnitPreference) => Promise<LocalParseOutcome | null>;
};

const ModelContext = createContext<ModelContextValue | null>(null);

export function ModelProvider({ children }: { children: React.ReactNode }) {
  const { status: authStatus } = useAuth();
  const [model, setModel] = useState<ModelState>(() => getModelState());

  useEffect(() => subscribeModel(setModel), []);

  // Kick off the first-run download once the user is signed in (post-onboarding).
  useEffect(() => {
    if (authStatus === "signedIn" && model.status === "not_downloaded") {
      void ensureModel();
    }
    // Only trigger on auth/status transitions; not on every model update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authStatus]);

  const startDownload = useCallback(() => {
    if (model.status === "not_downloaded" || model.status === "error") {
      void ensureModel();
    }
  }, [model.status]);

  const parseText = useCallback(
    async (text: string, unitPreference: UnitPreference = "imperial") => {
      const { parseTextLocal } = await import("./localInference");
      return parseTextLocal(text, unitPreference);
    },
    [],
  );

  const value = useMemo(
    () => ({ ...model, startDownload, parseText }),
    [model, startDownload, parseText],
  );

  return <ModelContext.Provider value={value}>{children}</ModelContext.Provider>;
}

export function useLocalModel(): ModelContextValue {
  const ctx = useContext(ModelContext);
  if (!ctx) throw new Error("useLocalModel must be used within ModelProvider");
  return ctx;
}
