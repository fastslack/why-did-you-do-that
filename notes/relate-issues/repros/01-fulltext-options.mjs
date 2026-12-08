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
