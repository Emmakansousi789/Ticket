import React, { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import type { GoalType, OnboardingGoalInput, UnitPreference } from "../api/types";
import { isWalkthroughSeen } from "../lib/walkthrough";
import { secureStore } from "../lib/walkthroughStorage";
import { Button, ErrorBanner, Screen, TextField, Title } from "../components/ui";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";
import type { OnboardingStackParamList } from "../navigation/types";
import { toKg, weightUnit } from "../lib/units";

const GOAL_TYPES: Array<{ value: GoalType; label: string }> = [
  { value: "lift", label: "Lift" },
  { value: "benchmark_wod", label: "WOD" },
  { value: "race_time", label: "Race" },
  { value: "body_comp", label: "Body" },
  { value: "custom", label: "Custom" },
];

type GoalDraft = {
  type: GoalType;
  name: string;
  target: string;
  unit: string;
  current: string;
};

const emptyGoal = (pref: UnitPreference): GoalDraft => ({
  type: "lift",
  name: "",
  target: "",
  unit: weightUnit(pref),
  current: "",
});

function num(v: string): number | null {
  const n = Number(v.trim());
  return Number.isFinite(n) ? n : null;
}

export function OnboardingScreen() {
  const { user, completeOnboarding, finishOnboarding } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  const isCoach = user?.role === "coach";

  const [unitPref, setUnitPref] = useState<UnitPreference>(user?.unitPreference ?? "imperial");
  const [height, setHeight] = useState("");
  const [weight, setWeight] = useState("");
  const [coachingDetails, setCoachingDetails] = useState("");
  const [coachCode, setCoachCode] = useState("");
  const [goals, setGoals] = useState<GoalDraft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const setGoal = (i: number, patch: Partial<GoalDraft>) => {
    setGoals((gs) => gs.map((g, idx) => (idx === i ? { ...g, ...patch } : g)));
  };

  const save = async () => {
    setError(null);

    // Parse optional metrics.
    const heightNum = height.trim() ? num(height) : null;
    const weightNum = weight.trim() ? num(weight) : null;
    if (
      height.trim() &&
      (heightNum == null || heightNum <= 0 || heightNum > (unitPref === "imperial" ? 120 : 300))
    ) {
      setError(
        `Height must be a number in ${unitPref === "imperial" ? "inches" : "cm"} (e.g. ${unitPref === "imperial" ? "70" : "178"})`,
      );
      return;
    }
    if (
      weight.trim() &&
      (weightNum == null || weightNum <= 0 || weightNum > (unitPref === "imperial" ? 1_100 : 500))
    ) {
      setError(
        `Weight must be a number in ${unitPref === "imperial" ? "lb" : "kg"} (e.g. ${unitPref === "imperial" ? "181" : "82"})`,
      );
      return;
    }
    const heightCm =
      heightNum == null ? undefined : unitPref === "imperial" ? heightNum * 2.54 : heightNum;
    const weightKg = weightNum == null ? undefined : toKg(weightNum, unitPref);

    // Parse goals; skip nothing — a goal needs a name and a target.
    const parsedGoals: OnboardingGoalInput[] = [];
    for (const g of goals) {
      if (!g.name.trim() && !g.target.trim() && !g.current.trim()) continue;
      if (!g.name.trim()) {
        setError("Each goal needs a name");
        return;
      }
      const target = num(g.target);
      if (target == null || target <= 0) {
        setError(`Enter a valid target for "${g.name.trim()}"`);
        return;
      }
      const current = g.current.trim() ? num(g.current) : undefined;
      if (g.current.trim() && (current == null || current < 0)) {
        setError(`Enter a valid current value for "${g.name.trim()}"`);
        return;
      }
      parsedGoals.push({
        type: g.type,
        name: g.name.trim(),
        targetValue: target,
        targetUnit: g.unit.trim() || weightUnit(unitPref),
        currentValue: current ?? undefined,
      });
    }

    setLoading(true);
    try {
      await completeOnboarding({
        unitPreference: unitPref,
        heightCm,
        weightKg,
        coachingDetails: isCoach && coachingDetails.trim() ? coachingDetails.trim() : undefined,
        goals: parsedGoals.length ? parsedGoals : undefined,
        coachCode: !isCoach && coachCode.trim() ? coachCode.trim() : undefined,
      });

      const seen = await isWalkthroughSeen(secureStore);
      if (seen) finishOnboarding();
      else navigation.navigate("Walkthrough");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save your setup");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <Title>{isCoach ? "Coach setup" : "Your metrics"}</Title>
          <Text style={styles.sub}>
            {isCoach
              ? "A few details so your roster view is ready to go."
              : "Set your starting point — you can always update this later."}
          </Text>

          {error ? <ErrorBanner message={error} /> : null}

          <Text style={styles.sectionLabel}>Units</Text>
          <View style={styles.unitRow}>
            {(["metric", "imperial"] as const).map((u) => (
              <Pressable
                key={u}
                onPress={() => setUnitPref(u)}
                style={[styles.unitCard, unitPref === u && styles.unitCardActive]}
                accessibilityRole="button"
              >
                <Text style={[styles.unitLabel, unitPref === u && styles.unitLabelActive]}>
                  {u === "metric" ? "Metric" : "Imperial"}
                </Text>
                <Text style={styles.unitHint}>
                  {u === "metric" ? "kg · m · cm" : "lb · mi · in"}
                </Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.row}>
            <View style={styles.col}>
              <TextField
                label={unitPref === "metric" ? "Height (cm)" : "Height (in)"}
                value={height}
                onChangeText={setHeight}
                keyboardType="decimal-pad"
                placeholder={unitPref === "metric" ? "178" : "70"}
              />
            </View>
            <View style={styles.col}>
              <TextField
                label={unitPref === "metric" ? "Weight (kg)" : "Weight (lb)"}
                value={weight}
                onChangeText={setWeight}
                keyboardType="decimal-pad"
                placeholder={unitPref === "metric" ? "82" : "181"}
              />
            </View>
          </View>

          {isCoach ? (
            <TextField
              label="Coaching details (optional)"
              value={coachingDetails}
              onChangeText={setCoachingDetails}
              placeholder="CrossFit L2 · specialize in HYROX prep"
              multiline
              numberOfLines={3}
            />
          ) : null}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionLabel}>Starting PRs &amp; goals</Text>
            <Pressable
              onPress={() => setGoals((gs) => [...gs, emptyGoal(unitPref)])}
              style={styles.addBtn}
            >
              <Text style={styles.addBtnText}>+ Add</Text>
            </Pressable>
          </View>

          {goals.length === 0 ? (
            <Text style={styles.hint}>
              Optional — e.g. “Back Squat 150 {weightUnit(unitPref)}” or “Fran 4:00”. Add them now
              or skip.
            </Text>
          ) : (
            goals.map((g, i) => (
              <View key={i} style={styles.goalCard}>
                <View style={styles.goalTop}>
                  <View style={styles.typeRow}>
                    {GOAL_TYPES.map((t) => (
                      <Pressable
                        key={t.value}
                        onPress={() => setGoal(i, { type: t.value })}
                        style={[styles.typeChip, g.type === t.value && styles.typeChipActive]}
                      >
                        <Text
                          style={[
                            styles.typeChipText,
                            g.type === t.value && styles.typeChipTextActive,
                          ]}
                        >
                          {t.label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable
                    onPress={() => setGoals((gs) => gs.filter((_, idx) => idx !== i))}
                    hitSlop={8}
                    style={styles.removeBtn}
                  >
                    <Text style={styles.removeBtnText}>✕</Text>
                  </Pressable>
                </View>
                <TextField
                  label="Name"
                  value={g.name}
                  onChangeText={(v) => setGoal(i, { name: v })}
                  placeholder="Back Squat"
                />
                <View style={styles.row}>
                  <View style={styles.col}>
                    <TextField
                      label="Target"
                      value={g.target}
                      onChangeText={(v) => setGoal(i, { target: v })}
                      keyboardType="decimal-pad"
                      placeholder="150"
                    />
                  </View>
                  <View style={styles.col}>
                    <TextField
                      label="Unit"
                      value={g.unit}
                      onChangeText={(v) => setGoal(i, { unit: v })}
                      placeholder={weightUnit(unitPref)}
                    />
                  </View>
                  <View style={styles.col}>
                    <TextField
                      label="Current"
                      value={g.current}
                      onChangeText={(v) => setGoal(i, { current: v })}
                      keyboardType="decimal-pad"
                      placeholder="—"
                    />
                  </View>
                </View>
              </View>
            ))
          )}

          {!isCoach ? (
            <TextField
              label="Coach code (optional)"
              value={coachCode}
              onChangeText={setCoachCode}
              autoCapitalize="characters"
              placeholder="Your coach's share code"
            />
          ) : null}

          <Button label="Save" onPress={save} loading={loading} icon="check" />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scroll: { padding: spacing.lg, paddingBottom: spacing.xl },
  sub: {
    color: colors.muted,
    fontSize: typeScale.small,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
    lineHeight: 19,
  },
  row: { flexDirection: "row", gap: spacing.sm },
  col: { flex: 1 },
  sectionLabel: {
    color: colors.accent,
    fontSize: typeScale.small,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
    fontFamily: fonts.sans,
    marginBottom: spacing.sm,
  },
  unitRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.lg },
  unitCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
    alignItems: "center",
  },
  unitCardActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  unitLabel: {
    color: colors.text,
    fontSize: typeScale.body,
    fontWeight: "700",
    fontFamily: fonts.sans,
  },
  unitLabelActive: { color: colors.accent },
  unitHint: { color: colors.muted, fontSize: typeScale.tiny, marginTop: 3 },
  sectionHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  addBtn: {
    backgroundColor: colors.accentSoft,
    borderColor: colors.accentBorder,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: 5,
  },
  addBtnText: { color: colors.accent, fontSize: typeScale.small, fontWeight: "700" },
  hint: {
    color: colors.muted,
    fontSize: typeScale.small,
    marginBottom: spacing.md,
    lineHeight: 18,
  },
  goalCard: {
    borderWidth: 1,
    borderColor: colors.hairline,
    borderRadius: radius.md,
    padding: spacing.md,
    marginBottom: spacing.md,
    backgroundColor: colors.surfaceGlass,
  },
  goalTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.sm,
  },
  typeRow: { flexDirection: "row", flexWrap: "wrap", gap: 5 },
  typeChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.hairline,
    backgroundColor: colors.surface,
  },
  typeChipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  typeChipText: { color: colors.muted, fontSize: typeScale.tiny, fontWeight: "700" },
  typeChipTextActive: { color: colors.onAccent },
  removeBtn: { padding: 4 },
  removeBtnText: { color: colors.danger, fontSize: typeScale.small, fontWeight: "800" },
});
