#!/usr/bin/env bun
/**
 * Seed a fresh, fictional Kernl for the "why did you do that?" demo.
 *
 *   bun scripts/demo-seed-explain.ts <empty-dir>
 *
 * then start a kernel on it from inside that directory (it prints the exact
 * command), so whatever the kernel keeps under ./data stays in the demo too.
 * Port 3187 keeps it apart from a Kernl already on 3086.
 *
 * The story, on dates relative to when the seed runs (N = now):
 *
 *   N-41d  Anna · CRM records Chloé Laurent from an email signature: she
 *          works at Kestrel Logistics, chloe@kestrel-logistics.example.
 *   N-11d  Chloé moves to Brightwater. Nobody tells Kernl.
 *   N-2d   Bruno · Sales sends her a proposal — to the Kestrel address.
 *   N-1h   A mail arrives from chloe@brightwater.example. Iris · Inbox files
 *          the sender as a new contact (a duplicate, left for the live demo
 *          to merge); Anna · CRM records the change, dated from N-11d.
 *
 * Then ask Kernl: "Why did you send Chloé's proposal to her old address?" —
 * kernel_facts_explain { name: "Chloé", action_ref: "demo-proposal-chloe" }
 * answers late_information: Kernl learned of the move 2 days after the send.
 *
 * Iris, Anna and Bruno are real agents of an office "Sales" (Iris hands to Anna;
 * Bruno answers the user), created with the office kit kernel_office_create uses, so they show
 * in the 3D office view and can be run against the story; the audit trail is
 * theirs. kernel_crm_duplicates finds the two Chloés at 0.85: the new
 * contact's company is where the facts say she works now.
 *
 * Start the kernel with KERNEL_ASSETS_DIR (the command it prints does) so it
 * loads the bundled extensions, the CRM among them, from this checkout.
 *
 * Everything is fictional (.example domains). The facts and the audit trail
 * are written through the kernel's own FactStore and ProvenanceService on a
 * replayed clock, so both timelines are exactly what a live run would leave.
 * SQLite only: the kernel fills its Relate graph from these tables on first
 * start (graph backfill).
 *
 * Refuses any directory that already holds a kernel.db, so it can never write
 * over a real Kernl.
 */

import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { runMigrations } from "../src/core/db/migrations.js";
import { brainMigrations } from "../src/modules/brain/migrations.js";
import { provenanceMigrations } from "../src/modules/provenance/migrations.js";
import { FactStore, type AssertInput } from "../src/modules/brain/facts.js";
import { ProvenanceService } from "../src/modules/provenance/service.js";
import { crmMigrations } from "../assets/extensions/people/crm/_module/migrations/001_crm.js";
import { agentsMigrations } from "../src/modules/agents/migrations.js";
import { AgentService } from "../src/modules/agents/service.js";
import { materializeOffice, officeDefinitionFromJson } from "../src/modules/agents/office-kit.js";
import { EventBus } from "../src/core/event-bus.js";

// --live: stop before Chloé's mail arrives, so the office handles it for real (scripts/demo-run.ts).
const live = process.argv.includes("--live");
// --executor=native runs the agents on the kernel's own loop with whatever provider
// AGENTS_DEFAULT_MODEL_CHAIN names (an API key). The default, claude_code, runs each
// agent in the Claude Code CLI against this kernel's tools: a logged-in `claude` is enough.
const executorArg = process.argv.find((a) => a.startsWith("--executor="))?.slice("--executor=".length) ?? "claude_code";
if (executorArg !== "claude_code" && executorArg !== "native") {
  console.error("--executor must be claude_code or native");
  process.exit(1);
}
const executor = executorArg as "claude_code" | "native";
const dirArg = process.argv.slice(2).find((a) => !a.startsWith("--"));
if (!dirArg || dirArg.startsWith("-")) {
  console.error("Usage: bun scripts/demo-seed-explain.ts [--live] [--executor=claude_code|native] <empty-dir>");
  process.exit(1);
}
const dir = resolve(dirArg);
const dbPath = resolve(dir, "kernel.db");
if (existsSync(dbPath) || existsSync(resolve(dir, "graph"))) {
  console.error(`✖  ${dir} already holds a Kernl. Pick an empty directory — this seed never writes over one.`);
  process.exit(1);
}
mkdirSync(dir, { recursive: true });

