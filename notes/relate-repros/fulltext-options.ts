/**
 * Repro: db.index.fulltext.queryNodes with Neo4j's third argument (an options
 * map, e.g. {limit}) is refused. neo4j-graphrag-python sends it; Kernl had to
 * rewrite its calls to LIMIT.  bun ../../demo/relate-repros/fulltext-options.ts
 */
import { loadRelateClient } from "../../services/kernel/src/core/db-drivers/builtins/relate-graph-driver.ts";
const mod: any = await loadRelateClient();
const c = mod.Database.open(":memory:").connect();
await c.queryAsync("CREATE FULLTEXT INDEX names FOR (n:P) ON EACH [n.name]");
await c.queryAsync("CREATE (:P {name: 'Chloé Laurent'}), (:P {name: 'Charles'})");
for (const q of [
  "CALL db.index.fulltext.queryNodes('names', 'Ch*') YIELD node, score RETURN node.name AS name LIMIT 1",
  "CALL db.index.fulltext.queryNodes('names', 'Ch*', {limit: 1}) YIELD node, score RETURN node.name AS name",
]) {
  try { const r = await c.queryAsync(q); console.log("ok   ", r.rows.length, "row(s) ·", q.slice(0, 70)); }
  catch (e) { console.log("error", (e as Error).message.split("\n")[0], "·", q.slice(0, 70)); }
}
