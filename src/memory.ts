/**
 * Agent memory that knows *when* — and repairs what it got wrong — on Relate.
 *
 * Every belief is a (:Fact) with two timelines:
 *   valid_from / valid_to      when it was true in the world
 *   recorded_at / ended_at     when the memory learned it, and when it learned it had stopped being true
 *   superseded_at              when it was found to be a mistake (it never was true)
 * and the graph around it says who wrote it, what replaced it, who relied on it,
 * what was built on top, and what came in that nobody connected:
 *
 *   (:Agent)-[:RAN]->(:Run)-[:WROTE]->(:Fact)-[:ABOUT]->(:Person)
 *   (:Fact)-[:REPLACES {how: 'change' | 'correction'}]->(:Fact)
 *   (:Run)-[:ACTED_ON {tool, at, summary, outbound}]->(:Person)
 *   (:Run)-[:RELIED_ON]->(:Fact)                      what an action rested on
 *   (:Run)-[:PRODUCED]->(:Output)<-[:USED]-(:Run)     work built on other work
 *   (:Fact)-[:HANDLE]->(:Handle)<-[:FROM]-(:Signal)<-[:RECEIVED]-(:Run)
 *   (:Repair)-[:FIXES]->(:Run), -[:OF]->(old :Fact), -[:BECAUSE]->(new :Fact), -[:FOR]->(:Agent)
 *   (:Agent)-[:LEARNED]->(:Lesson)-[:FROM]->(:Run)<-... (:Run)-[:RECALLED]->(:Lesson)
 *
 * Nothing is deleted or overwritten: a change ends a fact, a correction
 * supersedes it, both keep the old one. That lets the memory answer
 * "what did you believe when you did that?" with one of three verdicts:
 *   wrong belief       it never was true (a correction)
 *   missed signal      the world changed, and the office had already received
 *                      evidence of it that nobody connected to the person
 *   late information   the world changed and nobody told the memory in time
 * and, when the truth lands, follow everything that rested on the old belief
 * (the ripple) and open a repair for each piece, for the agent who owns it.
 *
 * All times are ZONED DATETIME, compared inside the engine. Every call returns
 * the engine's own time for the statement (Relate's elapsedMs), and the last
 * statements are kept for the web view's engine panel.
 */

export type Row = Record<string, unknown>;
export interface Timed<T> { rows: T[]; ms: number }
export interface Statement { name: string; cypher: string; ms: number; rows: number; at: string }

/**
 * One Relate database, however it is reached: the native embedded client
 * under Node (`engine-native.ts`) or the WebAssembly build in a browser
 * (`engine-wasm.ts`). The memory is the same Cypher on either.
 */
export interface Engine {
  /** Which build answers: shown in the views. */
  readonly name: string;
  run(cypher: string, params: Record<string, unknown>): Promise<{ rows: Row[]; ms: number; plan?: unknown }>;
  /** Write what is in memory to the store's files; a no-op where there are none. */
  checkpoint(): void;
}

/** An ISO instant, or anything Date understands. */
export type When = string | Date;
const iso = (t: When | undefined | null) => (t == null ? null : new Date(t).toISOString());
const uid = (p: string) => `${p}-${globalThis.crypto.randomUUID().slice(0, 8)}`;

/** Turn Relate temporal values (objects from the native client, strings from WASM) into one ISO form; leave the rest alone. */
const ISO_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;
export function plain(v: unknown): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "bigint") return Number(v);
  if (typeof v === "string" && ISO_INSTANT.test(v)) return new Date(v).toISOString();
  if (Array.isArray(v)) return v.map(plain);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if ("year" in o && "month" in o && "day" in o && "hour" in o) {
      const n = (x: unknown) => Number(x);
      const d = Date.UTC(n(o.year), n(o.month) - 1, n(o.day), n(o.hour), n(o.minute), n(o.second), Math.floor(n(o.nanosecond ?? 0) / 1e6));
      return new Date(d - n(o.offsetSeconds ?? 0) * 1000).toISOString();
    }
    if ("days" in o && "months" in o && "seconds" in o) return { months: Number(o.months), days: Number(o.days), seconds: Number(o.seconds) };
    if (o.kind === "node" || o.kind === "relationship") return o;
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(o)) out[k] = plain(x);
    return out;
  }
  return v;
}

const SCHEMA = [
  "CREATE CONSTRAINT person_id IF NOT EXISTS FOR (p:Person) REQUIRE p.id IS UNIQUE",
  "CREATE CONSTRAINT agent_id IF NOT EXISTS FOR (a:Agent) REQUIRE a.id IS UNIQUE",
  "CREATE CONSTRAINT run_id IF NOT EXISTS FOR (r:Run) REQUIRE r.id IS UNIQUE",
  "CREATE CONSTRAINT fact_id IF NOT EXISTS FOR (f:Fact) REQUIRE f.id IS UNIQUE",
  "CREATE CONSTRAINT lesson_id IF NOT EXISTS FOR (l:Lesson) REQUIRE l.id IS UNIQUE",
  "CREATE CONSTRAINT output_id IF NOT EXISTS FOR (o:Output) REQUIRE o.id IS UNIQUE",
  "CREATE CONSTRAINT signal_id IF NOT EXISTS FOR (s:Signal) REQUIRE s.id IS UNIQUE",
  "CREATE CONSTRAINT handle_value IF NOT EXISTS FOR (h:Handle) REQUIRE h.value IS UNIQUE",
  "CREATE CONSTRAINT repair_id IF NOT EXISTS FOR (r:Repair) REQUIRE r.id IS UNIQUE",
];

/** Predicates whose value is a way to reach someone: they become shared (:Handle) nodes. */
export const HANDLE_PREDICATES = ["email", "phone", "handle"];

/** The fact is held (believed) at t: learned by then, not yet ended or found wrong. */
const BELIEVED = (f: string, t: string) =>
  `(${f}.recorded_at <= ${t} AND (${f}.ended_at IS NULL OR ${f}.ended_at > ${t}) AND (${f}.superseded_at IS NULL OR ${f}.superseded_at > ${t}))`;
/** The fact is true in the world at t. A superseded fact never was. */
const TRUE = (f: string, t: string) =>
  `(${f}.superseded_at IS NULL AND ${f}.valid_from <= ${t} AND (${f}.valid_to IS NULL OR ${f}.valid_to > ${t}))`;
/** Held at t but already untrue: the world had moved, or it never was so. */
const STALE = (f: string, t: string) =>
  `(${BELIEVED(f, t)} AND ((${f}.valid_to IS NOT NULL AND ${f}.valid_to <= ${t}) OR ${f}.superseded_at IS NOT NULL))`;

/**
 * The track record of a source for one kind of fact, as the memory knew it at
 * t: of the facts it wrote from that source about that predicate, how many it
 * had learned were changed or wrong, how late it found out, and how long they
 * tended to stay true after being filed. Only what was recorded by t counts,
 * so the record is honest about what an agent *could* have known then.
 * Expects `o` (the facts of the group) and `t` in scope; aggregates them.
 */
const TRACK = `count(o) AS n,
  count(CASE WHEN o.ended_at <= t THEN 1 END) AS changed,
  count(CASE WHEN o.superseded_at <= t THEN 1 END) AS wrong,
  avg(CASE WHEN o.ended_at <= t THEN duration.inDays(o.valid_to, o.ended_at).days END) AS late_days,
  percentileDisc(CASE WHEN o.ended_at <= t THEN
    CASE WHEN o.valid_to > o.recorded_at THEN duration.inDays(o.recorded_at, o.valid_to).days ELSE 0 END END, 0.5) AS stale_after_days`;
/** Smoothed share of a source's facts that held up: (kept + 1) / (n + 2). */
const SCORE = (n: string, changed: string, wrong: string) =>
  `round(100.0 * (${n} - ${changed} - ${wrong} + 1) / (${n} + 2)) / 100.0`;
