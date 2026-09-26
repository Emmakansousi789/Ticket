import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import type { FeatherName } from "./ui";
import { colors, radius, shadows, spacing, type as typeScale } from "../theme";
import { caveatFontFamily } from "../lib/fontGate";

/**
 * Illustrated empty state in the notebook/paper language: a slightly tilted
 * ruled page with a light doodle and a handwritten (Caveat) message — the
 * "blank page waiting for you" instead of a bare "nothing here" panel.
 */
export function NotebookEmpty({
  title,
  hint,
  doodle = "edit-2",
  actionLabel,
  onAction,
}: {
  title: string;
  hint?: string;
  doodle?: FeatherName;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.wrap}>
      <View style={[styles.page, shadows.card]}>
        <View style={styles.ruled}>
          <View style={styles.rule} />
          <View style={styles.rule} />
          <View style={[styles.rule, styles.ruleShort]} />
        </View>
        <View style={styles.doodleWrap}>
          <Feather name={doodle} size={22} color={colors.accent} />
        </View>
      </View>
      <Text style={styles.title}>{title}</Text>
      {hint ? (
        // Family is resolved at render time, not at StyleSheet creation, so a
        // late font failure can still swap in the system face.
        <Text style={[styles.hint, { fontFamily: caveatFontFamily() }]}>{hint}</Text>
      ) : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          style={({ pressed }) => [styles.action, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.actionText}>{actionLabel}</Text>
          <Feather name="arrow-right" size={14} color={colors.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  page: {
    width: 132,
    height: 96,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.hairline,
    transform: [{ rotate: "-2.5deg" }],
    overflow: "hidden",
    marginBottom: spacing.lg,
  },
  ruled: {
    paddingTop: 26,
    gap: 12,
    paddingHorizontal: 14,
  },
  rule: { height: 1, backgroundColor: colors.borderSubtle },
  ruleShort: { width: "55%" },
  doodleWrap: {
    position: "absolute",
    right: 14,
    bottom: 12,
    opacity: 0.85,
  },
  title: {
    color: colors.text,
    fontSize: typeScale.body,
    fontWeight: "700",
  },
  hint: {
    color: colors.textSoft,
    fontSize: 20,
    lineHeight: 30,
    marginTop: spacing.xs,
    textAlign: "center",
  },
  action: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: spacing.md,
  },
  actionText: { color: colors.accent, fontSize: typeScale.small, fontWeight: "700" },
});
