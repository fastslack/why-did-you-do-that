/**
 * The time machine's queries on Relate (in-process) and on Neo4j (a server over
 * Bolt), on the same data.
 *
 *   docker run -d --rm --name relate-bench-neo4j -p 127.0.0.1:27687:7687 \
 *     -e NEO4J_AUTH=neo4j/bench-password-1 neo4j:5.22.0
 *   bun scripts/bench-relate-vs-neo4j.ts [--people 5000] [--queries 500] [--neo4j bolt://127.0.0.1:27687]
 *
 * Same generator as bench-time-machine.ts (people, five predicates changing up
 * to four times, the system learning each change up to 20 days late, provenance
 * and REPLACES), loaded with the same Cypher into each engine. Then:
 *   point      one Person by id
 *   as-of      the time machine's traversal for one person at one moment
 *   audit      every action any agent took while holding a stale belief
 * For each: the engine's own time (Relate: Result.consume().elapsedMs; Neo4j:
 * resultAvailableAfter + resultConsumedAfter), and the time the application
 * waits, end to end.
 */
import neo4j from "neo4j-driver";
import { asOfCypher } from "../src/modules/brain/time-machine.js";

const argv = process.argv.slice(2);
const opt = (n: string, d: string) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? argv[i + 1] : d;
};
const PEOPLE = Number(opt("people", "5000"));
const QUERIES = Number(opt("queries", "500"));
const BOLT = opt("neo4j", "bolt://127.0.0.1:27687");
const PREDICATES = ["works_at", "email", "role", "lives_in", "phone"];
const DAY = 86_400_000;
const T0 = Date.parse("2024-01-01T00:00:00Z");
const SPAN = 700 * DAY;
const AGENTS = 50;
const RUNS = Math.max(1000, PEOPLE * 2);
const BATCH = 500;

let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const iso = (ms: number) => new Date(ms).toISOString();

// ── Data, generated once ─────────────────────────────────────────────
type FactRow = { id: string; person: string; run: string; props: Record<string, unknown>; valid_from: string; valid_to: string | null; recorded_at: string; ended_at: string | null };
const peopleBatches: Array<Array<{ id: string; name: string }>> = [];
const factBatches: FactRow[][] = [];
const replaceBatches: Array<Array<{ a: string; b: string }>> = [];
let factCount = 0;
for (let start = 0; start < PEOPLE; start += BATCH) {
  const people: Array<{ id: string; name: string }> = [];
  const facts: FactRow[] = [];
  const replaces: Array<{ a: string; b: string }> = [];
  for (let p = start; p < Math.min(PEOPLE, start + BATCH); p++) {
    people.push({ id: `p${p}`, name: `Person ${p}` });
    for (const pred of PREDICATES) {
      const n = 1 + Math.floor(rnd() * 4);
      let from = T0 + rnd() * 60 * DAY;
      let prev: string | null = null;
      for (let k = 0; k < n; k++) {
        const id = `f${factCount++}`;
        const learned = from + rnd() * 20 * DAY;
        const next = k < n - 1 ? from + (SPAN / n) * (0.5 + rnd()) : null;
        const nextLearned = next ? next + rnd() * 20 * DAY : null;
        facts.push({
          id, person: `p${p}`, run: `r${p % 997}`,
          props: { subject: `Person:p${p}`, predicate: pred, object: `${pred}-${k}`, current: next === null },
          valid_from: iso(from), valid_to: next ? iso(next) : null, recorded_at: iso(learned), ended_at: nextLearned ? iso(nextLearned) : null,
        });
        if (prev) replaces.push({ a: prev, b: id });
        prev = id;
        if (next) from = next;
      }
    }
  }
  peopleBatches.push(people);
  factBatches.push(facts);
  replaceBatches.push(replaces);
}
const runBatches: Array<Array<{ id: string; agent: string; at: string; people: string[] }>> = [];
for (let start = 0; start < RUNS; start += BATCH) {
  const rows = [];
  for (let r = start; r < Math.min(RUNS, start + BATCH); r++) {
    rows.push({ id: `run${r}`, agent: `a${r % AGENTS}`, at: iso(T0 + rnd() * SPAN), people: [0, 1, 2].map(() => `p${Math.floor(rnd() * PEOPLE)}`) });
  }
  runBatches.push(rows);
}
const probes = Array.from({ length: QUERIES }, () => ({ id: `p${Math.floor(rnd() * PEOPLE)}`, t: iso(T0 + rnd() * SPAN) }));

