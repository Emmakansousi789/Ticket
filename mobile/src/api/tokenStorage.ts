import * as SecureStore from "expo-secure-store";

/**
 * Access + refresh tokens live only in the platform secure enclave
 * (Keychain on iOS, Keystore on Android) — never in AsyncStorage or logs.
 */

const ACCESS_KEY = "ticket.access_token";
const REFRESH_KEY = "ticket.refresh_token";

export type StoredTokens = { access: string; refresh: string };

export async function saveTokens(access: string, refresh: string): Promise<void> {
  await Promise.all([
    SecureStore.setItemAsync(ACCESS_KEY, access),
    SecureStore.setItemAsync(REFRESH_KEY, refresh),
  ]);
}

export async function loadTokens(): Promise<StoredTokens | null> {
  const [access, refresh] = await Promise.all([
    SecureStore.getItemAsync(ACCESS_KEY),
    SecureStore.getItemAsync(REFRESH_KEY),
  ]);
  if (!access || !refresh) return null;
  return { access, refresh };
}

export async function clearTokens(): Promise<void> {
  await Promise.all([
    SecureStore.deleteItemAsync(ACCESS_KEY),
    SecureStore.deleteItemAsync(REFRESH_KEY),
  ]);
}
