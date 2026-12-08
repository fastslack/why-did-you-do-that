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
