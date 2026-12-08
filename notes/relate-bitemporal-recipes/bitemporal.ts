/**
 * Bi-temporal agent memory on Relate — five Cypher recipes, nothing else.
 *
 *   npm i @relate/relate        (or set RELATE_CLIENT_MODULE to a client path)
 *   bun bitemporal.ts            (node works too: node --experimental-strip-types)
 *
 * A fact keeps two timelines:
 *   valid_from / valid_to          when it was true in the world
 *   recorded_at / ended_at         when the system learned it, and when it
 *                                  learned it had stopped being true
 *   superseded_at                  when it was found to be a mistake
 * and every agent action is a run that TOUCHED what it acted on, at a moment.
 *
 * The story (from Kernl, https://github.com/fastslack/kernl): Anna recorded on
 * Oct 2 that Chloé works at Kestrel. Chloé moved to Brightwater on Nov 1; nobody
 * said. Bruno sent her a proposal on Nov 10, to Kestrel. The system heard on
 * Nov 12. Was Bruno wrong, or late?
 *
 * Each recipe prints its rows and the engine's own time (Result.consume()).
 */

type Row = Record<string, unknown>;
interface Conn { queryAsync(q: string, p?: Record<string, unknown>): Promise<{ rows: Row[]; consume(): { elapsedMs: number } }> }

const spec = process.env.RELATE_CLIENT_MODULE?.trim() || "@relate/relate";
const relate = await import(spec);
const Database = relate.Database ?? relate.default?.Database;
const db: Conn = Database.open(":memory:").connect();

const pad = (n: unknown) => String(n).padStart(2, "0");
const show = (v: unknown): string => {
  if (v === null || v === undefined) return "—";
  // Temporal values come back as objects with their fields.
  if (typeof v === "object" && v && "year" in v && "month" in v && "day" in v) {
    const d = v as Record<string, unknown>;
    return "hour" in d ? `${d.year}-${pad(d.month)}-${pad(d.day)} ${pad(d.hour)}:${pad(d.minute)}` : `${d.year}-${pad(d.month)}-${pad(d.day)}`;
  }
  if (typeof v === "object" && v && "toString" in v && !Array.isArray(v) && v.constructor !== Object) return String(v);
  if (Array.isArray(v)) return `[${v.map(show).join(", ")}]`;
  if (typeof v === "object") return JSON.stringify(v);
  return String(v);
};
async function recipe(title: string, cypher: string, params: Record<string, unknown> = {}) {
  const r = await db.queryAsync(cypher, params);
  const ms = r.consume().elapsedMs;
  console.log(`\n── ${title}  (${ms.toFixed(2)} ms in the engine)`);
  for (const row of r.rows) console.log("   " + Object.entries(row).map(([k, v]) => `${k}: ${show(v)}`).join(" · "));
  if (!r.rows.length) console.log("   (no rows)");
}

// ── Schema ───────────────────────────────────────────────────────────
for (const q of [
  "CREATE CONSTRAINT fact_id IF NOT EXISTS FOR (f:Fact) REQUIRE f.id IS UNIQUE",
  "CREATE CONSTRAINT person_id IF NOT EXISTS FOR (p:Person) REQUIRE p.id IS UNIQUE",
  "CREATE CONSTRAINT agent_id IF NOT EXISTS FOR (a:Agent) REQUIRE a.id IS UNIQUE",
]) await db.queryAsync(q);

