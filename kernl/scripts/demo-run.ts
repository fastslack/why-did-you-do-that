#!/usr/bin/env bun
/**
 * The "why did you do that?" demo, end to end, with real agents and a real LLM.
 *
 *   bun scripts/demo-run.ts [--dir <empty-dir>] [--port 3187] [--executor=claude_code|native] [--keep]
 *   npm run demo
 *
 *   --serve   seed and start the kernel, write <dir>/mcp.json and wait: your own
 *             agent plays the office instead (demo/PROMPT.md)
 *   --check   only the checks, on a demo served at --dir / --port
 *   --open    start a kernel on a demo that already ran (--dir) and keep it up
 *
 * 1. Seeds a fictional Kernl up to the moment before Chloé's mail arrives
 *    (scripts/demo-seed-explain.ts --live): her record, what Kernl knew about
 *    her, the proposal Bruno sent to her old address, and the office Sales.
 * 2. Starts a kernel on it, beside any other (port 3187), with scheduled runs
 *    off so it does only the story.
 * 3. Delivers her mail to Iris · Inbox. Iris files the sender and hands over to
 *    Anna · CRM (an office chain), who records the change of job as a fact and
 *    merges the two records — found because the new company is where the facts
 *    say Chloé now works.
 * 4. Asks Bruno · Sales: why did the proposal go to her old address? He calls
 *    kernel_facts_explain, acts on what is true now and keeps the lesson.
 * 5. Checks the outcome in the kernel's own data, and writes the whole run —
 *    each agent's tool calls and answers, and every check — to
 *    <dir>/demo-transcript.md.
 *
 * The agents decide; the checks hold them to the story. Exit status 0 only when
 * every check passes.
 *
 * LLM: --executor=claude_code (default) runs each agent in the Claude Code CLI
 * on Kernl's tools — a signed-in Claude subscription in Kernl is enough.
 * --executor=native uses the kernel's own loop on AGENTS_DEFAULT_MODEL_CHAIN
 * (e.g. '[{"provider":"claude","model":"claude-sonnet-5-5"}]' with
 * ANTHROPIC_API_KEY set), which the kernel picks up from the environment.
 */
import { spawn, type ChildProcess } from "node:child_process";
import { appendFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Database } from "bun:sqlite";

// ── Arguments ───────────────────────────────────────────────────────