/** Below this many facts a record is too thin to warn on. */
export const TRUST_MIN_FACTS = 3;

export interface TrackRecord {
  source: string; predicate: string; n: number; changed: number; wrong: number;
  late_days: number | null; stale_after_days: number | null; trust: number;
}

/** A Kaplan–Meier curve: the share of a source's facts still true `t` days after being filed. */
export interface Survival {
  source: string; predicate: string; n: number; events: number;
  curve: Array<{ t: number; s: number }>;
}

/**
 * What the memory's own record of use says about a source: every time an agent
 * relied on one of its facts (RELIED_ON) or checked one (VERIFIED), and whether
 * it turned out already untrue at that moment, as known now. The first use of
 * a fact tests whether the source got it right; each later use tests only the
 * days since the previous one, because a use that went through proved it then.
 */
export interface UseRecord {
  source: string; predicate: string;
  first_uses: number; first_stale: number;
  later_uses: number; later_stale: number; later_days: number;
}

/** Days after a use before its outcome counts: a bounce takes a few days to come back and be recorded. */
export const USE_SETTLE_DAYS = 14;

/**
 * Chance a belief is already untrue at this use, from the record of use: on
 * a first use, how often this source's facts were already wrong or outdated
 * when first relied on; then the rate at which facts of this kind went stale
 * per day between uses (exponential, pooled over sources), over `days` since
 * the fact was last proven (filed, used, or checked). Smoothed toward the
 * pooled rate when a source has few uses.
 */
export function assessUse(records: UseRecord[], a: { source: string; predicate: string; first: boolean; days: number }): { risk: number; why: string } {
  const same = records.filter((r) => r.predicate === a.predicate);
  const rec = same.find((r) => r.source === a.source);
  const sum = (k: keyof UseRecord) => same.reduce((s, r) => s + (r[k] as number), 0);
  const laterStale = sum("later_stale"), laterDays = sum("later_days");
  // Exposure-weighted rate per day, with a weak prior of one event per three years of exposure.
  const rate = (laterStale + 1) / (laterDays + 3 * 365);
  const pct = (x: number) => `${(100 * x).toFixed(x < 0.1 ? 1 : 0)}%`;
  if (!a.first) {
    const risk = 1 - Math.exp(-rate * Math.max(0, a.days));
    const basis = sum("later_uses") ? `${laterStale} of ${sum("later_uses")} later uses found one gone` : "no later uses on record yet, so a prior of one in three years";
    return { risk, why: `it last went through ${a.days} days ago; ${a.predicate} facts go stale between uses at about ${pct(1 - Math.exp(-rate * 30))} a month (${basis})` };
  }
  // Pooled over this kind of fact, with a weak prior of 1 in 20 so a kind nobody has used yet starts low.
  const pooled = (sum("first_stale") + 1) / (sum("first_uses") + 20);
  const k = 10; // a source needs about ten first uses to move away from the pool
  const risk = ((rec?.first_stale ?? 0) + k * pooled) / ((rec?.first_uses ?? 0) + k);
  return { risk, why: `first use of ${/^[aeiou]/.test(a.predicate) ? "an" : "a"} ${a.predicate} from "${a.source}": ${rec?.first_stale ?? 0} of ${rec?.first_uses ?? 0} first uses of this source found it already untrue` };
}
export const riskOfUse = (records: UseRecord[], a: Parameters<typeof assessUse>[1]) => assessUse(records, a).risk;

/**
 * Check before acting when a wrong action costs more than this many checks
 * times the chance it is wrong: the threshold is 1 / ratio. 10 is the
 * experiment's default (experiment/run.ts), where the record of use was the
 * only model that beat never checking.
 */
export const CHECK_COST_RATIO = 10;

/** Chance that a belief `age` days old, not yet known to have changed, already has: 1 − S(age). */
export function riskAt(curve: Survival["curve"] | undefined, age: number): number {
  let s = 1;
  for (const p of curve ?? []) { if (p.t > age) break; s = p.s; }
  return 1 - s;
}

export interface Belief {
  id: string; predicate: string; value: string; source: string; written_by: string | null; age_days: number;
  record: TrackRecord;
  /** From the record of use: is this the first time it is relied on, how long since it last went through, and the chance it is already untrue. */
  use: { first: boolean; since_proof_days: number; risk: number; why: string };
  /** Set when the risk is worth a check at CHECK_COST_RATIO. */
  check: string | null;
}

export interface Explanation {
  agent: string; run: string; acted_at: string; tool: string; summary: string; person: string;
  predicate: string; believed: string; written_by: string | null; source: string; truth: string | null;
  verdict: "wrong belief" | "missed signal" | "late information" | "not yet known to be wrong";
  true_days_before: number | null; learned_days_after: number | null;
  signal: string | null; signal_at: string | null; signal_received_by: string | null; signal_days_before: number | null;
  /** The source's record as the memory knew it when the agent acted. */
  record_then: TrackRecord;
}

export interface Repair {
  id: string; status: string; depth: number; at: string; via: string; agent: string; run: string; task: string;
  was: string[]; now: string[]; actions: Array<{ tool: string; summary: string; at: string; person: string }>;
  outputs: Array<{ kind: string; summary: string }>; used: string[]; note: string | null; suggestion: string;
}

export class Memory {
  readonly engine: Engine;
  readonly log: Statement[] = [];
  /** Bumped on every write, so a viewer can tell when to refresh. */
  version = 0;

  private constructor(engine: Engine) { this.engine = engine; }

  /** Under Node: `path` is a directory or a single `.rl` file (kept between runs), or ":memory:". */
  static async open(path = ":memory:"): Promise<Memory> {
    const { nativeEngine } = await import("./engine-native.ts");
    return Memory.on(nativeEngine(path));
  }

  /** On any engine, e.g. Relate's WebAssembly build in a browser. */
  static async on(engine: Engine): Promise<Memory> {
    const m = new Memory(engine);
    for (const q of SCHEMA) await engine.run(q, {});
    return m;
  }

  /** Write what is in memory to the store's files (a no-op for ":memory:"). */
  checkpoint() { this.engine.checkpoint(); }

  /** Run one statement, keep its engine time. */
  async q<T = Row>(name: string, cypher: string, params: Record<string, unknown> = {}, write = false): Promise<Timed<T>> {
    const r = await this.engine.run(cypher, params);
    const rows = r.rows.map((x) => plain(x) as T);
    this.log.unshift({ name, cypher: cypher.replace(/^\n+/, "").replace(/\s+$/, ""), ms: r.ms, rows: rows.length, at: new Date().toISOString() });
    this.log.length = Math.min(this.log.length, 50);
    if (write) this.version++;
    return { rows, ms: r.ms };
  }

  /** PROFILE a read: the engine's plan, with rows and db hits per operator. */
  async profile(cypher: string, params: Record<string, unknown> = {}) {
    const r = await this.engine.run(`PROFILE ${cypher}`, params);
    return { ms: r.ms, plan: r.plan };
  }

  /**
   * What a read costs in the engine: runs `fn` on this memory, and every
   * statement it makes is run once plain (for its time) and once under
   * PROFILE (for the work: db hits and rows read). Nothing is logged.
   */
  async cost(fn: (m: Memory) => Promise<unknown>) {
    const tally = { queries: 0, ms: 0, db_hits: 0, cypher: [] as string[] };
    const hits = (n: any): number => !n ? 0 : (n.actual?.db_hits ?? 0) + (n.children ?? []).reduce((s: number, c: unknown) => s + hits(c), 0);
    const m = Object.create(this) as Memory;
    m.q = async <T = Row>(_name: string, cypher: string, params: Record<string, unknown> = {}): Promise<Timed<T>> => {
      const r = await this.engine.run(cypher, params);
      const p = await this.engine.run(`PROFILE ${cypher}`, params);
      tally.queries++; tally.ms += r.ms; tally.db_hits += hits((p.plan as any)?.root);
      const text = cypher.replace(/^\n+/, "").replace(/\s+$/, "");
      if (!tally.cypher.includes(text)) tally.cypher.push(text);
      return { rows: r.rows.map((x) => plain(x) as T), ms: r.ms };
    };
    await fn(m);
    return tally;
  }