// ── The story ────────────────────────────────────────────────────────
await db.queryAsync(`
  CREATE (l:Person {id: 'chloe', name: 'Chloé Laurent'})
  CREATE (anna:Agent {id: 'anna', name: 'Anna · CRM'}), (bruno:Agent {id: 'bruno', name: 'Bruno · Sales'})

  // Oct 2: Anna records what an email signature says.
  CREATE (anna)-[:RAN]->(r1:AgentRun {id: 'r1', at: datetime('2026-10-02T10:00:00Z')})
  CREATE (kestrel:Fact {id: 'f1', predicate: 'works_at', object: 'Kestrel Logistics', source: 'email signature',
          valid_from: datetime('2024-03-01T00:00:00Z'), valid_to: datetime('2026-11-01T00:00:00Z'),
          recorded_at: datetime('2026-10-02T10:00:00Z'), ended_at: datetime('2026-11-12T14:50:00Z')})-[:ABOUT]->(l)
  CREATE (oldMail:Fact {id: 'f2', predicate: 'email', object: 'chloe.laurent@kestrel-logistics.example', source: 'email signature',
          valid_from: datetime('2024-03-01T00:00:00Z'), valid_to: datetime('2026-11-01T00:00:00Z'),
          recorded_at: datetime('2026-10-02T10:00:00Z'), ended_at: datetime('2026-11-12T14:50:00Z')})-[:ABOUT]->(l)
  CREATE (city:Fact {id: 'f3', predicate: 'lives_in', object: 'Lyon', source: 'email signature',
          valid_from: datetime('2024-03-01T00:00:00Z'), recorded_at: datetime('2026-10-02T10:00:00Z')})-[:ABOUT]->(l)
  CREATE (r1)-[:TOUCHED {tool: 'facts_assert', at: datetime('2026-10-02T10:00:00Z')}]->(kestrel)
  CREATE (r1)-[:TOUCHED {tool: 'facts_assert', at: datetime('2026-10-02T10:00:00Z')}]->(oldMail)
  CREATE (r1)-[:TOUCHED {tool: 'facts_assert', at: datetime('2026-10-02T10:00:00Z')}]->(city)

  // A role recorded wrong, then corrected: a mistake, not a change.
  CREATE (badRole:Fact {id: 'f4', predicate: 'role', object: 'Head of sales', source: 'a guess',
          valid_from: datetime('2024-03-01T00:00:00Z'), recorded_at: datetime('2026-10-02T10:00:00Z'),
          superseded_at: datetime('2026-10-20T09:00:00Z')})-[:ABOUT]->(l)
  CREATE (role:Fact {id: 'f5', predicate: 'role', object: 'Head of purchasing', source: 'call notes',
          valid_from: datetime('2024-03-01T00:00:00Z'), recorded_at: datetime('2026-10-20T09:00:00Z')})-[:ABOUT]->(l)
  CREATE (role)-[:REPLACES {how: 'correction'}]->(badRole)
  CREATE (r1)-[:TOUCHED {tool: 'facts_assert', at: datetime('2026-10-02T10:00:00Z')}]->(badRole)

  // Oct 15: Bruno writes to her as "Head of sales" — what the memory said then.
  CREATE (bruno)-[:RAN]->(r0:AgentRun {id: 'r0', at: datetime('2026-10-15T11:00:00Z')})
  CREATE (r0)-[:TOUCHED {tool: 'email_send', at: datetime('2026-10-15T11:00:00Z')}]->(l)

  // Nov 10: Bruno acts on what the memory says.
  CREATE (bruno)-[:RAN]->(r2:AgentRun {id: 'r2', at: datetime('2026-11-10T14:30:00Z')})
  CREATE (r2)-[:TOUCHED {tool: 'email_send', at: datetime('2026-11-10T14:30:00Z')}]->(l)

  // Nov 12: her mail arrives; Anna records the move as a change dated Nov 1.
  CREATE (anna)-[:RAN]->(r3:AgentRun {id: 'r3', at: datetime('2026-11-12T14:50:00Z')})
  CREATE (brightwater:Fact {id: 'f6', predicate: 'works_at', object: 'Brightwater', source: 'her email of Nov 12',
          valid_from: datetime('2026-11-01T00:00:00Z'), recorded_at: datetime('2026-11-12T14:50:00Z')})-[:ABOUT]->(l)
  CREATE (newMail:Fact {id: 'f7', predicate: 'email', object: 'chloe@brightwater.example', source: 'her email of Nov 12',
          valid_from: datetime('2026-11-01T00:00:00Z'), recorded_at: datetime('2026-11-12T14:50:00Z')})-[:ABOUT]->(l)
  CREATE (brightwater)-[:REPLACES {how: 'change'}]->(kestrel), (newMail)-[:REPLACES {how: 'change'}]->(oldMail)
  CREATE (r3)-[:TOUCHED {tool: 'facts_assert', at: datetime('2026-11-12T14:50:00Z')}]->(brightwater)
  CREATE (r3)-[:TOUCHED {tool: 'facts_assert', at: datetime('2026-11-12T14:50:00Z')}]->(newMail)
`);

// ── 1 · As of a moment: true, believed, or both ─────────────────────
await recipe("1 · Chloé as of Nov 10, 14:30 — known, stale, or not yet known", `
  MATCH (p:Person {id: $person})<-[:ABOUT]-(f:Fact)
  WITH f, datetime($t) AS t
  WITH f,
    f.superseded_at IS NULL AND f.valid_from <= t AND (f.valid_to IS NULL OR f.valid_to > t) AS trueThen,
    f.recorded_at <= t AND (f.superseded_at IS NULL OR f.superseded_at > t)
      AND (f.ended_at IS NULL OR f.ended_at > t) AS believedThen
  WHERE trueThen OR believedThen
  RETURN f.predicate AS predicate, f.object AS value,
    CASE WHEN trueThen AND believedThen THEN 'known'
         WHEN believedThen THEN 'STALE' ELSE 'not yet known' END AS state
  ORDER BY predicate, state`, { person: "chloe", t: "2026-11-10T14:30:00Z" });

