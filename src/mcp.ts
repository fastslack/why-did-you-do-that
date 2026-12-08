/**
 * The memory as MCP tools. Stateless Streamable HTTP: every POST gets a fresh
 * server bound to the same Relate graph.
 *
 * The loop an agent is meant to follow:
 *   memory_start_run     → a run id; everything the agent writes or does hangs from it
 *   memory_before_act    → what is believed now, from where, the chance each belief is already
 *                          untrue (from the record of use), what to check first, and lessons
 *   memory_verify        → record that you checked a belief; checks feed the record of use
 *   memory_trust         → each source's track record per kind of fact (descriptive)
 *   memory_act           → record the action (an email sent, a visit booked) and what it relied on
 *   memory_produce / memory_use
 *                        → work other runs build on, and building on it
 *   memory_receive       → something that came in (a mail), connected to a person or not
 *   memory_assert / memory_change / memory_correct
 *                        → new belief / the world changed / the memory was wrong;
 *                          change and correct return the repairs the ripple opened
 *   memory_repairs / memory_resolve_repair
 *                        → what rests on beliefs that turned out untrue, and closing it
 *   memory_explain       → why an action went wrong: late information, missed signal or wrong belief
 *   memory_learn         → keep the lesson, tied to the run it came from
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import type { Memory } from "./memory.ts";

const when = z.string().optional().describe("ISO 8601 instant; defaults to now. Pass a past instant to replay a story.");
const out = (value: unknown, ms?: number) => ({
  content: [{ type: "text" as const, text: JSON.stringify(ms === undefined ? value : { ms_in_relate: Number(ms.toFixed(3)), ...(value as object) }, null, 2) }],
});

export function buildServer(m: Memory): McpServer {
  const s = new McpServer({ name: "why-did-you-do-that", version: "0.1.0" }, {
    instructions:
      "A memory that knows when. Facts have two timelines (when true in the world, when learned). " +
      "Start a run with memory_start_run before writing or acting. Before an irreversible action on a person, call memory_before_act, and confirm any belief it marks 'check' before acting on it. " +
      "When asked why you did something, call memory_explain: it tells late information (the world changed and nobody told the memory), " +
      "a missed signal (the office had received evidence of the change and nobody connected it) and a wrong belief (it never was true). " +
      "Record a job move or new address with memory_change (a change, dated when it happened in the world), a mistake with memory_correct: " +
      "both return the repairs they open for everything that rested on the old belief. Check memory_repairs and resolve what you fix.",
  });

  s.registerTool("memory_people", { description: "Everyone the memory has facts about, with counts." },
    async () => { const r = await m.people(); return out({ people: r.rows }, r.ms); });

  s.registerTool("memory_as_of", {
    description: "What held for a person at a moment, and whether the memory knew it: known (true and believed), stale (believed, no longer true), not yet known (true, not yet learned). Returns fact ids for memory_change / memory_correct.",
    inputSchema: { person: z.string().describe("person id, e.g. chloe"), at: when },
  }, async ({ person, at }) => { const r = await m.asOf(person, at ?? new Date().toISOString()); return out({ person, at: at ?? "now", facts: r.rows }, r.ms); });

  s.registerTool("memory_explain", {
    description: "Why did an agent do that? For each outbound action, the beliefs it rested on that were already untrue, who wrote them and from what source, what replaced them, and the verdict: 'late information' (nobody could have known), 'missed signal' (the office had received evidence and nobody connected it: says who and when) or 'wrong belief' (it never was true).",
    inputSchema: { agent: z.string().optional().describe("agent id, e.g. sales"), person: z.string().optional(), run: z.string().optional() },
  }, async (a) => { const r = await m.explain(a); return out({ explanations: r.rows }, r.ms); });

  s.registerTool("memory_audit", { description: "Every outbound action any agent took while holding a belief that was already untrue, across the whole memory, in one graph traversal." },
    async () => { const r = await m.audit(); return out({ actions: r.rows }, r.ms); });

  s.registerTool("memory_history", {
    description: "How one value evolved for a person (works_at, email, role…): the REPLACES chain, with how each step happened (change or correction).",
    inputSchema: { person: z.string(), predicate: z.string() },
  }, async ({ person, predicate }) => { const r = await m.history(person, predicate); return out({ history: r.rows }, r.ms); });

  s.registerTool("memory_learned_between", {
    description: "What the memory learned, learned had ended, or found was wrong between two instants.",
    inputSchema: { from: z.string(), to: z.string() },
  }, async ({ from, to }) => { const r = await m.learnedBetween(from, to); return out({ events: r.rows }, r.ms); });

  s.registerTool("memory_start_run", {
    description: "Start a run for an agent (created if new). Returns the run id every write and action must carry.",
    inputSchema: { agent: z.string().describe("agent id, e.g. renewals"), agent_name: z.string().optional(), task: z.string(), at: when },
  }, async ({ agent, agent_name, task, at }) => {
    await m.agent(agent, agent_name ?? agent);
    const run = await m.run(agent, at ?? new Date().toISOString(), task);
    return out({ run });
  });

  s.registerTool("memory_before_act", {
    description: "Call before an irreversible action on a person: current beliefs with their age, source and writer; for each, use.risk — the chance it is already untrue, learned from the memory's record of use (how often first uses of that source found it dead, and how fast facts went stale between uses; a use that went through proves it that day); a 'check' reason when the risk is worth a check (≥ 1 in 10); the source's track record; and lessons other agents learned. The lessons are recorded as recalled by this run. If you check a belief, record it with memory_verify.",
    inputSchema: { run: z.string(), person: z.string(), at: when },
  }, async ({ run, person, at }) => { const r = await m.beforeAct({ run, person, at }); return out({ beliefs: r.beliefs, lessons: r.lessons, loose_signals: r.loose }, r.ms); });

  s.registerTool("memory_verify", {
    description: "Record that this run checked a belief against the world (asked the person, called, looked it up) before relying on it. If it turned out wrong, also record memory_change or memory_correct. Checks and sends are the record of use that memory_before_act learns risk from.",
    inputSchema: { run: z.string(), fact: z.string().describe("fact id, from memory_before_act or memory_as_of"), at: when },
  }, async (a) => out({ verified_at: await m.verify(a) }));

  s.registerTool("memory_trust", {
    description: "Each source's track record per kind of fact (email, works_at, role…), from the memory's history: how many facts it wrote, how many later turned out changed or wrong, how many days late the memory heard, and the share that held up (kept+1)/(n+2). Descriptive: for the chance a belief is wrong right now, use memory_before_act (the experiment in this repo found this share badly calibrated as a risk). Pass 'at' to see the record as it was known then.",
    inputSchema: { at: when, source: z.string().optional(), predicate: z.string().optional() },
  }, async (a) => { const r = await m.trust(a); return out({ at: a.at ?? "now", sources: r.rows }, r.ms); });

  s.registerTool("memory_act", {
    description: "Record an action about a person. outbound=true (default) for actions that leave the system and can be judged later (email_send, calendar_invite). relied_on lists the fact ids it rests on (from memory_as_of); omit it to rely on everything currently believed about the person.",
    inputSchema: { run: z.string(), person: z.string(), tool: z.string(), summary: z.string(), outbound: z.boolean().optional(), relied_on: z.array(z.string()).optional(), at: when },
  }, async (a) => out({ recorded_at: await m.act({ run: a.run, person: a.person, tool: a.tool, summary: a.summary, outbound: a.outbound, reliedOn: a.relied_on, at: a.at }) }));

  s.registerTool("memory_produce", {
    description: "Record something this run made that other runs may build on (a proposal, a forecast, an invoice). Returns an output id.",
    inputSchema: { run: z.string(), kind: z.string(), summary: z.string() },
  }, async (a) => out({ output: await m.produce(a) }));

  s.registerTool("memory_use", {
    description: "Record that this run built on another run's output. If that output rested on a belief that later turns out untrue, this run gets a repair too.",
    inputSchema: { run: z.string(), output: z.string() },
  }, async (a) => { await m.use(a); return out({ ok: true }); });

  s.registerTool("memory_receive", {
    description: "Record something that came in (a mail, a call) from an address or number. Pass person when you know who it is; leave it out if you could not tell — memory_explain can still find it later through the address.",
    inputSchema: { run: z.string(), from: z.string(), summary: z.string(), person: z.string().optional(), at: when },
  }, async (a) => out({ signal: await m.signal(a) }));

  s.registerTool("memory_repairs", {
    description: "Repairs the ripple opened: every action that rested on a belief that turned out untrue, and every piece of work built on those, at any depth, each assigned to the agent who owns it, with a suggestion.",
    inputSchema: { status: z.enum(["open", "done"]).optional(), person: z.string().optional() },
  }, async (a) => { const r = await m.repairs(a); return out({ repairs: r.rows }, r.ms); });

  s.registerTool("memory_resolve_repair", {
    description: "Close a repair once fixed, with a note on what was done.",
    inputSchema: { repair: z.string(), note: z.string(), run: z.string().optional(), at: when },
  }, async (a) => { await m.resolveRepair(a); return out({ ok: true }); });

  s.registerTool("memory_assert", {
    description: "A new belief about a person (created if new). valid_from is when it became true in the world, if known.",
    inputSchema: { run: z.string(), person: z.string(), person_name: z.string().optional(), predicate: z.string(), object: z.string(), source: z.string(), valid_from: z.string().optional(), at: when },
  }, async (a) => {
    if (a.person_name) await m.person(a.person, a.person_name);
    const id = await m.assert({ run: a.run, person: a.person, predicate: a.predicate, object: a.object, source: a.source, validFrom: a.valid_from, recordedAt: a.at });
    return out({ fact: id });
  });

  s.registerTool("memory_change", {
    description: "The world changed: the fact was true and stopped at valid_from (a job move, a new address). Ends the old fact without deleting it; the new one REPLACES it as a change. Returns the repairs the ripple opened.",
    inputSchema: { run: z.string(), fact: z.string().describe("id of the current fact, from memory_as_of"), object: z.string(), source: z.string(), valid_from: z.string().describe("when it changed in the world"), at: when },
  }, async (a) => {
    const fact = await m.change({ run: a.run, fact: a.fact, object: a.object, source: a.source, validFrom: a.valid_from, recordedAt: a.at });
    return out({ fact, repairs_opened: (await m.repairs({ because: fact })).rows.map((r) => ({ id: r.id, agent: r.agent, depth: r.depth, suggestion: r.suggestion })) });
  });

  s.registerTool("memory_correct", {
    description: "The memory was wrong: the fact never was true. Supersedes it; the right value REPLACES it as a correction. Returns the repairs the ripple opened.",
    inputSchema: { run: z.string(), fact: z.string(), object: z.string(), source: z.string(), at: when },
  }, async (a) => {
    const fact = await m.correct({ run: a.run, fact: a.fact, object: a.object, source: a.source, recordedAt: a.at });
    return out({ fact, repairs_opened: (await m.repairs({ because: fact })).rows.map((r) => ({ id: r.id, agent: r.agent, depth: r.depth, suggestion: r.suggestion })) });
  });

  s.registerTool("memory_learn", {
    description: "Keep a lesson, tied to the run it came from (usually the action that went wrong). predicate scopes which beliefs it is about (e.g. email); other agents get it from memory_before_act.",
    inputSchema: { agent: z.string(), run: z.string(), text: z.string(), predicate: z.string().optional(), at: when },
  }, async (a) => out({ lesson: await m.learn(a) }));

  return s;
}

export async function handleMcp(m: Memory, req: IncomingMessage, res: ServerResponse, body: unknown) {
  const server = buildServer(m);
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  res.on("close", () => { void transport.close(); void server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, body);
}
