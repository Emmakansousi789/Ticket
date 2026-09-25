import React from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import { Screen, Title } from "../components/ui";
import { colors, fonts, radius, spacing, type as typeScale } from "../theme";
import { SUPPORT_EMAIL, TERMS_URL, PRIVACY_POLICY_URL } from "../legal";
import type { AuthStackParamList, RootStackParamList } from "../navigation/types";

type AuthProps = NativeStackScreenProps<AuthStackParamList, "Legal">;
type RootProps = NativeStackScreenProps<RootStackParamList, "Legal">;
type Props = AuthProps | RootProps;

export function LegalScreen({ route }: Props) {
  const document = route.params.document;
  const terms = document === "terms";
  return (
    <Screen>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Title>{terms ? "Terms of Use" : "Privacy Policy"}</Title>
        <Text style={styles.updated}>Ticket · Replace this draft before launch</Text>
        {terms ? <TermsContent /> : <PrivacyContent />}
        <View style={styles.contactBox}>
          <Text style={styles.contactTitle}>Questions or concerns?</Text>
          <Text style={styles.body}>Contact the Ticket team at {SUPPORT_EMAIL}.</Text>
          <Pressable
            onPress={() => void Linking.openURL(`mailto:${SUPPORT_EMAIL}`)}
            accessibilityRole="link"
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>Email support</Text>
          </Pressable>
        </View>
        <Pressable
          onPress={() => void Linking.openURL(terms ? TERMS_URL : PRIVACY_POLICY_URL)}
          accessibilityRole="link"
          style={({ pressed }) => [styles.external, pressed && styles.pressed]}
        >
          <Text style={styles.externalText}>Open hosted {terms ? "Terms" : "Privacy Policy"}</Text>
        </Pressable>
      </ScrollView>
    </Screen>
  );
}

function TermsContent() {
  return (
    <>
      <Text style={styles.heading}>Using Ticket</Text>
      <Text style={styles.body}>
        Ticket helps you record workouts, nutrition, recovery, and coaching activity. You are
        responsible for the accuracy of information you enter and for using training guidance
        safely.
      </Text>
      <Text style={styles.heading}>Health and training disclaimer</Text>
      <Text style={styles.body}>
        Ticket is not a medical device and does not diagnose, treat, or prevent illness. Metrics may
        be estimated or incomplete. Consult a qualified healthcare professional before making
        medical or training decisions.
      </Text>
      <Text style={styles.heading}>Respectful use</Text>
      <Text style={styles.body}>
        Do not upload threats, harassment, hate, sexually explicit material, or malicious code.
        Shared content may be reported, blocked, or removed.
      </Text>
      <Text style={styles.heading}>Account and data</Text>
      <Text style={styles.body}>
        You may export or permanently delete your account and associated data from Account Settings.
        Keep your credentials private and notify support about unauthorized access.
      </Text>
    </>
  );
}

function PrivacyContent() {
  return (
    <>
      <Text style={styles.heading}>What we collect</Text>
      <Text style={styles.body}>
        Ticket stores the profile, workout, nutrition, recovery, wearable, and coaching data you
        choose to provide. Authentication credentials and provider tokens are protected server-side.
      </Text>
      <Text style={styles.heading}>How we use it</Text>
      <Text style={styles.body}>
        We use your information to show your timeline, calculate progress, sync connected health
        data, and provide authorized coach visibility. We do not sell health data.
      </Text>
      <Text style={styles.heading}>Your controls</Text>
      <Text style={styles.body}>
        You can manage health consent, export your data, report or block another account, and delete
        your account from within the app.
      </Text>
    </>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: spacing.xl },
  updated: {
    color: colors.muted,
    fontSize: typeScale.tiny,
    marginTop: spacing.xs,
    marginBottom: spacing.lg,
  },
  heading: {
    color: colors.text,
    fontFamily: fonts.sans,
    fontSize: typeScale.heading,
    fontWeight: "700",
    marginTop: spacing.lg,
    marginBottom: spacing.sm,
  },
  body: {
    color: colors.textSoft,
    fontSize: typeScale.body,
    lineHeight: 23,
    marginBottom: spacing.sm,
  },
  contactBox: {
    marginTop: spacing.lg,
    padding: spacing.md,
    backgroundColor: colors.surface,
    borderColor: colors.hairline,
    borderWidth: 1,
    borderRadius: radius.md,
  },
  contactTitle: {
    color: colors.text,
    fontFamily: fonts.sans,
    fontWeight: "700",
    fontSize: typeScale.body,
    marginBottom: spacing.xs,
  },
  link: { alignSelf: "flex-start", paddingVertical: spacing.sm },
  linkText: { color: colors.accent, fontWeight: "700", fontSize: typeScale.body },
  external: { alignSelf: "flex-start", paddingVertical: spacing.md },
  externalText: { color: colors.accent, fontWeight: "700", fontSize: typeScale.small },
  pressed: { opacity: 0.7 },
});
