/**
 * Deterministic, on-device structured parsing of raw freeform log text.
 *
 * This is the client-side counterpart to api/src/services/structuredParse.ts.
 * It splits a raw entry into the four data arrays the logging system works
 * with — foods, sets, supplements, and body metrics — using pure regex/heuristic
 * matching, so a journal entry is structured instantly and offline *before* the
 * on-device model or the backend ever runs. No dependencies, no network.
 *
 * Everything here is pure and length-capped; the output is safe to render as
 * plain text and never interpreted as HTML or code.
 */

export type FoodItem = {
  name: string;
  calories: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
};

export type SetItem = {
  movement: string;
  weight: number | null;
  weightUnit: "kg" | "lb" | null;
  reps: number | null;
};

export type SupplementItem = {
  name: string;
  dose: string | null;
};

export type BodyMetricItem = {
  metric: string;
  value: number;
  unit: string;
};

export type StructuredCategories = {
  foods: FoodItem[];
  sets: SetItem[];
  supplements: SupplementItem[];
  bodyMetrics: BodyMetricItem[];
};

// ---------------------------------------------------------------------------
// Mood / energy detection (mirror of api/src/services/structuredParse.ts)
// ---------------------------------------------------------------------------

const MOOD_SCALE: Array<{ re: RegExp; score: number; label: string }> = [
  {
    re: /\b(amazing|incredible|unstoppable|fired up|on fire|best (?:day|sleep) ever)\b/i,
    score: 9,
    label: "Fired up",
  },
  {
    re: /\b(great|awesome|fantastic|energized|strong|crushed it|pumped)\b/i,
    score: 8,
    label: "Great",
  },
  { re: /\b(good|solid|decent|happy|steady)\b/i, score: 7, label: "Good" },
  { re: /\b(okay|ok|fine|alright|average|meh)\b/i, score: 5, label: "Okay" },
  { re: /\b(tired|flat|sluggish|low|sore|drained|worn)\b/i, score: 3, label: "Flat" },
  {
    re: /\b(exhausted|terrible|awful|burned out|burnt out|wrecked|destroyed)\b/i,
    score: 2,
    label: "Exhausted",
  },
];

export type MoodDetection = { score: number; label: string };

/**
 * Detect a mood/energy statement in raw log text. Mirrors the server so
 * offline categorization agrees with what the backend will persist. Returns
 * null when the text expresses no recognizable mood.
 */
export function detectMood(raw: string | null | undefined): MoodDetection | null {
  const text = (raw ?? "").toLowerCase();
  if (!text) return null;
  if (!/\b(feel|feeling|felt|mood|energy)\b|\bi'm\b|\bi am\b|\bi was\b/.test(text)) return null;
  for (const { re, score, label } of MOOD_SCALE) {
    if (re.test(text)) return { score, label };
  }
  return null;
}

/** Strip control characters and cap length — mirror of the server sanitizer. */
function sanitizeText(input: string, maxLength = 5000): string {
  return input
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLength);
}

const SUPPLEMENTS = [
  "protein powder",
  "protein shake",
  "pre-workout",
  "preworkout",
  "beta-alanine",
  "beta alanine",
  "creatine",
  "whey",
  "fish oil",
  "multivitamin",
  "bcaa",
  "bcaas",
  "electrolytes",
  "magnesium",
  "zma",
  "collagen",
  "caffeine",
];

const BODY_METRICS: Array<{ label: string; re: RegExp; unit: string }> = [
  { label: "weight", re: /(\d+(?:\.\d+)?)\s*(kg|kgs|kilograms?|lb|lbs|pounds?)\b/gi, unit: "kg" },
  { label: "height", re: /(\d+(?:\.\d+)?)\s*(cm|centimeters?|in|inches?|ft)/gi, unit: "cm" },
  { label: "waist", re: /waist\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*(cm|in|inches?)/gi, unit: "cm" },
];

/** "225x5", "225 x 5", "100kg x 5", "315 lb x 5" */
const SET_RE =
  /(\d+(?:\.\d+)?)\s*(kg|kgs|lb|lbs)?\s*(?:x|×|@)\s*(\d{1,3})(?:\s*(kg|kgs|lb|lbs))?/gi;

const CAL_RE = /(\d+(?:\.\d+)?)\s*(?:kcal|cal|calories)\b/gi;
const PROTEIN_RE = /(\d+(?:\.\d+)?)\s*g\s*(?:of\s*)?protein\b/gi;
const CARBS_RE = /(\d+(?:\.\d+)?)\s*g\s*(?:of\s*)?carbs?\b/gi;
const FAT_RE = /(\d+(?:\.\d+)?)\s*g\s*(?:of\s*)?fats?\b/gi;

const DOSE_RE = /(\d+(?:\.\d+)?\s*(?:g|mg|scoop|scoops|serving|servings|pills?|caps?))\b/gi;

const LEADING_VERB = /^(did|logged|hit|performed|completed|today|yesterday|then|and)\s+/i;

function firstNumber(re: RegExp, s: string): number | null {
  re.lastIndex = 0;
  const m = re.exec(s);
  return m ? Number.parseFloat(m[1]!) : null;
}

function cleanMovement(segment: string): string | null {
  const name = segment
    .replace(/^[,;+.\s]+/, "")
    .replace(/[,.:;]+$/g, "")
    .replace(LEADING_VERB, "")
    .trim();
  return name ? sanitizeText(name, 80) : null;
}

