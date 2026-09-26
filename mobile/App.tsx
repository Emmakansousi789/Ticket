import React, { useEffect, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { Caveat_400Regular, useFonts } from "@expo-google-fonts/caveat";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "./src/auth/AuthContext";
import { PreferencesProvider } from "./src/preferences/PreferencesContext";
import { ModelProvider } from "./src/ai/ModelContext";
import { BiometricProvider } from "./src/security/BiometricGate";
import { WearableProvider } from "./src/wearables/WearableContext";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { fonts } from "./src/theme";
import { SplashScreen } from "./src/components/SplashScreen";
import { FONT_LOAD_TIMEOUT_MS, fallBackToSystemFont, shouldHoldSplash } from "./src/lib/fontGate";

export default function App() {
  // Handwriting font for illustrated empty states. The animated splash holds
  // until it is ready so no text ever renders in a fallback face — but never
  // forever: if the face is missing (a Release build registers no UIAppFonts)
  // useFonts can stay pending indefinitely and the splash sits above every
  // provider, so a stuck load would strand the app on startup.
  const [fontsLoaded, fontError] = useFonts({ Caveat_400Regular });
  const [fontTimedOut, setFontTimedOut] = useState(false);
  const holding = shouldHoldSplash({
    loaded: fontsLoaded,
    failed: Boolean(fontError),
    timedOut: fontTimedOut,
  });

  useEffect(() => {
    if (!holding) return;
    const timer = setTimeout(() => setFontTimedOut(true), FONT_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timer);
  }, [holding]);

  useEffect(() => {
    if (fontError || fontTimedOut) fallBackToSystemFont(fonts.sans);
  }, [fontError, fontTimedOut]);

  if (holding) {
    return (
      <SafeAreaProvider>
        <StatusBar style="dark" />
        <SplashScreen />
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <PreferencesProvider>
          <ModelProvider>
            <BiometricProvider>
              <WearableProvider>
                <StatusBar style="dark" />
                <RootNavigator />
              </WearableProvider>
            </BiometricProvider>
          </ModelProvider>
        </PreferencesProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
