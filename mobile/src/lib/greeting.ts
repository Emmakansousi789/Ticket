/**
 * Time-of-day greeting for the home (Log) screen.
 *
 * Pure function so the copy can be unit-tested under Node without touching
 * React Native APIs. Copy is deliberately short and training-flavored.
 */

export type Greeting = {
  /** Big line, e.g. "Morning grind". */
  title: string;
  /** Supporting line under the title. */
  sub: string;
};

/** Map an hour (0–23, local) to the greeting shown on the home screen. */
export function timeOfDayGreeting(hour: number): Greeting {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 5 && h < 12) {
    return { title: "Morning grind", sub: "Warm up, then get after it." };
  }
  if (h >= 12 && h < 17) {
    return { title: "Midday session", sub: "Keep the streak alive today." };
  }
  if (h >= 17 && h < 22) {
    return { title: "Evening session", sub: "Log what you did while it's fresh." };
  }
  return { title: "Night lift", sub: "Late work still counts." };
}

/** Convenience wrapper for the current device time. */
export function currentGreeting(now: Date = new Date()): Greeting {
  return timeOfDayGreeting(now.getHours());
}