const db = new Database(dbPath);
db.exec("PRAGMA journal_mode = WAL");
runMigrations(db as never, "brain", brainMigrations);
runMigrations(db as never, "provenance", provenanceMigrations);
runMigrations(db as never, "crm", crmMigrations);
runMigrations(db as never, "agents", agentsMigrations);

// ── A replayed clock ─────────────────────────────────────────────────

const N = Date.now();
const H = 3_600_000;
const D = 24 * H;
/** Midnight UTC today: the story's dates fall on whole days and hours. */
const DAY0 = N - (N % D);
let clock = N;
const iso = (ms: number) => new Date(ms).toISOString();
const at = (ms: number) => { clock = ms; };
const now = () => iso(clock);

const facts = new FactStore(db as never, () => null, now);
const prov = new ProvenanceService(db as never, () => null, now);

// ── The office: three real agents ───────────────────────────────────
//
// Created with the same office kit as kernel_office_create, so they are
// ordinary agents of this Kernl: they show in the 3D office view, can be run,
// and the audit trail below is theirs.

const SALES_OFFICE = {
  name: "Sales",
  description: "Sales office of the demo: inbox, CRM and sales, working on one graph.",
  color: "#0ea5e9",
  agents: [
    {
      slug: "demo-iris-inbox",
      name: "Iris · Inbox",
      role: "worker",
      description: "Reads incoming mail and files each sender in the CRM.",
      prompt:
        "You are Iris, the inbox agent. For each incoming message, look the sender up by their address " +
        "(kernel_crm_find). A matching name is not enough — people share names. If that address is not in the CRM, " +
        "add the sender as a new contact with the company they write from (kernel_crm_add_contact); then log the " +
        "message as an interaction on that contact. Never decide that two contacts are the same person and never " +
        "attach addresses to an existing record: that is Anna's job, and the office hands every message over to her " +
        "when you finish.",
      tools: ["kernel_crm_find", "kernel_crm_add_contact", "kernel_crm_log_interaction", "kernel_crm_get_contact"],
      chainTo: ["demo-anna-crm"],
    },
    {
      slug: "demo-anna-crm",
      name: "Anna · CRM",
      role: "worker",
      description: "Keeps one record per person and the facts about them current.",
      prompt:
        "You are Anna, the CRM agent. Keep exactly one record per person: look for duplicates (kernel_crm_duplicates), " +
        "read both records (kernel_crm_person_360) and merge them when they are the same person (kernel_crm_merge). " +
        "Record what changed as facts (kernel_facts_assert): a new employer or address is a change (mode 'change') dated " +
        "from when it became true, not a correction. Say where each fact came from (source).",
      tools: [
        "kernel_crm_duplicates", "kernel_crm_person_360", "kernel_crm_merge", "kernel_crm_not_duplicate",
        "kernel_crm_add_identity", "kernel_facts_assert", "kernel_facts_query", "kernel_crm_find",
      ],
    },
    {
      slug: "demo-bruno-sales",
      name: "Bruno · Sales",
      role: "manager",
      description: "Sends proposals and answers for what was sent.",
      prompt:
        "You are Bruno, the sales agent. When something you sent may have gone wrong, explain it before acting: " +
        "kernel_facts_explain tells what Kernl believed when you acted and what was true. If the information was late, " +
        "act again on what is true now, log it (kernel_crm_log_interaction) and keep the lesson (kernel_agents_add_learning). " +
        "You do not send or queue mail (no kernel_email_send, no kernel_outbox_propose): anything that must be re-sent " +
        "goes on the contact's record, and you tell the user what to send.",
      tools: [
        "kernel_facts_explain", "kernel_facts_query", "kernel_crm_person_360", "kernel_crm_log_interaction",
        "kernel_audit_who_changed", "kernel_agents_add_learning",
      ],
    },
  ],
};

const agentService = new AgentService(db as never, new EventBus());
const office = materializeOffice(
  db as never,
  agentService,
  officeDefinitionFromJson({ ...SALES_OFFICE, agents: SALES_OFFICE.agents.map((a) => ({ ...a, executor })) }),
  {},
);
const agentId = (slug: string) => {
  const a = agentService.getAgentBySlug(slug);
  if (!a) throw new Error(`office kit did not create ${slug}`);
  return a.id;
};
const AGENTS = {
  anna: { kind: "agent" as const, id: agentId("demo-anna-crm"), name: "Anna · CRM", runId: "" },
  bruno: { kind: "agent" as const, id: agentId("demo-bruno-sales"), name: "Bruno · Sales", runId: "" },
  iris: { kind: "agent" as const, id: agentId("demo-iris-inbox"), name: "Iris · Inbox", runId: "" },
};
type Actor = (typeof AGENTS)[keyof typeof AGENTS];
const run = (a: Actor) => ({ ...a, runId: `demo-run-${a.name.split(" ")[0].toLowerCase()}-${clock}` });

