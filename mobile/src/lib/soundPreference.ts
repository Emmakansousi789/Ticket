import type { StorageLike } from "./walkthrough";

/**
 * Sound effects preference — a soft "pen scratch" on log save. Default OFF
 * (opt-in), persisted locally with the same injected-storage pattern as the
 * digest mode so the logic is unit-testable under Node.
 */

const SOUND_KEY = "ticket.sound_effects";

export async function isSoundEnabled(storage: StorageLike): Promise<boolean> {
  return (await storage.getItem(SOUND_KEY)) === "1";
}

export async function setSoundEnabled(storage: StorageLike, on: boolean): Promise<void> {
  await storage.setItem(SOUND_KEY, on ? "1" : "0");
}