  async isEmpty(): Promise<boolean> {
    const { rows } = await this.q<{ n: number }>("count", "MATCH (n) RETURN count(n) AS n");
    return rows[0].n === 0;
  }

  // ── Writing ─────────────────────────────────────────────────────────

  /** `example`: one of the page's worked examples, with its place in the list and what it is about in a few words. */
  async person(id: string, name: string, example?: { n: number; about: string }) {
    await this.q("person", "MERGE (p:Person {id: $id}) ON CREATE SET p.name = $name", { id, name }, true);
    if (example) await this.q("person · example", "MATCH (p:Person {id: $id}) SET p.example = $n, p.about = $about", { id, ...example }, true);
    return id;
  }

  async agent(id: string, name: string, role = "") {
    await this.q("agent", "MERGE (a:Agent {id: $id}) ON CREATE SET a.name = $name, a.role = $role", { id, name, role }, true);
    return id;
  }

  /** One agent run: everything it writes, does, receives or produces hangs from it. */
  async run(agent: string, at: When, task: string, id = uid("run")) {
    const { rows } = await this.q("run", `
      MATCH (a:Agent {id: $agent})
      CREATE (a)-[:RAN]->(r:Run {id: $id, at: datetime($at), task: $task})
      RETURN r.id AS id`, { agent, id, at: iso(at), task }, true);
    if (!rows.length) throw new Error(`no agent ${agent}`);
    return id;
  }

  /** A value that reaches someone (an address, a phone) is a node shared by every fact and signal that carries it. */
  private async linkHandle(fact: string) {
    await this.q("handle", `
      MATCH (f:Fact {id: $fact}) WHERE f.predicate IN $preds
      MERGE (h:Handle {value: toLower(f.object)})
      MERGE (f)-[:HANDLE]->(h)`, { fact, preds: HANDLE_PREDICATES }, true);
  }

  /** A new belief about a person, written by a run. */
  async assert(a: { run: string; person: string; predicate: string; object: string; source: string; validFrom?: When; recordedAt?: When; id?: string }) {
    const id = a.id ?? uid("fact");
    const { rows } = await this.q<{ id: string }>("assert", `
      MATCH (r:Run {id: $run}), (p:Person {id: $person})
      CREATE (r)-[:WROTE]->(f:Fact {id: $id, predicate: $predicate, object: $object, source: $source,
        valid_from: datetime(coalesce($validFrom, $recordedAt)), recorded_at: datetime($recordedAt)})-[:ABOUT]->(p)
      RETURN f.id AS id`,
      { id, run: a.run, person: a.person, predicate: a.predicate, object: a.object, source: a.source,
        validFrom: iso(a.validFrom), recordedAt: iso(a.recordedAt ?? new Date()) }, true);
    if (!rows.length) throw new Error(`no run ${a.run} or person ${a.person}`);
    await this.linkHandle(id);
    return id;
  }

  /**
   * The world changed: `fact` was true and stopped being true at `validFrom`.
   * The old fact is ended (not deleted), the new one REPLACES it, and the
   * ripple opens a repair for everything that rested on the old one.
   */
  async change(a: { run: string; fact: string; object: string; source: string; validFrom: When; recordedAt?: When; id?: string }) {
    const id = a.id ?? uid("fact");
    const { rows } = await this.q<{ id: string }>("change", `
      MATCH (r:Run {id: $run}), (old:Fact {id: $fact})-[:ABOUT]->(p:Person)
      WHERE old.ended_at IS NULL AND old.superseded_at IS NULL
      SET old.valid_to = datetime($validFrom), old.ended_at = datetime($recordedAt)
      CREATE (r)-[:WROTE]->(f:Fact {id: $id, predicate: old.predicate, object: $object, source: $source,
        valid_from: datetime($validFrom), recorded_at: datetime($recordedAt)})-[:ABOUT]->(p)
      CREATE (f)-[:REPLACES {how: 'change'}]->(old)
      RETURN f.id AS id`,
      { id, run: a.run, fact: a.fact, object: a.object, source: a.source, validFrom: iso(a.validFrom), recordedAt: iso(a.recordedAt ?? new Date()) }, true);
    if (!rows.length) throw new Error(`fact ${a.fact} is not a current belief (or run ${a.run} does not exist)`);
    await this.linkHandle(id);
    await this.ripple(a.fact, id);
    return id;
  }

  /**
   * The memory was wrong: `fact` never was true. It is superseded, the right
   * value REPLACES it with the same validity, and the ripple runs.
   */
  async correct(a: { run: string; fact: string; object: string; source: string; recordedAt?: When; id?: string }) {
    const id = a.id ?? uid("fact");
    const { rows } = await this.q<{ id: string }>("correct", `
      MATCH (r:Run {id: $run}), (old:Fact {id: $fact})-[:ABOUT]->(p:Person)
      WHERE old.ended_at IS NULL AND old.superseded_at IS NULL
      SET old.superseded_at = datetime($recordedAt)
      CREATE (r)-[:WROTE]->(f:Fact {id: $id, predicate: old.predicate, object: $object, source: $source,
        valid_from: old.valid_from, recorded_at: datetime($recordedAt)})-[:ABOUT]->(p)
      CREATE (f)-[:REPLACES {how: 'correction'}]->(old)
      RETURN f.id AS id`,
      { id, run: a.run, fact: a.fact, object: a.object, source: a.source, recordedAt: iso(a.recordedAt ?? new Date()) }, true);
    if (!rows.length) throw new Error(`fact ${a.fact} is not a current belief (or run ${a.run} does not exist)`);
    await this.linkHandle(id);
    await this.ripple(a.fact, id);
    return id;
  }

  /**
   * Something an agent did about a person. Outbound actions (a mail sent, a
   * meeting booked) are the decisions `explain` and `audit` judge. Each one
   * records what it RELIED_ON: the facts named in `reliedOn`, or by default
   * every belief about the person held at that moment.
   */
  async act(a: { run: string; person: string; tool: string; summary: string; at?: When; outbound?: boolean; reliedOn?: string[] }) {
    const at = iso(a.at ?? new Date());
    const outbound = a.outbound ?? true;
    const { rows } = await this.q("act", `
      MATCH (r:Run {id: $run}), (p:Person {id: $person})
      CREATE (r)-[:ACTED_ON {tool: $tool, summary: $summary, at: datetime($at), outbound: $outbound}]->(p)
      RETURN r.id AS id`,
      { run: a.run, person: a.person, tool: a.tool, summary: a.summary, at, outbound }, true);
    if (!rows.length) throw new Error(`no run ${a.run} or person ${a.person}`);
    if (outbound) {
      await this.q("act · relied on", `
        MATCH (r:Run {id: $run}), (p:Person {id: $person})<-[:ABOUT]-(f:Fact)
        WITH r, f, datetime($at) AS t
        WHERE CASE WHEN $relied IS NULL THEN ${BELIEVED("f", "t")} ELSE f.id IN $relied END
        MERGE (r)-[u:RELIED_ON]->(f) ON CREATE SET u.at = t`, { run: a.run, person: a.person, at, relied: a.reliedOn ?? null }, true);
    }
    return at;
  }

  /** The run checked a belief against the world (asked, called, looked it up) before relying on it. */
  async verify(a: { run: string; fact: string; at?: When }) {
    const at = iso(a.at ?? new Date());
    await this.q("verify", `
      MATCH (r:Run {id: $run}), (f:Fact {id: $fact})
      CREATE (r)-[:VERIFIED {at: datetime($at)}]->(f)`, { run: a.run, fact: a.fact, at }, true);
    return at;
  }

