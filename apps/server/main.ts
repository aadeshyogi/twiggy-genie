import { PrismaClient } from "@prisma/client";
import { config } from "./config.ts";
import { createApp } from "./app.ts";
const parsed = config.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration");
  process.exit(1);
}
const source = new URL(parsed.data.DATABASE_URL);
if (source.hostname.endsWith(".neon.tech")) {
  for (const [key, value] of Object.entries({
    connection_limit: "4",
    connect_timeout: "15",
    pool_timeout: "15",
  })) {
    if (!source.searchParams.has(key)) source.searchParams.set(key, value);
  }
}
const db = new PrismaClient({ datasourceUrl: source.href });
import { simulator } from "./feed.ts";
const stop = simulator(db);
const server = createApp(db, parsed.data).listen(parsed.data.PORT);
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    stop();
    const deadline = setTimeout(() => server.closeAllConnections(), 10000);
    deadline.unref();
    server.close(() => {
      clearTimeout(deadline);
      void db.$disconnect();
    });
  });