// ── The same Cypher for both ─────────────────────────────────────────
const SCHEMA = [
  "CREATE CONSTRAINT bench_fact IF NOT EXISTS FOR (f:Fact) REQUIRE f.id IS UNIQUE",
  "CREATE CONSTRAINT bench_person IF NOT EXISTS FOR (p:Person) REQUIRE p.id IS UNIQUE",
  "CREATE CONSTRAINT bench_run IF NOT EXISTS FOR (r:AgentRun) REQUIRE r.id IS UNIQUE",
  "CREATE CONSTRAINT bench_agent IF NOT EXISTS FOR (a:Agent) REQUIRE a.id IS UNIQUE",
];
const LOAD_PEOPLE = "UNWIND $rows AS r CREATE (:Person {id: r.id, name: r.name})";
const LOAD_FACTS = `UNWIND $rows AS r
  MATCH (p:Person {id: r.person})
  CREATE (f:Fact {id: r.id}) SET f += r.props,
    f.valid_from = datetime(r.valid_from), f.valid_to = datetime(r.valid_to),
    f.recorded_at = datetime(r.recorded_at), f.ended_at = datetime(r.ended_at)
  CREATE (f)-[:ABOUT]->(p)
  MERGE (run:AgentRun {id: r.run})
  CREATE (run)-[:TOUCHED {tool: 'kernel_facts_assert', at: r.recorded_at, actor: 'Anna · CRM'}]->(f)`;
const LOAD_REPLACES = "UNWIND $rows AS r MATCH (a:Fact {id: r.a}), (b:Fact {id: r.b}) CREATE (b)-[:REPLACES {how: 'change'}]->(a)";
const LOAD_AGENTS = "UNWIND range(0, $n - 1) AS i CREATE (:Agent {id: 'a' + toString(i), name: 'Agent ' + toString(i)})";
const LOAD_RUNS = `UNWIND $rows AS r
  MATCH (a:Agent {id: r.agent})
  CREATE (a)-[:RAN]->(run:AgentRun {id: r.id, created_at: datetime(r.at)})
  WITH run, r UNWIND r.people AS pid
  MATCH (p:Person {id: pid})
  CREATE (run)-[:TOUCHED {tool: 'kernel_email_send', at: r.at}]->(p)`;
const POINT = "MATCH (p:Person {id: $id}) RETURN p.name AS name";
const AS_OF = asOfCypher("Person");
const AUDIT = `
MATCH (a:Agent)-[:RAN]->(run:AgentRun)-[w:TOUCHED]->(p:Person)
WITH a, run, p, datetime(w.at) AS at
MATCH (p)<-[:ABOUT]-(f:Fact)
WHERE f.recorded_at <= at AND (f.ended_at IS NULL OR f.ended_at > at)
  AND f.valid_to IS NOT NULL AND f.valid_to <= at
RETURN a.name AS agent, count(DISTINCT run) AS runs, count(*) AS stale_beliefs`;

interface Engine {
  name: string;
  run(cypher: string, params?: Record<string, unknown>): Promise<{ rows: number; engineMs: number }>;
  close(): Promise<void>;
}