  /** Something the run made that other runs may build on (a proposal, a forecast, an invoice). */
  async produce(a: { run: string; kind: string; summary: string; id?: string }) {
    const id = a.id ?? uid("out");
    const { rows } = await this.q("produce", `
      MATCH (r:Run {id: $run})
      CREATE (r)-[:PRODUCED]->(o:Output {id: $id, kind: $kind, summary: $summary, at: r.at})
      RETURN o.id AS id`, { run: a.run, id, kind: a.kind, summary: a.summary }, true);
    if (!rows.length) throw new Error(`no run ${a.run}`);
    return id;
  }

  /** The run built on another run's output. */
  async use(a: { run: string; output: string }) {
    const { rows } = await this.q("use", `
      MATCH (r:Run {id: $run}), (o:Output {id: $output})
      MERGE (r)-[:USED]->(o) RETURN o.id AS id`, a, true);
    if (!rows.length) throw new Error(`no run ${a.run} or output ${a.output}`);
  }

  /**
   * Something that came in (a mail, a call) from an address or number. With
   * `person`, it was connected to someone; without, it sits on its handle,
   * where `explain` can still find it later.
   */
  async signal(a: { run: string; from: string; summary: string; at?: When; person?: string; id?: string }) {
    const id = a.id ?? uid("sig");
    const { rows } = await this.q("signal", `
      MATCH (r:Run {id: $run})
      CREATE (r)-[:RECEIVED]->(s:Signal {id: $id, at: datetime($at), summary: $summary})
      MERGE (h:Handle {value: toLower($from)})
      CREATE (s)-[:FROM]->(h)
      WITH s
      OPTIONAL MATCH (p:Person {id: $person})
      FOREACH (x IN CASE WHEN p IS NULL THEN [] ELSE [p] END | CREATE (s)-[:ABOUT]->(x))
      RETURN s.id AS id`,
      { run: a.run, id, from: a.from, summary: a.summary, at: iso(a.at ?? new Date()), person: a.person ?? null }, true);
    if (!rows.length) throw new Error(`no run ${a.run}`);
    return id;
  }

  /** What an agent takes away from a run, tied to that run. */
  async learn(a: { agent: string; run: string; text: string; predicate?: string; at?: When; id?: string }) {
    const id = a.id ?? uid("lesson");
    const { rows } = await this.q("learn", `
      MATCH (ag:Agent {id: $agent}), (r:Run {id: $run})
      CREATE (ag)-[:LEARNED]->(l:Lesson {id: $id, text: $text, predicate: $predicate, at: datetime($at)})-[:FROM]->(r)
      RETURN l.id AS id`,
      { id, agent: a.agent, run: a.run, text: a.text, predicate: a.predicate ?? null, at: iso(a.at ?? new Date()) }, true);
    if (!rows.length) throw new Error(`no agent ${a.agent} or run ${a.run}`);
    return id;
  }

  // ── The ripple ──────────────────────────────────────────────────────

  /**
   * The old belief is gone: follow everything that rested on it. Runs that
   * relied on it while it was already untrue (after the world changed, or ever
   * for a correction), then every run that built on what those produced, at
   * any depth, through one quantified path pattern. Each gets one repair,
   * assigned to the agent who ran it.
   */
  private async ripple(oldFact: string, newFact: string) {
    return this.q<{ repair: string; run: string; agent: string; depth: number }>("ripple", `
      MATCH (old:Fact {id: $old}), (new:Fact {id: $new})<-[:WROTE]-(fixer:Run)
      MATCH (old)<-[:RELIED_ON]-(r0:Run)
      WHERE old.superseded_at IS NOT NULL OR r0.at >= old.valid_to
      MATCH path = (r0)(()-[:PRODUCED]->(:Output)<-[:USED]-()){0,6}(r:Run)
      WITH old, new, fixer, r, r0, length(path) / 2 AS hops
      ORDER BY hops
      WITH old, new, fixer, r, min(hops) AS depth, head(collect(r0.id)) AS via
      MATCH (a:Agent)-[:RAN]->(r)
      MERGE (rep:Repair {id: 'repair-' + r.id + '-' + fixer.id})
        ON CREATE SET rep.status = 'open', rep.at = new.recorded_at, rep.depth = depth, rep.via = via
      MERGE (rep)-[:FIXES]->(r)
      MERGE (rep)-[:OF]->(old)
      MERGE (rep)-[:BECAUSE]->(new)
      MERGE (rep)-[:FOR]->(a)
      RETURN rep.id AS repair, r.id AS run, a.name AS agent, depth`, { old: oldFact, new: newFact }, true);
  }

  /** Open (or all) repairs, with what each run did and produced, and a suggestion. */
  async repairs(a: { status?: string; because?: string; person?: string } = {}) {
    const r = await this.q<Omit<Repair, "suggestion">>("repairs", `
      MATCH (rep:Repair)-[:FIXES]->(r:Run)<-[:RAN]-(a:Agent)
      WHERE ($status IS NULL OR rep.status = $status)
        AND ($because IS NULL OR EXISTS { (rep)-[:BECAUSE]->(:Fact {id: $because}) })
        AND ($person IS NULL OR EXISTS { (rep)-[:OF]->(:Fact)-[:ABOUT]->(:Person {id: $person}) })
      MATCH (rep)-[:OF]->(old:Fact), (rep)-[:BECAUSE]->(new:Fact)
      WITH rep, r, a, collect(DISTINCT old.predicate + ' = ' + old.object) AS was, collect(DISTINCT new.predicate + ' = ' + new.object) AS now
      RETURN rep.id AS id, rep.status AS status, rep.depth AS depth, rep.at AS at, rep.note AS note, rep.via AS via,
        a.name AS agent, r.id AS run, r.task AS task, was, now,
        [(r)-[x:ACTED_ON {outbound: true}]->(q:Person) | {tool: x.tool, summary: x.summary, at: x.at, person: q.name}] AS actions,
        [(r)-[:PRODUCED]->(o:Output) | {kind: o.kind, summary: o.summary}] AS outputs,
        [(r)-[:USED]->(u:Output) | u.summary] AS used
      ORDER BY at, via, depth, agent`,
      { status: a.status ?? null, because: a.because ?? null, person: a.person ?? null });
    const rows: Repair[] = r.rows.map((x) => {
      const was = x.was.join(", "), now = x.now.join(", ");
      const did = x.actions.map((y) => `${y.tool} "${y.summary}"`).join("; ");
      const made = x.outputs.map((y) => `${y.kind} "${y.summary}"`).join("; ");
      const suggestion = x.depth === 0
        ? `${x.agent}: redo ${did || made || x.task} — it relied on ${was}; now ${now}.`
        : `${x.agent}: recompute ${made || x.task} — built on ${x.used.map((u) => `"${u}"`).join(", ")}, which relied on ${was}.`;
      return { ...x, suggestion };
    });
    return { rows, ms: r.ms };
  }

  async resolveRepair(a: { repair: string; note: string; run?: string; at?: When }) {
    const { rows } = await this.q("resolve repair", `
      MATCH (rep:Repair {id: $repair})
      SET rep.status = 'done', rep.note = $note, rep.resolved_at = datetime($at)
      WITH rep
      OPTIONAL MATCH (r:Run {id: $run})
      FOREACH (x IN CASE WHEN r IS NULL THEN [] ELSE [r] END | MERGE (x)-[:RESOLVED]->(rep))
      RETURN rep.id AS id`, { repair: a.repair, note: a.note, run: a.run ?? null, at: iso(a.at ?? new Date()) }, true);
    if (!rows.length) throw new Error(`no repair ${a.repair}`);
  }

  // ── Reading ─────────────────────────────────────────────────────────