/** Extract every `load x reps` occurrence on a line, with per-set movement. */
function parseSets(line: string): SetItem[] {
  const results: SetItem[] = [];
  SET_RE.lastIndex = 0;
  let lastEnd = 0;
  let m: RegExpExecArray | null;
  while ((m = SET_RE.exec(line)) !== null) {
    const weight = Number.parseFloat(m[1]!);
    const reps = Number.parseInt(m[3]!, 10);
    if (!Number.isFinite(weight) || !Number.isFinite(reps) || weight <= 0 || reps <= 0) {
      lastEnd = m.index + m[0].length;
      continue;
    }
    const unitRaw = (m[2] ?? m[4] ?? "").toLowerCase();
    const weightUnit: SetItem["weightUnit"] = unitRaw.startsWith("lb")
      ? "lb"
      : unitRaw.startsWith("kg")
        ? "kg"
        : null;
    const segment = line.slice(lastEnd, m.index);
    const movement = cleanMovement(segment) ?? "Exercise";
    results.push({ movement, weight, weightUnit, reps });
    lastEnd = m.index + m[0].length;
  }
  return results;
}

/** Body fat supports both "12.5% body fat" and "body fat 12.5%". */
function parseBodyFat(line: string): BodyMetricItem | null {
  const m = line.match(
    /(\d+(?:\.\d+)?)\s*%\s*(?:body\s*fat|bf)|\b(?:body\s*fat|bf)\s*(?:of|is|:)?\s*(\d+(?:\.\d+)?)\s*%/i,
  );
  if (!m) return null;
  const value = Number.parseFloat(m[1] ?? m[2] ?? "");
  if (!Number.isFinite(value) || value <= 0) return null;
  return { metric: "body_fat", value, unit: "%" };
}

function parseBodyMetric(line: string): BodyMetricItem | null {
  for (const { label, re, unit } of BODY_METRICS) {
    re.lastIndex = 0;
    const m = re.exec(line);
    if (!m) continue;
    const value = Number.parseFloat(m[1]!);
    if (!Number.isFinite(value) || value <= 0) continue;
    const matchedUnit = m[2]?.toLowerCase() ?? "";
    const finalUnit =
      matchedUnit.startsWith("lb") || matchedUnit.startsWith("pound")
        ? "lb"
        : matchedUnit.startsWith("in") || matchedUnit.startsWith("ft")
          ? "in"
          : unit;
    return { metric: label, value, unit: finalUnit };
  }
  return null;
}

/**
 * Split raw log text into the four structured arrays. Returns empty arrays
 * (never nulls) so callers can always spread the result into a payload.
 */
export function categorizeLogInput(raw: string | null | undefined): StructuredCategories {
  const text = (raw ?? "").trim();
  const foods: FoodItem[] = [];
  const sets: SetItem[] = [];
  const supplements: SupplementItem[] = [];
  const bodyMetrics: BodyMetricItem[] = [];

  if (!text) {
    return { foods, sets, supplements, bodyMetrics };
  }

  const lines = text
    .split(/[\n;]+/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    const bf = parseBodyFat(line);
    if (bf) bodyMetrics.push(bf);
    const metric = parseBodyMetric(line);
    if (metric) bodyMetrics.push(metric);

    // Supplements — collect every recognized supplement, paired with the dose
    // token nearest to it.
    const doses: Array<{ value: string; index: number }> = [];
    DOSE_RE.lastIndex = 0;
    let d: RegExpExecArray | null;
    while ((d = DOSE_RE.exec(line)) !== null) {
      doses.push({ value: d[0], index: d.index });
    }
    const lower = line.toLowerCase();
    for (const name of SUPPLEMENTS) {
      const at = lower.indexOf(name);
      if (at < 0) continue;
      let nearest: { value: string; index: number } | null = null;
      for (const dose of doses) {
        if (!nearest || Math.abs(dose.index - at) < Math.abs(nearest.index - at)) {
          nearest = dose;
        }
      }
      supplements.push({
        name,
        dose: nearest ? sanitizeText(nearest.value, 40) : null,
      });
    }

    sets.push(...parseSets(line));
  }

  // Foods: a line mentioning calories/macros that is not already a set.
  for (const line of lines) {
    const hasCal = CAL_RE.test(line);
    const hasMacro = PROTEIN_RE.test(line) || CARBS_RE.test(line) || FAT_RE.test(line);
    if (!hasCal && !hasMacro) continue;
    SET_RE.lastIndex = 0;
    if (SET_RE.test(line)) continue;
    const name = sanitizeText(
      line
        .replace(/(\d+(?:\.\d+)?)\s*(?:kcal|cal|calories)\b/gi, "")
        .replace(/(\d+(?:\.\d+)?)\s*g\s*(?:of\s*)?(?:protein|carbs?|fats?)\b/gi, "")
        .replace(/[,:;]+$/g, "")
        .trim(),
      120,
    );
    foods.push({
      name: name || "Food",
      calories: firstNumber(CAL_RE, line),
      proteinG: firstNumber(PROTEIN_RE, line),
      carbsG: firstNumber(CARBS_RE, line),
      fatG: firstNumber(FAT_RE, line),
    });
  }

  return { foods, sets, supplements, bodyMetrics };
}
