import React from "react";
import { StatusBar } from "expo-status-bar";
import { Caveat_400Regular, useFonts } from "@expo-google-fonts/caveat";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "./src/auth/AuthContext";
import { PreferencesProvider } from "./src/preferences/PreferencesContext";
import { ModelProvider } from "./src/ai/ModelContext";
import { BiometricProvider } from "./src/security/BiometricGate";
import { WearableProvider } from "./src/wearables/WearableContext";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { SplashScreen } from "./src/components/SplashScreen";

export default function App() {
  // Handwriting font for illustrated empty states. The animated splash holds
  // until it is ready, so no text ever renders in a fallback face.
  const [fontsLoaded] = useFonts({ Caveat_400Regular });

  if (!fontsLoaded) {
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
