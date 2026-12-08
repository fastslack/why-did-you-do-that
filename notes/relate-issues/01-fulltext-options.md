# `db.index.fulltext.queryNodes` refuses the options map (`{limit, skip, …}`)

> **Status (re-checked 2026-12-01 on `@relate/relate` 1.4.0): passes since 1.3.0. Kept as a record; do not file.**

We moved our app's graph from Neo4j to embedded Relate. Code written for Neo4j often passes the third argument of `db.index.fulltext.queryNodes` to cap the hits; on Relate that statement does not plan at all.

**Environment:** `@relate/relate` 1.0.1 (Node client, embedded; `dbms.components()`: Relate 1.0.1, kernel 2026.10-relate, Cypher 5/25), Node v23.9.0, macOS 27.0.1, arm64.

**Repro**

```js
// db.index.fulltext.queryNodes(index, query, options): the third argument is refused.
import { Database } from "@relate/relate";
const c = Database.open(":memory:").connect();
await c.queryAsync("CREATE FULLTEXT INDEX names FOR (n:Person) ON EACH [n.name]");
await c.queryAsync("CREATE (:Person {name: 'Charles Perry'}), (:Person {name: 'Chloé Laurent'})");
for (const q of [
  "CALL db.index.fulltext.queryNodes('names', 'Charles') YIELD node, score RETURN node.name AS name",
  "CALL db.index.fulltext.queryNodes('names', 'Charles', {limit: 1}) YIELD node, score RETURN node.name AS name",
]) {
  try { console.log("ok   ", JSON.stringify((await c.queryAsync(q)).rows), "·", q); }
  catch (e) { console.log("error", e.code ?? "", e.message, "·", q); }
}
```

**Actual**

```
ok    [{"name":"Charles Perry"}] · CALL db.index.fulltext.queryNodes('names', 'Charles') …
error Neo.ClientError.Statement.SyntaxError syntax error: InvalidNumberOfArguments: db.index.fulltext.queryNodes expected 2, got 3 · CALL db.index.fulltext.queryNodes('names', 'Charles', {limit: 1}) …
```

**Expected (Neo4j 5):** the three-argument form plans and honours `limit` and `skip`.

**Impact:** neo4j-graphrag-python's full-text retriever uses it; it was 1 of the 3 statements (out of 430, on 1.0.1) from four Neo4j agent-memory/GraphRAG projects that do not plan on Relate. We work around it with `… YIELD node, score … LIMIT n`.

**Suggestion:** accept the map and honour `limit`/`skip`; ignore (or notify about) keys Relate does not implement rather than refusing the statement.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
