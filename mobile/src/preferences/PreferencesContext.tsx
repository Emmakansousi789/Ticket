import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { isFeedHidden, setFeedHidden } from "../lib/feedPreference";
import { isDigestMode, setDigestMode } from "../lib/digestPreference";
import {
  getVitalityHidden,
  getVitalityPinned,
  setVitalityHidden,
  setVitalityPinned,
} from "../lib/vitalityPrefs";
import { secureStore } from "../lib/walkthroughStorage";
import type { VitalityCategory } from "../vitality/types";

type PreferencesValue = {
  /** True when the user has chosen to hide the Feed tab. */
  feedHidden: boolean;
  toggleFeedHidden: () => void;
  /** Weekly digest mode — Feed collapses into a single quiet weekly card. */
  digestMode: boolean;
  toggleDigestMode: () => void;
  /** Which vitality categories are pinned (visible) on the Stats dashboard. */
  vitalityPinned: VitalityCategory[];
  /** Which vitality categories are explicitly hidden. */
  vitalityHidden: VitalityCategory[];
  /** Toggle a category's visibility on the Stats dashboard. */
  toggleVitalityCategory: (cat: VitalityCategory) => void;
};

const PreferencesContext = createContext<PreferencesValue | null>(null);

export function PreferencesProvider({ children }: { children: React.ReactNode }) {
  const [feedHidden, setFeedHiddenState] = useState(false);
  const [digestMode, setDigestModeState] = useState(false);
  const [vitalityPinned, setVitalityPinnedState] = useState<VitalityCategory[]>([
    "sleep",
    "hrv",
    "macros",
    "mood",
  ]);
  const [vitalityHidden, setVitalityHiddenState] = useState<VitalityCategory[]>([]);

  useEffect(() => {
    void isFeedHidden(secureStore).then(setFeedHiddenState);
    void isDigestMode(secureStore).then(setDigestModeState);
    void getVitalityPinned(secureStore).then(setVitalityPinnedState);
    void getVitalityHidden(secureStore).then(setVitalityHiddenState);
  }, []);

  const toggleFeedHidden = useCallback(() => {
    setFeedHiddenState((prev) => {
      const next = !prev;
      void setFeedHidden(secureStore, next);
      return next;
    });
  }, []);

  const toggleDigestMode = useCallback(() => {
    setDigestModeState((prev) => {
      const next = !prev;
      void setDigestMode(secureStore, next);
      return next;
    });
  }, []);

  const toggleVitalityCategory = useCallback((cat: VitalityCategory) => {
    setVitalityHiddenState((prevHidden) => {
      const isCurrentlyHidden = prevHidden.includes(cat);
      const nextHidden = isCurrentlyHidden
        ? prevHidden.filter((c) => c !== cat)
        : [...prevHidden, cat];
      void setVitalityHidden(secureStore, nextHidden);

      // Also ensure it's pinned when un-hidden
      if (isCurrentlyHidden) {
        setVitalityPinnedState((prevPinned) => {
          if (prevPinned.includes(cat)) return prevPinned;
          const nextPinned = [...prevPinned, cat];
          void setVitalityPinned(secureStore, nextPinned);
          return nextPinned;
        });
      }

      return nextHidden;
    });
  }, []);

  const value = useMemo(
    () => ({
      feedHidden,
      toggleFeedHidden,
      digestMode,
      toggleDigestMode,
      vitalityPinned,
      vitalityHidden,
      toggleVitalityCategory,
    }),
    [
      feedHidden,
      toggleFeedHidden,
      digestMode,
      toggleDigestMode,
      vitalityPinned,
      vitalityHidden,
      toggleVitalityCategory,
    ],
  );

  return <PreferencesContext.Provider value={value}>{children}</PreferencesContext.Provider>;
}

export function usePreferences(): PreferencesValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) throw new Error("usePreferences must be used within PreferencesProvider");
  return ctx;
}