  /** Who writes to the memory: every agent, what it is for, and what it has done. */
  async cast() {
    return this.q<{ id: string; name: string; role: string; runs: number; wrote: number; sent: number; received: number; built: number }>("cast", `
      MATCH (a:Agent)
      RETURN a.id AS id, a.name AS name, a.role AS role,
        COUNT { (a)-[:RAN]->(:Run) } AS runs,
        COUNT { (a)-[:RAN]->(:Run)-[:WROTE]->(:Fact) } AS wrote,
        COUNT { (a)-[:RAN]->(:Run)-[:ACTED_ON {outbound: true}]->(:Person) } AS sent,
        COUNT { (a)-[:RAN]->(:Run)-[:RECEIVED]->(:Signal) } AS received,
        COUNT { (a)-[:RAN]->(:Run)-[:PRODUCED]->(:Output) } AS built
      ORDER BY sent DESC, name`);
  }

  async people() {
    return this.q<{ id: string; name: string; example: number | null; about: string | null; facts: number; actions: number }>("people", `
      MATCH (p:Person)
      RETURN p.id AS id, p.name AS name, p.example AS example, p.about AS about,
        COUNT { (p)<-[:ABOUT]-(:Fact) } AS facts, COUNT { (p)<-[:ACTED_ON]-(:Run) } AS actions,
        COLLECT { MATCH (p)<-[x:ACTED_ON]-(:Run) RETURN x.at ORDER BY x.at DESC LIMIT 1 } AS lastAct
      ORDER BY head(lastAct) DESC, name`);
  }

  /** What held for a person at moment t, and whether the memory knew it: known, stale, or not yet known. */
  async asOf(person: string, t: When) {
    return this.q<{ id: string; predicate: string; value: string; state: string; source: string; written_by: string | null }>("as of", `
      MATCH (p:Person {id: $person})<-[:ABOUT]-(f:Fact)
      WITH f, datetime($t) AS t
      WITH f, ${TRUE("f", "t")} AS trueThen, ${BELIEVED("f", "t")} AS believedThen
      WHERE trueThen OR believedThen
      OPTIONAL MATCH (w:Agent)-[:RAN]->(:Run)-[:WROTE]->(f)
      RETURN f.id AS id, f.predicate AS predicate, f.object AS value, f.source AS source, w.name AS written_by,
        CASE WHEN trueThen AND believedThen THEN 'known' WHEN believedThen THEN 'stale' ELSE 'not yet known' END AS state
      ORDER BY predicate, state`, { person, t: iso(t) });
  }

  /** Everything the memory learned, ended or found wrong between two moments. */
  async learnedBetween(from: When, to: When) {
    return this.q<{ at: string; who: string; what: string; fact: string; by: string | null }>("learned between", `
      MATCH (f:Fact)-[:ABOUT]->(p:Person)
      WITH p, f, datetime($from) AS a, datetime($to) AS b
      WITH p, f, [e IN [
          CASE WHEN f.recorded_at >= a AND f.recorded_at < b THEN {at: f.recorded_at, what: 'learned'} END,
          CASE WHEN f.ended_at >= a AND f.ended_at < b THEN {at: f.ended_at, what: 'learned it ended'} END,
          CASE WHEN f.superseded_at >= a AND f.superseded_at < b THEN {at: f.superseded_at, what: 'found it was wrong'} END
        ] WHERE e IS NOT NULL] AS events
      UNWIND events AS e
      OPTIONAL MATCH (w:Agent)-[:RAN]->(:Run)-[:WROTE]->(f)
      RETURN e.at AS at, p.name AS who, e.what AS what, f.predicate + ' = ' + f.object AS fact, w.name AS by
      ORDER BY at, what`, { from: iso(from), to: iso(to) });
  }

  /**
   * Why did the agent do that? For each outbound action, the beliefs it held
   * that were already untrue, who wrote them and from what, what replaced them,
   * and the verdict. A change becomes a *missed signal* when, between the world
   * changing and the action, the office received something from a handle that
   * the truth now carries — and never connected it to the person.
   */
  async explain(a: { agent?: string; person?: string; run?: string }) {
    return this.q<Explanation>("explain", `
      MATCH (ag:Agent)-[:RAN]->(r:Run)-[act:ACTED_ON {outbound: true}]->(p:Person)
      WHERE ($agent IS NULL OR ag.id = $agent) AND ($person IS NULL OR p.id = $person) AND ($run IS NULL OR r.id = $run)
      MATCH (p)<-[:ABOUT]-(held:Fact)
      WHERE ${STALE("held", "act.at")}
        // What the action rested on, when it says so; otherwise everything held about the person.
        AND (NOT EXISTS { (r)-[:RELIED_ON]->(:Fact) } OR EXISTS { (r)-[:RELIED_ON]->(held) })
      OPTIONAL MATCH (truth:Fact)-[how:REPLACES]->(held)
      OPTIONAL MATCH (w:Agent)-[:RAN]->(:Run)-[:WROTE]->(held)
      CALL (p, held, act, how) {
        OPTIONAL MATCH (p)<-[:ABOUT]-(:Fact)-[:HANDLE]->(:Handle)<-[:FROM]-(sig:Signal)<-[:RECEIVED]-(:Run)<-[:RAN]-(rx:Agent)
        WHERE how.how = 'change' AND sig.at < act.at AND sig.at >= held.valid_to AND NOT EXISTS { (sig)-[:ABOUT]->(p) }
        RETURN sig, rx ORDER BY sig.at LIMIT 1
      }
      CALL (held, act) {
        MATCH (o:Fact {predicate: held.predicate}) WITH o, act.at AS t
        WHERE o.source = held.source AND o.recorded_at <= t
        RETURN ${TRACK}
      }
      RETURN ag.name AS agent, r.id AS run, act.at AS acted_at, act.tool AS tool, act.summary AS summary, p.name AS person,
        held.predicate AS predicate, held.object AS believed, w.name AS written_by, held.source AS source,
        truth.object AS truth,
        CASE WHEN how.how = 'correction' THEN 'wrong belief'
             WHEN sig IS NOT NULL THEN 'missed signal'
             WHEN how.how = 'change' THEN 'late information'
             ELSE 'not yet known to be wrong' END AS verdict,
        CASE how.how WHEN 'change' THEN duration.inDays(truth.valid_from, act.at).days END AS true_days_before,
        CASE WHEN truth IS NOT NULL THEN duration.inDays(act.at, coalesce(held.superseded_at, truth.recorded_at)).days END AS learned_days_after,
        sig.summary AS signal, sig.at AS signal_at, rx.name AS signal_received_by,
        CASE WHEN sig IS NOT NULL THEN duration.inDays(sig.at, act.at).days END AS signal_days_before,
        {source: held.source, predicate: held.predicate, n: n, changed: changed, wrong: wrong, late_days: late_days,
         stale_after_days: stale_after_days, trust: ${SCORE("n", "changed", "wrong")}} AS record_then
      ORDER BY acted_at, predicate`,
      { agent: a.agent ?? null, person: a.person ?? null, run: a.run ?? null });
  }

  /** Every outbound action any agent took while holding a belief that was already untrue. One traversal. */
  async audit() {
    return this.q<{ agent: string; at: string; tool: string; on: string; stale: string[]; late: number; wrong: number; repairs_open: number }>("audit", `
      MATCH (a:Agent)-[:RAN]->(r:Run)-[act:ACTED_ON {outbound: true}]->(p:Person)<-[:ABOUT]-(f:Fact)
      WHERE ${STALE("f", "act.at")}
        AND (NOT EXISTS { (r)-[:RELIED_ON]->(:Fact) } OR EXISTS { (r)-[:RELIED_ON]->(f) })
      RETURN a.name AS agent, act.at AS at, act.tool AS tool, p.name AS on,
        collect(f.predicate + ' = ' + f.object) AS stale,
        sum(CASE WHEN f.superseded_at IS NULL THEN 1 ELSE 0 END) AS late,
        sum(CASE WHEN f.superseded_at IS NOT NULL THEN 1 ELSE 0 END) AS wrong,
        COUNT { (r)<-[:FIXES]-(:Repair {status: 'open'}) } AS repairs_open
      ORDER BY at`);
  }

