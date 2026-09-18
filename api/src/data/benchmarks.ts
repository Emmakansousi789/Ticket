export type BenchmarkCategory = "girl_wod" | "hero_wod" | "lift" | "hyrox" | "race" | "custom";
export type BenchmarkScoring = "time" | "weight" | "reps" | "rounds";

export type BenchmarkSeed = {
  name: string;
  aliases?: string[];
  category: BenchmarkCategory;
  scoring: BenchmarkScoring;
};

export const BENCHMARK_SEED: BenchmarkSeed[] = [
  { name: "Fran", category: "girl_wod", scoring: "time" },
  { name: "Grace", category: "girl_wod", scoring: "time" },
  { name: "Helen", category: "girl_wod", scoring: "time" },
  { name: "Annie", category: "girl_wod", scoring: "time" },
  { name: "Karen", category: "girl_wod", scoring: "time" },
  { name: "Isabel", aliases: ["Isabelle"], category: "girl_wod", scoring: "time" },
  { name: "Diane", category: "girl_wod", scoring: "time" },
  { name: "Elizabeth", category: "girl_wod", scoring: "time" },
  { name: "Nancy", category: "girl_wod", scoring: "time" },
  { name: "Kelly", category: "girl_wod", scoring: "time" },
  { name: "Cindy", category: "girl_wod", scoring: "rounds" },
  { name: "Murph", category: "hero_wod", scoring: "time" },
  { name: "DT", category: "hero_wod", scoring: "time" },
  { name: "Back Squat", aliases: ["Back Squats", "Squat"], category: "lift", scoring: "weight" },
  { name: "Front Squat", aliases: ["Front Squats"], category: "lift", scoring: "weight" },
  { name: "Deadlift", aliases: ["Deadlifts"], category: "lift", scoring: "weight" },
  { name: "Bench Press", aliases: ["Bench"], category: "lift", scoring: "weight" },
  {
    name: "Strict Press",
    aliases: ["Overhead Press", "OHP", "Shoulder Press"],
    category: "lift",
    scoring: "weight",
  },
  { name: "Clean", aliases: ["Cleans", "Power Clean"], category: "lift", scoring: "weight" },
  { name: "Clean and Jerk", aliases: ["C&J", "Clean & Jerk"], category: "lift", scoring: "weight" },
  { name: "Snatch", aliases: ["Power Snatch"], category: "lift", scoring: "weight" },
  { name: "HYROX", category: "hyrox", scoring: "time" },
  { name: "5K Run", aliases: ["5K", "5 km"], category: "race", scoring: "time" },
  { name: "10K Run", aliases: ["10K", "10 km"], category: "race", scoring: "time" },
  { name: "Half Marathon", aliases: ["Half"], category: "race", scoring: "time" },
  { name: "Marathon", category: "race", scoring: "time" },
  { name: "1 Mile", aliases: ["Mile"], category: "race", scoring: "time" },
  { name: "400m", aliases: ["400 m", "400 meters"], category: "race", scoring: "time" },
];
