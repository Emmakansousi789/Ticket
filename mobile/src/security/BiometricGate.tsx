import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { checkBiometrics, unlockWithBiometrics } from "../lib/biometrics";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";

type BiometricValue = {
  checking: boolean;
  available: boolean;
  biometryType: string | null;
  locked: boolean;
  unlock: () => Promise<void>;
  lock: () => void;
};

const BiometricContext = createContext<BiometricValue | null>(null);

export function BiometricProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<{
    checking: boolean;
    available: boolean;
    biometryType: string | null;
    locked: boolean;
  }>({ checking: true, available: false, biometryType: null, locked: false });

  useEffect(() => {
    void checkBiometrics().then((r) => {
      // Lock sensitive views by default once we know biometrics are available.
      setState({
        checking: false,
        available: r.available,
        biometryType: r.biometryType,
        locked: r.available,
      });
    });
  }, []);

  const unlock = useCallback(async () => {
    if (await unlockWithBiometrics()) {
      setState((s) => ({ ...s, locked: false }));
    }
  }, []);

  const lock = useCallback(() => {
    setState((s) => ({ ...s, locked: s.available }));
  }, []);

  const value = useMemo(() => ({ ...state, unlock, lock }), [state, unlock, lock]);

  return <BiometricContext.Provider value={value}>{children}</BiometricContext.Provider>;
}

export function useBiometrics(): BiometricValue {
  const ctx = useContext(BiometricContext);
  if (!ctx) throw new Error("useBiometrics must be used within BiometricProvider");
  return ctx;
}

/**
 * Wrap a sensitive screen (Coach tab, ClientDetail) with this. It renders a
 * lock screen until the user authenticates, then renders children. When the
 * device has no biometrics, it renders children directly so no one is locked
 * out.
 */
export function RequireBiometrics({ children }: { children: React.ReactNode }) {
  const { checking, available, biometryType, locked, unlock } = useBiometrics();
  if (checking) {
    return <LockPlaceholder label="Checking secure access…" />;
  }
  if (available && locked) {
    return <BiometricLockScreen biometryType={biometryType} onUnlock={() => void unlock()} />;
  }
  return <>{children}</>;
}

function BiometricLockScreen({
  biometryType,
  onUnlock,
}: {
  biometryType: string | null;
  onUnlock: () => void;
}) {
  const icon: React.ComponentProps<typeof Feather>["name"] =
    biometryType === "Face ID" ? "smile" : "key";
  return (
    <View style={styles.lock}>
      <Feather name="lock" size={28} color={colors.accent} />
      <Text style={styles.lockTitle}>Coaching data is locked</Text>
      <Text style={styles.lockHint}>
        {biometryType
          ? `Use ${biometryType} to view client profiles and coaching notes.`
          : "Verify it's you to continue."}
      </Text>
      <Pressable
        onPress={onUnlock}
        accessibilityRole="button"
        accessibilityLabel="Unlock with biometrics"
        style={({ pressed }) => [styles.unlockBtn, pressed && { opacity: 0.85 }]}
      >
        <Feather name={icon} size={16} color={colors.onAccent} />
        <Text style={styles.unlockText}>Unlock</Text>
      </Pressable>
    </View>
  );
}

function LockPlaceholder({ label }: { label: string }) {
  return (
    <View style={styles.lock}>
      <Feather name="lock" size={28} color={colors.muted} />
      <Text style={styles.lockHint}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  lock: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
    gap: spacing.sm,
    backgroundColor: colors.bg,
  },
  lockTitle: {
    color: colors.text,
    fontSize: typeScale.heading,
    fontFamily: fonts.sans,
    fontWeight: "700",
    marginTop: spacing.sm,
  },
  lockHint: {
    color: colors.muted,
    fontSize: typeScale.small,
    textAlign: "center",
    lineHeight: 20,
  },
  unlockBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 12,
    marginTop: spacing.md,
    minWidth: 140,
    justifyContent: "center",
  },
  unlockText: {
    color: colors.onAccent,
    fontSize: typeScale.body,
    fontWeight: "700",
    fontFamily: fonts.sansMedium,
  },
});