async function relateEngine(): Promise<Engine> {
  const mod = await import(process.env.RELATE_CLIENT_MODULE?.trim() || "@relate/relate");
  const Database = mod.Database ?? mod.default.Database;
  const conn = Database.open(":memory:").connect();
  return {
    name: "Relate (in-process)",
    async run(cypher, params = {}) {
      const r = await conn.queryAsync(cypher, params);
      return { rows: r.rows.length, engineMs: r.consume().elapsedMs };
    },
    async close() { /* in-memory */ },
  };
}

async function neo4jEngine(): Promise<Engine> {
  const driver = neo4j.driver(BOLT, neo4j.auth.basic("neo4j", process.env.NEO4J_BENCH_PASSWORD ?? "bench-password-1"));
  await driver.verifyConnectivity();
  const session = driver.session();
  await session.run("MATCH (n) CALL { WITH n DETACH DELETE n } IN TRANSACTIONS OF 10000 ROWS").catch(() => session.run("MATCH (n) DETACH DELETE n"));
  return {
    name: "Neo4j 5.22 (server, Bolt on loopback)",
    async run(cypher, params = {}) {
      const r = await session.run(cypher, params);
      const s = r.summary;
      const ms = Number(s.resultAvailableAfter ?? 0) + Number(s.resultConsumedAfter ?? 0);
      return { rows: r.records.length, engineMs: ms };
    },
    async close() { await session.close(); await driver.close(); },
  };
}

const pct = (xs: number[], p: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * p))];
};

async function measure(e: Engine) {
  for (const q of SCHEMA) await e.run(q);
  const t0 = performance.now();
  for (const b of peopleBatches) await e.run(LOAD_PEOPLE, { rows: b });
  for (const b of factBatches) await e.run(LOAD_FACTS, { rows: b });
  for (const b of replaceBatches) await e.run(LOAD_REPLACES, { rows: b });
  await e.run(LOAD_AGENTS, { n: AGENTS });
  for (const b of runBatches) await e.run(LOAD_RUNS, { rows: b });
  const loadS = (performance.now() - t0) / 1000;

  const series = async (cypher: string, n: number, paramsOf: (i: number) => Record<string, unknown>) => {
    for (let i = 0; i < Math.min(20, n); i++) await e.run(cypher, paramsOf(i)); // warm the planner and caches
    const engine: number[] = [];
    const wall: number[] = [];
    let rows = 0;
    for (let i = 0; i < n; i++) {
      const s = performance.now();
      const r = await e.run(cypher, paramsOf(i));
      wall.push(performance.now() - s);
      engine.push(r.engineMs);
      rows += r.rows;
    }
    return { engineP50: pct(engine, 0.5), engineP95: pct(engine, 0.95), wallP50: pct(wall, 0.5), wallP95: pct(wall, 0.95), rows };
  };
  const point = await series(POINT, QUERIES, (i) => ({ id: probes[i].id }));
  const asOf = await series(AS_OF, QUERIES, (i) => probes[i]);
  const audit = await series(AUDIT, 5, () => ({}));
  return { engine: e.name, loadS: +loadS.toFixed(1), point, asOf, audit };
}

const results = [];
for (const make of [relateEngine, neo4jEngine]) {
  const e = await make();
  try {
    results.push(await measure(e));
  } finally {
    await e.close();
  }
}

const f = (x: number) => (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2));
console.log(`\n${PEOPLE.toLocaleString()} people · ${factCount.toLocaleString()} facts · ${RUNS.toLocaleString()} runs · ${QUERIES} probes\n`);
for (const r of results) {
  console.log(r.engine);
  console.log(`  load      ${r.loadS} s`);
  for (const [k, v] of [["point", r.point], ["as-of", r.asOf], ["audit", r.audit]] as const) {
    console.log(`  ${k.padEnd(9)} engine p50 ${f(v.engineP50)} ms · p95 ${f(v.engineP95)} ms   |   app waits p50 ${f(v.wallP50)} ms · p95 ${f(v.wallP95)} ms`);
  }
}
console.log(`JSON ${JSON.stringify({ people: PEOPLE, facts: factCount, runs: RUNS, probes: QUERIES, results })}`);
