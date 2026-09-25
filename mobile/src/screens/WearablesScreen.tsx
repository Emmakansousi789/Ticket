import React, { useEffect, useState } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { Ionicons } from "@expo/vector-icons";
import { api, ApiError } from "../api/client";
import type { WearableProvider } from "../api/types";
import { useWearables } from "../wearables/WearableContext";
import { syncDevice } from "../wearables/deviceSync";
import { Button, Card, ErrorBanner, Muted, Pill, Screen, Title } from "../components/UI";
import { colors, spacing, type as typeScale } from "../theme";

type ProviderDef = {
  key: WearableProvider;
  label: string;
  kind: "oauth" | "device";
  hint: string;
  icon: "activity" | "watch" | "logo-apple" | "logo-google";
  iconSet: "feather" | "ionicons";
};

const PROVIDERS: ProviderDef[] = [
  {
    key: "whoop",
    label: "Whoop",
    kind: "oauth",
    hint: "Recovery, strain, sleep, workouts",
    icon: "activity",
    iconSet: "feather",
  },
  {
    key: "garmin",
    label: "Garmin",
    kind: "oauth",
    hint: "Sleep, stress, activities, HR",
    icon: "watch",
    iconSet: "feather",
  },
  {
    key: "apple_health",
    label: "Apple Health",
    kind: "device",
    hint: "On-device HealthKit (iOS)",
    icon: "logo-apple",
    iconSet: "ionicons",
  },
  {
    key: "google_health_connect",
    label: "Google Health Connect",
    kind: "device",
    hint: "On-device Health Connect (Android)",
    icon: "logo-google",
    iconSet: "ionicons",
  },
];

function ProviderIcon({
  icon,
  iconSet,
}: {
  icon: ProviderDef["icon"];
  iconSet: ProviderDef["iconSet"];
}) {
  const color = colors.accent;
  if (iconSet === "ionicons") {
    return (
      <Ionicons
        name={icon as React.ComponentProps<typeof Ionicons>["name"]}
        size={18}
        color={color}
      />
    );
  }
  return (
    <Feather name={icon as React.ComponentProps<typeof Feather>["name"]} size={18} color={color} />
  );
}

export function WearablesScreen() {
  const { connections, refresh } = useWearables();
  const [error, setError] = useState<string | null>(null);
  const [busyProvider, setBusyProvider] = useState<WearableProvider | null>(null);

  const byProvider = Object.fromEntries(connections.map((c) => [c.provider, c]));

  useEffect(() => {
    const sub = Linking.addEventListener("url", (e) => {
      if (e.url.includes("ticket://wearable/connected")) void refresh();
    });
    return () => sub.remove();
  }, [refresh]);

  const connect = async (p: ProviderDef) => {
    setError(null);
    setBusyProvider(p.key);
    try {
      const res = await api<{ authUrl: string | null }>(`/wearables/${p.key}/connect`, {
        method: "POST",
      });
      if (res.authUrl) {
        // OAuth: open the system browser; the callback deep-links back here.
        await Linking.openURL(res.authUrl);
      } else {
        // Device-side provider: read HealthKit / Health Connect and push samples.
        if (p.kind === "device") {
          await syncDevice(p.key as "apple_health" | "google_health_connect");
        }
        await refresh();
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not connect");
    } finally {
      setBusyProvider(null);
    }
  };

  const disconnect = async (p: ProviderDef) => {
    setError(null);
    try {
      await api(`/wearables/${p.key}/disconnect`, { method: "POST" });
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not disconnect");
    }
  };

  const sync = async () => {
    setError(null);
    try {
      await api<{ synced: number }>("/wearables/sync", { method: "POST" });
      // Device-side providers pull on-device, so run their readers here too.
      for (const c of connections) {
        if (c.provider === "apple_health" || c.provider === "google_health_connect") {
          try {
            await syncDevice(c.provider);
          } catch {
            // a single device provider failing shouldn't block the others
          }
        }
      }
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Sync failed");
    }
  };

  return (
    <Screen>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.headingRow}>
          <Feather name="watch" size={18} color={colors.accent} />
          <Title>Wearables</Title>
        </View>
        <Muted>
          Connect once — sleep, strain, and activity land on your timeline automatically.
        </Muted>

        {error ? <ErrorBanner message={error} /> : null}

        {PROVIDERS.map((p) => {
          const conn = byProvider[p.key];
          const connected = conn?.status === "active";
          return (
            <Card key={p.key}>
              <View style={styles.headerRow}>
                <View style={styles.providerRow}>
                  <View style={styles.providerIcon}>
                    <ProviderIcon icon={p.icon} iconSet={p.iconSet} />
                  </View>
                  <Text style={styles.name}>{p.label}</Text>
                </View>
                <Pill
                  label={connected ? "Connected" : "Not connected"}
                  tone={connected ? "ok" : "default"}
                />
              </View>
              <Muted>{p.hint}</Muted>
              {connected && conn?.lastSyncedAt ? (
                <Muted>Last synced {conn.lastSyncedAt.slice(0, 10)}</Muted>
              ) : null}
              <View style={styles.actions}>
                {connected ? (
                  <Button
                    label="Disconnect"
                    variant="secondary"
                    onPress={() => disconnect(p)}
                    icon="x-circle"
                  />
                ) : (
                  <Button
                    label={p.kind === "oauth" ? "Connect" : "Enable"}
                    onPress={() => connect(p)}
                    loading={busyProvider === p.key}
                    icon={p.kind === "oauth" ? "link" : "zap"}
                  />
                )}
              </View>
            </Card>
          );
        })}

        <Button label="Sync now" variant="secondary" onPress={sync} icon="refresh-cw" />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  headingRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  providerRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flexShrink: 1 },
  providerIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.accentSoft,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { color: colors.text, fontSize: typeScale.body, fontWeight: "700" },
  actions: { marginTop: spacing.md },
});