function contact(by: Actor, c: { name: string; email: string; company?: string; phone?: string; relationship?: string; notes?: string }): string {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO contacts (id, name, email, phone, company, relationship, notes, last_interaction, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?)`,
  ).run(id, c.name, c.email, c.phone ?? "", c.company ?? "", c.relationship ?? "professional", c.notes ?? "", now(), now());
  prov.record({ tool: "kernel_crm_add_contact", args: { name: c.name, email: c.email }, structured: { id }, ok: true, actor: run(by) });
  return id;
}

function interaction(contactId: string, type: string, summary: string) {
  db.prepare("INSERT INTO interactions (id, contact_id, type, summary, date, created_at) VALUES (?, ?, ?, ?, ?, ?)")
    .run(randomUUID(), contactId, type, summary, now(), now());
  db.prepare("UPDATE contacts SET last_interaction = ?, updated_at = ? WHERE id = ?").run(now(), now(), contactId);
}

function fact(by: Actor, input: AssertInput) {
  const out = facts.assert(input);
  prov.record({
    tool: "kernel_facts_assert",
    args: { subject: input.subject, predicate: input.predicate, object: input.object, mode: input.mode ?? "change" },
    structured: { fact: { id: out.fact.id } },
    ok: true,
    actor: run(by),
  });
  return out;
}

// ── The people around her ───────────────────────────────────────────

at(DAY0 - 60 * D + 9 * H);
const andre = contact(AGENTS.anna, { name: "Andre Keller", email: "andre.keller@brightwater.example", company: "Brightwater" });
fact(AGENTS.anna, { subject: `Person:${andre}`, subjectName: "Andre Keller", predicate: "works_at", object: "Brightwater", validFrom: iso(DAY0 - 400 * D), source: "LinkedIn import" });
fact(AGENTS.anna, { subject: `Person:${andre}`, predicate: "role", object: "CTO", validFrom: iso(DAY0 - 400 * D), source: "LinkedIn import" });

const sophie = contact(AGENTS.anna, { name: "Sophie Dubois", email: "sophie@kestrel-logistics.example", company: "Kestrel Logistics" });
fact(AGENTS.anna, { subject: `Person:${sophie}`, subjectName: "Sophie Dubois", predicate: "works_at", object: "Kestrel Logistics", validFrom: iso(DAY0 - 900 * D), source: "email signature" });
fact(AGENTS.anna, { subject: `Person:${sophie}`, predicate: "role", object: "Operations lead", validFrom: iso(DAY0 - 900 * D), source: "email signature" });

const marcus = contact(AGENTS.anna, { name: "Marcus Reid", email: "marcus.reid@example.com", relationship: "personal" });
fact(AGENTS.anna, { subject: `Person:${marcus}`, subjectName: "Marcus Reid", predicate: "lives_in", object: "Leeds", validFrom: iso(DAY0 - 2000 * D), source: "told by the user" });

// ── Chloé ───────────────────────────────────────────────────────────

const CHLOE_OLD = "chloe.laurent@kestrel-logistics.example";
const CHLOE_NEW = "chloe@brightwater.example";

at(DAY0 - 41 * D + 10 * H);
const chloe = contact(AGENTS.anna, {
  name: "Chloé Laurent", email: CHLOE_OLD, company: "Kestrel Logistics", phone: "+54 11 5555 0142",
  notes: "Met at the logistics expo. Interested in route planning.",
});
const L = `Person:${chloe}`;
interaction(chloe, "email", "First contact after the logistics expo — asked for pricing.");
fact(AGENTS.anna, { subject: L, subjectName: "Chloé Laurent", predicate: "works_at", object: "Kestrel Logistics", validFrom: iso(DAY0 - 700 * D), source: "email signature", sourceRef: "mail:expo-followup" });
fact(AGENTS.anna, { subject: L, predicate: "email", object: CHLOE_OLD, validFrom: iso(DAY0 - 700 * D), source: "email signature", sourceRef: "mail:expo-followup" });
fact(AGENTS.anna, { subject: L, predicate: "role", object: "Head of purchasing", validFrom: iso(DAY0 - 700 * D), source: "email signature", sourceRef: "mail:expo-followup" });
fact(AGENTS.anna, { subject: L, predicate: "lives_in", object: "Lyon", validFrom: iso(DAY0 - 700 * D), source: "email signature", sourceRef: "mail:expo-followup" });
fact(AGENTS.anna, { subject: L, predicate: "interested_in", object: "route planning", multi: true, validFrom: iso(DAY0 - 41 * D), source: "first email" });

at(DAY0 - 20 * D + 15 * H);
interaction(chloe, "meeting", "Call with Chloé: wants a proposal for 40 trucks before quarter end.");
fact(AGENTS.anna, { subject: L, predicate: "interested_in", object: "fleet telemetry", multi: true, validFrom: iso(DAY0 - 20 * D), source: "call notes" });

// N-11d: she moves to Brightwater. Kernl hears nothing.

// Two days ago at 14:30 UTC: the proposal goes out to the address Kernl had.
at(DAY0 - 2 * D + 14.5 * H);
const sendAt = clock;
prov.record({
  tool: "kernel_email_send",
  args: { draft_id: "demo-proposal-chloe", to: CHLOE_OLD, subject: "Proposal: route planning for 40 trucks" },
  structured: { id: "demo-proposal-chloe", status: "sent" },
  ok: true,
  actor: run(AGENTS.bruno),
});
interaction(chloe, "email", `Proposal sent to ${CHLOE_OLD}: route planning for 40 trucks.`);

const story = {
  office: { id: office.flowId, name: office.flowName },
  agents: { iris: AGENTS.iris.id, anna: AGENTS.anna.id, bruno: AGENTS.bruno.id },
  executor,
  chloe: { id: chloe, old_email: CHLOE_OLD, new_email: CHLOE_NEW, moved_on: iso(DAY0 - 11 * D).slice(0, 10) },
  proposal: { ref: "demo-proposal-chloe", sent_at: iso(sendAt), subject: "Proposal: route planning for 40 trucks" },
  live,
};
writeFileSync(resolve(dir, "demo.json"), JSON.stringify(story, null, 2) + "\n");

if (live) {
  db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  db.close();
  console.log(`✔  Fictional demo Kernl seeded at ${dir}, up to the proposal Bruno sent to ${CHLOE_OLD}.
   Chloé's mail from ${CHLOE_NEW} has not arrived: scripts/demo-run.ts delivers it to the office.`);
  process.exit(0);
}

