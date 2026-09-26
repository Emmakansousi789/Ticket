/**
 * Splash font gate.
 *
 * The Caveat handwriting face is decoration, never a gate. In a Release build
 * the font is not registered with the OS (no `UIAppFonts` entry), so
 * `useFonts` can stay pending forever — and since the splash is rendered above
 * every provider, that hang blocks the whole app from starting. So the splash
 * is held for at most FONT_LOAD_TIMEOUT_MS, and on failure the face is swapped
 * for the platform's system font.
 */

/** How long the splash may wait for the handwriting face before giving up. */
export const FONT_LOAD_TIMEOUT_MS = 4000;

export type FontLoadState = {
  /** `useFonts` reports the face is ready. */
  loaded: boolean;
  /** `useFonts` reports the face could not be loaded. */
  failed: boolean;
  /** The timeout elapsed without the face becoming ready. */
  timedOut: boolean;
};

/** True only while the splash should still be holding the app back. */
export function shouldHoldSplash({ loaded, failed, timedOut }: FontLoadState): boolean {
  return !loaded && !failed && !timedOut;
}

const CAVEAT_FAMILY = "Caveat_400Regular";

let caveatFamily = CAVEAT_FAMILY;

/** Family to render the handwriting text with, read at render time. */
export function caveatFontFamily(): string {
  return caveatFamily;
}

/** Called once the face is known to be unavailable: render a system face instead. */
export function fallBackToSystemFont(systemFamily: string): void {
  caveatFamily = systemFamily;
}
