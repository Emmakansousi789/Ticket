import { LOCAL_MOVEMENT_VOCABULARY } from "./modelConfig";

/**
 * The on-device parse prompt + output schema. Mirrors the server's Gemini
 * contract (api/src/services/gemini.ts) but simplified for a 1B quantized
 * model: fewer rules, terse instructions, and a JSON-schema-constrained output
 * so llama.rn's GBNF sampler guarantees valid JSON.
 */

export type UnitPreference = "metric" | "imperial";

export const PARSE_JSON_SCHEMA = {
  type: "object",
  required: ["success", "entry_type", "entry_date", "confidence"],
  properties: {
    success: {
      type: "boolean",
      description: "true if parsed into an entry, false if unparseable.",
    },
    error: {
      type: "string",
      enum: [
        "AMBIGUOUS_INPUT",
        "INVALID_MOVEMENT",
        "CONFLICTING_METRICS",
        "PARSE_FAILED",
        "OUT_OF_DOMAIN",
      ],
      description: "Only when success is false.",
    },
    reason: {
      type: "string",
      description: "Only when success is false: what went wrong and why.",
    },
    entry_type: { type: "string", enum: ["workout", "macros", "note"] },
    entry_date: {
      type: "string",
      description:
        "YYYY-MM-DD. Use the implied date; never default to today if a past date is mentioned.",
    },
    confidence: { type: "number", description: "0.0-1.0" },
    needs_confirmation: {
      type: "boolean",
      description: "true if the date, movement, or number is uncertain.",
    },
    title: { type: ["string", "null"] },
    notes: { type: ["string", "null"] },
    benchmark_name: { type: ["string", "null"] },
    context_tags: {
      type: "array",
      items: {
        type: "string",
        enum: ["deload", "test_week", "zone2_recovery", "physical_therapy"],
      },
    },
    parts: {
      type: "array",
      items: {
        type: "object",
        required: ["type", "sets"],
        properties: {
          name: { type: ["string", "null"] },
          type: {
            type: "string",
            enum: ["for_time", "amrap", "emom", "rounds", "strength", "skill", "other"],
          },
          rounds: { type: ["integer", "null"] },
          time_cap_seconds: { type: ["integer", "null"] },
          duration_seconds: { type: ["integer", "null"] },
          result: { type: ["string", "null"] },
          notes: { type: ["string", "null"] },
          sets: {
            type: "array",
            items: {
              type: "object",
              required: ["movement"],
              properties: {
                movement: { type: "string" },
                reps: { type: ["integer", "null"] },
                weight_kg: { type: ["number", "null"] },
                distance_m: { type: ["number", "null"] },
                duration_seconds: { type: ["integer", "null"] },
                rounds: { type: ["integer", "null"] },
                notes: { type: ["string", "null"] },
              },
            },
          },
        },
      },
    },
    macros: {
      type: ["object", "null"],
      properties: {
        meal_name: { type: ["string", "null"] },
        calories: { type: ["integer", "null"] },
        protein_g: { type: ["number", "null"] },
        carbs_g: { type: ["number", "null"] },
        fat_g: { type: ["number", "null"] },
      },
    },
    note: { type: ["string", "null"] },
  },
} as const;

function unitsRule(pref: UnitPreference): string {
  return pref === "imperial"
    ? "User prefers IMPERIAL: treat bare weights as pounds (lb) and bare distances as miles. Output canonical units: weight_kg = lb * 0.453592, distance_m = mi * 1609.344."
    : "User prefers METRIC: treat bare weights as kilograms and distances as meters. Output canonical units directly.";
}

/** Build the local parse system prompt. */
export function buildLocalParsePrompt(pref: UnitPreference): string {
  return [
    "You are a fitness logging parser. Convert the user's message into a single JSON object.",
    "Only fitness, training, nutrition, and recovery content. Anything else: success=false, error=OUT_OF_DOMAIN.",
    "RULES:",
    "1. Multi-part workouts become parts[]. Split 'Part 1 strength' and 'Part 2 metcon' into separate parts.",
    "2. Keep movement variations separate — 'step-ups' and 'box jumps' are different movements.",
    "3. Dates: resolve 'yesterday', 'last Tuesday', 'Aug 12' into entry_date as YYYY-MM-DD.",
    "4. Macros: put calories, protein_g, carbs_g, fat_g into macros.",
    "5. " + unitsRule(pref),
    "6. confidence 0-1. needs_confirmation=true when a date, movement, or number is uncertain.",
    "7. If unparseable or ambiguous, set success=false with error and a short reason.",
    "8. Canonical movement names to prefer: " + LOCAL_MOVEMENT_VOCABULARY.join(", ") + ".",
    "9. Set notation: '6x3' (or '6 x 3') means 6 SETS of 3 REPS — repeat the same set 6 times. '130lbs'/'130 lb' is pounds (weight_kg = lb * 0.453592); 'kgs' is kilograms. Bare numbers use the user's unit preference.",
    "10. PR talk ('new PR', 'PR'd', 'personal record', '1RM', 'new best') is context, never a rejection reason — parse the set normally and note 'PR' in the set's notes.",
    "Return ONLY the JSON object.",
  ].join("\n");
}
