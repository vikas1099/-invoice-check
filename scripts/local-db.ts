// A local Postgres for development, so the app runs without a Neon account. Data is kept in .local-db/.
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";

const port = Number(process.env.PORT ?? 5433);
const db = await PGlite.create(process.env.LOCAL_DB_DIR ?? ".local-db");
await db.exec(readFileSync("db/schema.sql", "utf8"));
await new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 10 }).start();
console.log(`Set DATABASE_URL=postgres://postgres:postgres@127.0.0.1:${port}/postgres`);
