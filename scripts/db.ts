// setup: create the tables. reset: delete every invoice and its history.
import { readFileSync } from "node:fs";
import pg from "pg";

const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
if (process.argv[2] === "setup") await client.query(readFileSync("db/schema.sql", "utf8"));
else if (process.argv[2] === "reset") await client.query("truncate invoices, invoice_events, past_payments");
else throw new Error("Use: setup or reset");
console.log(`Database ${process.argv[2]} done`);
await client.end();
