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
