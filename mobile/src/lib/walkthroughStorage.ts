import * as SecureStore from "expo-secure-store";
import type { StorageLike } from "./walkthrough";

/**
 * Device binding for the walkthrough flag. Lives in the platform secure store
 * (not AsyncStorage) so the flag survives restarts but isn't in plaintext.
 */
export const secureStore: StorageLike = {
  getItem: (key) => SecureStore.getItemAsync(key),
  setItem: (key, value) => SecureStore.setItemAsync(key, value),
};
