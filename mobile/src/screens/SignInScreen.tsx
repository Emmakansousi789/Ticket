import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import { Button, ErrorBanner, Screen, TextField, Title } from "../components/ui";
import { BrandMark } from "../components/BrandMark";
import { colors, spacing, type as typeScale } from "../theme";
import type { AuthStackParamList } from "../navigation/types";

export function SignInScreen() {
  const { signIn } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);

  // Guards the submit path so an empty or malformed field produces a specific
  // message on the field itself. Without this the request goes out with a blank
  // value and the server answers 400 "Invalid request body", which tells a
  // tester nothing about which field was wrong.
  const trimmedEmail = email.trim();
  const canSubmit = trimmedEmail.length > 0 && password.length > 0;

  const validate = (): boolean => {
    const errors: Record<string, string> = {};
    if (!trimmedEmail) {
      errors.email = "Enter your email";
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = "Enter a valid email address";
    }
    if (!password) errors.password = "Enter your password";
    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const submit = async () => {
    setError(null);
    if (!validate()) return;

    setLoading(true);
    try {
      await signIn(trimmedEmail, password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not sign in");
    } finally {
      setLoading(false);
    }
  };

  return (
    // The stack has no native header, so the top inset is applied here: without
    // it the mark sits under the notch / dynamic island. Brand and form centre
    // as one block, so the screen is balanced instead of top-heavy.
    <Screen style={{ paddingTop: insets.top + spacing.lg }}>
      <View style={styles.content}>
        <View style={styles.brand}>
          <BrandMark size={84} />
          <Title>Ticket</Title>
          <Text style={styles.tagline}>Log it. Ask it. Get better.</Text>
        </View>

        {error ? <ErrorBanner message={error} /> : null}

        <TextField
          label="Email"
          value={email}
          onChangeText={(next) => {
            setEmail(next);
            // Clear the field error as soon as the user edits it, so a stale
            // message does not sit under a field they have already fixed.
            if (fieldErrors.email) setFieldErrors((e) => ({ ...e, email: "" }));
          }}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="you@example.com"
          error={fieldErrors.email}
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={(next) => {
            setPassword(next);
            if (fieldErrors.password) setFieldErrors((e) => ({ ...e, password: "" }));
          }}
          secureTextEntry
          placeholder="••••••••"
          error={fieldErrors.password}
          onSubmitEditing={submit}
        />

        <Button
          label="Sign in"
          onPress={submit}
          loading={loading}
          // Disabled only while a request is in flight. The fields are
          // intentionally not part of this: a tester who taps Sign in on an
          // empty form must get the specific "Enter your email" message, not a
          // button that silently does nothing.
          disabled={loading}
          icon="log-in"
        />

        <Button
          label="Create an account"
          onPress={() => navigation.navigate("SignUp")}
          variant="ghost"
          icon="user-plus"
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { flex: 1, justifyContent: "center", paddingBottom: spacing.xl },
  brand: { alignItems: "center", gap: spacing.sm, marginBottom: spacing.xl },
  tagline: {
    color: colors.muted,
    fontSize: typeScale.small,
    letterSpacing: 0.3,
  },
});
