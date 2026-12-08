// Full-text search does not fold accents, and the index takes no analyzer option.
import { Database } from "@relate/relate";
const c = Database.open(":memory:").connect();
await c.queryAsync("CREATE FULLTEXT INDEX names FOR (n:Person) ON EACH [n.name]");
await c.queryAsync("CREATE (:Person {name: 'Chloé Laurent'}), (:Person {name: 'Andre Keller'})");
for (const q of ["Chloé", "Chloe", "Andre", "André"]) {
  const r = await c.queryAsync("MATCH (n) SEARCH n IN (FULLTEXT INDEX names FOR $q LIMIT 5) SCORE AS s RETURN n.name AS name", { q });
  console.log(q.padEnd(7), "→", r.rows.map((x) => x.name).join(", ") || "nothing");
}
// Neo4j picks the analyzer per index; 'standard-folding' folds accents.
await c.queryAsync("CREATE (:Customer {name: 'Chloé Laurent'})");
try {
  await c.queryAsync("CREATE FULLTEXT INDEX folded FOR (n:Customer) ON EACH [n.name] OPTIONS {indexConfig: {`fulltext.analyzer`: 'standard-folding'}}");
  const r = await c.queryAsync("MATCH (n) SEARCH n IN (FULLTEXT INDEX folded FOR 'Chloe' LIMIT 5) SCORE AS s RETURN n.name AS name");
  console.log("analyzer option: accepted · 'Chloe' →", r.rows.map((x) => x.name).join(", ") || "nothing");
} catch (e) { console.log("analyzer option: error", e.code ?? "", e.message); }
