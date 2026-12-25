import { PrismaClient } from "@prisma/client";
import { config } from "./config.ts";
import { createApp } from "./app.ts";
const parsed = config.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration");
  process.exit(1);
}
const db = new PrismaClient();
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
