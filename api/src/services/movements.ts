import { db, type QueryExecutor } from "../db/client.js";
import { movements, type Movement } from "../db/schema.js";
import { id } from "../lib/id.js";
import { MOVEMENT_SEED } from "../data/movements.js";

const normalize = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

let cache: { byName: Map<string, Movement>; list: Movement[] } | null = null;
let cacheTtl = 0;

async function load(): Promise<{ byName: Map<string, Movement>; list: Movement[] }> {
  if (cache && Date.now() < cacheTtl) return cache;
  const list = await db.select().from(movements);
  const byName = new Map<string, Movement>();
  for (const m of list) {
    byName.set(normalize(m.canonicalName), m);
    for (const alias of m.aliases as string[]) byName.set(normalize(alias), m);
  }
  cache = { byName, list };
  cacheTtl = Date.now() + 60_000;
  return cache;
}

export function invalidateMovementCache(): void {
  cache = null;
}

/** Resolve a user/AI-provided movement name to a canonical movement. */
export async function resolveMovement(name: string): Promise<Movement | null> {
  const { byName } = await load();
  return byName.get(normalize(name)) ?? null;
}

/** The canonical-name vocabulary sent to Gemini for parsing. */
export async function movementVocabulary(): Promise<string[]> {
  const { list } = await load();
  return list.map((m) => m.canonicalName);
}

/** A synchronous resolver for the parser, backed by the (cached) movement map. */
export async function buildMovementResolver(): Promise<(name: string) => { id: string } | null> {
  const { byName } = await load();
  return (name: string) => {
    const m = byName.get(normalize(name));
    return m ? { id: m.id } : null;
  };
}

export async function getMovement(idStr: string): Promise<Movement | null> {
  const { list } = await load();
  return list.find((m) => m.id === idStr) ?? null;
}

/**
 * Ensure a movement exists (used by manual entry for novel movements). New
 * movements have no progression family; a coach/human can assign one later.
 */
export async function ensureMovement(
  name: string,
  unit: Movement["unit"] = "weight",
  executor: QueryExecutor = db,
): Promise<Movement> {
  const existing = await resolveMovement(name);
  if (existing) return existing;
  const [row] = await executor
    .insert(movements)
    .values({
      id: id(),
      canonicalName: name.trim(),
      aliases: [],
      unit,
      progressionFamily: null,
      progressionRank: 1,
    })
    .returning();
  invalidateMovementCache();
  return row!;
}

/** Idempotently insert the seed movement vocabulary. */
export async function seedMovements(): Promise<void> {
  const { list } = await load();
  const existingNames = new Set(list.map((m) => normalize(m.canonicalName)));
  const toInsert = MOVEMENT_SEED.filter((s) => !existingNames.has(normalize(s.name)));
  if (toInsert.length === 0) return;

  await db.insert(movements).values(
    toInsert.map((s) => ({
      id: id(),
      canonicalName: s.name,
      aliases: s.aliases ?? [],
      category: s.category ?? null,
      unit: s.unit ?? "weight",
      progressionFamily: s.family ?? null,
      progressionRank: s.rank ?? 1,
    })),
  );
  invalidateMovementCache();
}
