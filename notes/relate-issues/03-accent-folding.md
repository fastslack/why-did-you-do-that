# Full-text search does not fold accents; the `fulltext.analyzer` index option is accepted and ignored

> **Status (re-checked 2026-12-01 on `@relate/relate` 1.4.0; already so on 1.3.0): resolved. An index created with `OPTIONS {indexConfig: {`fulltext.analyzer`: 'standard-folding'}}` now finds *Chloé* for `Chloe`. The default analyzer still does not fold accents, which matches Neo4j's default. Kept as a record; do not file.**

**Use case:** an assistant that looks people up by name for users with accented names. People type "Chloe" for "Chloé" and "André" for "Andre". In Neo4j we pick an accent-folding analyzer per index; on Relate there is no way to get that behaviour, and the option that would ask for it is silently ignored.

**Environment:** `@relate/relate` 1.0.1 (Node client, embedded; `dbms.components()`: Relate 1.0.1, kernel 2026.10-relate, Cypher 5/25), Node v23.9.0, macOS 27.0.1, arm64.

**Repro**

```js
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
```

**Actual**

```
Chloé   → Chloé Laurent
Chloe   → nothing
Andre  → Andre Keller
André  → nothing
analyzer option: accepted · 'Chloe' → nothing
```

**Expected:** either a folding analyzer (`standard-folding`, as in Neo4j, i.e. Lucene's ASCIIFoldingFilter) honoured through `OPTIONS {indexConfig: {`fulltext.analyzer`: …}}`, or the option refused/notified instead of accepted and dropped.

**Impact:** Spanish, Portuguese, French and German names. Our workaround stores a folded copy of each name beside it, writes it with a `reduce(… replace …)` statement in the background, indexes it, and folds the query too.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
