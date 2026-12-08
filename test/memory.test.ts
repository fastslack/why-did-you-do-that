import { test } from "node:test";
import assert from "node:assert/strict";
import { Memory } from "../src/memory.ts";
import { seedStory, marcusReplies, STORY } from "../src/story.ts";

const fresh = async () => { const m = await Memory.open(":memory:"); await seedStory(m); return m; };

test("as of the proposal: Kestrel is stale, Brightwater not yet known, the corrected role known", async () => {
  const m = await fresh();
  const { rows } = await m.asOf(STORY.person, STORY.proposalAt);
  const state = (p: string, v: string) => rows.find((r) => r.predicate === p && r.value === v)?.state;
  assert.equal(state("works_at", "Kestrel Logistics"), "stale");
  assert.equal(state("works_at", "Brightwater"), "not yet known");
  assert.equal(state("role", "Head of purchasing"), "known");
  assert.equal(state("role", "Head of sales"), undefined, "a corrected fact never was true and is no longer believed");
});

test("before the move, Kestrel was known", async () => {
  const m = await fresh();
  const { rows } = await m.asOf(STORY.person, "2026-10-25T00:00:00Z");
  assert.equal(rows.find((r) => r.predicate === "works_at")?.state, "known");
});

test("the contract went to a guessed role: a wrong belief, and asking first flags the guess", async () => {
  const m = await fresh();
  const sent = (await m.explain({ run: "run-sales-1014" })).rows;
  assert.equal(sent.length, 1);
  assert.equal(sent[0].verdict, "wrong belief");
  assert.equal(sent[0].truth, "Purchasing assistant");
  // A second before the send: one of the two guessed roles the office had used was wrong.
  const role = (await m.sendCheck("hannah", "2026-10-14T10:59:59Z")).beliefs.find((b) => b.predicate === "role")!;
  assert.match(role.use.why, /1 of 2 first uses/);
  assert.ok(role.check != null);
  assert.equal((await m.repairs({ person: "hannah" })).rows.length, 3);
});

test("an address not proven for months is flagged; one that went through 16 days ago is not", async () => {
  const m = await fresh();
  const old = (await m.sendCheck("ethan", "2026-11-04T10:29:59Z")).beliefs.find((b) => b.predicate === "email")!;
  assert.equal(old.use.since_proof_days, 126);
  assert.ok(old.check != null);
  const recent = await m.sendCheck("ingrid", "2026-11-06T09:59:59Z");
  assert.ok(recent.beliefs.every((b) => b.check == null));
  assert.deepEqual(recent.loose, []);
  for (const p of ["ethan", "ingrid"]) {
    assert.ok((await m.explain({ person: p })).rows.every((r) => r.verdict === "late information"));
    assert.equal((await m.repairs({ person: p })).rows.length, 3);
  }
});

test("the page lists the four examples, in order", async () => {
  const m = await fresh();
  const shown = (await m.people()).rows.filter((p) => p.example != null).sort((a, b) => a.example! - b.example!);
  assert.deepEqual(shown.map((p) => p.id), ["chloe", "hannah", "ethan", "ingrid"]);
});

test("the proposal was a missed signal: Agent Inbox had her new address 5 days before, unconnected", async () => {
  const m = await fresh();
  const rows = (await m.explain({ run: "run-sales-1110" })).rows;
  assert.deepEqual(rows.map((r) => r.predicate).sort(), ["email", "works_at"]);
  for (const r of rows) {
    assert.equal(r.verdict, "missed signal");
    assert.equal(r.signal_received_by, "Agent Inbox");
    assert.equal(r.signal_days_before, 5);
    assert.equal(r.true_days_before, 9);
  }
});

test("explain only blames what the action relied on", async () => {
  const m = await fresh();
  const rows = (await m.explain({ run: "run-sales-1110-visit" })).rows;
  assert.deepEqual(rows.map((r) => r.predicate), ["works_at"]);
});

test("without the Nov 5 mail, the same proposal is late information", async () => {
  const m = await Memory.open(":memory:");
  await seedStory(m);
  await m.q("drop signal", "MATCH (s:Signal {id: 'sig-1105'}) DETACH DELETE s");
  const rows = (await m.explain({ run: "run-sales-1110" })).rows;
  assert.ok(rows.every((r) => r.verdict === "late information"));
});

test("the ripple reaches the proposal, the visit — and the forecast built on the proposal", async () => {
  const m = await fresh();
  const { rows } = await m.repairs({ person: STORY.person });
  const by = (run: string) => rows.find((r) => r.run === run);
  assert.equal(by("run-sales-1110")?.depth, 0);
  assert.equal(by("run-sales-1110-visit")?.depth, 0);
  const forecast = by("run-forecast-1111");
  assert.equal(forecast?.depth, 1);
  assert.equal(forecast?.agent, "Agent Forecast");
  assert.equal(forecast?.via, "run-sales-1110");
  assert.equal(rows.length, 3);
  assert.ok(rows.every((r) => r.status === "open"));
});

