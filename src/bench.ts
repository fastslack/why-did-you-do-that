/**
 * npm run bench [-- --people 5000] — does "what did the memory believe at T"
 * stay cheap as the memory grows? Builds N people with a job, an email and a
 * move each (half of them learned late), then times the as-of query for one
 * person, the whole-memory audit, the ripple of one change, and trust over all facts. Times are Relate's own (elapsedMs).
 */
import { Memory } from "./memory.ts";

const arg = (name: string, d: number) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : d; };
const sizes = process.argv.includes("--people") ? [arg("people", 2000)] : [1000, 4000, 16000];

const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))];

console.log("people  facts   load      as-of p50  as-of p95  audit (every action on a stale belief) · ripple of one change · trust over all facts");
for (const n of sizes) {
  const m = await Memory.open(":memory:");
  const t0 = performance.now();
  // Each person: a job that changed (half learned late), an email, an offer action, and an offer run of
  // its own that relied on the email and produced a quote. Every 10 quotes feed one forecast run, and
  // every 10 forecasts one plan: work built on work, three levels deep.
  await m.q("bench · load", `
    CREATE (crm:Agent {id: 'crm', name: 'Agent CRM'}), (sales:Agent {id: 'sales', name: 'Agent Sales'})
    CREATE (crm)-[:RAN]->(r1:Run {id: 'load-1', at: datetime('2026-01-01T00:00:00Z')})
    CREATE (crm)-[:RAN]->(r2:Run {id: 'load-2', at: datetime('2026-06-01T00:00:00Z')})
    CREATE (sales)-[:RAN]->(r3:Run {id: 'load-3', at: datetime('2026-04-01T00:00:00Z')})
    WITH r1, r2, r3, sales
    UNWIND range(1, $n) AS i
    CREATE (p:Person {id: 'p' + i, name: 'Person ' + i})
    CREATE (r1)-[:WROTE]->(old:Fact {id: 'w' + i, predicate: 'works_at', object: 'Old ' + i, source: 'signature',
      valid_from: datetime('2024-01-01T00:00:00Z'), valid_to: datetime('2026-03-01T00:00:00Z'),
      recorded_at: datetime('2026-01-01T00:00:00Z'),
      ended_at: CASE WHEN i % 2 = 0 THEN datetime('2026-06-01T00:00:00Z') ELSE datetime('2026-03-01T00:00:00Z') END})-[:ABOUT]->(p)
    CREATE (r2)-[:WROTE]->(new:Fact {id: 'n' + i, predicate: 'works_at', object: 'New ' + i, source: 'mail',
      valid_from: datetime('2026-03-01T00:00:00Z'),
      recorded_at: CASE WHEN i % 2 = 0 THEN datetime('2026-06-01T00:00:00Z') ELSE datetime('2026-03-01T00:00:00Z') END})-[:ABOUT]->(p)
    CREATE (new)-[:REPLACES {how: 'change'}]->(old)
    CREATE (r1)-[:WROTE]->(:Fact {id: 'e' + i, predicate: 'email', object: 'p' + i + '@x.example', source: 'signature',
      valid_from: datetime('2024-01-01T00:00:00Z'), recorded_at: datetime('2026-01-01T00:00:00Z')})-[:ABOUT]->(p)
    CREATE (r3)-[:ACTED_ON {tool: 'email_send', summary: 'offer', at: datetime('2026-04-01T00:00:00Z'), outbound: true}]->(p)
    CREATE (sales)-[:RAN]->(o:Run {id: 'offer-' + i, at: datetime('2026-07-01T00:00:00Z')})-[:ACTED_ON {tool: 'email_send', summary: 'quote', at: datetime('2026-07-01T00:00:00Z'), outbound: true}]->(p)
    WITH o, i
    MATCH (e:Fact {id: 'e' + i})
    MERGE (o)-[:RELIED_ON]->(e)
    CREATE (o)-[:PRODUCED]->(:Output {id: 'q' + i, kind: 'quote', summary: 'quote ' + i})`, { n }, true);
  await m.q("bench · forecasts", `
    MATCH (crm:Agent {id: 'crm'})
    UNWIND range(0, $n / 10) AS k
    CREATE (crm)-[:RAN]->(f:Run {id: 'forecast-' + k, at: datetime('2026-07-02T00:00:00Z')})-[:PRODUCED]->(:Output {id: 'fc' + k, kind: 'forecast', summary: 'forecast ' + k})
    WITH f, k
    MATCH (q:Output) WHERE q.id IN [x IN range(k * 10 + 1, k * 10 + 10) | 'q' + x]
    MERGE (f)-[:USED]->(q)`, { n }, true);
  await m.q("bench · plans", `
    MATCH (crm:Agent {id: 'crm'})
    UNWIND range(0, $n / 100) AS k
    CREATE (crm)-[:RAN]->(pl:Run {id: 'plan-' + k, at: datetime('2026-07-03T00:00:00Z')})-[:PRODUCED]->(:Output {id: 'pl' + k, kind: 'plan', summary: 'plan ' + k})
    WITH pl, k
    MATCH (fc:Output) WHERE fc.id IN [x IN range(k * 10, k * 10 + 9) | 'fc' + x]
    MERGE (pl)-[:USED]->(fc)`, { n }, true);
  const load = performance.now() - t0;
  const times: number[] = [];
  for (let i = 0; i < 200; i++) times.push((await m.asOf(`p${1 + Math.floor(Math.random() * n)}`, "2026-04-01T00:00:00Z")).ms);
  const audit = await m.audit();
  // Trust for every source and kind of fact, from the whole history, as known at one moment.
  const trust = await m.trust({ at: "2026-07-15T00:00:00Z" });
  // The ripple: one person's email changes; follow the quote, the forecast built on it, the plan built on that.
  const ripples: number[] = [];
  let reached = 0;
  for (let i = 0; i < 20; i++) {
    const who = 1 + ((i * 7919) % n);
    const fixer = await m.run("crm", "2026-08-01T00:00:00Z", "update");
    await m.change({ run: fixer, fact: `e${who}`, object: `p${who}@new.example`, source: "bench", validFrom: "2026-06-15T00:00:00Z", recordedAt: "2026-08-01T00:00:00Z" });
    const r = m.log.find((s) => s.name === "ripple")!;
    ripples.push(r.ms); reached = r.rows;
  }
  console.log(`${String(n).padEnd(7)} ${String(n * 3).padEnd(7)} ${(load / 1000).toFixed(1).padStart(5)} s   ${pct(times, 50).toFixed(2).padStart(6)} ms  ${pct(times, 95).toFixed(2).padStart(6)} ms  ${audit.ms.toFixed(0).padStart(6)} ms · ${audit.rows.length} on stale beliefs · ripple p50 ${pct(ripples, 50).toFixed(2)} ms (${reached} runs, 3 levels deep) · trust ${trust.ms.toFixed(0)} ms (${trust.rows.length} source × kind)`);
}
