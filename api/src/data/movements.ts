import type { Movement } from "../db/schema.js";

export type SeedMovement = {
  name: string;
  aliases?: string[];
  category?: string;
  unit?: Movement["unit"];
  family?: string;
  rank?: number;
};

export const MOVEMENT_SEED: SeedMovement[] = [
  {
    name: "Box Step-ups",
    aliases: ["step-ups", "step ups"],
    category: "plyo",
    unit: "reps",
    family: "step-up-to-box-jump",
    rank: 1,
  },
  {
    name: "Low Box Jumps",
    aliases: ["low box jump"],
    category: "plyo",
    unit: "reps",
    family: "step-up-to-box-jump",
    rank: 2,
  },
  {
    name: "Box Jumps",
    aliases: ["box jump", "box jumps"],
    category: "plyo",
    unit: "reps",
    family: "step-up-to-box-jump",
    rank: 3,
  },
  {
    name: "Air Squats",
    aliases: ["air squat", "bodyweight squat"],
    category: "squat",
    unit: "reps",
    family: "squat-depth",
    rank: 1,
  },
  {
    name: "Back Squats",
    aliases: ["back squat", "squat"],
    category: "squat",
    unit: "weight",
    family: "squat-depth",
    rank: 3,
  },
  {
    name: "Front Squats",
    aliases: ["front squat"],
    category: "squat",
    unit: "weight",
    family: "squat-depth",
    rank: 3,
  },
  {
    name: "Overhead Squats",
    aliases: ["overhead squat", "ohs"],
    category: "squat",
    unit: "weight",
    family: "squat-depth",
    rank: 4,
  },
  { name: "Clean", aliases: ["cleans", "power clean"], category: "olympic", unit: "weight" },
  {
    name: "Clean and Jerk",
    aliases: ["c&j", "clean & jerk", "clean and jerk"],
    category: "olympic",
    unit: "weight",
  },
  { name: "Snatch", aliases: ["power snatch"], category: "olympic", unit: "weight" },
  { name: "Deadlifts", aliases: ["deadlift"], category: "hinge", unit: "weight" },
  { name: "Sumo Deadlifts", aliases: ["sumo deadlift"], category: "hinge", unit: "weight" },
  { name: "Bench Press", aliases: ["bench"], category: "press", unit: "weight" },
  {
    name: "Strict Press",
    aliases: ["shoulder press", "overhead press", "ohp"],
    category: "press",
    unit: "weight",
  },
  { name: "Push Press", aliases: ["push press"], category: "press", unit: "weight" },
  { name: "Push Jerk", aliases: ["push jerk"], category: "press", unit: "weight" },
  { name: "Thrusters", aliases: ["thruster"], category: "barbell", unit: "weight" },
  {
    name: "Pull-ups",
    aliases: ["pull-up", "pull up", "pullups"],
    category: "gymnastics",
    unit: "reps",
  },
  {
    name: "Chest-to-Bar Pull-ups",
    aliases: ["chest to bar", "ctb"],
    category: "gymnastics",
    unit: "reps",
  },
  {
    name: "Muscle-ups",
    aliases: ["muscle-up", "muscle up", "muscleups"],
    category: "gymnastics",
    unit: "reps",
  },
  { name: "Toes-to-Bar", aliases: ["toes to bar", "ttb"], category: "gymnastics", unit: "reps" },
  {
    name: "Handstand Push-ups",
    aliases: ["handstand push-up", "hspu"],
    category: "gymnastics",
    unit: "reps",
  },
  { name: "Ring Dips", aliases: ["ring dip"], category: "gymnastics", unit: "reps" },
  { name: "Burpees", aliases: ["burpee"], category: "bodyweight", unit: "reps" },
  {
    name: "Rowing",
    aliases: ["row", "rower", "rowing machine", "cal row"],
    category: "cardio",
    unit: "distance",
  },
  {
    name: "Bike Erg",
    aliases: ["bike", "assault bike", "echo bike", "bikeerg"],
    category: "cardio",
    unit: "distance",
  },
  { name: "Running", aliases: ["run", "sprint"], category: "cardio", unit: "distance" },
  { name: "Ski Erg", aliases: ["ski", "skierg"], category: "cardio", unit: "distance" },
  {
    name: "Double Unders",
    aliases: ["double under", "du", "dubs"],
    category: "cardio",
    unit: "reps",
  },
  { name: "Wall Balls", aliases: ["wall ball", "wallball"], category: "barbell", unit: "reps" },
  {
    name: "Kettlebell Swings",
    aliases: ["kb swing", "kettlebell swing"],
    category: "kettlebell",
    unit: "weight",
  },
  {
    name: "Dumbbell Snatches",
    aliases: ["db snatch", "dumbbell snatch"],
    category: "dumbbell",
    unit: "weight",
  },
  { name: "Lunges", aliases: ["lunge", "walking lunges"], category: "legs", unit: "reps" },
  { name: "Sled Push", aliases: ["sled", "sled push"], category: "strongman", unit: "distance" },

  // ---- HYROX race stations ----
  // The eight race stations as first-class movements so station splits thread
  // like any other workout. Sled Pull, Sandbag Lunges were missing entirely.
  {
    name: "Sled Pull",
    aliases: ["sled pull", "weight sled pull"],
    category: "strongman",
    unit: "distance",
    family: "sled",
  },
  {
    name: "Farmers Carry",
    aliases: ["farmers carry", "farmer carry", "farmers walk", "suitcase carry"],
    category: "strongman",
    unit: "distance",
  },
  {
    name: "Sandbag Lunges",
    aliases: ["sandbag lunge", "weighted lunges"],
    category: "strongman",
    unit: "reps",
  },
  {
    name: "Wall Balls (HYROX)",
    aliases: ["hyrox wall balls", "wall balls 100"],
    category: "bodyweight",
    unit: "reps",
  },
  {
    name: "Burpee Broad Jumps",
    aliases: ["burpee broad jump", "bbj", "broad jumps"],
    category: "plyo",
    unit: "distance",
  },
  {
    name: "Ski Erg (HYROX)",
    aliases: ["hyrox ski", "ski erg 1000"],
    category: "cardio",
    unit: "distance",
  },
];