test("the ripple skips work done while the old belief was still true", async () => {
  const m = await Memory.open(":memory:");
  await m.agent("a", "A"); await m.person("p", "P");
  const r1 = await m.run("a", "2026-01-01T00:00:00Z", "file");
  const f = await m.assert({ run: r1, person: "p", predicate: "city", object: "Leeds", source: "form", recordedAt: "2026-01-01T00:00:00Z", validFrom: "2025-01-01T00:00:00Z" });
  const before = await m.run("a", "2026-02-01T00:00:00Z", "ship in February");
  await m.act({ run: before, person: "p", tool: "parcel_ship", summary: "Feb parcel", at: "2026-02-01T00:00:00Z" });
  const after = await m.run("a", "2026-03-01T00:00:00Z", "ship in March");
  await m.act({ run: after, person: "p", tool: "parcel_ship", summary: "Mar parcel", at: "2026-03-01T00:00:00Z" });
  const r3 = await m.run("a", "2026-03-05T00:00:00Z", "update");
  await m.change({ run: r3, fact: f, object: "Bristol", source: "her call", validFrom: "2026-02-20T00:00:00Z", recordedAt: "2026-03-05T00:00:00Z" });
  const { rows } = await m.repairs({});
  assert.deepEqual(rows.map((r) => r.run), [after]);
  const ex = (await m.explain({ run: after })).rows;
  assert.equal(ex[0].verdict, "late information");
  assert.equal(ex[0].true_days_before, 9);
  assert.equal(ex[0].learned_days_after, 4);
});

test("Marcus's reply: Agent Renewals's renewal was late information, and gets a repair", async () => {
  const m = await fresh();
  await marcusReplies(m);
  const ex = (await m.explain({ person: "marcus" })).rows;
  assert.ok(ex.length > 0 && ex.every((r) => r.verdict === "late information"));
  const rep = (await m.repairs({ person: "marcus" })).rows;
  assert.equal(rep.length, 1);
  assert.equal(rep[0].agent, "Agent Renewals");
  await m.resolveRepair({ repair: rep[0].id, note: "resent to marcus@eastgate.example" });
  assert.equal((await m.repairs({ person: "marcus", status: "open" })).rows.length, 0);
});

test("audit judges outbound actions only, on what they relied on", async () => {
  const m = await fresh();
  const { rows } = await m.audit();
  const chloe = rows.filter((r) => r.on === "Chloé Laurent");
  assert.equal(chloe.length, 2);
  assert.ok(chloe.every((r) => r.agent === "Agent Sales" && r.repairs_open === 1));
  // So are the five spring sends that bounced, the spring intro to a guessed role, and the other three examples' sends.
  assert.equal(rows.filter((r) => r.tool === "email_send" && r.on !== "Chloé Laurent").length, 9);
});

test("history follows REPLACES back from what is held now", async () => {
  const m = await fresh();
  const { rows } = await m.history(STORY.person, "works_at");
  assert.deepEqual(rows.map((r) => r.value), ["Kestrel Logistics", "Brightwater"]);
  assert.equal(rows[0].how, "change");
});

test("a change can only replace a current belief", async () => {
  const m = await fresh();
  const run = await m.run("crm", "2026-11-20T00:00:00Z", "test");
  await assert.rejects(m.change({ run, fact: "f-works-kestrel", object: "X", source: "s", validFrom: "2026-11-15T00:00:00Z" }), /not a current belief/);
});

test("before acting, Agent Renewals gets the lessons through the graph, and the recall is recorded", async () => {
  const m = await fresh();
  const run = await m.run("renewals", "2026-11-25T10:00:00Z", "renewal");
  const r = await m.beforeAct({ run, person: "marcus", at: "2026-11-25T10:00:00Z" });
  assert.equal(r.beliefs.find((b) => b.predicate === "email")?.age_days, 68);
  assert.deepEqual(r.lessons.map((l) => l.by).sort(), ["Agent Inbox", "Agent Sales", "Agent Sales"]);
  const { rows } = await m.q<{ n: number }>("t", "MATCH (:Run {id: $run})-[:RECALLED]->(l:Lesson) RETURN count(l) AS n", { run });
  assert.equal(rows[0].n, 3);
});

test("the time machine sees the unconnected mail on the handle the truth now carries", async () => {
  const m = await fresh();
  const g = await m.graphAt(STORY.person, STORY.proposalAt);
  assert.equal(g.signals.length, 1);
  assert.equal(g.signals[0].linked, false);
  assert.equal(g.signals[0].fact, "f-email-brightwater");
});

