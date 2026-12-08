/**
 * How fast is "what held for this person at moment T, and what did Kernl
 * believe then?" on the embedded graph, as the memory grows.
 *
 *   bun scripts/bench-time-machine.ts [--people 10000] [--queries 2000]
 *
 * Builds an in-memory Relate graph shaped like Kernl's: people, and for each
 * a history of facts — every predicate changes a few times, each value with
 * when it became true and when Kernl learned it (often late), the replaced
 * value ended, a REPLACES link between them, and the run that wrote it. Then
 * it asks the time machine's own query (src/modules/brain/time-machine.ts)
 * for random people at random moments, in-process, and reports the latency.
 */
import { RelateGraphDriver } from "../src/core/db-drivers/builtins/relate-graph-driver.js";
import { asOfCypher } from "../src/modules/brain/time-machine.js";

const argv = process.argv.slice(2);
const opt = (n: string, d: number) => {
  const i = argv.indexOf(`--${n}`);
  return i >= 0 ? Number(argv[i + 1]) : d;
};
const PEOPLE = opt("people", 10_000);
const QUERIES = opt("queries", 2_000);
const PREDICATES = ["works_at", "email", "role", "lives_in", "phone"];
const DAY = 86_400_000;
const T0 = Date.parse("2024-01-01T00:00:00Z");
const SPAN = 700 * DAY;

let seed = 42;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const iso = (ms: number) => new Date(ms).toISOString();

const g = new RelateGraphDriver();
g.configure({ path: ":memory:" });
await g.start();

await g.run("CREATE CONSTRAINT fact_id IF NOT EXISTS FOR (f:Fact) REQUIRE f.id IS UNIQUE");
await g.run("CREATE CONSTRAINT person_id IF NOT EXISTS FOR (p:Person) REQUIRE p.id IS UNIQUE");
await g.run("CREATE CONSTRAINT run_id IF NOT EXISTS FOR (r:AgentRun) REQUIRE r.id IS UNIQUE");

const t0 = performance.now();
let factCount = 0;
const BATCH = 500;
for (let start = 0; start < PEOPLE; start += BATCH) {
  const people: Array<Record<string, unknown>> = [];
  const facts: Array<Record<string, unknown>> = [];
  const replaces: Array<{ a: string; b: string }> = [];
  for (let p = start; p < Math.min(PEOPLE, start + BATCH); p++) {
    people.push({ id: `p${p}`, name: `Person ${p}` });
    for (const pred of PREDICATES) {
      // 1–4 values over time; each change happens in the world, Kernl learns it 0–20 days later.
      const n = 1 + Math.floor(rnd() * 4);
      let from = T0 + rnd() * 60 * DAY;
      let prev: { id: string } | null = null;
      for (let k = 0; k < n; k++) {
        const id = `f${factCount++}`;
        const learned = from + rnd() * 20 * DAY;
        const next = k < n - 1 ? from + (SPAN / n) * (0.5 + rnd()) : null;
        const nextLearned = next ? next + rnd() * 20 * DAY : null;
        facts.push({
          id, person: `p${p}`, run: `r${p % 997}`,
          props: { subject: `Person:p${p}`, predicate: pred, object: `${pred}-${k}`, current: next === null },
          valid_from: iso(from), valid_to: next ? iso(next) : null,
          recorded_at: iso(learned), ended_at: nextLearned ? iso(nextLearned) : null,
        });
        if (prev) replaces.push({ a: prev.id, b: id });
        prev = { id };
        if (next) from = next;
      }
    }
  }
  await g.run("UNWIND $rows AS r CREATE (:Person {id: r.id, name: r.name})", { rows: people });
  await g.run(
    `UNWIND $rows AS r
     MATCH (p:Person {id: r.person})
     CREATE (f:Fact {id: r.id}) SET f += r.props,
       f.valid_from = datetime(r.valid_from), f.valid_to = datetime(r.valid_to),
       f.recorded_at = datetime(r.recorded_at), f.ended_at = datetime(r.ended_at)
     CREATE (f)-[:ABOUT]->(p)
     MERGE (run:AgentRun {id: r.run})
     CREATE (run)-[:TOUCHED {tool: 'kernel_facts_assert', at: r.recorded_at, actor: 'Anna · CRM'}]->(f)`,
    { rows: facts },
  );
  await g.run(
    "UNWIND $rows AS r MATCH (a:Fact {id: r.a}), (b:Fact {id: r.b}) CREATE (b)-[:REPLACES {how: 'change'}]->(a)",
    { rows: replaces },
  );
}
// Agents and their runs: each run acted on a few people at some moment.
const AGENTS = 50;
const RUNS = Math.max(1000, Math.round(PEOPLE * 2));
await g.run("UNWIND range(0, $n - 1) AS i CREATE (:Agent {id: 'a' + toString(i), name: 'Agent ' + toString(i)})", { n: AGENTS });
for (let start = 0; start < RUNS; start += BATCH) {
  const rows: Array<Record<string, unknown>> = [];
  for (let r = start; r < Math.min(RUNS, start + BATCH); r++) {
    const at = iso(T0 + rnd() * SPAN);
    rows.push({ id: `run${r}`, agent: `a${r % AGENTS}`, at, people: [0, 1, 2].map(() => `p${Math.floor(rnd() * PEOPLE)}`) });
  }
  await g.run(
    `UNWIND $rows AS r
     MATCH (a:Agent {id: r.agent})
     CREATE (a)-[:RAN]->(run:AgentRun {id: r.id, created_at: datetime(r.at)})
     WITH run, r UNWIND r.people AS pid
     MATCH (p:Person {id: pid})
     CREATE (run)-[:TOUCHED {tool: 'kernel_email_send', at: r.at}]->(p)`,
    { rows },
  );
}
const buildMs = performance.now() - t0;

