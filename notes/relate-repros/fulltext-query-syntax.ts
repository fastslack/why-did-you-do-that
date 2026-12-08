/**
 * Repro: Lucene query syntax in db.index.fulltext.queryNodes. Exact terms
 * match; a prefix wildcard (Ch*) finds nothing, and a fuzzy term (Laurant~)
 * is accepted but matches only the exact term, never Laurent one edit away.
 * Neo4j's Lucene index finds both. Code written
 * for Neo4j leans on both for name lookup.
 *   bun ../../demo/relate-repros/fulltext-query-syntax.ts
 */
import { loadRelateClient } from "../../services/kernel/src/core/db-drivers/builtins/relate-graph-driver.ts";
const mod: any = await loadRelateClient();
const c = mod.Database.open(":memory:").connect();
await c.queryAsync("CREATE FULLTEXT INDEX names FOR (n:P) ON EACH [n.name]");
await c.queryAsync("CREATE (:P {name: 'Chloé Laurent'}), (:P {name: 'Charles Perry'})");
for (const [q, expect] of [["Charles", "Charles Perry"], ["Ch*", "both"], ["Laurant~", "Chloé Laurent"]]) {
  const r = await c.queryAsync("CALL db.index.fulltext.queryNodes('names', $q) YIELD node RETURN node.name AS name", { q });
  console.log(`${q.padEnd(10)} → ${r.rows.map((x: any) => x.name).join(", ") || "nothing"}   (Neo4j: ${expect})`);
}
