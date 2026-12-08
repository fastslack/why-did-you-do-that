/**
 * npm run cypher -- "<query>" — read the persistent store with any Cypher,
 * read-only (it works while `npm start` holds the store open for writing).
 *
 *   npm run cypher -- "MATCH (r:Repair)-[:FOR]->(a:Agent) RETURN a.name, r.status, r.depth"
 *   npm run cypher                      (no query: what is in the store)
 */
import { createRequire } from "node:module";
import { plain } from "./memory.ts";

const require = createRequire(import.meta.url);
const { Database } = require(process.env.RELATE_CLIENT_MODULE?.trim() || "@relate/relate");

const path = process.env.MEMORY_PATH?.trim() || "data/office";
const query = process.argv.slice(2).join(" ").trim() ||
  "MATCH (n) UNWIND labels(n) AS label RETURN label, count(*) AS nodes ORDER BY label";

const db = Database.open(path, { readOnly: true }).connect();
const r = await db.queryAsync(query);
const rows = r.rows.map((x: Record<string, unknown>) => plain(x) as Record<string, unknown>);
if (!rows.length) console.log("(no rows)");
else console.table(rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [k, typeof v === "object" && v !== null ? JSON.stringify(v) : v]))));
console.log(`${rows.length} row(s) · ${r.consume().elapsedMs.toFixed(2)} ms in Relate · ${path}`);
