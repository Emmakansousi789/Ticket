import { api } from "../api/client";

/**
 * On-device health readers. Apple HealthKit (iOS) and Google Health Connect
 * (Android) are read locally and POSTed to the API's /ingest endpoints — no
 * OAuth token is stored server-side for these providers.
 *
 * Both native modules are loaded lazily and guarded, so the app still typechecks
 * and runs (with a clear error) when they are not linked in a bare build.
 */

export type DeviceSample = {
  type:
    "sleep" | "workout" | "heart_rate" | "hrv" | "resting_heart_rate" | "active_energy" | "steps";
  entryDate: string;
  externalId: string;
  data: Record<string, unknown>;
};

const DAY_MS = 86_400_000;
const LOOKBACK_DAYS = 7;

const INGEST_PATH: Record<"apple_health" | "google_health_connect", string> = {
  apple_health: "/wearables/apple-health/ingest",
  google_health_connect: "/wearables/google-health-connect/ingest",
};

function dayKey(isoOrMs: string | number): string {
  const d = typeof isoOrMs === "number" ? new Date(isoOrMs) : new Date(isoOrMs);
  if (Number.isNaN(d.getTime())) return new Date().toISOString().slice(0, 10);
  return d.toISOString().slice(0, 10);
}

async function postSamples(
  provider: "apple_health" | "google_health_connect",
  samples: DeviceSample[],
): Promise<number> {
  if (samples.length === 0) return 0;
  const res = await api<{ written: number }>(INGEST_PATH[provider], {
    method: "POST",
    body: { samples },
  });
  return res.written ?? 0;
}

// ---------------------------------------------------------------------------
// Apple Health (react-native-health)
// ---------------------------------------------------------------------------

type HkMethod<T> = (
  options: Record<string, unknown>,
  callback: (err: string, results: T) => void,
) => void;

async function loadAppleHealthKit(): Promise<any | null> {
  try {
    const mod: any = await import("react-native-health");
    return mod.default ?? mod;
  } catch {
    return null;
  }
}

function hkCall<T>(kit: any, method: string, options: Record<string, unknown>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    try {
      kit[method](options, (err: string, results: T) => {
        if (err) reject(new Error(String(err)));
        else resolve(results);
      });
    } catch (e) {
      reject(e);
    }
  });
}

async function syncAppleHealth(): Promise<DeviceSample[]> {
  const kit = await loadAppleHealthKit();
  if (!kit) throw new Error("HealthKit is not available in this build");

  await new Promise<void>((resolve, reject) => {
    kit.initHealthKit(
      {
        permissions: {
          read: [
            "SleepAnalysis",
            "HeartRate",
            "RestingHeartRate",
            "StepCount",
            "ActiveEnergyBurned",
            "Workout",
          ],
        },
      },
      (err: string) => (err ? reject(new Error(String(err))) : resolve()),
    );
  });

  const start = new Date(Date.now() - LOOKBACK_DAYS * DAY_MS).toISOString();
  const end = new Date().toISOString();
  const samples: DeviceSample[] = [];

  const sleep = await hkCall<any[]>(kit, "getSleepSamples", {
    startDate: start,
    endDate: end,
  });
  for (const s of sleep ?? []) {
    if (s.value === "AWAKE" || s.value === "INBED") continue;
    const startMs = new Date(s.startDate).getTime();
    const endMs = new Date(s.endDate).getTime();
    samples.push({
      type: "sleep",
      entryDate: dayKey(s.startDate),
      externalId: `hk-sleep-${s.startDate}-${s.endDate}`,
      data: {
        stage: s.value,
        durationSeconds: Math.max(0, Math.round((endMs - startMs) / 1000)),
      },
    });
  }

  const hr = await hkCall<any[]>(kit, "getHeartRateSamples", { startDate: start, endDate: end });
  for (const h of hr ?? []) {
    samples.push({
      type: "heart_rate",
      entryDate: dayKey(h.startDate),
      externalId: `hk-hr-${h.startDate}`,
      data: { bpm: h.value },
    });
  }

  const resting = await hkCall<any[]>(kit, "getRestingHeartRateSamples", {});
  for (const r of resting ?? []) {
    samples.push({
      type: "resting_heart_rate",
      entryDate: dayKey(r.date ?? r.startDate),
      externalId: `hk-rhr-${r.date ?? r.startDate}`,
      data: { bpm: r.value },
    });
  }

  const steps = await hkCall<any[]>(kit, "getDailyStepCountSamples", {
    startDate: start,
    endDate: end,
  });
  for (const s of steps ?? []) {
    samples.push({
      type: "steps",
      entryDate: dayKey(s.startDate ?? s.date),
      externalId: `hk-steps-${s.startDate ?? s.date}`,
      data: { count: s.value },
    });
  }

  const energy = await hkCall<any[]>(kit, "getActiveEnergyBurned", {
    startDate: start,
    endDate: end,
  });
  for (const e of energy ?? []) {
    samples.push({
      type: "active_energy",
      entryDate: dayKey(e.startDate ?? e.date),
      externalId: `hk-energy-${e.startDate ?? e.date}`,
      data: { kcal: e.value },
    });
  }

  const workouts = await hkCall<any[]>(kit, "getSamples", {
    type: "Workout",
    startDate: start,
    endDate: end,
  });
  for (const w of workouts ?? []) {
    samples.push({
      type: "workout",
      entryDate: dayKey(w.startDate ?? w.start),
      externalId: `hk-workout-${w.id ?? w.startDate}`,
      data: { activityType: w.activityType, durationSeconds: w.duration },
    });
  }

  return samples;
}