test("trust is learned from the history, as known at the time", async () => {
  const m = await fresh();
  const at = (t: string, source: string, predicate: string) => m.trust({ at: t, source, predicate }).then((r) => r.rows[0]);
  // On Nov 10 the office had seen 7 of its 14 signature emails change (one already had when filed).
  const then = await at(STORY.proposalAt, "email signature", "email");
  assert.deepEqual([then.n, then.changed, then.wrong], [14, 7, 0]);
  // In April it had seen none of that yet.
  const april = await at("2026-04-01T00:00:00Z", "email signature", "email");
  assert.deepEqual([april.n, april.changed], [2, 0]);
  // Call notes held up; guesses did not.
  assert.equal((await at(STORY.proposalAt, "call notes", "role")).trust, 0.92);
  assert.equal((await at(STORY.proposalAt, "a guess from the signature", "role")).wrong, 2);
});

test("before acting, the risk comes from the record of use: a later use is judged by the days since it last went through", async () => {
  const m = await fresh();
  const run = await m.run("renewals", "2026-11-25T10:00:00Z", "renewal");
  const { beliefs } = await m.beforeAct({ run, person: "marcus", at: "2026-11-25T10:00:00Z" });
  const email = beliefs.find((b) => b.predicate === "email")!;
  // Agent Renewals's Nov 8 renewal went out on it (nobody knows yet it was already stale): 17 days since.
  assert.equal(email.use.first, false);
  assert.equal(email.use.since_proof_days, 17);
  assert.ok(email.use.risk > 0 && email.use.risk < 0.1);
  assert.equal(email.check, null);
});

test("a first use is judged by how often the source's facts were already untrue at their first use", async () => {
  const m = await fresh();
  // A new contact filed from a signature on Nov 20: one of the 14 first sends to signature addresses bounced.
  await m.person("nuevo", "Nuevo Contacto");
  const r0 = await m.run("crm", "2026-11-20T10:00:00Z", "file");
  await m.assert({ run: r0, person: "nuevo", predicate: "email", object: "n@x.example", source: "email signature", recordedAt: "2026-11-20T10:00:00Z" });
  const run = await m.run("sales", "2026-11-25T10:00:00Z", "intro");
  const { beliefs } = await m.beforeAct({ run, person: "nuevo", at: "2026-11-25T10:00:00Z" });
  const email = beliefs.find((b) => b.predicate === "email")!;
  assert.equal(email.use.first, true);
  assert.match(email.use.why, /1 of 14 first uses/);
});

test("explain shows the source's record as it stood when the agent acted", async () => {
  const m = await fresh();
  const [r] = (await m.explain({ run: "run-sales-1014" })).rows;
  assert.deepEqual([r.record_then.n, r.record_then.wrong, r.record_then.trust], [3, 1, 0.6]);
});

test("a thin record never asks for a check", async () => {
  const m = await fresh();
  const run = await m.run("sales", "2026-11-25T10:00:00Z", "visit");
  const { beliefs } = await m.beforeAct({ run, person: "chloe", at: "2026-11-25T10:00:00Z" });
  const city = beliefs.find((b) => b.predicate === "lives_in")!;
  assert.equal(city.record.n, 1);
  assert.equal(city.check, null);
});

test("the page's write: the person moves, an agent writes on the old belief, and the memory explains it once it hears", async () => {
  const m = await fresh();
  const { moveAgain } = await import("../src/story.ts");
  const done = await moveAgain(m, STORY.person);
  assert.equal(done.to, "Blue Coast");
  assert.ok(done.movedAt < done.sentAt && done.sentAt < done.heardAt);
  const rows = (await m.explain({ run: done.run })).rows;
  assert.deepEqual(rows.map((r) => [r.predicate, r.truth, r.verdict]), [["email", "chloe@bluecoast.example", "late information"], ["works_at", "Blue Coast", "late information"]]);
  assert.ok((await m.repairs({ person: STORY.person, status: "open" })).rows.some((r) => r.run === done.run), "the send is flagged to redo");
  // Pressed again, she moves on from there.
  assert.equal((await moveAgain(m, STORY.person)).to, "Long Hill");
});

test("the numbers the page quotes from the experiment are the experiment's", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
  const [, rule, never] = read("web/index.html").match(/EVIDENCE = \{ rule: ([\d.]+), never: ([\d.]+)/) ?? [];
  const cost = (policy: string) => (JSON.parse(read("experiment/results.json")).summary as { policy: string; cost: number }[]).find((s) => s.policy === policy)!.cost.toFixed(1);
  assert.equal(rule, cost("record of use, risk ≥ 0.1 + linked mail"));
  assert.equal(never, cost("never check"));
});

test("asking before the proposal finds the loose mail that names her; once the memory has that news, it is old mail", async () => {
  const m = await fresh();
  const before = await m.sendCheck("chloe", "2026-11-10T14:29:59Z");
  assert.deepEqual(before.loose.map((s) => [s.id, s.days_before]), [["sig-1105", 5]]);
  // After Nov 12 the memory recorded her move: the mail of Nov 5 says nothing it does not hold.
  assert.deepEqual((await m.sendCheck("chloe", "2026-11-20T10:00:00Z")).loose, []);
  // Someone the mail does not name gets nothing.
  assert.deepEqual((await m.sendCheck("marcus", "2026-11-10T14:29:59Z")).loose, []);
});
