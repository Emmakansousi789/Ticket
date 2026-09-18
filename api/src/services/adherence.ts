/**
 * Structured daily adherence / compliance. Coaches see a "planned vs hit"
 * percentage on each client's overview card, so this module owns the pure
 * calculation and the status bands. The data is pulled from existing records
 * (active goals = planned items, achieved goals = hit items) rather than a new
 * table, so nothing has to be manually maintained.
 */

export type ComplianceStatus = "on_track" | "at_risk" | "behind" | "no_plan";

export type Compliance = {
  /** Planned items (e.g. active goals the athlete is working toward). */
  planned: number;
  /** Hit items (e.g. goals the athlete has achieved). */
  completed: number;
  /** completed / planned as a whole-number percent; null when no plan exists. */
  percent: number | null;
  status: ComplianceStatus;
};

/**
 * Whole-number completion percentage. 0 planned -> null (there is no plan to
 * be compliant with); otherwise clamp to 0..100 so bad inputs can't produce a
 * nonsensical gauge.
 */
export function completionPercent(planned: number, completed: number): number | null {
  if (planned <= 0) return null;
  if (completed < 0) completed = 0;
  const pct = Math.round((completed / planned) * 100);
  return Math.max(0, Math.min(100, pct));
}

/**
 * Map a completion percentage to a human-facing band. >=50% is on track,
 * >=25% is at risk, below that is behind. A null percent (no plan) is its own
 * state so an empty new client is not shown as "behind".
 */
export function complianceStatus(percent: number | null): ComplianceStatus {
  if (percent == null) return "no_plan";
  if (percent >= 50) return "on_track";
  if (percent >= 25) return "at_risk";
  return "behind";
}

/** Planned-vs-hit compliance in one call. */
export function computeCompliance(planned: number, completed: number): Compliance {
  const percent = completionPercent(planned, completed);
  return { planned, completed, percent, status: complianceStatus(percent) };
}