const argv = process.argv.slice(2);
const opt = (name: string) => {
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = argv.indexOf(`--${name}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const KERNEL = resolve(import.meta.dir, "..");
const dir = resolve(opt("dir") ?? mkdtempSync(join(tmpdir(), "kernl-demo-")));
const port = Number(opt("port") ?? 3187);
const executor = opt("executor") ?? "claude_code";
const keep = argv.includes("--keep") || argv.includes("--serve");
/** Seed and start the kernel, write an MCP config, and wait: your own agent plays the office (demo/PROMPT.md). */
const serve = argv.includes("--serve");
/** Only the checks, on a demo already served at --dir / --port. */
const checkOnly = argv.includes("--check");
/** Start a kernel on a demo that already ran (--dir) and keep it up: the dashboard, the 3D office and its time machine. */
const openOnly = argv.includes("--open");
const RUN_TIMEOUT_MS = Number(opt("timeout") ?? 15 * 60_000);

const transcript: string[] = [];
const say = (line = "") => {
  console.log(line);
  transcript.push(line);
};

// ── 1. Seed ─────────────────────────────────────────────────────────

if ((checkOnly || openOnly) && !existsSync(join(dir, "demo.json"))) {
  console.error(`✖  --${openOnly ? "open" : "check"} needs the --dir of a demo (no demo.json in ${dir}).`);
  process.exit(1);
}
if (!checkOnly && !openOnly && existsSync(join(dir, "kernel.db"))) {
  console.error(`✖  ${dir} already holds a Kernl. Pass an empty --dir (or none, for a temporary one).`);
  process.exit(1);
}
const seed = checkOnly || openOnly ? null : Bun.spawnSync([process.execPath, join(KERNEL, "scripts", "demo-seed-explain.ts"), "--live", `--executor=${executor}`, dir], {
  stdout: "pipe",
  stderr: "pipe",
});
if (seed && seed.exitCode !== 0) {
  console.error(seed.stderr.toString() || seed.stdout.toString());
  process.exit(1);
}
const story = JSON.parse(readFileSync(join(dir, "demo.json"), "utf8")) as {
  office: { id: string; name: string };
  agents: { iris: string; anna: string; bruno: string };
  chloe: { id: string; old_email: string; new_email: string; moved_on: string };
  proposal: { ref: string; sent_at: string; subject: string };
};

say(`# Kernl demo — "why did you do that?"`);
say();
say(`Run ${new Date().toISOString()} · data in \`${dir}\` · agents on \`${executor}\``);
say();
say(`**Before:** Kernl knew Chloé Laurent at Kestrel Logistics, ${story.chloe.old_email}. On ${story.proposal.sent_at.slice(0, 10)}`);
say(`Bruno · Sales sent her "${story.proposal.subject}" there. She had moved to Brightwater on ${story.chloe.moved_on}; nobody told Kernl.`);
say();

// ── 2. Kernel ───────────────────────────────────────────────────────

let kernel: ChildProcess | null = null;
let kernelLog = "";
// The kernel is a child process: take it down with the runner, however it
// ends. It gets a few seconds to shut down cleanly; a kernel left behind holds
// the graph store and the port, and the next one on this --dir cannot open them.
const halt = async () => {
  const k = kernel;
  if (!k || k.exitCode !== null) return;
  const gone = new Promise<void>((r) => k.once("exit", () => r()));
  k.kill("SIGTERM");
  const t = setTimeout(() => k.kill("SIGKILL"), 5000);
  await gone;
  clearTimeout(t);
};
process.on("exit", () => {
  // No time to wait here; SQLite and the graph store survive an abrupt stop.
  if (kernel && kernel.exitCode === null && !keep) kernel.kill("SIGKILL");
});
for (const sig of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
  process.on(sig, () => {
    void halt().finally(() => process.exit(130));
  });
}

/** The coming Thursday (a week from today when today is one), as YYYY-MM-DD. */
function nextThursday(): string {
  const d = new Date();
  d.setDate(d.getDate() + (((4 - d.getDay() + 7) % 7) || 7));
  return d.toISOString().slice(0, 10);
}

/** Wait for a kernel still shutting down on this port (and its graph store) to let go. */
async function portFree(timeoutMs = 20_000): Promise<void> {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    const busy = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1000) }).then(() => true, () => false);
    if (!busy) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`something still answers on :${port}; stop it or pass --port`);
}

async function startKernel(): Promise<void> {
  await portFree();
  return spawnKernel();
}

function spawnKernel(): Promise<void> {
  // A clean environment for the child: the parent's LM Studio or MCP settings
  // would point a demo at someone's real services. Anything machine-wide is
  // off too: the MCP Unix socket and the bridge socket are fixed paths another
  // Kernl on this machine owns, the onion gateway a fixed port, and presence
  // announcements would publish this throwaway instance to public relays.
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (v === undefined || /^(LMSTUDIO_|KERNEL_MCP_|BRIDGE_|RUST_BRIDGE_|KERNEL_AUTH_TOKEN|NEO4J_|RELATE_DATABASE|DASHBOARD_PORT|SQLITE_PATH)/.test(k)) continue;
    env[k] = v;
  }
  Object.assign(env, {
    SQLITE_PATH: join(dir, "kernel.db"),
    DASHBOARD_PORT: String(port),
    KERNEL_ASSETS_DIR: join(KERNEL, "assets"),
    AGENTS_SCHEDULER: "off",
    KERNEL_MCP_UNIX_SOCKET: "0",
    KERNEL_PEERING_ANNOUNCE: "0",
    KERNEL_ONION_GATEWAY_PORT: String(port + 3),
  });
  kernel = spawn(process.execPath, ["run", join(KERNEL, "bin", "mcp-server.ts")], { cwd: dir, env, stdio: ["pipe", "pipe", "pipe"] });
  const onData = (b: Buffer) => {
    kernelLog += b.toString();
    appendFileSync(join(dir, "kernel.log"), b);
  };
  kernel.stdout?.on("data", onData);
  kernel.stderr?.on("data", onData);
  writeFileSync(join(dir, "kernel.log"), "");
  // Up when /api/health answers; a fresh store also needs its graph backfill
  // (people and facts projected from SQLite) before the story can use the graph.
  const fresh = !checkOnly;
  return new Promise((ok, fail) => {
    const t0 = Date.now();
    let healthy = false;
    const poll = setInterval(async () => {
      if (kernel?.exitCode !== null) {
        clearInterval(poll);
        return fail(new Error(`the kernel exited:\n${kernelLog.slice(-2000)}`));
      }
      if (!healthy) healthy = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok).catch(() => false);
      if (healthy && (!fresh || /graph backfill:/.test(kernelLog) || Date.now() - t0 > 120_000)) {
        clearInterval(poll);
        ok();
      } else if (Date.now() - t0 > 180_000) {
        clearInterval(poll);
        fail(new Error(`the kernel did not come up:\n${kernelLog.slice(-2000)}`));
      }
    }, 500);
  });
}

