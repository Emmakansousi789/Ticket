import React, { useEffect } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { DefaultTheme, NavigationContainer, type Theme } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { useAuth } from "../auth/AuthContext";
import { usePreferences } from "../preferences/PreferencesContext";
import { syncOfflineQueue } from "../lib/syncQueue";
import {
  configureNotificationHandler,
  registerPushTokenWithServer,
  scheduleWeeklySummary,
} from "../notifications/service";
import { colors, fonts, gradients, radius, shadows, spacing } from "../theme";
import { BinderTabBar } from "./BinderTabBar";
import { SignInScreen } from "../screens/SignInScreen";
import { SignUpScreen } from "../screens/SignUpScreen";
import { VerifyEmailScreen } from "../screens/VerifyEmailScreen";
import { OnboardingScreen } from "../screens/OnboardingScreen";
import { WalkthroughScreen } from "../screens/WalkthroughScreen";
import { LogScreen } from "../screens/LogScreen";
import { AskScreen } from "../screens/AskScreen";
import { StatsScreen } from "../screens/StatsScreen";
import { FeedScreen } from "../screens/FeedScreen";
import { CoachScreen } from "../screens/CoachScreen";
import { ClientDetailScreen } from "../screens/ClientDetailScreen";
import { BenchmarkDetailScreen } from "../screens/BenchmarkDetailScreen";
import { WorkoutThreadScreen } from "../screens/WorkoutThreadScreen";
import { AccountScreen } from "../screens/AccountScreen";
import { WearablesScreen } from "../screens/WearablesScreen";
import { LegalScreen } from "../screens/LegalScreen";
import type {
  AuthStackParamList,
  OnboardingStackParamList,
  RootStackParamList,
  TabParamList,
} from "./types";

const navTheme: Theme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: colors.bg,
    card: colors.bg,
    text: colors.text,
    border: colors.hairline,
    primary: colors.accent,
  },
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const OnboardingStack = createNativeStackNavigator<OnboardingStackParamList>();
const RootStack = createNativeStackNavigator<RootStackParamList>();
const Tabs = createBottomTabNavigator<TabParamList>();

function MainTabs() {
  const { user } = useAuth();
  const { feedHidden } = usePreferences();
  const isCoach = user?.role === "coach";
  return (
    <Tabs.Navigator
      tabBar={(props) => <BinderTabBar {...props} />}
      screenOptions={{ headerShown: false }}
    >
      <Tabs.Screen name="Log" component={LogScreen} />
      <Tabs.Screen name="Ask" component={AskScreen} />
      <Tabs.Screen name="Stats" component={StatsScreen} />
      {!feedHidden ? <Tabs.Screen name="Feed" component={FeedScreen} /> : null}
      {isCoach ? <Tabs.Screen name="Coach" component={CoachScreen} /> : null}
    </Tabs.Navigator>
  );
}

function AuthFlow() {
  return (
    <AuthStack.Navigator screenOptions={{ headerShown: false }}>
      <AuthStack.Screen name="SignIn" component={SignInScreen} />
      <AuthStack.Screen name="SignUp" component={SignUpScreen} />
      <AuthStack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
      <AuthStack.Screen name="Legal" component={LegalScreen} />
    </AuthStack.Navigator>
  );
}

function OnboardingFlow() {
  return (
    <OnboardingStack.Navigator screenOptions={{ headerShown: false }}>
      <OnboardingStack.Screen name="Onboarding" component={OnboardingScreen} />
      <OnboardingStack.Screen name="Walkthrough" component={WalkthroughScreen} />
    </OnboardingStack.Navigator>
  );
}

function AppFlow() {
  return (
    <RootStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.bg },
        headerTintColor: colors.text,
        headerTitleStyle: { color: colors.text, fontWeight: "700", fontFamily: fonts.sans },
        headerBackTitleStyle: { fontFamily: fonts.sans },
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <RootStack.Screen name="Tabs" component={MainTabs} options={{ headerShown: false }} />
      <RootStack.Screen
        name="ClientDetail"
        component={ClientDetailScreen}
        options={{ title: "Client", headerBackTitle: "Coach" }}
      />
      <RootStack.Screen
        name="BenchmarkDetail"
        component={BenchmarkDetailScreen}
        options={{ title: "Benchmark", headerBackTitle: "Stats" }}
      />
      <RootStack.Screen
        name="WorkoutThread"
        component={WorkoutThreadScreen}
        options={{ title: "Workout history", headerBackTitle: "Back" }}
      />
      <RootStack.Screen
        name="Account"
        component={AccountScreen}
        options={{ headerShown: false, presentation: "modal" }}
      />
      <RootStack.Screen
        name="Wearables"
        component={WearablesScreen}
        options={{ title: "Wearables", headerBackTitle: "Account" }}
      />
      <RootStack.Screen
        name="Legal"
        component={LegalScreen}
        options={{ title: "Legal", headerBackTitle: "Back" }}
      />
    </RootStack.Navigator>
  );
}

export function RootNavigator() {
  const { status, user } = useAuth();

  // Configure the foreground notification handler once, and drain any
  // offline-queued writes whenever the app returns to the foreground.
  useEffect(() => {
    configureNotificationHandler();
    void syncOfflineQueue();
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void syncOfflineQueue();
    });
    return () => sub.remove();
  }, []);

  // Coaches get a recurring weekly summary ping.
  useEffect(() => {
    if (status === "signedIn" && user?.role === "coach") {
      void scheduleWeeklySummary();
    }
  }, [status, user?.role]);

  // Register this device for server-side push (PR / goal events) once signed in.
  useEffect(() => {
    if (status === "signedIn") void registerPushTokenWithServer();
  }, [status]);

  return (
    <NavigationContainer theme={navTheme}>
      {status === "loading" ? (
        <LinearGradient colors={gradients.screen} style={styles.splash}>
          <View style={[styles.splashLogo, shadows.button]}>
            <LinearGradient colors={gradients.avatar} style={StyleSheet.absoluteFill} />
            <Text style={styles.splashMark}>F</Text>
          </View>
          <Text style={styles.splashText}>Ticket</Text>
        </LinearGradient>
      ) : status === "signedOut" ? (
        <AuthFlow />
      ) : status === "onboarding" ? (
        <OnboardingFlow />
      ) : (
        <AppFlow />
      )}
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
  },
  splashLogo: {
    width: 72,
    height: 72,
    borderRadius: radius.xl,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  splashMark: { color: colors.onAccent, fontSize: 34, fontWeight: "800" },
  splashText: {
    color: colors.accent,
    fontSize: 26,
    fontFamily: fonts.sans,
    fontWeight: "700",
    letterSpacing: -0.5,
  },
});