// ── 2 · What the memory learned in a window ─────────────────────────
await recipe("2 · What changed in the memory between Nov 11 and Nov 13", `
  MATCH (f:Fact)-[:ABOUT]->(p:Person)
  WITH p, f, datetime($from) AS a, datetime($to) AS b
  WITH p, f, [e IN [
      CASE WHEN f.recorded_at >= a AND f.recorded_at < b THEN {at: f.recorded_at, what: 'learned'} END,
      CASE WHEN f.ended_at >= a AND f.ended_at < b THEN {at: f.ended_at, what: 'learned it ended'} END,
      CASE WHEN f.superseded_at >= a AND f.superseded_at < b THEN {at: f.superseded_at, what: 'found it was wrong'} END
    ] WHERE e IS NOT NULL] AS events
  UNWIND events AS e
  RETURN e.at AS at, p.name AS who, e.what AS what, f.predicate + ' = ' + f.object AS fact
  ORDER BY at, what`, { from: "2026-11-11T00:00:00Z", to: "2026-11-13T00:00:00Z" });

// ── 3 · Why did you do that? ─────────────────────────────────────────
await recipe("3 · Why did Bruno write what he wrote? Late information, or a wrong belief?", `
  MATCH (agent:Agent {id: $agent})-[:RAN]->(:AgentRun)-[act:TOUCHED]->(p:Person)
  WHERE act.tool ENDS WITH '_send'
  MATCH (p)<-[:ABOUT]-(held:Fact)
  WHERE held.recorded_at <= act.at
    AND (held.ended_at IS NULL OR held.ended_at > act.at)
    AND (held.superseded_at IS NULL OR held.superseded_at > act.at)
    AND ((held.valid_to IS NOT NULL AND held.valid_to <= act.at) OR held.superseded_at IS NOT NULL)
  OPTIONAL MATCH (truth:Fact)-[how:REPLACES]->(held)
  OPTIONAL MATCH (writer:Agent)-[:RAN]->(:AgentRun)-[:TOUCHED]->(held)
  RETURN agent.name AS agent, act.at AS acted_at, held.predicate AS predicate,
    held.object AS believed, writer.name + ' from ' + held.source AS written_by,
    truth.object AS truth,
    CASE how.how WHEN 'change' THEN 'late information' WHEN 'correction' THEN 'wrong belief' END AS verdict,
    // A change: the world moved before the act. A correction: it was never true.
    CASE how.how WHEN 'change' THEN duration.inDays(truth.valid_from, act.at).days END AS true_days_before,
    duration.inDays(act.at, coalesce(held.superseded_at, truth.recorded_at)).days AS learned_days_after
  ORDER BY acted_at, predicate`, { agent: "bruno" });

// ── 4 · Every action on a stale belief, across the memory ───────────
await recipe("4 · Audit: every action any agent took while holding a stale belief", `
  MATCH (a:Agent)-[:RAN]->(:AgentRun)-[act:TOUCHED]->(p:Person)<-[:ABOUT]-(f:Fact)
  WHERE f.recorded_at <= act.at AND (f.ended_at IS NULL OR f.ended_at > act.at)
    AND (f.superseded_at IS NULL OR f.superseded_at > act.at)
    AND ((f.valid_to IS NOT NULL AND f.valid_to <= act.at) OR f.superseded_at IS NOT NULL)
  RETURN a.name AS agent, act.at AS at, act.tool AS action, p.name AS on, collect(f.predicate + ' = ' + f.object) AS stale_beliefs
  ORDER BY at`);

// ── 5 · The history of one thing ────────────────────────────────────
await recipe("5 · Where has Chloé worked, as the memory has it now — the REPLACES chain", `
  MATCH (p:Person {id: $person})<-[:ABOUT]-(latest:Fact {predicate: $predicate})
  WHERE NOT EXISTS { MATCH (:Fact)-[:REPLACES]->(latest) }
  MATCH path = (latest)-[:REPLACES*0..]->(older:Fact)
  RETURN older.object AS value, older.valid_from AS true_from, older.valid_to AS true_until,
    older.recorded_at AS recorded, length(path) AS steps_back
  ORDER BY steps_back DESC`, { person: "chloe", predicate: "works_at" });