  /** How one value evolved: the REPLACES chain back from what the memory holds now. */
  async history(person: string, predicate: string) {
    return this.q<{ value: string; how: string | null; true_from: string; true_until: string | null; recorded: string; ended: string | null; superseded: string | null; by: string | null; steps_back: number }>("history", `
      MATCH (p:Person {id: $person})<-[:ABOUT]-(latest:Fact {predicate: $predicate})
      WHERE NOT EXISTS { MATCH (:Fact)-[:REPLACES]->(latest) }
      MATCH path = (latest)-[:REPLACES*0..]->(older:Fact)
      OPTIONAL MATCH (older)<-[how:REPLACES]-(:Fact)
      OPTIONAL MATCH (w:Agent)-[:RAN]->(:Run)-[:WROTE]->(older)
      RETURN older.object AS value, how.how AS how, older.valid_from AS true_from, older.valid_to AS true_until,
        older.recorded_at AS recorded, older.ended_at AS ended, older.superseded_at AS superseded, w.name AS by, length(path) AS steps_back
      ORDER BY steps_back DESC`, { person, predicate });
  }

  /**
   * How far each source can be trusted, per kind of fact, as the memory knew it
   * at `at`: learned from its own history of changes and corrections, not
   * configured. Scrub `at` back and the record shrinks to what was known then.
   */
  async trust(a: { at?: When; source?: string; predicate?: string } = {}) {
    return this.q<TrackRecord>("trust", `
      MATCH (o:Fact)
      WITH o, datetime($at) AS t
      WHERE o.recorded_at <= t AND ($source IS NULL OR o.source = $source) AND ($predicate IS NULL OR o.predicate = $predicate)
      WITH o.source AS source, o.predicate AS predicate, ${TRACK}
      RETURN source, predicate, n, changed, wrong, late_days, stale_after_days, ${SCORE("n", "changed", "wrong")} AS trust
      ORDER BY trust, n DESC, source, predicate`,
      { at: iso(a.at ?? new Date()), source: a.source ?? null, predicate: a.predicate ?? null });
  }

  /**
   * The record of use, per source and kind of fact, as known at `at` (see
   * `UseRecord`). Uses newer than USE_SETTLE_DAYS are left out: their outcome
   * may not be back yet. A fact stops counting after its first use that found
   * it untrue — after that the memory replaces it.
   */
  async useRecord(a: { at?: When; predicate?: string } = {}) {
    return this.q<UseRecord>("use record", `
      MATCH (o:Fact)
      WITH o, datetime($at) AS t
      WHERE o.recorded_at <= t AND ($predicate IS NULL OR o.predicate = $predicate)
      CALL (o, t) {
        MATCH (o)<-[u:RELIED_ON|VERIFIED]-(:Run)
        WHERE u.at <= t - duration({days: $settle})
        RETURN u.at AS ua ORDER BY ua
      }
      WITH o, t, collect(ua) AS uses
      WITH o, t, [i IN range(0, size(uses) - 1) |
        {at: uses[i], prev: CASE WHEN i = 0 THEN o.recorded_at ELSE uses[i - 1] END, first: i = 0}] AS us
      UNWIND us AS u
      WITH o, u, (o.superseded_at <= t) OR (o.ended_at <= t AND o.valid_to <= u.at) AS stale,
        (o.superseded_at <= t) OR (o.ended_at <= t AND o.valid_to <= u.prev) AS staleBefore
      WHERE u.first OR NOT coalesce(staleBefore, false)
      WITH o.source AS source, o.predicate AS predicate, u, coalesce(stale, false) AS stale
      RETURN source, predicate,
        count(CASE WHEN u.first THEN 1 END) AS first_uses,
        count(CASE WHEN u.first AND stale THEN 1 END) AS first_stale,
        count(CASE WHEN NOT u.first THEN 1 END) AS later_uses,
        count(CASE WHEN NOT u.first AND stale THEN 1 END) AS later_stale,
        sum(CASE WHEN u.first THEN 0 ELSE duration.inDays(u.prev, u.at).days END) AS later_days
      ORDER BY source, predicate`,
      { at: iso(a.at ?? new Date()), predicate: a.predicate ?? null, settle: USE_SETTLE_DAYS });
  }

  /**
   * How long each source's facts stay true, as the memory knew it at `at`: a
   * Kaplan–Meier estimate per source and kind of fact, in one statement.
   * A fact found changed is an event at the age it stopped being true (0 if it
   * already had when filed); one found wrong is an event at 0; everything else
   * is censored at its current age — it has only been watched that long, which
   * is what the simple share in `trust` gets wrong.
   */
  async survival(a: { at?: When; source?: string; predicate?: string } = {}) {
    return this.q<Survival>("survival", `
      MATCH (o:Fact)
      WITH o, datetime($at) AS t
      WHERE o.recorded_at <= t AND ($source IS NULL OR o.source = $source) AND ($predicate IS NULL OR o.predicate = $predicate)
      WITH o.source AS source, o.predicate AS predicate,
        CASE WHEN o.superseded_at <= t THEN 0
             WHEN o.ended_at <= t THEN CASE WHEN o.valid_to > o.recorded_at THEN duration.inDays(o.recorded_at, o.valid_to).days ELSE 0 END
             ELSE duration.inDays(o.recorded_at, t).days END AS d,
        (o.superseded_at <= t OR o.ended_at <= t) AS e
      WITH source, predicate, collect({d: d, e: coalesce(e, false)}) AS obs
      WITH source, predicate, obs, [x IN obs WHERE x.e | x.d] AS times
      UNWIND (CASE WHEN size(times) = 0 THEN [null] ELSE times END) AS ti
      WITH DISTINCT source, predicate, obs, ti
      WITH source, predicate, obs, ti,
        CASE WHEN ti IS NULL THEN 1.0 ELSE 1.0 - toFloat(size([x IN obs WHERE x.e AND x.d = ti])) / size([x IN obs WHERE x.d >= ti]) END AS f
      ORDER BY ti
      WITH source, predicate, obs, collect(CASE WHEN ti IS NULL THEN null ELSE {t: ti, f: f} END) AS steps
      RETURN source, predicate, size(obs) AS n, size([x IN obs WHERE x.e]) AS events,
        reduce(acc = {s: 1.0, curve: []}, st IN [x IN steps WHERE x IS NOT NULL] |
          {s: acc.s * st.f, curve: acc.curve + [{t: st.t, s: acc.s * st.f}]}).curve AS curve
      ORDER BY source, predicate`,
      { at: iso(a.at ?? new Date()), source: a.source ?? null, predicate: a.predicate ?? null });
  }

  /** What the memory holds about a person at a moment, with each source's record and when each belief last went through. */
  private beliefsAt(name: string, person: string, at: string) {
    return this.q<Omit<Belief, "check" | "use"> & { first: boolean; since_proof_days: number }>(name, `
      MATCH (p:Person {id: $person})<-[:ABOUT]-(f:Fact)
      WITH f, datetime($at) AS t
      WHERE ${BELIEVED("f", "t")}
      OPTIONAL MATCH (w:Agent)-[:RAN]->(:Run)-[:WROTE]->(f)
      CALL (f, t) {
        MATCH (o:Fact {predicate: f.predicate}) WHERE o.source = f.source AND o.recorded_at <= t
        RETURN ${TRACK}
      }
      CALL (f, t) {
        OPTIONAL MATCH (f)<-[u:RELIED_ON|VERIFIED]-(:Run) WHERE u.at <= t
        RETURN max(u.at) AS lastUse
      }
      RETURN f.id AS id, f.predicate AS predicate, lastUse IS NULL AS first,
        duration.inDays(coalesce(lastUse, f.recorded_at), t).days AS since_proof_days, f.object AS value, f.source AS source, w.name AS written_by,
        duration.inDays(f.recorded_at, t).days AS age_days,
        {source: f.source, predicate: f.predicate, n: n, changed: changed, wrong: wrong, late_days: late_days,
         stale_after_days: stale_after_days, trust: ${SCORE("n", "changed", "wrong")}} AS record
      ORDER BY predicate`, { person, at });
  }

