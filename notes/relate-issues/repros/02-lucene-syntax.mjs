// Lucene query syntax in full-text search: prefix wildcards and fuzzy terms.
import { Database } from "@relate/relate";
const c = Database.open(":memory:").connect();
await c.queryAsync("CREATE FULLTEXT INDEX names FOR (n:Person) ON EACH [n.name]");
await c.queryAsync("CREATE (:Person {name: 'Charles Perry'}), (:Person {name: 'Chloé Laurent'})");
const neo4j = { "Charles": "Charles Perry", "Ch*": "Charles Perry, Chloé Laurent", "Laurant~": "Chloé Laurent", "Laurant~1": "Chloé Laurent" };
for (const [q, expected] of Object.entries(neo4j)) {
  const r = await c.queryAsync("CALL db.index.fulltext.queryNodes('names', $q) YIELD node RETURN node.name AS name", { q });
  console.log(q.padEnd(11), "→", r.rows.map((x) => x.name).join(", ") || "nothing", `  (Neo4j: ${expected})`);
}
