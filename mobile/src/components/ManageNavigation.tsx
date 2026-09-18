import React, { useState } from "react";
import {
  LayoutAnimation,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  UIManager,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

/**
 * Collapsible bottom drawer for navigation visibility preferences (the Feed
 * tab), matching the drawer pattern used by Manage Dashboard and Advanced
 * Client Management. Keeps the Account Settings modal free of nav clutter.
 */
export function ManageNavigation({
  feedHidden,
  onToggleFeed,
  digestMode,
  onToggleDigest,
}: {
  feedHidden: boolean;
  onToggleFeed: () => void;
  digestMode: boolean;
  onToggleDigest: () => void;
}) {
  const [expanded, setExpanded] = useState(false);

  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setExpanded((s) => !s);
        }}
        hitSlop={8}
        style={({ pressed }) => [styles.header, pressed && { opacity: 0.7 }]}
        accessibilityLabel="Manage Navigation"
      >
        <Feather name="compass" size={14} color={colors.muted} />
        <Text style={styles.headerText}>Manage Navigation</Text>
        <Feather name={expanded ? "chevron-up" : "chevron-down"} size={14} color={colors.muted} />
      </Pressable>

      {expanded ? (
        <View style={styles.body}>
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <Feather name="rss" size={14} color={colors.muted} />
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>Feed tab</Text>
                <Text style={styles.rowHint}>
                  Show the gym &amp; friends Feed in the bottom navigation.
                </Text>
              </View>
            </View>
            <Switch
              value={!feedHidden}
              onValueChange={onToggleFeed}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.onAccent}
              accessibilityLabel="Toggle Feed tab"
            />
          </View>
          <View style={styles.row}>
            <View style={styles.rowLeft}>
              <Feather name="book-open" size={14} color={colors.muted} />
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>Weekly digest</Text>
                <Text style={styles.rowHint}>
                  Collapse the Feed into just this week, days folded. Calmer by default.
                </Text>
              </View>
            </View>
            <Switch
              value={digestMode}
              onValueChange={onToggleDigest}
              trackColor={{ false: colors.border, true: colors.accent }}
              thumbColor={colors.onAccent}
              accessibilityLabel="Toggle weekly digest"
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: spacing.md },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
  },
  headerText: {
    color: colors.muted,
    fontSize: typeScale.small,
    fontFamily: fonts.sans,
    fontWeight: "700",
    flex: 1,
  },
  body: {
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    backgroundColor: colors.surfaceGlass,
    borderColor: colors.hairline,
    borderWidth: 1,
  },
  rowLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flexShrink: 1,
  },
  rowText: { flexShrink: 1 },
  rowLabel: { color: colors.text, fontSize: typeScale.small, fontWeight: "600" },
  rowHint: { color: colors.muted, fontSize: typeScale.tiny, marginTop: 2, lineHeight: 16 },
});