  /** The risk and the check for each belief, from the record of use as it stood then. */
  private async assess(beliefs: (Omit<Belief, "check" | "use"> & { first: boolean; since_proof_days: number })[], at: string) {
    const record = await this.useRecord({ at });
    const held: Belief[] = beliefs.map(({ first, since_proof_days, ...b }) => {
      const u = assessUse(record.rows, { source: b.source, predicate: b.predicate, first, days: since_proof_days });
      const check = u.risk >= 1 / CHECK_COST_RATIO ? `${(100 * u.risk).toFixed(0)}% chance it is already untrue — ${u.why}` : null;
      return { ...b, use: { first, since_proof_days, risk: u.risk, why: u.why }, check };
    });
    return { held, ms: record.ms };
  }

  /**
   * Mail and calls that came in, were never connected to anyone, and name this
   * person (their first name in the text, or in the address it came from),
   * since the last time the memory recorded anything about them: older mail is
   * news it already has. A loose match on purpose: it is a reason to look
   * before sending, not a fact.
   */
  looseSignals(person: string, at: string) {
    return this.q<{ id: string; summary: string; from: string; at: string; by: string; days_before: number }>("before act · loose signals", `
      MATCH (p:Person {id: $person})
      WITH p, toLower(split(p.name, ' ')[0]) AS first, datetime($at) AS t
      OPTIONAL MATCH (p)<-[:ABOUT]-(f:Fact) WHERE f.recorded_at <= t
      WITH first, t, max(f.recorded_at) AS since
      WITH first, t, since, replace(replace(replace(replace(replace(first, 'á', 'a'), 'é', 'e'), 'í', 'i'), 'ó', 'o'), 'ú', 'u') AS bare
      MATCH (rx:Agent)-[:RAN]->(:Run)-[:RECEIVED]->(s:Signal)-[:FROM]->(h:Handle)
      WHERE s.at <= t AND (since IS NULL OR s.at > since) AND NOT EXISTS { (s)-[:ABOUT]->(:Person) }
        AND (toLower(s.summary) CONTAINS first OR h.value CONTAINS bare)
      RETURN s.id AS id, s.summary AS summary, h.value AS from, s.at AS at, rx.name AS by, duration.inDays(s.at, t).days AS days_before
      ORDER BY s.at DESC`, { person, at });
  }

  /** What an agent learns by asking before one send (beforeAct without recording anything): each belief with its risk, and loose mail that names the person. Reads only. */
  async sendCheck(person: string, at: When = new Date()) {
    const t = iso(at)!;
    const { held } = await this.assess((await this.beliefsAt("before act · beliefs", person, t)).rows, t);
    return { beliefs: held, loose: (await this.looseSignals(person, t)).rows, threshold: 1 / CHECK_COST_RATIO };
  }

  /** One outbound action on a person: when it went out, who ran it, and the facts it says it rested on. */
  async sendOf(person: string, run: string) {
    return (await this.q<{ at: string; agent: string; relied: string[] }>("the send", `
      MATCH (p:Person {id: $person})<-[act:ACTED_ON {outbound: true}]-(r:Run {id: $run})<-[:RAN]-(a:Agent)
      RETURN act.at AS at, a.name AS agent, [(r)-[:RELIED_ON]->(f:Fact)-[:ABOUT]->(p) | f.id] AS relied LIMIT 1`, { person, run })).rows[0];
  }

  /**
   * The same question as beforeAct, asked of the past: for every outbound
   * action on a person, what the rule would have said a moment before it,
   * knowing only what the memory knew then. Reads only.
   */
  async whatIf(person: string) {
    const acts = await this.q<{ run: string; at: string; relied: string[] }>("what if · actions", `
      MATCH (p:Person {id: $person})<-[act:ACTED_ON {outbound: true}]-(r:Run)
      RETURN r.id AS run, act.at AS at, [(r)-[:RELIED_ON]->(f:Fact)-[:ABOUT]->(p) | f.id] AS relied
      ORDER BY at`, { person });
    let ms = acts.ms;
    const rows = [];
    for (const a of acts.rows) {
      const before = new Date(+new Date(a.at) - 1000).toISOString();
      const beliefs = await this.beliefsAt("what if · beliefs", person, before);
      const used = a.relied.length ? beliefs.rows.filter((b) => a.relied.includes(b.id)) : beliefs.rows;
      const { held, ms: m } = await this.assess(used, before);
      ms += beliefs.ms + m;
      rows.push({ run: a.run, at: a.at, beliefs: held.map((b) => ({ id: b.id, predicate: b.predicate, value: b.value, risk: b.use.risk, first: b.use.first, why: b.use.why, check: b.check != null })) });
    }
    return { rows, ms, threshold: 1 / CHECK_COST_RATIO };
  }

  /**
   * Before an irreversible action: what the memory holds about this person
   * now, how old each belief is and where it came from, and the lessons any
   * agent learned about beliefs of the same kind. The lessons it returns are
   * recorded as RECALLED by the run, so their use is in the graph.
   */
  async beforeAct(a: { run: string; person: string; at?: When }) {
    const at = iso(a.at ?? new Date());
    // Each belief comes with its source's track record for that kind of fact, from the memory's own history.
    const beliefs = await this.beliefsAt("before act · beliefs", a.person, at);
    // Lessons reach this run through the graph: learned about a predicate this person has.
    const lessons = await this.q<{ id: string; text: string; by: string; predicate: string | null; from_action: string }>("before act · lessons", `
      MATCH (me:Run {id: $run}), (p:Person {id: $person})<-[:ABOUT]-(mine:Fact)
      WITH me, collect(DISTINCT mine.predicate) AS preds
      MATCH (author:Agent)-[:LEARNED]->(l:Lesson)-[:FROM]->(src:Run)
      WHERE l.predicate IS NULL OR l.predicate IN preds
      MERGE (me)-[:RECALLED]->(l)
      RETURN l.id AS id, l.text AS text, author.name AS by, l.predicate AS predicate,
        coalesce(head([(src)-[x:ACTED_ON {outbound: true}]->(:Person) | x.tool + ' · ' + x.summary]),
                 head([(src)-[:RECEIVED]->(s:Signal) | 'received · ' + s.summary]), src.task) AS from_action
      ORDER BY l.at DESC`, { run: a.run, person: a.person }, true);
    // The chance each belief is already untrue, from the memory's record of use (see experiment/).
    const { held, ms: recordMs } = await this.assess(beliefs.rows, at);
    // Mail that came in and was never connected to anyone, but names this person.
    const loose = await this.looseSignals(a.person, at!);
    return { beliefs: held, lessons: lessons.rows, loose: loose.rows, ms: beliefs.ms + lessons.ms + recordMs + loose.ms };
  }

  /** Every moment that matters for a person, for the time machine's slider. */
  async moments(person: string) {
    return this.q<{ at: string; kind: string; label: string }>("moments", `
      MATCH (p:Person {id: $person})
      CALL (p) {
        MATCH (p)<-[:ABOUT]-(f:Fact)
        UNWIND [
          {at: f.recorded_at, kind: 'learned', label: 'learned ' + f.predicate + ' = ' + f.object},
          {at: f.valid_from, kind: 'world', label: f.predicate + ' = ' + f.object + ' becomes true'},
          {at: f.ended_at, kind: 'ended', label: 'learned ' + f.predicate + ' = ' + f.object + ' ended'},
          {at: f.superseded_at, kind: 'wrong', label: 'found ' + f.predicate + ' = ' + f.object + ' was wrong'}
        ] AS e
        WITH e WHERE e.at IS NOT NULL
        RETURN e.at AS at, e.kind AS kind, e.label AS label
        UNION
        MATCH (p)<-[act:ACTED_ON]-(:Run)<-[:RAN]-(a:Agent)
        RETURN act.at AS at, CASE WHEN act.outbound THEN 'action' ELSE 'inbound' END AS kind, a.name + ' · ' + act.tool + ': ' + act.summary AS label
        UNION
        MATCH (s:Signal)<-[:RECEIVED]-(:Run)<-[:RAN]-(a:Agent)
        WHERE EXISTS { (s)-[:ABOUT]->(p) } OR EXISTS { (s)-[:FROM]->(:Handle)<-[:HANDLE]-(:Fact)-[:ABOUT]->(p) }
        RETURN s.at AS at, CASE WHEN EXISTS { (s)-[:ABOUT]->(p) } THEN 'inbound' ELSE 'signal' END AS kind,
          a.name + ' received: ' + s.summary + CASE WHEN EXISTS { (s)-[:ABOUT]->(p) } THEN '' ELSE ' (not connected to anyone)' END AS label
      }
      RETURN at, kind, label ORDER BY at`, { person });
  }