// ---------------------------------------------------------------------------
// Google Health Connect (react-native-health-connect)
// ---------------------------------------------------------------------------

async function syncHealthConnect(): Promise<DeviceSample[]> {
  let hc: any;
  try {
    hc = await import("react-native-health-connect");
  } catch {
    throw new Error("Health Connect is not available in this build");
  }

  await hc.initialize();
  await hc.requestPermission([
    { recordType: "SleepSession", accessType: "read" },
    { recordType: "Steps", accessType: "read" },
    { recordType: "ActiveCaloriesBurned", accessType: "read" },
    { recordType: "RestingHeartRate", accessType: "read" },
    { recordType: "HeartRate", accessType: "read" },
  ]);

  const now = new Date().toISOString();
  const start = new Date(Date.now() - LOOKBACK_DAYS * DAY_MS).toISOString();
  const range = { operator: "between", startTime: start, endTime: now };

  const samples: DeviceSample[] = [];
  const read = async (type: string) => {
    try {
      const res = await hc.readRecords(type, { timeRangeFilter: range });
      return res?.records ?? [];
    } catch {
      return [];
    }
  };

  const sleep = await read("SleepSession");
  for (const s of sleep) {
    const startMs = new Date(s.startTime).getTime();
    const endMs = new Date(s.endTime).getTime();
    samples.push({
      type: "sleep",
      entryDate: dayKey(s.startTime),
      externalId: `ghc-sleep-${s.metadata?.id ?? s.startTime}`,
      data: { durationSeconds: Math.max(0, Math.round((endMs - startMs) / 1000)) },
    });
  }

  const steps = await read("Steps");
  for (const s of steps) {
    samples.push({
      type: "steps",
      entryDate: dayKey(s.startTime),
      externalId: `ghc-steps-${s.metadata?.id ?? s.startTime}`,
      data: { count: s.count },
    });
  }

  const energy = await read("ActiveCaloriesBurned");
  for (const e of energy) {
    samples.push({
      type: "active_energy",
      entryDate: dayKey(e.startTime),
      externalId: `ghc-energy-${e.metadata?.id ?? e.startTime}`,
      data: { kcal: e.energy },
    });
  }

  const rhr = await read("RestingHeartRate");
  for (const r of rhr) {
    samples.push({
      type: "resting_heart_rate",
      entryDate: dayKey(r.time),
      externalId: `ghc-rhr-${r.metadata?.id ?? r.time}`,
      data: { bpm: r.beatsPerMinute },
    });
  }

  return samples;
}

/**
 * Read samples from a device-side provider and push them to the API.
 * Returns the number of samples the server accepted (deduped server-side).
 */
export async function syncDevice(
  provider: "apple_health" | "google_health_connect",
): Promise<number> {
  const samples = provider === "apple_health" ? await syncAppleHealth() : await syncHealthConnect();
  return postSamples(provider, samples);
}
