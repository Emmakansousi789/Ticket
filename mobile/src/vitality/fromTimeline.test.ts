import assert from "node:assert/strict";
import { test } from "node:test";
import { buildVitalitySummaries } from "./fromTimeline";
import type { TimelineEntry } from "../api/types";

function stressEntry(score: number, daysAgo: number): TimelineEntry {
  const date = new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
  return {
    id: `stress-${daysAgo}`,
    entryType: "stress",
    entryDate: date,
    source: "garmin",
    payload: { stressAverage: score },
  } as unknown as TimelineEntry;
}

test("garmin stress entries produce a stress vitality summary", () => {
  // Timeline entries arrive newest-first from the API (same as sleep/recovery).
  const entries = [stressEntry(30, 0), stressEntry(55, 1), stressEntry(80, 2)];
  const summaries = buildVitalitySummaries(entries);

  const stress = summaries.find((s) => s.category === "stress");
  assert.ok(stress, "stress summary missing");
  if (stress.category !== "stress") return assert.fail("wrong category");
  assert.ok(stress.avgScore > 0);
  assert.equal(stress.latest?.score, 30);
  assert.equal(stress.latest?.label, "Moderate day");
  assert.equal(stress.trend.length, 3);
  assert.ok(stress.summary && stress.summary.length > 0);
});

test("stress card omitted entirely when no stress data exists", () => {
  const summaries = buildVitalitySummaries([]);
  assert.equal(
    summaries.find((s) => s.category === "stress"),
    undefined,
  );
});

test("junk stress payloads (missing score, out of range) are skipped", () => {
  const bad = [
    { ...stressEntry(50, 0), payload: {} },
    { ...stressEntry(50, 1), payload: { stressAverage: 999 } },
  ] as unknown as TimelineEntry[];
  assert.equal(
    buildVitalitySummaries(bad).find((s) => s.category === "stress"),
    undefined,
  );
});

test("stress summary reads sensibly for a climbing week", () => {
  // Scores rise 30 → 45 → 70 across three days. API order: newest first.
  const summaries = buildVitalitySummaries([
    stressEntry(70, 0),
    stressEntry(45, 1),
    stressEntry(30, 2),
  ]);
  const stress = summaries.find((s) => s.category === "stress");
  assert.ok(stress?.summary?.toLowerCase().includes("climbing"));
});

function recoveryEntry(payload: Record<string, unknown>, daysAgo: number): TimelineEntry {
  const date = new Date(Date.now() - daysAgo * 86_400_000).toISOString().slice(0, 10);
  return {
    id: `recovery-${daysAgo}`,
    entryType: "recovery",
    entryDate: date,
    source: "whoop",
    payload,
  } as unknown as TimelineEntry;
}

test("Whoop score-only recovery entries still produce a recovery summary + trend", () => {
  // Whoop often sends recoveryScore without any HRV value — these must not
  // be dropped, or the Recovery card never charts.
  const summaries = buildVitalitySummaries([
    recoveryEntry({ recoveryScore: 78 }, 0),
    recoveryEntry({ recoveryScore: 64 }, 1),
    recoveryEntry({ recoveryScore: 71 }, 2),
  ]);

  const hrv = summaries.find((s) => s.category === "hrv");
  assert.ok(hrv, "recovery summary missing for score-only entries");
  if (hrv.category !== "hrv") return assert.fail("wrong category");
  assert.equal(hrv.latestHrv, null);
  assert.equal(hrv.latestReadiness, 78);
  assert.equal(hrv.trend.length, 3);
  // Trend falls back to the readiness score when no HRV values exist.
  assert.deepEqual(
    hrv.trend.map((p) => p.value),
    [71, 64, 78], // chronological after reverse
  );
  assert.ok(hrv.summary && hrv.summary.toLowerCase().includes("readiness"));
});

test("HRV + readiness entries keep charting real HRV values", () => {
  const summaries = buildVitalitySummaries([
    recoveryEntry({ hrvMs: 62, recoveryScore: 90 }, 0),
    recoveryEntry({ hrvMs: 55, recoveryScore: 80 }, 1),
  ]);
  const hrv = summaries.find((s) => s.category === "hrv");
  assert.ok(hrv);
  if (hrv.category !== "hrv") return assert.fail("wrong category");
  assert.equal(hrv.latestHrv, 62);
  assert.deepEqual(
    hrv.trend.map((p) => p.value),
    [55, 62], // hrvMs, chronological
  );
});
