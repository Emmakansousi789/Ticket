import React from "react";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider } from "./src/auth/AuthContext";
import { PreferencesProvider } from "./src/preferences/PreferencesContext";
import { ModelProvider } from "./src/ai/ModelContext";
import { BiometricProvider } from "./src/security/BiometricGate";
import { WearableProvider } from "./src/wearables/WearableContext";
import { RootNavigator } from "./src/navigation/RootNavigator";

export default function App() {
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
