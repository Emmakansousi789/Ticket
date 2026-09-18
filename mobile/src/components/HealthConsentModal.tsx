import React from "react";
import { Linking, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";
import { PRIVACY_POLICY_URL } from "../legal";

export function HealthConsentModal({
  visible,
  onClose,
  onAgree,
}: {
  visible: boolean;
  onClose: () => void;
  onAgree: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={styles.iconRow}>
            <Feather name="activity" size={22} color={colors.accent} />
          </View>
          <Text style={styles.title}>Health &amp; wearable data</Text>
          <Text style={styles.body}>
            Ticket can read sleep, heart rate, and activity from Apple Health, Google Health
            Connect, Whoop, and Garmin to show recovery trends alongside your training.
          </Text>
          <Text style={styles.body}>
            Your health data stays in your account, is never sold, and can be deleted at any time
            from Account Settings.
          </Text>
          <Text style={styles.disclaimer}>
            Ticket is not a medical device and does not diagnose or treat illness. Check with a
            qualified healthcare professional before making medical or training decisions.
          </Text>
          <Pressable
            onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)}
            hitSlop={8}
            accessibilityRole="link"
            accessibilityLabel="Open privacy policy"
            style={styles.privacyLink}
          >
            <Text style={styles.privacyText}>Read our privacy policy</Text>
            <Feather name="external-link" size={13} color={colors.accent} />
          </Pressable>
          <View style={styles.actions}>
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={({ pressed }) => [styles.secondary, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.secondaryText}>Not now</Text>
            </Pressable>
            <Pressable
              onPress={onAgree}
              hitSlop={8}
              style={({ pressed }) => [styles.primary, pressed && { opacity: 0.85 }]}
            >
              <Text style={styles.primaryText}>Agree &amp; continue</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  card: {
    width: "100%",
    maxWidth: 420,
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing.lg,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  iconRow: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    backgroundColor: colors.accentSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  title: {
    color: colors.text,
    fontSize: typeScale.heading,
    fontFamily: fonts.sans,
    fontWeight: "700",
    marginBottom: spacing.sm,
  },
  body: {
    color: colors.textSoft,
    fontSize: typeScale.small,
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  disclaimer: {
    color: colors.rustDeep,
    fontSize: typeScale.small,
    lineHeight: 20,
    marginBottom: spacing.sm,
  },
  privacyLink: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginBottom: spacing.md,
  },
  privacyText: {
    color: colors.accent,
    fontSize: typeScale.small,
    fontWeight: "700",
  },
  actions: {
    flexDirection: "row",
    gap: spacing.sm,
    marginTop: spacing.sm,
  },
  secondary: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
    borderRadius: radius.pill,
    borderColor: colors.hairline,
    borderWidth: 1,
    backgroundColor: colors.surfaceGlass,
  },
  secondaryText: { color: colors.muted, fontSize: typeScale.body, fontWeight: "700" },
  primary: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
    borderRadius: radius.pill,
    backgroundColor: colors.accent,
  },
  primaryText: {
    color: colors.onAccent,
    fontSize: typeScale.body,
    fontWeight: "700",
    fontFamily: fonts.sansMedium,
  },
});
