import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import { ApiError } from "../api/client";
import { Button, ErrorBanner, Screen, TextField, Title } from "../components/ui";
import { colors, gradients, radius, shadows, spacing, type as typeScale } from "../theme";
import type { AuthStackParamList } from "../navigation/types";

export function SignInScreen() {
  const { signIn } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<AuthStackParamList>>();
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
    <Screen style={styles.screen}>
      <View style={styles.brand}>
        <View style={[styles.logo, shadows.button]}>
          <LinearGradient colors={gradients.avatar} style={StyleSheet.absoluteFill} />
          <Text style={styles.logoText}>F</Text>
        </View>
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
    </Screen>
  );
}

const styles = StyleSheet.create({
  screen: { justifyContent: "center", padding: spacing.lg },
  brand: { alignItems: "center", marginBottom: spacing.xl, gap: spacing.sm },
  logo: {
    width: 64,
    height: 64,
    borderRadius: radius.xl,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    marginBottom: spacing.sm,
  },
  logoText: { color: colors.onAccent, fontSize: 30, fontWeight: "800" },
  tagline: {
    color: colors.muted,
    fontSize: typeScale.small,
    letterSpacing: 0.3,
  },
});
