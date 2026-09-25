import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import { Button, ErrorBanner, Screen, TextField, Title } from "../components/ui";
import { colors, fonts, spacing, type as typeScale } from "../theme";
import type { AuthStackParamList } from "../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "VerifyEmail">;

export function VerifyEmailScreen({ route }: Props) {
  const { email } = route.params;
  const { verifyEmail, resendCode } = useAuth();

  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);

  const submit = async () => {
    if (code.length !== 6) {
      setError("Enter the 6-digit code");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await verifyEmail(email, code);
      // On success the AuthContext flips to "onboarding" and the navigator
      // renders the onboarding flow automatically.
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not verify your code");
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    setError(null);
    setNotice(null);
    setResending(true);
    try {
      await resendCode(email);
      setNotice("A new code is on its way.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not resend the code");
    } finally {
      setResending(false);
    }
  };

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={styles.flex}
      >
        <View style={styles.content}>
          <Title>Check your email</Title>
          <Text style={styles.sub}>
            We sent a 6-digit code to <Text style={styles.email}>{email}</Text>.
          </Text>

          {error ? <ErrorBanner message={error} /> : null}
          {notice ? <Text style={styles.notice}>{notice}</Text> : null}

          <TextField
            label="Verification code"
            value={code}
            onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
            keyboardType="number-pad"
            placeholder="••••••"
            maxLength={6}
            style={styles.codeInput}
            onSubmitEditing={submit}
          />

          <Button label="Verify & continue" onPress={submit} loading={loading} icon="check" />
          <Button
            label="Resend code"
            onPress={resend}
            loading={resending}
            variant="ghost"
            icon="refresh-cw"
          />
        </View>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  content: { flex: 1, justifyContent: "center", padding: spacing.lg },
  sub: {
    color: colors.muted,
    fontSize: typeScale.small,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
    lineHeight: 20,
  },
  email: { color: colors.accent, fontWeight: "700" },
  notice: { color: colors.ok, fontSize: typeScale.small, marginBottom: spacing.sm },
  codeInput: {
    fontSize: 26,
    letterSpacing: 10,
    textAlign: "center",
    fontFamily: fonts.sans,
    fontWeight: "700",
  },
});
