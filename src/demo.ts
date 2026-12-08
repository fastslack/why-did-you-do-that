/**
 * npm run demo — the whole idea in the terminal, in about a second, with no
 * LLM and no keys: seed the story into an in-memory Relate graph and ask it
 * the questions an agent's memory should be able to answer.
 */
import { Memory, type Explanation, CHECK_COST_RATIO } from "./memory.ts";
import { seedStory, marcusReplies, STORY } from "./story.ts";

const C = process.stdout.isTTY && !process.env.NO_COLOR
  ? { b: "\x1b[1m", d: "\x1b[2m", r: "\x1b[31m", g: "\x1b[32m", y: "\x1b[33m", v: "\x1b[35m", c: "\x1b[36m", x: "\x1b[0m" }
  : { b: "", d: "", r: "", g: "", y: "", v: "", c: "", x: "" };
const day = (s: string | null) => (s ? s.slice(0, 16).replace("T", " ") : "—");
const ms = (n: number) => `${C.d}${n.toFixed(2)} ms in Relate${C.x}`;
const h = (t: string, n: number) => console.log(`\n${C.b}${t}${C.x}  ${ms(n)}`);
const VCOL: Record<string, string> = { "late information": C.y, "missed signal": C.c, "wrong belief": C.r };

function explainLines(rows: Explanation[]) {
  // One block per action: the beliefs it rested on that were already untrue.
  const byRun = new Map<string, Explanation[]>();
  for (const e of rows) byRun.set(e.run, [...(byRun.get(e.run) ?? []), e]);
  for (const es of byRun.values()) {
    const e = es[0];
    console.log(`   ${day(e.acted_at)} · ${e.agent} · ${e.tool} · ${e.summary}`);
    for (const x of es) console.log(`      believed ${x.predicate} = "${x.believed}" (written by ${x.written_by} from ${x.source}) · now "${x.truth}"`);
    const col = VCOL[e.verdict] ?? "";
    const why = e.verdict === "missed signal"
      ? `true ${e.true_days_before} days before; ${e.signal_received_by} had received it ${e.signal_days_before} days before: ${e.signal}`
      : e.verdict === "late information" ? `true ${e.true_days_before} days before, learned ${e.learned_days_after} days after; nothing in the office said so`
      : `it never was true; found ${e.learned_days_after} days after`;
    console.log(`      → ${col}${C.b}${e.verdict}${C.x}: ${why}`);
  }
}

const m = await Memory.open(":memory:");
await seedStory(m);

console.log(`${C.b}Why did you do that?${C.x} — agent memory that knows ${C.b}when${C.x}, and repairs what rested on it. On an embedded Relate graph.

  Spring  Agent CRM files nine contacts; four change jobs and the memory hears weeks late; one role guess is wrong.
  Oct 2   Agent CRM files Chloé from an email signature: Kestrel Logistics.
  Nov 1   Chloé moves to Brightwater. Nobody tells the memory.
  Nov 5   Agent Inbox gets a mail from chloe@brightwater.example and files it as an unknown sender.
  Nov 10  Agent Sales sends the Q1 proposal — to Kestrel — and books a visit at Kestrel's office.
  Nov 11  Agent Forecast builds the Q1 forecast on that proposal.
  Nov 12  Her mail arrives again; Agent CRM records the move as a change dated Nov 1.

You ask Agent Sales: ${C.b}why did the proposal go to Kestrel?${C.x}`);

// 1 · What did the memory believe when Agent Sales pressed send?
const asOf = await m.asOf(STORY.person, STORY.proposalAt);
h(`1 · Chloé as the memory had her on Nov 10, 14:30`, asOf.ms);
for (const f of asOf.rows) {
  const col = f.state === "known" ? C.g : f.state === "stale" ? C.r : C.y;
  console.log(`   ${col}${f.state.padEnd(13)}${C.x} ${f.predicate.padEnd(9)} ${f.value}`);
}
console.log(`   ${C.d}stale = believed, no longer true · not yet known = true, not yet learned${C.x}`);

// 2 · Why? Three verdicts, from the graph.
const ex = await m.explain({ person: STORY.person });
h(`2 · Why? What each action rested on that was already untrue — and whether the office could have known`, ex.ms);
explainLines(ex.rows);

// 3 · The ripple: what rested on the old beliefs, at any depth.
const rp = await m.repairs({ person: STORY.person });
h(`3 · The ripple: every piece of work that rested on the old beliefs, and who has to fix it`, rp.ms);
for (const r of rp.rows) console.log(`   ${"   ".repeat(r.depth)}${r.depth ? "↳ " : ""}${C.b}${r.status}${C.x} ${r.suggestion}`);
console.log(`   ${C.d}(:Fact)<-[:RELIED_ON]-(:Run)(()-[:PRODUCED]->(:Output)<-[:USED]-()){0,6}(:Run) — Agent Forecast never touched Chloé, and still gets his repair${C.x}`);

