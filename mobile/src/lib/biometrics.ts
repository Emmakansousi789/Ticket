import * as LocalAuthentication from "expo-local-authentication";

/**
 * Device binding for biometric unlock (Face ID / Touch ID / fingerprint).
 * Thin wrapper over expo-local-authentication; the gating UI lives in
 * `security/BiometricGate.tsx`. If the device lacks hardware or enrollment,
 * callers fall back to rendering content unlocked rather than locking a user
 * out of their own account.
 */

export type BiometricAvailability = {
  available: boolean;
  biometryType: string | null;
};

export async function checkBiometrics(): Promise<BiometricAvailability> {
  try {
    const [hasHardware, isEnrolled, types] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    const biometryType = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
      ? "Face ID"
      : types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
        ? "Fingerprint"
        : types.includes(LocalAuthentication.AuthenticationType.IRIS)
          ? "Iris"
          : null;
    return { available: hasHardware && isEnrolled, biometryType };
  } catch {
    return { available: false, biometryType: null };
  }
}

export async function unlockWithBiometrics(): Promise<boolean> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: "Unlock coaching data",
      fallbackLabel: "Use passcode",
    });
    return result.success;
  } catch {
    return false;
  }
}