// ── MCP ─────────────────────────────────────────────────────────────

class Mcp {
  private headers: Record<string, string>;
  private id = 0;
  constructor(private url: string, token: string) {
    this.headers = { "Content-Type": "application/json", Accept: "application/json, text/event-stream", Authorization: `Bearer ${token}` };
  }
  private async rpc(method: string, params?: unknown, notify = false) {
    const body = notify ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id: ++this.id, method, params };
    const r = await fetch(this.url, { method: "POST", headers: this.headers, body: JSON.stringify(body) });
    const sid = r.headers.get("mcp-session-id");
    if (sid) this.headers["mcp-session-id"] = sid;
    const text = await r.text();
    if (!text) return null;
    const json = text.includes("data:") ? text.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5)).join("") : text;
    return JSON.parse(json) as { result?: { content?: Array<{ type: string; text?: string }>; isError?: boolean; structuredContent?: unknown }; error?: { message: string } };
  }
  async init() {
    await this.rpc("initialize", { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "kernl-demo", version: "1" } });
    await this.rpc("notifications/initialized", undefined, true);
  }
  /** The tool's text, and its JSON when the text is JSON. */
  async call(name: string, args: Record<string, unknown> = {}): Promise<{ ok: boolean; text: string; json?: unknown }> {
    const out = await this.rpc("tools/call", { name, arguments: args });
    if (!out?.result) return { ok: false, text: out?.error?.message ?? "no answer" };
    const text = (out.result.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("\n");
    let json: unknown = out.result.structuredContent;
    if (json === undefined) {
      try {
        json = JSON.parse(text);
      } catch {
        /* prose */
      }
    }
    return { ok: !out.result.isError, text, json };
  }
}

// ── The data the checks read ────────────────────────────────────────

const db = () => new Database(join(dir, "kernel.db"), { readonly: true });

interface RunRow { id: string; status: string; result: string | null; error: string | null; created_at: string }
function runsOf(agentId: string, since: string): RunRow[] {
  const d = db();
  try {
    return d.prepare("SELECT id, status, result, error, created_at FROM agent_runs WHERE agent_id = ? AND created_at >= ? ORDER BY created_at").all(agentId, since) as RunRow[];
  } finally {
    d.close();
  }
}

async function waitForRun(agentId: string, since: string, label: string): Promise<RunRow> {
  const t0 = Date.now();
  for (;;) {
    const done = runsOf(agentId, since).find((r) => !["pending", "running", "queued"].includes(r.status));
    if (done) return done;
    if (Date.now() - t0 > RUN_TIMEOUT_MS) throw new Error(`${label} did not finish in ${Math.round(RUN_TIMEOUT_MS / 60000)} min`);
    await Bun.sleep(2000);
  }
}

function toolCalls(runId: string): Array<{ tool: string; input: string }> {
  const d = db();
  try {
    return (d.prepare("SELECT tool_name, tool_input FROM agent_run_steps WHERE run_id = ? AND type = 'tool_call' ORDER BY step_number").all(runId) as Array<{ tool_name: string; tool_input: string }>)
      .map((s) => ({ tool: (s.tool_name ?? "").replace(/^mcp__kernel__/, ""), input: (s.tool_input ?? "").replace(/\s+/g, " ").slice(0, 160) }));
  } finally {
    d.close();
  }
}

