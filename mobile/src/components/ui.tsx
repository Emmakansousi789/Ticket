import React, { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Feather } from "@expo/vector-icons";
import { SkeletonCard } from "./Skeleton";
import { colors, fonts, gradients, radius, shadows, spacing, type as typeScale } from "../theme";

export type FeatherName = React.ComponentProps<typeof Feather>["name"];

/**
 * Clean screen background: soft warm gradient, no ruling lines.
 */
export function Screen({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return (
    <View style={[styles.screen, style]}>
      <LinearGradient
        colors={gradients.screen}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <View style={styles.screenContent} pointerEvents="auto">
        {children}
      </View>
    </View>
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Body({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  return <Text style={[styles.body, muted && styles.muted]}>{children}</Text>;
}

export function Muted({ children }: { children: React.ReactNode }) {
  return <Text style={[styles.small, styles.muted]}>{children}</Text>;
}

/**
 * Clean card: white surface, soft shadow, no visible border.
 */
export function Card({
  children,
  style,
  glow,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
  glow?: boolean;
}) {
  return (
    <View style={[styles.card, shadows.card, glow && styles.cardGlow, style]}>{children}</View>
  );
}

/**
 * AI annotation: clean solid-border block with subtle left accent bar.
 * No dashed borders, no rotation, no typewriter font.
 */
export function AiNote({
  children,
  label,
  style,
}: {
  children: React.ReactNode;
  /** Kept for call-site compatibility; ignored — the UI uses one restrained accent. */
  tone?: "rust" | "navy" | "gold";
  label?: string;
  style?: ViewStyle;
}) {
  return (
    <View style={[styles.aiNote, { backgroundColor: "rgba(188,107,79,0.06)" }, style]}>
      <View style={styles.aiNoteContent}>
        <Text style={[styles.aiNoteLabel, { color: colors.accent }]}>{label ?? "Parsed"}</Text>
        <Text style={styles.aiNoteBody}>{children}</Text>
      </View>
    </View>
  );
}

/**
 * Callout: clean solid-border block for important info.
 */
export function Callout({
  children,
  style,
  textStyle,
}: {
  children: React.ReactNode;
  /** Kept for call-site compatibility; ignored — the UI uses one restrained accent. */
  tone?: "rust" | "navy" | "gold";
  style?: ViewStyle;
  textStyle?: TextStyle;
}) {
  return (
    <View
      style={[
        styles.callout,
        { borderColor: colors.accent, backgroundColor: "rgba(188,107,79,0.03)" },
        style,
      ]}
    >
      <Text style={[styles.calloutText, textStyle]}>{children}</Text>
    </View>
  );
}

export function Button({
  label,
  onPress,
  loading,
  variant = "primary",
  disabled,
  icon,
}: {
  label: string;
  onPress: () => void;
  loading?: boolean;
  variant?: "primary" | "secondary" | "ghost" | "danger";
  disabled?: boolean;
  icon?: FeatherName;
}) {
  const isPrimary = variant === "primary";
  const isDanger = variant === "danger";
  const destructive = isPrimary || isDanger;

  const content = loading ? (
    <ActivityIndicator color={destructive ? colors.onAccent : colors.text} />
  ) : (
    <View style={styles.buttonContent}>
      {icon ? (
        <Feather
          name={icon}
          size={17}
          color={isPrimary || isDanger ? colors.onAccent : colors.accent}
        />
      ) : null}
      <Text
        style={[
          styles.buttonLabel,
          isPrimary && styles.buttonLabelPrimary,
          isDanger && styles.buttonLabelDanger,
          !isPrimary && !isDanger && styles.buttonLabelDark,
        ]}
      >
        {label}
      </Text>
    </View>
  );

  if (isPrimary) {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled || loading}
        style={({ pressed }) => [
          styles.button,
          styles.buttonPrimary,
          shadows.button,
          (pressed || disabled) && styles.buttonDim,
        ]}
      >
        <LinearGradient
          colors={gradients.primary}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        {content}
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.button,
        variant === "secondary" && styles.buttonSecondary,
        variant === "danger" && styles.buttonDanger,
        variant === "ghost" && styles.buttonGhost,
        (pressed || disabled) && styles.buttonDim,
      ]}
    >
      {content}
    </Pressable>
  );
}

export function TextField({
  label,
  error,
  ...inputProps
}: TextInputProps & { label?: string; error?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={styles.field}>
      {label ? <Text style={styles.fieldLabel}>{label}</Text> : null}
      <View
        style={[
          styles.inputWrap,
          focused && styles.inputWrapFocused,
          error && styles.inputWrapError,
        ]}
      >
        <TextInput
          placeholderTextColor={colors.muted}
          style={styles.input}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          {...inputProps}
        />
      </View>
      {error ? <Text style={styles.fieldError}>{error}</Text> : null}
    </View>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <View style={styles.errorBanner}>
      <Feather name="alert-circle" size={15} color={colors.danger} />
      <Text style={styles.errorText}>{message}</Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          hitSlop={8}
          style={({ pressed }) => [styles.retryBtn, pressed && { opacity: 0.7 }]}
        >
          <Text style={styles.retryText}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function EmptyState({
  title,
  hint,
  icon = "inbox",
  actionLabel,
  onAction,
}: {
  title: string;
  hint?: string;
  icon?: FeatherName;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIcon}>
        <Feather name={icon} size={20} color={colors.muted} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      {hint ? <Muted>{hint}</Muted> : null}
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          hitSlop={8}
          accessibilityRole="button"
          style={({ pressed }) => [styles.emptyAction, pressed && styles.emptyActionPressed]}
        >
          <Text style={styles.emptyActionText}>{actionLabel}</Text>
          <Feather name="arrow-right" size={14} color={colors.accent} />
        </Pressable>
      ) : null}
    </View>
  );
}

