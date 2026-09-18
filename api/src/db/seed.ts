import { migrate } from "./migrate.js";
import { pool } from "./client.js";
import { seedMovements } from "../services/movements.js";
import { seedBenchmarks } from "../services/benchmarks.js";
import { db } from "./client.js";
import { users } from "./schema.js";
import { eq } from "drizzle-orm";
import { id } from "../lib/id.js";
import { hashPassword } from "../lib/password.js";

async function main(): Promise<void> {
  await migrate();
  await seedMovements();
  console.log("[seed] movements seeded");
  await seedBenchmarks();
  console.log("[seed] benchmarks seeded");

  // Optional demo accounts for local development (password: "password123").
  // Demo accounts skip the signup-code flow, so they must always be marked
  // verified — including when they already exist from an older seed run whose
  // `users.email_verified` column was added later by migration 0004.
  const demoCoach = await db
    .select()
    .from(users)
    .where(eq(users.email, "coach@ticket.app"))
    .limit(1);
  if (demoCoach.length === 0) {
    await db.insert(users).values({
      id: id(),
      email: "coach@ticket.app",
      passwordHash: hashPassword("password123"),
      displayName: "Demo Coach",
      role: "coach",
      emailVerified: true,
    });
    console.log("[seed] demo coach created (coach@ticket.app / password123)");
  } else if (!demoCoach[0]!.emailVerified) {
    await db.update(users).set({ emailVerified: true }).where(eq(users.email, "coach@ticket.app"));
    console.log("[seed] demo coach marked verified");
  }
  const demoAthlete = await db
    .select()
    .from(users)
    .where(eq(users.email, "athlete@ticket.app"))
    .limit(1);
  if (demoAthlete.length === 0) {
    await db.insert(users).values({
      id: id(),
      email: "athlete@ticket.app",
      passwordHash: hashPassword("password123"),
      displayName: "Demo Athlete",
      role: "personal",
      emailVerified: true,
    });
    console.log("[seed] demo athlete created (athlete@ticket.app / password123)");
  } else if (!demoAthlete[0]!.emailVerified) {
    await db
      .update(users)
      .set({ emailVerified: true })
      .where(eq(users.email, "athlete@ticket.app"));
    console.log("[seed] demo athlete marked verified");
  }
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
