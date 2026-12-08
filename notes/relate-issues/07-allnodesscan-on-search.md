# EXPLAIN reports `AllNodesScan` for a `SEARCH` whose plan starts from the index

We surface the planner's notifications to users (an "engine room" that EXPLAINs the reads an app runs most and shows each notice with its remedy). After moving full-text calls to `SEARCH`, as the planner's own deprecation notice for `db.index.fulltext.queryNodes` suggests, every such statement gets an `AllNodesScan` notice, though the plan starts from the index and costs one db hit.

**Environment:** `@relate/relate` 1.5.0 from npm (Node client, embedded; `dbms.components()`: Relate 1.5.0, kernel 2026.10-relate, Cypher 5/25), Node v23.9.0, macOS 27.0.1, arm64. First seen on 1.0.1; unchanged on 1.3.0, 1.4.0 and 1.5.0.

**Repro**

```js
// EXPLAIN reports AllNodesScan for a SEARCH whose plan starts from its index.
import { Database } from "@relate/relate";
const c = Database.open(":memory:").connect();
await c.queryAsync("CREATE FULLTEXT INDEX names FOR (n:Person) ON EACH [n.name]");
await c.queryAsync("UNWIND range(1, 20000) AS i CREATE (:Other {i: i})");
await c.queryAsync("CREATE (:Person {name: 'Brightwater'})");
const q = "MATCH (n) SEARCH n IN (FULLTEXT INDEX names FOR 'brightwater' LIMIT 5) SCORE AS s RETURN n.name";
const ex = await c.queryAsync("EXPLAIN " + q);
console.log("notifications:", JSON.stringify(ex.notifications.map((n) => ({ code: n.code, description: n.description }))));
const pr = await c.queryAsync("PROFILE " + q);
const walk = (n, d = 0) => { console.log("  ".repeat(d) + n.operator, JSON.stringify({ rows: n.actual?.rows, db_hits: n.actual?.db_hits, start: n.actual?.start?.reason ?? null })); (n.children ?? []).forEach((k) => walk(k, d + 1)); };
walk(pr.plan.root);
```

**Actual**

```
notifications: [{"code":"Relate.Notification.Statement.AllNodesScan","description":"the scan matches every node; add a label to narrow it"}]
ProduceResults {"rows":1,"db_hits":0,"start":null}
  AllNodesScan {"rows":1,"db_hits":1,"start":"index-0"}
```

On 1.0.1 the description suggested a property index (`consider the property index (:Person(name))`), which would not have helped; on 1.5.0 it suggests adding a label, and that works: `MATCH (n:Person) SEARCH …` gives no notice and plans `NodeByLabelScan` from the same index, also one db hit. So the cost is a false positive, not a slow plan: the unlabelled statement already starts from the index.

**Expected:** no `AllNodesScan` notification when the scan is driven by the `SEARCH` index (the plan's `start: index-0`), since adding the label changes nothing in cost. Naming the operator after the index would also make the plan clearer. Low priority: the label is an easy workaround.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
