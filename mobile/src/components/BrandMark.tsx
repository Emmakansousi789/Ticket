import React from "react";
import { Image, StyleSheet, View } from "react-native";
import { colors, radius, shadows, spacing } from "../theme";

/**
 * The real app icon, bundled so the in-app mark can never drift from the icon
 * on the home screen. `assets/app-icon.png` is a copy of the shipped
 * AppIcon.appiconset artwork — keep the two in sync.
 */
const APP_ICON = require("../../assets/app-icon.png") as number;

/**
 * App icon as a rounded tile. The artwork is a thin terracotta line drawing on
 * its own off-white background, which all but disappears against the warm
 * white screen — so it sits on a white card that gives it an edge and a
 * shadow to catch.
 */
export function BrandMark({ size = 64 }: { size?: number }) {
  const tile = size + spacing.sm * 2;
  return (
    <View style={[styles.card, { width: tile, height: tile, borderRadius: tile / 4 }]}>
      <Image
        source={APP_ICON}
        style={{ width: size, height: size, borderRadius: size / 4 }}
        resizeMode="cover"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    ...shadows.button,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});
