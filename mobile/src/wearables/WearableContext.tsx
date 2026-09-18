import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import type { WearableConnection } from "../api/types";

type WearableContextValue = {
  connections: WearableConnection[];
  connectedCount: number;
  anyConnected: boolean;
  loading: boolean;
  refresh: () => Promise<void>;
};

const WearableContext = createContext<WearableContextValue | null>(null);

/** Single source of truth for wearable connection status across the app. */
export function WearableProvider({ children }: { children: React.ReactNode }) {
  const [connections, setConnections] = useState<WearableConnection[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const res = await api<{ connections: WearableConnection[] }>("/wearables");
      setConnections(res.connections);
    } catch {
      // Non-fatal: keep the last known list.
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo(() => {
    const active = connections.filter((c) => c.status === "active");
    return {
      connections,
      connectedCount: active.length,
      anyConnected: active.length > 0,
      loading,
      refresh,
    };
  }, [connections, loading, refresh]);

  return <WearableContext.Provider value={value}>{children}</WearableContext.Provider>;
}

export function useWearables(): WearableContextValue {
  const ctx = useContext(WearableContext);
  if (!ctx) throw new Error("useWearables must be used within WearableProvider");
  return ctx;
}
