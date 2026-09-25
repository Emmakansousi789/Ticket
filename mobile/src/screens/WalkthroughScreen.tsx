import React, { useRef, useState } from "react";
import {
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useAuth } from "../auth/AuthContext";
import { markWalkthroughSeen } from "../lib/walkthrough";
import { secureStore } from "../lib/walkthroughStorage";
import { Screen } from "../components/ui";
import { colors, fonts, radius, shadows, spacing, type as typeScale } from "../theme";
import type { FeatherName } from "../components/ui";

type Slide = { icon: FeatherName; title: string; body: string };

const ATHLETE_SLIDES: Slide[] = [
  {
    icon: "edit-3",
    title: "Log anything",
    body: "Speak or type your training. Ticket reads it and writes the tidy margin notes for you.",
  },
  {
    icon: "search",
    title: "Ask your history",
    body: "Question your own data in plain English — PRs, sleep, macros, how your week went.",
  },
  {
    icon: "bar-chart-2",
    title: "See your progress",
    body: "Benchmarks, PRs, and goals over time — clean trend lines, not clutter.",
  },
  {
    icon: "activity",
    title: "Let it track itself",
    body: "Wearables and macro screenshots file themselves into your timeline automatically.",
  },
];

const COACH_SLIDES: Slide[] = [
  {
    icon: "users",
    title: "Your roster",
    body: "Every linked client at a glance — who logged today and who's gone quiet.",
  },
  {
    icon: "clock",
    title: "Catch them early",
    body: "Inactive clients are flagged so you can follow up before they drift away.",
  },
  {
    icon: "file-text",
    title: "Full client view",
    body: "Tap any client to review their logs, PRs, goals, and wearable trends.",
  },
  {
    icon: "link-2",
    title: "Coach your way",
    body: "Share an invite code, watch progress, and coach with the full picture in hand.",
  },
];

export function WalkthroughScreen() {
  const { user, finishOnboarding } = useAuth();
  const isCoach = user?.role === "coach";
  const slides = isCoach ? COACH_SLIDES : ATHLETE_SLIDES;

  const { width } = useWindowDimensions();
  const pageWidth = width - spacing.md * 2;

  const listRef = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);
  const last = index === slides.length - 1;

  const done = async () => {
    await markWalkthroughSeen(secureStore);
    finishOnboarding();
  };

  const next = () => {
    if (last) {
      void done();
    } else {
      listRef.current?.scrollToOffset({ offset: (index + 1) * pageWidth, animated: true });
    }
  };

  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const i = Math.round(e.nativeEvent.contentOffset.x / pageWidth);
    setIndex(Math.max(0, Math.min(slides.length - 1, i)));
  };

  return (
    <Screen>
      <View style={styles.header}>
        <Text style={styles.welcome}>Welcome Aboard</Text>
        <Pressable onPress={done} hitSlop={8} style={styles.skipBtn}>
          <Text style={styles.skipText}>Skip</Text>
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={slides}
        keyExtractor={(s) => s.title}
        horizontal
        pagingEnabled={false}
        showsHorizontalScrollIndicator={false}
        snapToInterval={pageWidth}
        decelerationRate="fast"
        onScroll={onScroll}
        scrollEventThrottle={16}
        renderItem={({ item }) => (
          <View style={[styles.slide, { width: pageWidth }]}>
            <View style={styles.sheet}>
              <View style={styles.iconWrap}>
                <Feather name={item.icon} size={26} color={colors.accent} />
              </View>
              <Text style={styles.slideTitle}>{item.title}</Text>
              <Text style={styles.slideBody}>{item.body}</Text>
            </View>
          </View>
        )}
      />

      <View style={styles.footer}>
        <View style={styles.dots}>
          {slides.map((s, i) => (
            <View key={s.title} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
        <Pressable onPress={next} style={styles.nextBtn}>
          <Text style={styles.nextText}>{last ? "Done" : "Next"}</Text>
          <Feather name={last ? "check" : "arrow-right"} size={16} color={colors.onAccent} />
        </Pressable>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  welcome: {
    color: colors.accent,
    fontSize: typeScale.small,
    fontWeight: "700",
    fontFamily: fonts.sans,
    letterSpacing: 0.4,
  },
  skipBtn: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceGlass,
    borderWidth: 1,
    borderColor: colors.hairline,
  },
  skipText: { color: colors.muted, fontSize: typeScale.small, fontWeight: "700" },
  slide: { paddingVertical: spacing.md, justifyContent: "center" },
  sheet: {
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    alignItems: "center",
    ...shadows.card,
  },
  iconWrap: {
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.md,
  },
  slideTitle: {
    color: colors.text,
    fontSize: typeScale.heading,
    fontWeight: "700",
    fontFamily: fonts.sans,
    marginBottom: spacing.sm,
  },
  slideBody: {
    color: colors.muted,
    fontSize: typeScale.body,
    lineHeight: 22,
    textAlign: "center",
    paddingHorizontal: spacing.sm,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.md,
  },
  dots: { flexDirection: "row", gap: 7 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.border },
  dotActive: { backgroundColor: colors.accent, width: 20 },
  nextBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    backgroundColor: colors.accent,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: 11,
    ...shadows.button,
  },
  nextText: { color: colors.onAccent, fontWeight: "700", fontSize: typeScale.body },
});