const cypher = asOfCypher("Person");
const times: number[] = [];
let gaps = 0;
// Warm up the planner.
for (let i = 0; i < 20; i++) await g.run(cypher, { id: "p0", t: iso(T0 + SPAN / 2) });
for (let i = 0; i < QUERIES; i++) {
  const id = `p${Math.floor(rnd() * PEOPLE)}`;
  const t = iso(T0 + rnd() * SPAN);
  const s = performance.now();
  const r = await g.run(cypher, { id, t });
  times.push(r.summary?.resultAvailableAfterMs ?? performance.now() - s);
  gaps += r.records.filter((x) => x.get("trueThen") !== x.get("believedThen")).length;
}
times.sort((a, b) => a - b);

// The audit: every action any agent took on a person while Kernl held a belief
// about them that was no longer true — the whole memory, one statement.
const AUDIT = `
MATCH (a:Agent)-[:RAN]->(run:AgentRun)-[w:TOUCHED]->(p:Person)
WITH a, run, p, datetime(w.at) AS at
MATCH (p)<-[:ABOUT]-(f:Fact)
WHERE f.recorded_at <= at AND (f.ended_at IS NULL OR f.ended_at > at)
  AND f.valid_to IS NOT NULL AND f.valid_to <= at
RETURN a.name AS agent, count(DISTINCT run) AS runs, count(*) AS stale_beliefs
ORDER BY stale_beliefs DESC`;
const auditTimes: number[] = [];
let auditRows = 0, auditRuns = 0, auditBeliefs = 0;
for (let k = 0; k < 5; k++) {
  const r = await g.run(AUDIT);
  auditTimes.push(r.summary?.resultAvailableAfterMs ?? NaN);
  auditRows = r.records.length;
  auditRuns = r.records.reduce((n, x) => n + Number(x.get("runs")), 0);
  auditBeliefs = r.records.reduce((n, x) => n + Number(x.get("stale_beliefs")), 0);
}
auditTimes.sort((a, b) => a - b);
const rssMb = Math.round(process.memoryUsage().rss / 1024 / 1024);
const pct = (p: number) => times[Math.min(times.length - 1, Math.floor(times.length * p))].toFixed(2);
await g.stop();

console.log(`Relate, in-process (:memory:)`);
console.log(`  graph   ${PEOPLE.toLocaleString()} people · ${factCount.toLocaleString()} facts · built in ${(buildMs / 1000).toFixed(1)} s`);
console.log(`  query   the time machine's as-of traversal (facts, writer, REPLACES), ${QUERIES.toLocaleString()} random people × moments`);
console.log(`  latency (engine) p50 ${pct(0.5)} ms · p95 ${pct(0.95)} ms · p99 ${pct(0.99)} ms`);
console.log(`  found   ${gaps.toLocaleString()} gaps between what was true and what Kernl believed`);
console.log(`  audit   ${RUNS.toLocaleString()} runs of ${AGENTS} agents, ${(RUNS * 3).toLocaleString()} TOUCHED edges: ${auditRuns.toLocaleString()} runs acted on ${auditBeliefs.toLocaleString()} stale beliefs (${auditRows} agents) in ${auditTimes[2].toFixed(1)} ms (engine, median of 5)`);
console.log(`  memory  process RSS ${rssMb} MB`);
console.log(`JSON ${JSON.stringify({ people: PEOPLE, facts: factCount, buildS: +(buildMs / 1000).toFixed(1), p50: +pct(0.5), p95: +pct(0.95), p99: +pct(0.99), auditMs: +auditTimes[2].toFixed(1), auditRuns, auditBeliefs, runs: RUNS, rssMb })}`);
