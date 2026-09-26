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
  const [loading, setLoading] = useState(false);

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      await signIn(email, password);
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
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="you@example.com"
        />
        <TextField
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          placeholder="••••••••"
          onSubmitEditing={submit}
        />

        <Button label="Sign in" onPress={submit} loading={loading} icon="log-in" />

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