// ── An hour ago: news from her new address ──────────────────────────

at(N - 1 * H);
const chloeNew = contact(AGENTS.iris, {
  name: "Chloé Laurent", email: CHLOE_NEW, company: "Brightwater",
  notes: "Wrote from a new address: moved to Brightwater, asks to meet Thursday at their Palermo office.",
});
interaction(chloeNew, "email", "“I've moved to Brightwater — let's meet Thursday at our Palermo office.”");

at(N - 1 * H + 4 * 60_000);
const moved = iso(DAY0 - 11 * D);
fact(AGENTS.anna, { subject: L, predicate: "works_at", object: "Brightwater", validFrom: moved, source: "email from her new address", sourceRef: `contact:${chloeNew}` });
fact(AGENTS.anna, { subject: L, predicate: "email", object: CHLOE_NEW, validFrom: moved, source: "email from her new address", sourceRef: `contact:${chloeNew}` });

db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
db.close();

console.log(`✔  Fictional demo Kernl seeded at ${dir}

   Office          ${office.flowName} (${office.flowId}): Iris · Inbox → Anna · CRM, and Bruno · Sales
   Chloé Laurent  ${L}
   duplicate       Person:${chloeNew}  (same person, new address — merge it live)
   proposal sent   ${iso(sendAt)} by Bruno · Sales to ${CHLOE_OLD}
   Kernl learned   ${iso(N - H + 4 * 60_000)} that she moved on ${moved.slice(0, 10)}

Start it beside your own Kernl:

   cd ${dir}
   SQLITE_PATH=${dbPath} DASHBOARD_PORT=3187 KERNEL_ASSETS_DIR=${resolve(import.meta.dir, "..", "assets")} \\
     bun run ${resolve(import.meta.dir, "..", "bin", "mcp-server.ts")}

   Dashboard and MCP: http://127.0.0.1:3187 (token in ${resolve(dir, ".kernel-auth-token")} once it starts)

Then ask: "Why did you send Chloé's proposal to her old address?"
   kernel_facts_explain { "name": "Chloé", "action_ref": "demo-proposal-chloe" }
`);
