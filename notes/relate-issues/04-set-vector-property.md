# `db.create.setNodeVectorProperty` is not found

> **Status (re-checked 2026-12-01 on `@relate/relate` 1.4.0): fixed in 1.4.0. Kept as a record; do not file.**

Graphiti (getzep/graphiti) stores embeddings through `db.create.setNodeVectorProperty`; on Relate the procedure does not exist, while the Cypher 25 form works.

**Environment:** `@relate/relate` 1.0.1 (Node client, embedded; `dbms.components()`: Relate 1.0.1, kernel 2026.10-relate, Cypher 5/25), Node v23.9.0, macOS 27.0.1, arm64.

**Repro**

```js
// db.create.setNodeVectorProperty is not found; SET ... = vector(...) works.
import { Database } from "@relate/relate";
const c = Database.open(":memory:").connect();
await c.queryAsync("CREATE (:Community {uuid: 'c1'})");
for (const q of [
  "MATCH (n:Community {uuid: 'c1'}) CALL db.create.setNodeVectorProperty(n, 'name_embedding', [0.1, 0.2, 0.3])",
  "MATCH (n:Community {uuid: 'c1'}) SET n.name_embedding = vector([0.1, 0.2, 0.3], 3, FLOAT32)",
]) {
  try { await c.queryAsync(q); console.log("ok   ", q); }
  catch (e) { console.log("error", e.code ?? "", e.message, "·", q); }
}
```

**Actual**

```
error Neo.ClientError.Procedure.ProcedureNotFound syntax error: ProcedureNotFound: db.create.setNodeVectorProperty · MATCH (n:Community {uuid: 'c1'}) CALL db.create.setNodeVectorProperty(n, 'name_embedding', [0.1, 0.2, 0.3])
ok    MATCH (n:Community {uuid: 'c1'}) SET n.name_embedding = vector([0.1, 0.2, 0.3], 3, FLOAT32)
```

**Expected (Neo4j 5):** the procedure sets the property as a vector (and `db.create.setRelationshipVectorProperty` likewise).

**Suggestion:** both as aliases of `SET … = vector(…)`, inferring the dimension from the list. It is the 1 statement of Graphiti's 151 that does not plan on Relate.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
