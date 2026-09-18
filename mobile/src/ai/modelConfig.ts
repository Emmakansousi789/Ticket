/**
 * On-device inference configuration.
 *
 * Ticket runs a small quantized Llama model locally via llama.rn so raw text
 * logging works with zero cloud cost and zero setup. The model is downloaded
 * once (first run after onboarding) and cached in the app's document directory.
 */
export const LOCAL_MODEL = {
  /**
   * Canonical source for Llama-3.2-1B-Instruct Q4_K_M (GGUF). ~810 MB.
   * Swap this for a mirror or a smaller quant if download size is a concern —
   * it must remain a GGUF file llama.cpp can load.
   */
  url: "https://huggingface.co/bartowski/Llama-3.2-1B-Instruct-GGUF/resolve/main/Llama-3.2-1B-Instruct-Q4_K_M.gguf",

  /** File name inside the document-directory cache. */
  filename: "Llama-3.2-1B-Instruct-Q4_K_M.gguf",

  /** Subdirectory under the app document directory. */
  dir: "models",

  /** Sanity floor: a truncated/partial download is below this many bytes. */
  minBytes: 100 * 1024 * 1024,

  // ---- llama.cpp context parameters (see llama.rn) ----
  nCtx: 2048,
  /** Offload every layer to Metal (iOS) / OpenCL (Android) for instant output. */
  nGpuLayers: 99,
  useMlock: true,
  nBatch: 512,
  nUbatch: 64,
  nThreads: 2,

  // ---- completion parameters ----
  /** Hard ceiling on generated tokens per parse — mirrors the server's guard. */
  maxTokens: 384,
  temperature: 0,
  topK: 40,
  topP: 0.9,
  /** EOS/end-of-turn markers used by the Llama-3 chat template. */
  stopWords: ["<|eot_id|>", "<|end_of_text|>", "</s>"],
} as const;

/** Common CrossFit / HYROX movements used as the local model's vocabulary. */
export const LOCAL_MOVEMENT_VOCABULARY: string[] = [
  "Back Squat",
  "Front Squat",
  "Overhead Squat",
  "Deadlift",
  "Sumo Deadlift",
  "Bench Press",
  "Strict Press",
  "Push Press",
  "Push Jerk",
  "Split Jerk",
  "Clean",
  "Power Clean",
  "Squat Clean",
  "Clean and Jerk",
  "Snatch",
  "Power Snatch",
  "Squat Snatch",
  "Thruster",
  "Wall Ball",
  "Box Jump",
  "Step-up",
  "Burpee",
  "Pull-up",
  "Chest-to-bar Pull-up",
  "Muscle-up",
  "Ring Row",
  "Push-up",
  "Handstand Push-up",
  "Dip",
  "Toes-to-bar",
  "Knees-to-elbow",
  "Sit-up",
  "GHD Sit-up",
  "Lunge",
  "Row",
  "Assault Bike",
  "Ski Erg",
  "Run",
  "Sled Push",
  "Sled Pull",
  "Farmer Carry",
  "Wall Walk",
  "Double-under",
  "Kettlebell Swing",
  "Turkish Get-up",
];
