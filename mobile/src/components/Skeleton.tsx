import React, { useEffect, useRef } from "react";
import { Animated, StyleSheet, View, type ViewStyle } from "react-native";
import { colors, radius } from "../theme";

/**
 * A single shimmer bar. Pulse animation runs on mount.
 */
function ShimmerBar({ style }: { style?: ViewStyle }) {
  const opacity = useRef(new Animated.Value(0.3)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.6,
          duration: 800,
          useNativeDriver: true,
        }),
        Animated.timing(opacity, {
          toValue: 0.3,
          duration: 800,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return <Animated.View style={[styles.bar, { opacity }, style]} />;
}

/**
 * A card-shaped skeleton placeholder. Mimics a standard card with title + two lines.
 */
export function SkeletonCard({ lines = 2, style }: { lines?: number; style?: ViewStyle }) {
  return (
    <View style={[styles.card, style]}>
      <ShimmerBar style={styles.titleBar} />
      {Array.from({ length: lines }).map((_, i) => (
        <ShimmerBar key={i} style={i === lines - 1 ? styles.lineShort : styles.line} />
      ))}
    </View>
  );
}

/**
 * Pre-built skeleton layouts for common screens.
 */
export function LogSkeleton() {
  return (
    <View style={styles.container}>
      {/* DailySummary skeleton */}
      <View style={styles.card}>
        <ShimmerBar style={styles.titleBar} />
        <View style={styles.miniRow}>
          <ShimmerBar style={styles.miniBar} />
          <ShimmerBar style={styles.miniBar} />
          <ShimmerBar style={styles.miniBar} />
        </View>
      </View>
      {/* Chat message skeletons */}
      <View style={styles.aiMsg}>
        <ShimmerBar style={styles.lineLong} />
        <ShimmerBar style={styles.lineMedium} />
      </View>
      <View style={styles.userMsg}>
        <ShimmerBar style={styles.lineMedium} />
      </View>
      <View style={styles.aiMsg}>
        <ShimmerBar style={styles.lineLong} />
      </View>
    </View>
  );
}

export function StatsSkeleton() {
  return (
    <View style={styles.container}>
      {/* Filter pills */}
      <View style={styles.pillRow}>
        <ShimmerBar style={styles.pill} />
        <ShimmerBar style={styles.pill} />
        <ShimmerBar style={styles.pill} />
        <ShimmerBar style={styles.pill} />
      </View>
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard lines={1} />
    </View>
  );
}

export function CoachSkeleton() {
  return (
    <View style={styles.container}>
      {/* Search bar */}
      <ShimmerBar style={styles.searchBar} />
      {/* Pills */}
      <View style={styles.pillRow}>
        <ShimmerBar style={styles.pillSmall} />
        <ShimmerBar style={styles.pillSmall} />
        <ShimmerBar style={styles.pillSmall} />
      </View>
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard lines={1} />
    </View>
  );
}

export function FeedSkeleton() {
  return (
    <View style={styles.container}>
      <View style={styles.pillRow}>
        <ShimmerBar style={styles.pill} />
        <ShimmerBar style={styles.pill} />
        <ShimmerBar style={styles.pill} />
      </View>
      <SkeletonCard lines={3} />
      <SkeletonCard lines={2} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: 16,
    shadowColor: colors.shadow,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 8,
    elevation: 1,
    gap: 10,
  },
  bar: {
    height: 12,
    borderRadius: 6,
    backgroundColor: colors.surfaceAlt,
  },
  titleBar: {
    width: "45%",
    height: 16,
    borderRadius: 8,
  },
  line: {
    width: "100%",
  },
  lineShort: {
    width: "70%",
  },
  lineLong: {
    width: "85%",
  },
  lineMedium: {
    width: "60%",
  },
  miniRow: {
    flexDirection: "row",
    gap: 16,
    marginTop: 4,
  },
  miniBar: {
    width: 48,
    height: 14,
    borderRadius: 7,
  },
  aiMsg: {
    alignSelf: "flex-start",
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.lg,
    borderBottomLeftRadius: radius.sm,
    padding: 12,
    gap: 8,
    maxWidth: "80%",
  },
  userMsg: {
    alignSelf: "flex-end",
    backgroundColor: colors.accentSoft,
    borderRadius: radius.lg,
    borderBottomRightRadius: radius.sm,
    padding: 12,
    maxWidth: "65%",
  },
  pillRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 4,
  },
  pill: {
    width: 56,
    height: 32,
    borderRadius: 16,
  },
  pillSmall: {
    width: 48,
    height: 28,
    borderRadius: 14,
  },
  searchBar: {
    height: 44,
    borderRadius: 12,
    marginBottom: 4,
  },
});