export function LoadingState({ label = "Loading…" }: { label?: string }) {
  // Skeleton cards instead of a spinner — the page keeps its shape while
  // data arrives. The label stays for screen readers.
  return (
    <View
      style={[styles.loading, styles.loadingSkeleton]}
      accessibilityRole="progressbar"
      accessibilityLabel={label}
    >
      <SkeletonCard lines={2} />
      <SkeletonCard lines={1} />
    </View>
  );
}

export function Pill({
  label,
  tone = "default",
}: {
  label: string;
  tone?: "default" | "accent" | "ok";
}) {
  return (
    <View
      style={[styles.pill, tone === "accent" && styles.pillAccent, tone === "ok" && styles.pillOk]}
    >
      <Text
        style={[
          styles.pillLabel,
          tone === "accent" && styles.pillLabelAccent,
          tone === "ok" && styles.pillLabelOk,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function Row({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  screenContent: {
    flex: 1,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
    zIndex: 1,
    elevation: 1,
  },
  title: {
    color: colors.text,
    fontSize: typeScale.title,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
  body: {
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
  },
  small: { fontSize: typeScale.small, color: colors.text, lineHeight: 20 },
  muted: { color: colors.muted },
  // Card: clean white surface, soft shadow, no border
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  cardGlow: {
    shadowColor: colors.accent,
    shadowOpacity: 0.15,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  // AI annotation: clean left accent bar, no dashed border
  aiNote: {
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm + 2,
    marginTop: spacing.xs,
    overflow: "hidden",
  },
  aiNoteAccent: {
    display: "none",
  },
  aiNoteContent: {
    flex: 1,
  },
  aiNoteLabel: {
    fontSize: typeScale.tiny,
    fontWeight: "600",
    letterSpacing: 0.3,
    marginBottom: 2,
  },
  aiNoteBody: {
    color: colors.text,
    fontSize: typeScale.small,
    lineHeight: 20,
  },
  // Callout: clean solid border, no rotation
  callout: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignSelf: "stretch",
  },
  calloutText: {
    color: colors.text,
    fontSize: typeScale.body,
    lineHeight: 22,
  },
  // Buttons
  button: {
    minHeight: 50,
    borderRadius: radius.md,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    overflow: "hidden",
  },
  buttonPrimary: {},
  buttonSecondary: {
    backgroundColor: colors.surfaceAlt,
  },
  buttonDanger: { backgroundColor: colors.danger },
  buttonGhost: { backgroundColor: "transparent" },
  buttonDim: { opacity: 0.5 },
  buttonContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  buttonLabel: { fontSize: typeScale.body, fontWeight: "600" },
  buttonLabelPrimary: { color: colors.onAccent },
  buttonLabelDanger: { color: colors.onAccent },
  buttonLabelDark: { color: colors.text },
  // Text field
  field: { marginBottom: spacing.md },
  fieldLabel: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    fontWeight: "600",
    marginBottom: spacing.xs + 2,
    letterSpacing: 0.3,
    textTransform: "uppercase",
  },
  inputWrap: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    overflow: "hidden",
  },
  inputWrapFocused: {
    borderColor: colors.accent,
  },
  inputWrapError: { borderColor: colors.danger },
  input: {
    color: colors.text,
    paddingHorizontal: spacing.md,
    paddingVertical: 13,
    fontSize: typeScale.body,
  },
  fieldError: { color: colors.danger, fontSize: typeScale.small, marginTop: spacing.xs },
  // Error banner
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    backgroundColor: "rgba(188,107,79,0.06)",
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
  },
  errorText: { color: colors.rustDeep, fontSize: typeScale.small, flex: 1 },
  retryBtn: {
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  retryText: { color: colors.accent, fontSize: typeScale.tiny, fontWeight: "700" },
  // Empty state
  empty: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.xxl,
    gap: spacing.sm,
  },
  emptyIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs,
  },
  emptyTitle: {
    color: colors.text,
    fontSize: typeScale.heading,
    fontWeight: "600",
    textAlign: "center",
  },
  emptyAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
  },
  emptyActionPressed: { opacity: 0.7 },
  emptyActionText: { color: colors.accent, fontSize: typeScale.small, fontWeight: "600" },
  // Loading
  loading: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.lg,
  },
  loadingText: { color: colors.muted, fontSize: typeScale.small },
  loadingSkeleton: {
    flexDirection: "column",
    alignItems: "stretch",
    gap: 12,
  },
  // Pill
  pill: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  pillAccent: { backgroundColor: colors.accentSoft },
  pillOk: { backgroundColor: colors.okSoft },
  pillLabel: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    fontWeight: "600",
  },
  pillLabelAccent: { color: colors.accent },
  pillLabelOk: { color: colors.ok },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
});
