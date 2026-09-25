import { Audio } from "expo-av";
import * as FileSystem from "expo-file-system";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { StorageLike } from "./walkthrough";
import { isSoundEnabled } from "./soundPreference";
import { buildPenScratchWav } from "./penScratch";

/**
 * Plays the soft "pen scratch" on log save when sound effects are enabled
 * (default off). The WAV is synthesized on first use and cached in the app's
 * cache directory — no binary ships in the repo. Every failure path is
 * silent: a missing/blocked sound must never interrupt logging.
 */

const FILE_NAME = "pen-scratch.wav";
let cachedUri: string | null = null;

const storage: StorageLike = {
  getItem: (k) => AsyncStorage.getItem(k),
  setItem: (k, v) => AsyncStorage.setItem(k, v),
};

async function scratchUri(): Promise<string> {
  if (cachedUri) return cachedUri;
  if (!FileSystem.cacheDirectory) throw new Error("no cache directory");
  const uri = `${FileSystem.cacheDirectory}${FILE_NAME}`;
  const info = await FileSystem.getInfoAsync(uri);
  if (!info.exists) {
    await FileSystem.writeAsStringAsync(uri, buildPenScratchWav(), {
      encoding: FileSystem.EncodingType.Base64,
    });
  }
  cachedUri = uri;
  return uri;
}

/** Play the pen scratch (no-op unless the user enabled sound effects). */
export async function playPenScratch(): Promise<void> {
  try {
    if (!(await isSoundEnabled(storage))) return;
    const uri = await scratchUri();
    const { sound } = await Audio.Sound.createAsync(
      { uri },
      { shouldPlay: true, volume: 0.55, positionMillis: 0 },
    );
    // Short clip — release the player right after it finishes.
    setTimeout(() => {
      sound.unloadAsync().catch(() => {});
    }, 900);
  } catch {
    // Sound is a nicety; never surface failures to the logging flow.
  }
}