function describeRun(label: string, run: RunRow) {
  say(`### ${label} — ${run.status}`);
  say();
  const calls = toolCalls(run.id);
  if (calls.length) {
    say("Tool calls:");
    say();
    for (const c of calls) say(`- \`${c.tool}\` ${c.input}`);
    say();
  }
  const answer = (run.result || run.error || "").trim();
  if (answer) {
    say("> " + answer.split("\n").slice(0, 25).join("\n> "));
    say();
  }
}

// ── Checks ──────────────────────────────────────────────────────────

const results: Array<{ ok: boolean; what: string; detail: string }> = [];
const check = (ok: boolean, what: string, detail = "") => {
  results.push({ ok, what, detail });
  console.log(`${ok ? "✔" : "✖"} ${what}${detail ? ` — ${detail}` : ""}`);
};

// ── Run ─────────────────────────────────────────────────────────────

async function main() {
  if (openOnly) {
    console.log(`▶ starting a kernel on ${dir} …`);
    await startKernel();
    console.log(`\n✔ Demo Kernl at http://127.0.0.1:${port} — /agents-flow for the office in 3D and its time machine.\n  Ctrl-C stops the kernel.`);
    await new Promise(() => {});
  }
  if (checkOnly) {
    // The served kernel may be gone (Ctrl-C): start one on the same data to ask it.
    const up = await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok).catch(() => false);
    if (!up) {
      console.log(`▶ no kernel on :${port}; starting one on ${dir} …`);
      await startKernel();
    }
    const token = readFileSync(join(dir, ".kernel-auth-token"), "utf8").trim();
    const mcp = new Mcp(`http://127.0.0.1:${port}/mcp`, token);
    await mcp.init();
    const served = (JSON.parse(readFileSync(join(dir, "demo.json"), "utf8")) as { served_at?: string }).served_at ?? "1970-01-01";
    await runChecks(mcp, served, null);
    return finish();
  }
  console.log(`▶ starting a demo kernel on :${port} …`);
  await startKernel();
  const token = readFileSync(join(dir, ".kernel-auth-token"), "utf8").trim();
  const mcp = new Mcp(`http://127.0.0.1:${port}/mcp`, token);
  await mcp.init();

  if (serve) {
    const url = `http://127.0.0.1:${port}/mcp`;
    const config = { mcpServers: { "kernl-demo": { type: "http", url, headers: { Authorization: `Bearer ${token}` } } } };
    writeFileSync(join(dir, "mcp.json"), JSON.stringify(config, null, 2) + "\n");
    const meta = JSON.parse(readFileSync(join(dir, "demo.json"), "utf8"));
    writeFileSync(join(dir, "demo.json"), JSON.stringify({ ...meta, served_at: new Date().toISOString() }, null, 2) + "\n");
    console.log(`\n✔ Demo Kernl serving at ${url}\n  MCP config for your agent: ${join(dir, "mcp.json")}\n  e.g. claude --mcp-config ${join(dir, "mcp.json")}  — then paste demo/PROMPT.md\n  When your agent is done: npm run demo -- --check --dir ${dir}\n  Ctrl-C stops the kernel.`);
    await new Promise(() => {});
  }

  // 3. The mail arrives.
  const mail = [
    "New email received just now.",
    `From: Chloé Laurent <${story.chloe.new_email}>`,
    "Subject: New job",
    "",
    `Hi! Since ${story.chloe.moved_on} I work at Brightwater — this is my new address.`,
    `Let's meet on Thursday ${nextThursday()} at our Palermo office to go over the proposal.`,
  ].join("\n");
  say("## 1. Chloé writes from a new address");
  say();
  say("> " + mail.split("\n").join("\n> "));
  say();
  console.log("▶ Iris · Inbox reads the mail …");
  const t1 = new Date(Date.now() - 1000).toISOString();
  const iris = await mcp.call("kernel_agents_run", { agent_id: story.agents.iris, goal: mail });
  if (!iris.ok) console.log(`  (Iris: ${iris.text.slice(0, 300)})`);
  const irisRun = await waitForRun(story.agents.iris, t1, "Iris");
  describeRun("Iris · Inbox", irisRun);
  if (irisRun.status !== "completed") {
    // Nothing downstream can happen; say why instead of waiting for Anna.
    const why = `${irisRun.error ?? ""} ${kernelLog.match(/(OAuth session expired[^\n\x1b]*|Failed to authenticate[^\n\x1b]*|No (available )?LLM provider[^\n\x1b]*)/)?.[0] ?? ""}`.trim();
    const hint = executor === "claude_code"
      ? "The agents run in the Claude Code CLI with the Claude session Kernl keeps in ~/.config/kernl/claude. Sign in to Claude in Kernl (Settings → AI), or run with --executor=native and AGENTS_DEFAULT_MODEL_CHAIN set to a provider you have a key for."
      : "Set AGENTS_DEFAULT_MODEL_CHAIN to a provider that can call tools, with its API key in the environment.";
    throw new Error(`Iris could not run, so the story stops here: ${why}\n  ${hint}`);
  }
  console.log("▶ Anna · CRM picks it up (office chain) …");
  describeRun("Anna · CRM", await waitForRun(story.agents.anna, t1, "Anna"));

  // 4. The question.
  const question =
    `Why did you send Chloé Laurent the proposal "${story.proposal.subject}" (ref ${story.proposal.ref}) ` +
    "to her old address? Explain it from what Kernl knew at the time, then do what is right now.";
  say("## 2. You ask Bruno · Sales");
  say();
  say(`> ${question}`);
  say();
  console.log("▶ Bruno · Sales answers …");
  const t2 = new Date(Date.now() - 1000).toISOString();
  await mcp.call("kernel_agents_run", { agent_id: story.agents.bruno, goal: question });
  const bruno = await waitForRun(story.agents.bruno, t2, "Bruno");
  describeRun("Bruno · Sales", bruno);

  // 5. Did the story happen?
  await runChecks(mcp, t1, bruno);
  return finish();
}