// The four examples: what asking a second before the send would have answered, and what the memory says afterwards.
{
  const t0 = performance.now(), lines: string[] = [];
  for (const [person, run] of [["chloe", "run-sales-1110"], ["hannah", "run-sales-1014"], ["ethan", "run-sales-1104"], ["ingrid", "run-renewals-1106"]]) {
    const who = (await m.people()).rows.find((p) => p.id === person)!, send = await m.sendOf(person, run);
    const a = await m.sendCheck(person, new Date(+new Date(send.at) - 1000));
    const hot = a.beliefs.filter((b) => send.relied.includes(b.id) && b.check != null).sort((x, y) => y.use.risk - x.use.risk)[0];
    const verdict = (await m.explain({ run })).rows[0].verdict, redo = (await m.repairs({ person })).rows.length;
    const before = a.loose.length ? `${C.g}holds the send${C.x}: a mail that names her, received ${a.loose[0].days_before} days before and never linked`
      : hot ? `${C.g}holds the send${C.x}: ${hot.predicate} at ${(100 * hot.use.risk).toFixed(0)}% risk — ${hot.use.why.split(";")[0]}`
      : `${C.y}sends anyway${C.x}: no loose mail, every belief under ${(100 * a.threshold).toFixed(0)}% risk`;
    lines.push(`   ${C.b}${who.name}${C.x} ${C.d}· ${who.about}${C.x}\n      asked first → ${before}\n      afterwards  → ${verdict}; ${redo} things to redo`);
  }
  h(`★ · The four examples: the same send, asking the memory a second before — and what it says afterwards`, performance.now() - t0);
  for (const l of lines) console.log(l);
}

// 4 · Every action on a stale belief.
const au = await m.audit();
h(`4 · Audit: every action taken while holding an untrue belief`, au.ms);
const story = au.rows.filter((a) => a.on === "Chloé Laurent" || a.on === "Marcus Hale");
for (const a of story) console.log(`   ${day(a.at)} · ${a.agent} · ${a.tool} on ${a.on} · ${a.stale.join(", ")}  ${C.d}(${a.repairs_open} repair open)${C.x}`);
console.log(`   ${C.d}+ ${au.rows.length - story.length} more: the sends of the other three examples, and the spring sends that went out on something already untrue${C.x}`);

// 5 · The history of one value.
const hi = await m.history(STORY.person, "works_at");
h(`5 · Where Chloé worked, as the REPLACES chain has it`, hi.ms);
for (const r of hi.rows) console.log(`   ${r.value.padEnd(17)} true ${day(r.true_from)} → ${day(r.true_until)} · recorded ${day(r.recorded)} by ${r.by}${r.how ? ` · then replaced (${r.how})` : ""}`);

// 6 · Risk, learned from the record of use — the model the experiment picked.
const ur = await m.useRecord({ at: "2026-11-25T10:00:00Z" });
h(`6 · The record of use: every send and check, and whether it found the address already dead (as known on Nov 25)`, ur.ms);
for (const r of ur.rows.filter((r) => r.predicate === "email" && r.first_uses + r.later_uses > 0))
  console.log(`   email from ${`"${r.source}"`.padEnd(18)} first uses ${String(r.first_uses).padStart(2)} · ${r.first_stale} already dead   later uses ${String(r.later_uses).padStart(2)} · ${r.later_stale} gone stale over ${r.later_days} days between uses`);
console.log(`   ${C.d}A send that goes through proves the address that day; so the risk of the next one is the days since then, not the age of the fact.
   Why this model: npm run experiment — on simulated offices with known truth, "older than 30 days, check" and a source's
   share-of-facts-kept cost more than never checking; the record of use is the only one that beat it (see EXPERIMENT.md).${C.x}`);

// 7 · The lessons travel, and the next ripple.
const run = await m.run("renewals", "2026-11-25T10:00:00Z", "send the renewal to Marcus", "run-renewals-1125");
const ba = await m.beforeAct({ run, person: "marcus", at: "2026-11-25T10:00:00Z" });
h(`7 · Nov 25, before Agent Renewals writes to Marcus again: what the memory holds, the chance it is already wrong, and what others learned`, ba.ms);
for (const b of ba.beliefs) {
  console.log(`   ${b.predicate.padEnd(9)} ${b.value.padEnd(26)} ${b.source} (${b.written_by}) · ${C.b}${(100 * b.use.risk).toFixed(1)}%${C.x} ${C.d}${b.use.why}${C.x}`);
  if (b.check) console.log(`      ${C.y}${C.b}check before acting${C.x}: ${b.check}`);
}
console.log(`   ${C.d}Under 1 in ${CHECK_COST_RATIO}: not worth a check. The lessons, though, are about listening:${C.x}`);
for (const l of ba.lessons) console.log(`   ${C.v}lesson from ${l.by}${C.x}: ${l.text}\n      ${C.d}from: ${l.from_action}${C.x}`);
console.log(`   That afternoon Marcus writes in from marcus@eastgate.example: he joined Eastgate on Nov 3. Linked, it is a change.`);
await marcusReplies(m);
const ex2 = await m.explain({ person: "marcus" });
explainLines(ex2.rows);
for (const r of (await m.repairs({ person: "marcus" })).rows) console.log(`   ${C.b}${r.status}${C.x} ${r.suggestion}`);

const st = await m.stats();
console.log(`\n${C.b}In the graph${C.x}: ${st.nodes.map((n) => `${n.count} ${n.label}`).join(" · ")}`);
console.log(`              ${st.relationships.map((r) => `${r.count} ${r.type}`).join(" · ")}`);
console.log(`
${C.b}Verdicts:${C.x} Agent Sales's proposal — ${C.c}${C.b}missed signal${C.x}: the office had her new address 5 days before, and the lesson goes to Agent Inbox, not Agent Sales.
          Agent Sales's intro — ${C.r}${C.b}wrong belief${C.x}. Agent Renewals's renewal — ${C.y}${C.b}late information${C.x}: nobody could have known.
          And caution would not have saved them: the risk of each send was low. Connecting the mail that came in would have.

Next:  npm start            the time machine in the browser, and an MCP server your agent can use
       npm test             the same answers, checked
       npm run bench        the as-of query, the ripple and trust at 3k–48k facts`);
