/**
 * The API behind the time machine, as plain functions: the Node server answers
 * it over HTTP, and the browser build calls it directly on Relate's WebAssembly
 * engine. Reads by path; and the one write the page can make.
 */
import type { Memory } from "./memory.ts";
import { moveAgain } from "./story.ts";

export function readApi(memory: Memory) {
  const api: Record<string, (q: URLSearchParams) => Promise<unknown>> = {
    "/api/people": async () => (await memory.people()).rows,
    "/api/cast": async () => { const r = await memory.cast(); return { agents: r.rows, ms: r.ms }; },
    "/api/moments": async (q) => (await memory.moments(q.get("person") ?? "")).rows,
    "/api/graph": async (q) => memory.graphAt(q.get("person") ?? "", q.get("t") ?? new Date().toISOString()),
    "/api/explain": async (q) => memory.explain({ person: q.get("person") ?? undefined, agent: q.get("agent") ?? undefined }),
    "/api/timeline": async (q) => memory.timeline(q.get("person") ?? ""),
    "/api/whatif": async (q) => memory.whatIf(q.get("person") ?? ""),
    "/api/audit": async () => memory.audit(),
    "/api/repairs": async (q) => memory.repairs({ person: q.get("person") ?? undefined, status: q.get("status") ?? undefined }),
    "/api/trust": async (q) => memory.trust({ at: q.get("t") ?? undefined }),
    "/api/history": async (q) => memory.history(q.get("person") ?? "", q.get("predicate") ?? "works_at"),
    "/api/engine": async () => ({ engine: memory.engine.name, version: memory.version, log: memory.log.slice(0, 20), stats: await memory.stats() }),
    "/api/version": async () => ({ version: memory.version }),
    // What the story's two after-the-fact answers cost in the engine, measured now: queries, engine time, db hits.
    "/api/cost": async (q) => {
      const person = q.get("person") ?? "";
      return { why: await memory.cost((m) => m.explain({ person })), redo: await memory.cost((m) => m.repairs({ person })) };
    },
    // The same send, asking first: what the memory would have answered a second before it went out, and what that read costs.
    "/api/ask": async (q) => {
      const person = q.get("person") ?? "", send = await memory.sendOf(person, q.get("run") ?? "");
      if (!send) return null;
      const at = new Date(+new Date(send.at) - 1000).toISOString();
      let a!: Awaited<ReturnType<Memory["sendCheck"]>>;
      const cost = await memory.cost(async (m) => { a = await m.sendCheck(person, at); });
      const beliefs = (send.relied.length ? a.beliefs.filter((b) => send.relied.includes(b.id)) : a.beliefs)
        .map((b) => ({ id: b.id, predicate: b.predicate, value: b.value, source: b.source, risk: b.use.risk, why: b.use.why, check: b.check != null }));
      return { at, agent: send.agent, beliefs, loose: a.loose, threshold: a.threshold, hold: a.loose.length > 0 || beliefs.some((b) => b.check), cost };
    },
    "/api/profile": async (q) => {
      // PROFILE the as-of read the time machine runs on every scrub.
      return memory.profile(`
        MATCH (p:Person {id: $person})<-[:ABOUT]-(f:Fact)
        WITH f, datetime($t) AS t
        WITH f, f.superseded_at IS NULL AND f.valid_from <= t AND (f.valid_to IS NULL OR f.valid_to > t) AS trueThen,
          f.recorded_at <= t AND (f.ended_at IS NULL OR f.ended_at > t) AND (f.superseded_at IS NULL OR f.superseded_at > t) AS believedThen
        WHERE trueThen OR believedThen
        RETURN f.predicate, f.object, trueThen, believedThen`, { person: q.get("person") ?? "", t: q.get("t") ?? new Date().toISOString() });
    },
  };
  /** GET path?query → JSON-able answer, or undefined for an unknown path. */
  return async (pathAndQuery: string) => {
    const url = new URL(pathAndQuery, "http://memory.local");
    const h = api[url.pathname];
    return h ? h(url.searchParams) : undefined;
  };
}

/**
 * What the page can make happen (POST /api/do on the server): the world changes
 * for one person. Answers with what was written and the statements Relate ran.
 */
export function writeApi(memory: Memory) {
  const acts: Record<string, (a: Record<string, unknown>) => Promise<object>> = {
    move: (a) => moveAgain(memory, String(a.person ?? "")),
  };
  return async (body: unknown) => {
    const a = (body ?? {}) as Record<string, unknown>, h = acts[String(a.what)];
    if (!h) throw new Error(`unknown action: ${String(a.what)}`);
    const before = memory.log[0];
    const done = await h(a);
    const upTo = memory.log.indexOf(before);
    return { ...done, statements: memory.log.slice(0, upTo < 0 ? memory.log.length : upTo).filter((q) => !q.name.startsWith("live ·") && q.name !== "moments").reverse() };
  };
}
