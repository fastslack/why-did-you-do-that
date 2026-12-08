/**
 * Repro: Neo4j's db.create.setNodeVectorProperty is not found. Graphiti calls
 * it to store an embedding; on Relate the equivalent is a plain SET with
 * vector(…).  bun ../../demo/relate-repros/set-vector-property.ts
 */
import { loadRelateClient } from "../../services/kernel/src/core/db-drivers/builtins/relate-graph-driver.ts";
const mod: any = await loadRelateClient();
const c = mod.Database.open(":memory:").connect();
await c.queryAsync("CREATE (:Community {uuid: 'c1'})");
for (const q of [
  "MATCH (n:Community {uuid: 'c1'}) CALL db.create.setNodeVectorProperty(n, 'name_embedding', [0.1, 0.2, 0.3]) RETURN n.uuid AS id",
  "MATCH (n:Community {uuid: 'c1'}) SET n.name_embedding = vector([0.1, 0.2, 0.3], 3, FLOAT32) RETURN n.uuid AS id",
]) {
  try { await c.queryAsync(q); console.log("ok   ", q.slice(0, 90)); }
  catch (e) { console.log("error", (e as Error).message.split("\n")[0], "·", q.slice(0, 60)); }
}