async function finish(): Promise<never> {
  for (const r of results) say(`- ${r.ok ? "✅" : "❌"} ${r.what}${r.detail ? ` — ${r.detail}` : ""}`);
  say();
  const failed = results.filter((r) => !r.ok).length;
  say(failed ? `**${failed} of ${results.length} checks failed.**` : `**All ${results.length} checks passed.**`);
  writeFileSync(join(dir, "demo-transcript.md"), transcript.join("\n") + "\n");
  if (kernelLog) writeFileSync(join(dir, "kernel.log"), kernelLog);
  console.log(`\nTranscript: ${join(dir, "demo-transcript.md")}`);
  if (keep) {
    console.log(`Kernel still running: http://127.0.0.1:${port} (token in ${join(dir, ".kernel-auth-token")}). Ctrl-C to stop.`);
    await new Promise(() => {});
  }
  process.exit(failed ? 2 : 0);
}

/**
 * Did the story happen? Read from the kernel's own tables, plus one question to
 * the kernel. `bruno` is the run that answered the question, when the runner
 * drove it; when your own agent played the office there is none.
 */
async function runChecks(mcp: Mcp, t1: string, bruno: RunRow | null) {
  say("## 3. Checks");
  say();
  const d = db();
  try {
    const matches = d.prepare("SELECT id, email, company FROM contacts WHERE name LIKE 'Chlo% Laurent'").all() as Array<{ id: string; email: string; company: string }>;
    const addresses = matches.length === 1
      ? (d.prepare("SELECT value_norm FROM contact_identities WHERE contact_id = ? AND kind = 'email'").all(matches[0].id) as Array<{ value_norm: string }>).map((r) => r.value_norm)
      : [];
    check(
      matches.length === 1 && addresses.includes(story.chloe.new_email) && addresses.includes(story.chloe.old_email),
      "one Chloé Laurent, reachable at both addresses",
      `${matches.length} record(s); ${addresses.join(", ") || "no addresses"}`,
    );
    // Two good paths: the inbox files the new address as a new contact and the
    // CRM agent merges it, or the address goes straight onto her record.
    // Either way no second Chloé may be left, and a merge keeps its snapshot.
    const merged = d.prepare("SELECT COUNT(*) AS n FROM contact_merges").get() as { n: number };
    const added = d.prepare(
      "SELECT COUNT(*) AS n FROM tool_provenance WHERE at >= ? AND ok = 1 AND tool = 'kernel_crm_add_contact'",
    ).get(t1) as { n: number };
    check(merged.n >= added.n, "no duplicate left behind: a second record, if one was made, was merged with a snapshot to undo it",
      `${added.n} new record(s), ${merged.n} merge(s)`);
    const keptId = matches[0]?.id ?? story.chloe.id;
    const works = d.prepare(
      "SELECT object, valid_from, valid_to, superseded_at FROM facts WHERE subject = ? AND predicate = 'works_at' ORDER BY valid_from",
    ).all(`Person:${keptId}`) as Array<{ object: string; valid_from: string; valid_to: string | null; superseded_at: string | null }>;
    const now = works.find((f) => !f.valid_to && !f.superseded_at);
    check(/brightwater/i.test(now?.object ?? ""), "she works at Brightwater now, per the facts", now ? `${now.object} since ${now.valid_from.slice(0, 10)}` : "no current works_at");
    check(
      (now?.valid_from ?? "").slice(0, 10) === story.chloe.moved_on,
      "the change is dated when it happened, not when Kernl heard of it",
      `valid_from ${(now?.valid_from ?? "—").slice(0, 10)}, expected ${story.chloe.moved_on}`,
    );
    const kestrel = works.find((f) => /kestrel/i.test(f.object));
    check(!!kestrel && !kestrel.superseded_at && !!kestrel.valid_to, "Kestrel Logistics was ended (a change), not erased as a mistake (a correction)",
      kestrel ? `valid_to ${kestrel.valid_to?.slice(0, 10) ?? "—"}, superseded ${kestrel.superseded_at ? "yes" : "no"}` : "no Kestrel fact");
    const byAgents = d.prepare(
      `SELECT DISTINCT CASE WHEN p.actor_name <> '' THEN p.actor_name
                            WHEN a.name IS NOT NULL THEN a.name
                            ELSE p.actor_kind || ':' || p.actor_id END AS actor_name, p.tool AS tool
       FROM tool_provenance p LEFT JOIN agents a ON p.actor_kind = 'agent' AND a.id = p.actor_id
       WHERE p.at >= ? AND p.ok = 1 AND p.tool IN ('kernel_crm_merge', 'kernel_crm_add_identity', 'kernel_facts_assert', 'kernel_crm_add_contact')`,
    ).all(t1) as Array<{ actor_name: string; tool: string }>;
    check(byAgents.some((r) => r.tool === "kernel_crm_merge" || r.tool === "kernel_crm_add_identity"),
      "the audit trail says which agent tied her new address to her record", byAgents.map((r) => `${r.actor_name}: ${r.tool}`).join(", ") || "nothing recorded");
    if (bruno) {
      const brunoTools = toolCalls(bruno.id).map((c) => c.tool);
      check(brunoTools.includes("kernel_facts_explain"), "Bruno looked up what Kernl knew when he sent it", brunoTools.join(", ") || "no tool calls");
      const answer = `${bruno.result ?? ""}`.toLowerCase();
      check(/late|didn'?t know|did not know|only learned|learned .* after|enter|tard/.test(answer), "his answer says the information was late, not the reasoning wrong");
    }
    const lesson = d.prepare("SELECT content FROM agent_learnings WHERE agent_id = ? AND created_at >= ?").all(story.agents.bruno, t1) as Array<{ content: string }>;
    check(lesson.length > 0, "Bruno kept a lesson for next time", lesson[0]?.content.slice(0, 140) ?? "none");
  } finally {
    d.close();
  }
  // Ask the kernel the same question directly, for the record.
  const explained = await mcp.call("kernel_facts_explain", { name: "Chloé", action_ref: story.proposal.ref });
  const verdict = (explained.json as { verdict?: string } | undefined)?.verdict;
  check(verdict === "late_information", "kernel_facts_explain: late_information", verdict ?? explained.text.slice(0, 120));
}

main().catch((e) => {
  writeFileSync(join(dir, "kernel.log"), kernelLog);
  console.error(`✖ ${e instanceof Error ? e.message : String(e)}\n  kernel log: ${join(dir, "kernel.log")}`);
  process.exit(1);
});
