import { buildApp } from "./app.js";
import { env } from "./config/env.js";
import { pool } from "./db/client.js";
import { seedMovements } from "./services/movements.js";

async function main(): Promise<void> {
  await seedMovements();
  const app = await buildApp();

  const close = async (signal: string) => {
    app.log.info({ signal }, "shutting down");
    await app.close();
    await pool.end();
    process.exit(0);
  };
  process.on("SIGINT", () => void close("SIGINT"));
  process.on("SIGTERM", () => void close("SIGTERM"));

  await app.listen({ port: env.PORT, host: "0.0.0.0" });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
