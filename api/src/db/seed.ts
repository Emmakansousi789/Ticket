import { migrate } from "./migrate.js";
import { pool } from "./client.js";
import { seedMovements } from "../services/movements.js";
import { seedBenchmarks } from "../services/benchmarks.js";
import { db } from "./client.js";
import { users } from "./schema.js";
import { eq } from "drizzle-orm";
import { id } from "../lib/id.js";
import { getAuthUserByEmail, setRole, supabaseAdmin } from "../services/supabaseAuth.js";

type DemoAccount = {
  email: string;
  displayName: string;
  role: "personal" | "coach";
};

/**
 * Demo accounts (password: "password123").
 *
 * These need a real Supabase identity as well as a local row — Supabase Auth
 * owns the password now, so a users row on its own cannot be signed into. Both
 * halves are created, and re-running the seed reconciles them rather than
 * failing, because a partial seed from an earlier run is the normal case.
 *
 * email_confirm: true, so no verification step is involved: these exist to be
 * logged into directly.
 */
const DEMO_ACCOUNTS: DemoAccount[] = [
  { email: "coach@ticket.app", displayName: "Demo Coach", role: "coach" },
  { email: "athlete@ticket.app", displayName: "Demo Athlete", role: "personal" },
];

const DEMO_PASSWORD = "password123";

async function seedDemoAccount(account: DemoAccount): Promise<void> {
  const existing = await db.select().from(users).where(eq(users.email, account.email)).limit(1);
  const local = existing[0];

  // Create or reconcile the Supabase identity.
  let authUser = await getAuthUserByEmail(account.email);
  if (!authUser) {
    const { data, error } = await supabaseAdmin().auth.admin.createUser({
      email: account.email,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: {
        display_name: account.displayName,
        role: account.role,
      },
    });
    if (error || !data.user) {
      throw new Error(`Failed to create Supabase identity for ${account.email}: ${error?.message}`);
    }
    authUser = {
      id: data.user.id,
      email: account.email,
      emailVerified: true,
      role: account.role,
      raw: {},
    };
    console.log(`[seed] Supabase identity created for ${account.email}`);
  }
  await setRole(authUser.id, account.role);

  // Create or link the local profile row.
  if (!local) {
    await db.insert(users).values({
      id: id(),
      authUserId: authUser.id,
      email: account.email,
      displayName: account.displayName,
      role: account.role,
      emailVerified: true,
    });
    console.log(`[seed] ${account.email} created (${DEMO_PASSWORD})`);
    return;
  }

  // Already exists from an older seed run. Link the identity, correct the role,
  // and ensure the account is verified.
  const needsLink = local.authUserId !== authUser.id;
  const needsVerify = !local.emailVerified;
  if (needsLink || needsVerify || local.role !== account.role) {
    await db
      .update(users)
      .set({
        authUserId: authUser.id,
        emailVerified: true,
        role: account.role,
      })
      .where(eq(users.id, local.id));
    if (needsLink) console.log(`[seed] ${account.email} linked to Supabase identity`);
    if (needsVerify) console.log(`[seed] ${account.email} marked verified`);
  }
}

async function main(): Promise<void> {
  await migrate();
  await seedMovements();
  console.log("[seed] movements seeded");
  await seedBenchmarks();
  console.log("[seed] benchmarks seeded");

  for (const account of DEMO_ACCOUNTS) {
    await seedDemoAccount(account);
  }
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