  /** The neighbourhood the time machine draws: facts with their state at t, writers, replacements, actions, signals. */
  async graphAt(person: string, t: When) {
    const facts = await this.asOf(person, t);
    const all = await this.q<{ id: string; predicate: string; value: string; source: string; writer: string | null; replaces: string | null; how: string | null; recorded: string }>("graph · facts", `
      MATCH (p:Person {id: $person})<-[:ABOUT]-(f:Fact)
      WHERE f.recorded_at <= datetime($t) OR f.valid_from <= datetime($t)
      OPTIONAL MATCH (w:Agent)-[:RAN]->(:Run)-[:WROTE]->(f)
      OPTIONAL MATCH (f)-[r:REPLACES]->(old:Fact)
      RETURN f.id AS id, f.predicate AS predicate, f.object AS value, f.source AS source, w.name AS writer, old.id AS replaces, r.how AS how, f.recorded_at AS recorded`,
      { person, t: iso(t) });
    const actions = await this.q<{ agent: string; tool: string; summary: string; at: string; run: string; outbound: boolean; relied: string[] }>("graph · actions", `
      MATCH (p:Person {id: $person})<-[act:ACTED_ON]-(r:Run)<-[:RAN]-(a:Agent)
      WHERE act.at <= datetime($t)
      RETURN a.name AS agent, act.tool AS tool, act.summary AS summary, act.at AS at, r.id AS run, act.outbound AS outbound,
        [(r)-[:RELIED_ON]->(f:Fact) | f.id] AS relied
      ORDER BY at`, { person, t: iso(t) });
    const signals = await this.q<{ id: string; summary: string; at: string; by: string; fact: string | null; linked: boolean }>("graph · signals", `
      MATCH (p:Person {id: $person})
      MATCH (s:Signal)<-[:RECEIVED]-(:Run)<-[:RAN]-(a:Agent)
      WHERE s.at <= datetime($t)
        AND (EXISTS { (s)-[:ABOUT]->(p) } OR EXISTS { (s)-[:FROM]->(:Handle)<-[:HANDLE]-(:Fact)-[:ABOUT]->(p) })
      RETURN s.id AS id, s.summary AS summary, s.at AS at, a.name AS by,
        head([(s)-[:FROM]->(:Handle)<-[:HANDLE]-(f:Fact)-[:ABOUT]->(p) | f.id]) AS fact,
        EXISTS { (s)-[:ABOUT]->(p) } AS linked
      ORDER BY at`, { person, t: iso(t) });
    const state = new Map(facts.rows.map((f) => [f.id, f.state]));
    return {
      ms: facts.ms + all.ms + actions.ms + signals.ms,
      facts: all.rows.map((f) => ({ ...f, state: state.get(f.id) ?? "past" })),
      actions: actions.rows,
      signals: signals.rows,
    };
  }

  /**
   * Everything about one person on both clocks, for the 3D view: each fact with
   * when it was true and when the memory held it, the actions with what they
   * relied on, the mail, and the repairs with the run each one came through.
   */
  async timeline(person: string) {
    const facts = await this.q<{ id: string; predicate: string; value: string; writer: string | null; replaces: string | null; how: string | null;
      valid_from: string; valid_to: string | null; recorded_at: string; ended_at: string | null; superseded_at: string | null }>("timeline · facts", `
      MATCH (p:Person {id: $person})<-[:ABOUT]-(f:Fact)
      OPTIONAL MATCH (w:Agent)-[:RAN]->(:Run)-[:WROTE]->(f)
      OPTIONAL MATCH (f)-[r:REPLACES]->(old:Fact)
      RETURN f.id AS id, f.predicate AS predicate, f.object AS value, w.name AS writer, old.id AS replaces, r.how AS how,
        f.valid_from AS valid_from, f.valid_to AS valid_to, f.recorded_at AS recorded_at, f.ended_at AS ended_at, f.superseded_at AS superseded_at
      ORDER BY predicate, recorded_at`, { person });
    const actions = await this.q<{ run: string; agent: string; tool: string; summary: string; at: string; outbound: boolean; relied: string[] }>("timeline · actions", `
      MATCH (p:Person {id: $person})<-[act:ACTED_ON]-(r:Run)<-[:RAN]-(a:Agent)
      RETURN r.id AS run, a.name AS agent, act.tool AS tool, act.summary AS summary, act.at AS at, act.outbound AS outbound,
        [(r)-[:RELIED_ON]->(f:Fact)-[:ABOUT]->(p) | f.id] AS relied
      ORDER BY at`, { person });
    const signals = await this.q<{ id: string; summary: string; at: string; by: string; fact: string | null; linked: boolean }>("timeline · signals", `
      MATCH (p:Person {id: $person})
      MATCH (s:Signal)<-[:RECEIVED]-(:Run)<-[:RAN]-(a:Agent)
      WHERE EXISTS { (s)-[:ABOUT]->(p) } OR EXISTS { (s)-[:FROM]->(:Handle)<-[:HANDLE]-(:Fact)-[:ABOUT]->(p) }
      RETURN s.id AS id, s.summary AS summary, s.at AS at, a.name AS by,
        head([(s)-[:FROM]->(:Handle)<-[:HANDLE]-(f:Fact)-[:ABOUT]->(p) | f.id]) AS fact,
        EXISTS { (s)-[:ABOUT]->(p) } AS linked
      ORDER BY at`, { person });
    const repairs = await this.q<{ id: string; run: string; agent: string; task: string; depth: number; via: string; at: string; status: string; run_at: string;
      because: string[]; of: string[]; outputs: string[] }>("timeline · repairs", `
      MATCH (rep:Repair)-[:FIXES]->(r:Run)<-[:RAN]-(a:Agent)
      WHERE EXISTS { (rep)-[:OF]->(:Fact)-[:ABOUT]->(:Person {id: $person}) }
      RETURN rep.id AS id, r.id AS run, a.name AS agent, r.task AS task, rep.depth AS depth, rep.via AS via, rep.at AS at, rep.status AS status,
        r.at AS run_at, [(rep)-[:BECAUSE]->(n:Fact) | n.id] AS because, [(rep)-[:OF]->(o:Fact) | o.id] AS of,
        [(r)-[:PRODUCED]->(o:Output) | o.kind + ': ' + o.summary] AS outputs
      ORDER BY at, depth`, { person });
    return {
      ms: facts.ms + actions.ms + signals.ms + repairs.ms,
      facts: facts.rows, actions: actions.rows, signals: signals.rows, repairs: repairs.rows,
    };
  }

  /** Counts per label and relationship type: what is in the graph. */
  async stats() {
    const n = await this.q<{ label: string; count: number }>("stats · nodes", "MATCH (n) UNWIND labels(n) AS label RETURN label, count(*) AS count ORDER BY label");
    const r = await this.q<{ type: string; count: number }>("stats · relationships", "MATCH ()-[r]->() RETURN type(r) AS type, count(*) AS count ORDER BY type");
    return { nodes: n.rows, relationships: r.rows };
  }
}
