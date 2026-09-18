import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthContext";
import { colors, gradients, radius, spacing, type as typeScale } from "../theme";
import type { RootStackParamList } from "../navigation/types";

/**
 * Shared top header: title on the left, account avatar on the right.
 * Tapping the avatar opens Account Settings (a modal).
 */
export function AppHeader({ title }: { title: string }) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { user } = useAuth();

  const initial = (user?.displayName?.trim()?.[0] ?? "F").toUpperCase();

  return (
    <View style={[styles.header, { paddingTop: insets.top + spacing.sm }]}>
      <Text style={styles.title}>{title}</Text>
      <Pressable
        onPress={() => navigation.navigate("Account")}
        hitSlop={8}
        accessibilityLabel="Account settings"
        style={({ pressed }) => [styles.avatar, pressed && { opacity: 0.7 }]}
      >
        <LinearGradient colors={gradients.avatar} style={StyleSheet.absoluteFill} />
        <Text style={styles.avatarText}>{initial}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingBottom: spacing.md,
  },
  title: {
    color: colors.text,
    fontSize: typeScale.title,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    zIndex: 999,
    elevation: 999,
  },
  avatarText: { color: colors.onAccent, fontSize: typeScale.body, fontWeight: "800" },
});
