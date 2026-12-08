# Full-text queries: prefix wildcards (`Ch*`) and fuzzy terms (`Laurant~`) find nothing

> **Status (re-checked 2026-12-01 on `@relate/relate` 1.4.0): passes since 1.3.0. Kept as a record; do not file.**

Name lookups written against Neo4j's full-text index lean on Lucene's query syntax. On Relate the query is accepted but a prefix wildcard matches nothing, and a fuzzy term only matches the exact word.

**Environment:** `@relate/relate` 1.0.1 (Node client, embedded; `dbms.components()`: Relate 1.0.1, kernel 2026.10-relate, Cypher 5/25), Node v23.9.0, macOS 27.0.1, arm64.

**Repro**

```js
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
```

**Actual**

```
Charles       → Charles Perry   (Neo4j: Charles Perry)
Ch*        → nothing   (Neo4j: Charles Perry, Chloé Laurent)
Laurant~   → nothing   (Neo4j: Chloé Laurent)
Laurant~1  → nothing   (Neo4j: Chloé Laurent)
```

**Expected:** Lucene semantics as in Neo4j: `term*` matches by prefix; `term~` / `term~N` match within an edit distance (Laurant → Laurent is one edit).

**Impact:** type-ahead and "did you mean" lookups silently return nothing, which is harder to notice than an error. If the syntax is not going to be supported, a notification (or an error) on `*`/`~` would at least make it visible.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
