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
import type { Role } from "../api/types";
import { deviceTimeZone } from "../lib/dates";
import { isSignupValid, validateSignup } from "../lib/signupValidation";
import { Button, ErrorBanner, Screen, TextField, Title } from "../components/ui";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";
import type { AuthStackParamList } from "../navigation/types";

const ROLES: Array<{ value: Role; label: string; hint: string }> = [
  { value: "personal", label: "Athlete", hint: "Track workouts, macros & recovery" },
  { value: "coach", label: "Coach", hint: "Everything in Athlete, plus client management" },
];

function Checkbox({
  checked,
  onToggle,
  label,
  error,
}: {
  checked: boolean;
  onToggle: () => void;
  label: React.ReactNode;
  error?: string;
}) {
  return (
    <View style={styles.checkboxGroup}>
      <Pressable
        onPress={onToggle}
        style={styles.checkboxRow}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
      >
        <View style={[styles.checkbox, checked && styles.checkboxChecked]}>
          {checked ? <Text style={styles.checkboxMark}>✓</Text> : null}
        </View>
        <Text style={styles.checkboxLabel}>{label}</Text>
      </Pressable>
      {error ? <Text style={styles.checkboxError}>{error}</Text> : null}
    </View>
  );
}

export function SignUpScreen() {
  const { signUp } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();

  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [role, setRole] = useState<Role>("personal");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [newsletterOptIn, setNewsletterOptIn] = useState(false);

  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError(null);
    const errors = validateSignup({
      firstName,
      lastName,
      email,
      phone,
      password,
      confirmPassword,
      role,
      termsAccepted,
    });
    setFieldErrors(errors);
    if (!isSignupValid(errors)) return;

    setLoading(true);
    try {
      const res = await signUp({
        email: email.trim(),
        password,
        confirmPassword,
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        phone: phone.trim(),
        role,
        timezone: deviceTimeZone(),
        newsletterOptIn,
        termsAccepted,
      });
      // Ignore a non-fatal coach-code warning here — the athlete can enter it
      // on the onboarding metrics step.
      navigation.navigate("VerifyEmail", { email: res.email });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create account");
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
          <Title>Create account</Title>
          <Text style={styles.sub}>A fresh page in your training journal.</Text>

          {error ? <ErrorBanner message={error} /> : null}

          <View style={styles.roleRow}>
            {ROLES.map((r) => (
              <Pressable
                key={r.value}
                onPress={() => setRole(r.value)}
                style={[styles.roleCard, role === r.value && styles.roleCardActive]}
                accessibilityRole="button"
              >
                <Text style={[styles.roleLabel, role === r.value && styles.roleLabelActive]}>
                  {r.label}
                </Text>
                <Text style={styles.roleHint}>{r.hint}</Text>
              </Pressable>
            ))}
          </View>

          <View style={styles.nameRow}>
            <View style={styles.nameCol}>
              <TextField
                label="First name"
                value={firstName}
                onChangeText={setFirstName}
                placeholder="Ada"
                autoCapitalize="words"
                error={fieldErrors.firstName}
              />
            </View>
            <View style={styles.nameCol}>
              <TextField
                label="Last name"
                value={lastName}
                onChangeText={setLastName}
                placeholder="Lovelace"
                autoCapitalize="words"
                error={fieldErrors.lastName}
              />
            </View>
          </View>

          <TextField
            label="Email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            placeholder="you@example.com"
            error={fieldErrors.email}
          />
          <TextField
            label="Phone (optional)"
            value={phone}
            onChangeText={setPhone}
            keyboardType="phone-pad"
            placeholder="+1 555 0100"
            error={fieldErrors.phone}
          />
          <TextField
            label="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="At least 8 characters"
            error={fieldErrors.password}
          />
          <TextField
            label="Confirm password"
            value={confirmPassword}
            onChangeText={setConfirmPassword}
            secureTextEntry
            placeholder="Re-enter your password"
            error={fieldErrors.confirmPassword}
            onSubmitEditing={submit}
          />

          <Checkbox
            checked={termsAccepted}
            onToggle={() => setTermsAccepted((v) => !v)}
            error={fieldErrors.terms}
            label={
              <Text>
                I agree to the{" "}
                <Text
                  style={styles.link}
                  onPress={() => navigation.navigate("Legal", { document: "terms" })}
                >
                  Terms of Service
                </Text>
              </Text>
            }
          />
          <Checkbox
            checked={newsletterOptIn}
            onToggle={() => setNewsletterOptIn((v) => !v)}
            label="Send me app updates and new releases"
          />

          <Button label="Create account" onPress={submit} loading={loading} icon="check" />
          <Button
            label="Back to sign in"
            onPress={() => navigation.goBack()}
            variant="ghost"
            icon="arrow-left"
          />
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
  },
  roleRow: { flexDirection: "row", gap: spacing.sm, marginBottom: spacing.lg },
  roleCard: {
    flex: 1,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: spacing.md,
    backgroundColor: colors.surface,
  },
  roleCardActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  roleLabel: {
    color: colors.text,
    fontSize: typeScale.body,
    fontWeight: "600",
    fontFamily: fonts.sans,
  },
  roleLabelActive: { color: colors.accent },
  roleHint: { color: colors.muted, fontSize: typeScale.tiny, marginTop: 4, lineHeight: 16 },
  nameRow: { flexDirection: "row", gap: spacing.sm },
  nameCol: { flex: 1 },
  checkboxGroup: { marginBottom: spacing.sm },
  checkboxRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.sm },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: radius.sm,
    borderWidth: 1.5,
    borderColor: colors.border,
    backgroundColor: colors.surfaceGlass,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkboxChecked: { backgroundColor: colors.accent, borderColor: colors.accent },
  checkboxMark: { color: colors.onAccent, fontSize: 13, fontWeight: "800" },
  checkboxLabel: { flex: 1, color: colors.text, fontSize: typeScale.small, lineHeight: 19 },
  checkboxError: {
    color: colors.danger,
    fontSize: typeScale.small,
    marginTop: spacing.xs,
    marginLeft: 30,
  },
  link: { color: colors.accent, fontWeight: "700" },
});
