/**
 * The story, written through the memory's own API (no raw CREATE): a small
 * sales office of five agents and four worked examples, each a thing that
 * happens in any company. All fictional; addresses use `.example` domains.
 *
 *   1 · Chloé changed jobs, and the news sat in the inbox.          missed signal
 *       Nov 1 she moves to Brightwater. Nov 5 Agent Inbox files her mail from
 *       the new address as an unknown sender. Nov 10 Agent Sales sends the Q1
 *       proposal to the old company and books a visit there; Nov 11 Agent
 *       Forecast builds on the proposal. Nov 12 the mail is connected.
 *   2 · Hannah's role was a guess.                                   wrong belief
 *       Oct 6 Agent CRM reads "Head of purchasing" off a signature. Oct 14
 *       Agent Sales sends her the contract draft and books the signing; Oct 15
 *       Agent Forecast counts the deal. Oct 21 the call notes say she is the
 *       purchasing assistant: it never was true.
 *   3 · Nobody had written to Ethan in months.                 late information
 *       His address last went through on Jul 1. Oct 10 he leaves. Nov 4 Agent
 *       Sales sends him a year-end offer and books a call; Nov 5 Agent
 *       Forecast counts it. Nov 7 the bounce brings the news.
 *   4 · Ingrid left last week, and nothing said so.               late information
 *       Her address went through on Oct 20. Nov 2 she leaves. Nov 6 Agent
 *       Renewals sends the renewal notice and books the renewal call; Nov 7
 *       Agent Forecast counts the renewal. Nov 9 the bounce brings the news.
 *
 * Asked a second before each send, the memory stops the first three: a loose
 * mail that names Chloé, a guess whose source was wrong half the time, an
 * address not proven for four months. Nothing warns about Ingrid, and it says
 * so. Afterwards it explains all four and lists what has to be redone.
 *
 * Before all that, the office has a past (`seedHistory`): nine contacts Agent CRM
 * filed in the spring, whom Agent Sales introduces itself to and then writes to
 * about monthly. Four change jobs and one had already left when filed; each
 * time, the next send bounces and that is how the office hears. Two role
 * guesses, one of them wrong. Nobody wrote a rule from it; the memory's risk
 * per source is computed from that history. They are background: the page
 * lists the four examples.
 *
 * Marcus is left for your agent: he moved on Nov 3 and nobody knows. `npm run
 * demo` (or an agent through MCP) records it on Nov 25 and watches the ripple
 * reach Agent Renewals's renewal notice.
 */
import { Memory } from "./memory.ts";

export const STORY = {
  person: "chloe",
  /** The moment Agent Sales pressed send. */
  proposalAt: "2026-11-10T14:30:00Z",
  heardAt: "2026-11-12T14:50:00Z",
  marcusReplyAt: "2026-11-25T16:00:00Z",
};

export async function seedStory(m: Memory) {
  await m.agent("inbox", "Agent Inbox", "files incoming mail and the people in it");
  await m.agent("crm", "Agent CRM", "keeps what the office knows about people");
  await m.agent("sales", "Agent Sales", "writes proposals and books visits");
  await m.agent("renewals", "Agent Renewals", "renews contracts");
  await m.agent("forecast", "Agent Forecast", "builds the sales forecast from open proposals");
  await m.person("chloe", "Chloé Laurent", { n: 1, about: "changed jobs, and the news sat in the inbox" });
  await m.person("hannah", "Hannah Becker", { n: 2, about: "her role was a guess" });
  await m.person("ethan", "Ethan Caldwell", { n: 3, about: "nobody had written to him in months" });
  await m.person("ingrid", "Ingrid Solberg", { n: 4, about: "left last week, and nothing said so" });
  await m.person("marcus", "Marcus Hale");
  await seedHistory(m);
  await seedEthan(m);
  await seedHannah(m);

  // Sep 18: Marcus filed from a signature.
  const s0 = await m.run("crm", "2026-09-18T09:00:00Z", "file a new contact from an email signature", "run-crm-0918");
  await m.assert({ run: s0, person: "marcus", predicate: "works_at", object: "Southport", source: "email signature", validFrom: "2023-06-01T00:00:00Z", recordedAt: "2026-09-18T09:00:00Z", id: "f-marcus-works" });
  await m.assert({ run: s0, person: "marcus", predicate: "email", object: "marcus@southport.example", source: "email signature", validFrom: "2023-06-01T00:00:00Z", recordedAt: "2026-09-18T09:00:00Z", id: "f-marcus-email" });

  // Oct 2: Chloé filed from a signature; her role comes from the first call.
  const r1 = await m.run("crm", "2026-10-02T10:00:00Z", "file a new contact from an email signature", "run-crm-1002");
  const at1 = "2026-10-02T10:00:00Z";
  await m.assert({ run: r1, person: "chloe", predicate: "works_at", object: "Kestrel Logistics", source: "email signature", validFrom: "2024-03-01T00:00:00Z", recordedAt: at1, id: "f-works-kestrel" });
  await m.assert({ run: r1, person: "chloe", predicate: "email", object: "chloe.laurent@kestrel-logistics.example", source: "email signature", validFrom: "2024-03-01T00:00:00Z", recordedAt: at1, id: "f-email-kestrel" });
  await m.assert({ run: r1, person: "chloe", predicate: "lives_in", object: "Lyon", source: "email signature", validFrom: "2024-03-01T00:00:00Z", recordedAt: at1, id: "f-city" });
  await m.assert({ run: r1, person: "chloe", predicate: "role", object: "Head of purchasing", source: "call notes", validFrom: "2024-03-01T00:00:00Z", recordedAt: at1, id: "f-role" });

  // Oct 15: Agent Sales introduces the offer. It goes through: the address is good that day.
  const b1 = await m.run("sales", "2026-10-15T11:00:00Z", "introduce our logistics offer", "run-sales-1015");
  await m.act({ run: b1, person: "chloe", tool: "email_send", summary: "intro to chloe.laurent@kestrel-logistics.example", at: "2026-10-15T11:00:00Z", reliedOn: ["f-email-kestrel"] });

  // Nov 1 and Nov 3: Chloé and Marcus move. Nothing is recorded.

  // Nov 5: the evidence arrives — and is filed as an unknown sender.
  const i0 = await m.run("inbox", "2026-11-05T09:12:00Z", "file incoming mail", "run-inbox-1105");
  await m.signal({ run: i0, from: "chloe@brightwater.example", at: "2026-11-05T09:12:00Z", id: "sig-1105",
    summary: "mail from chloe@brightwater.example signed \"Chloé L., purchasing, Brightwater\" — filed as a new, unknown sender" });

  await seedIngrid(m);

  // Nov 8: Agent Renewals sends Marcus his renewal notice, to the address the memory holds.
  const c1 = await m.run("renewals", "2026-11-08T10:00:00Z", "send renewal notices", "run-renewals-1108");
  await m.act({ run: c1, person: "marcus", tool: "email_send", summary: "renewal notice R-118 to marcus@southport.example", at: "2026-11-08T10:00:00Z", reliedOn: ["f-marcus-email", "f-marcus-works"] });
  await m.produce({ run: c1, kind: "renewal", summary: "renewal R-118 for Southport", id: "out-renewal-118" });

  // Nov 10: the proposal, and a visit, on what the memory holds.
  const b2 = await m.run("sales", STORY.proposalAt, "send the Q1 proposal", "run-sales-1110");
  await m.act({ run: b2, person: "chloe", tool: "email_send", summary: "Q1 proposal to chloe.laurent@kestrel-logistics.example", at: STORY.proposalAt, reliedOn: ["f-email-kestrel", "f-works-kestrel", "f-role"] });
  await m.produce({ run: b2, kind: "proposal", summary: "Q1 proposal for Kestrel Logistics, 40k", id: "out-proposal-q1" });
  const b4 = await m.run("sales", "2026-11-10T16:00:00Z", "book a visit", "run-sales-1110-visit");
  await m.act({ run: b4, person: "chloe", tool: "calendar_invite", summary: "visit at Kestrel Logistics's office, Nov 20", at: "2026-11-10T16:00:00Z", reliedOn: ["f-works-kestrel"] });

  // Nov 11: Agent Forecast builds the forecast on the proposal — work that never touched Chloé directly.
  const f1 = await m.run("forecast", "2026-11-11T09:00:00Z", "build the Q1 forecast", "run-forecast-1111");
  await m.use({ run: f1, output: "out-proposal-q1" });
  await m.produce({ run: f1, kind: "forecast", summary: "Q1 forecast: Kestrel Logistics 40k", id: "out-forecast-q1" });

  // Nov 12: her mail arrives again; this time it is connected, and Agent CRM records the move.
  const i1 = await m.run("inbox", "2026-11-12T14:40:00Z", "file incoming mail", "run-inbox-1112");
  await m.signal({ run: i1, from: "chloe@brightwater.example", person: "chloe", at: "2026-11-12T14:40:00Z", id: "sig-1112",
    summary: "mail from chloe@brightwater.example: \"I moved to Brightwater on Nov 1\"" });
  const r3 = await m.run("crm", STORY.heardAt, "update the contact from her mail", "run-crm-1112");
  await m.change({ run: r3, fact: "f-works-kestrel", object: "Brightwater", source: "her email of Nov 12", validFrom: "2026-11-01T00:00:00Z", recordedAt: STORY.heardAt, id: "f-works-brightwater" });
  await m.change({ run: r3, fact: "f-email-kestrel", object: "chloe@brightwater.example", source: "her email of Nov 12", validFrom: "2026-11-01T00:00:00Z", recordedAt: STORY.heardAt, id: "f-email-brightwater" });

  // Nov 12: the lessons go to the agents who could have done otherwise.
  await m.learn({ agent: "inbox", run: i0, predicate: "email", at: "2026-11-12T15:10:00Z", id: "lesson-inbox-unknown-sender",
    text: "A mail from an unknown address signed with the name of someone we know may be that person: link it (or ask) before filing it as new." });
  await m.learn({ agent: "sales", run: b2, predicate: "email", at: "2026-11-12T15:10:00Z", id: "lesson-sales-email",
    text: "An address can go dead between two sends with no bounce yet: before a proposal, look for recent mail signed with the person's name from a new address." });
}

/**
 * Example 2 · a guess stored as a fact. Agent CRM reads a role off a signature;
 * Agent Sales sends the contract to someone who cannot sign it. A correction:
 * it never was true.
 */
async function seedHannah(m: Memory) {
  const filed = "2026-10-06T10:00:00Z", since = "2025-02-01T00:00:00Z";
  const r = await m.run("crm", filed, "file a new contact from an email signature", "run-crm-1006");
  await m.assert({ run: r, person: "hannah", predicate: "works_at", object: "Hollis Group", source: "email signature", validFrom: since, recordedAt: filed, id: "f-hannah-works" });
  await m.assert({ run: r, person: "hannah", predicate: "email", object: "hannah.becker@hollisgroup.example", source: "email signature", validFrom: since, recordedAt: filed, id: "f-hannah-email" });
  await m.assert({ run: r, person: "hannah", predicate: "role", object: "Head of purchasing", source: "a guess from the signature", validFrom: since, recordedAt: filed, id: "f-hannah-role-guess" });

  const send = await m.run("sales", "2026-10-14T11:00:00Z", "send the contract draft", "run-sales-1014");
  await m.act({ run: send, person: "hannah", tool: "email_send", summary: "contract draft for the Head of purchasing to sign", at: "2026-10-14T11:00:00Z", reliedOn: ["f-hannah-role-guess", "f-hannah-email"] });
  await m.produce({ run: send, kind: "proposal", summary: "contract draft for Hollis Group, 60k", id: "out-contract-hollis" });
  const meet = await m.run("sales", "2026-10-14T15:00:00Z", "book the signing meeting", "run-sales-1014-signing");
  await m.act({ run: meet, person: "hannah", tool: "calendar_invite", summary: "signing meeting with the Head of purchasing, Oct 23", at: "2026-10-14T15:00:00Z", reliedOn: ["f-hannah-role-guess"] });
  const fc = await m.run("forecast", "2026-10-15T09:00:00Z", "build the October pipeline", "run-forecast-1015");
  await m.use({ run: fc, output: "out-contract-hollis" });
  await m.produce({ run: fc, kind: "forecast", summary: "October pipeline: Hollis Group 60k, signing Oct 23", id: "out-pipeline-oct" });

  const fix = await m.run("crm", "2026-10-21T09:00:00Z", "file call notes", "run-crm-1021");
  await m.correct({ run: fix, fact: "f-hannah-role-guess", object: "Purchasing assistant", source: "call notes", recordedAt: "2026-10-21T09:00:00Z", id: "f-hannah-role" });
  await m.learn({ agent: "crm", run: r, predicate: "role", at: "2026-10-21T09:30:00Z", id: "lesson-crm-role-guess",
    text: "A role read off a signature is a guess: store it as one, and confirm it before a contract goes out." });
}

/**
 * Example 3 · an old contact. His address last went through in July; he left
 * in October; a November campaign goes to a dead address. The memory knew how
 * long it had been.
 */
async function seedEthan(m: Memory) {
  const filed = "2026-04-08T10:00:00Z", since = "2022-09-01T00:00:00Z";
  const r = await m.run("crm", filed, "file a new contact from an email signature", "run-crm-0408");
  await m.assert({ run: r, person: "ethan", predicate: "works_at", object: "Summit Ridge", source: "email signature", validFrom: since, recordedAt: filed, id: "f-ethan-works" });
  await m.assert({ run: r, person: "ethan", predicate: "email", object: "ethan@summitridge.example", source: "email signature", validFrom: since, recordedAt: filed, id: "f-ethan-email" });
  // Three newsletters go through; then he drops off the list and nobody writes to him.
  for (const [n, day] of ["2026-04-22", "2026-05-27", "2026-07-01"].entries()) {
    const at = `${day}T10:00:00Z`, run = await m.run("sales", at, "newsletter to Ethan Caldwell", `run-sales-ethan-${n + 1}`);
    await m.act({ run, person: "ethan", tool: "email_send", summary: `newsletter #${n + 1}`, at, reliedOn: ["f-ethan-email"] });
  }
  // Oct 10: he leaves for Fairhaven. Nothing is recorded.
  const send = await m.run("sales", "2026-11-04T10:30:00Z", "send the year-end offer", "run-sales-1104");
  await m.act({ run: send, person: "ethan", tool: "email_send", summary: "year-end offer to ethan@summitridge.example", at: "2026-11-04T10:30:00Z", reliedOn: ["f-ethan-email", "f-ethan-works"] });
  await m.produce({ run: send, kind: "proposal", summary: "year-end offer for Summit Ridge, 25k", id: "out-offer-summit" });
  const call = await m.run("sales", "2026-11-04T12:00:00Z", "book a call", "run-sales-1104-call");
  await m.act({ run: call, person: "ethan", tool: "calendar_invite", summary: "call about the year-end offer, Nov 12", at: "2026-11-04T12:00:00Z", reliedOn: ["f-ethan-email"] });
  const fc = await m.run("forecast", "2026-11-05T09:00:00Z", "build the Q4 forecast", "run-forecast-1105");
  await m.use({ run: fc, output: "out-offer-summit" });
  await m.produce({ run: fc, kind: "forecast", summary: "Q4 forecast: Summit Ridge 25k", id: "out-forecast-q4" });

  const heard = "2026-11-07T15:00:00Z";
  const up = await m.run("crm", heard, "update the contact after a bounce", "run-crm-1107");
  await m.change({ run: up, fact: "f-ethan-works", object: "Fairhaven", source: "after a bounce", validFrom: "2026-10-10T00:00:00Z", recordedAt: heard, id: "f-ethan-works-2" });
  await m.change({ run: up, fact: "f-ethan-email", object: "ethan@fairhaven.example", source: "after a bounce", validFrom: "2026-10-10T00:00:00Z", recordedAt: heard, id: "f-ethan-email-2" });
  await m.learn({ agent: "sales", run: send, predicate: "email", at: "2026-11-07T15:30:00Z", id: "lesson-sales-old-contact",
    text: "Before a campaign to someone nobody has written to in months, ask how long ago the address last went through." });
}

/**
 * Example 4 · nothing could have warned. Her address went through 17 days
 * before; she left four days before the send; no mail, no bounce yet.
 */
async function seedIngrid(m: Memory) {
  const filed = "2026-09-22T10:00:00Z", since = "2023-11-01T00:00:00Z";
  const r = await m.run("crm", filed, "file a new contact from an email signature", "run-crm-0922");
  await m.assert({ run: r, person: "ingrid", predicate: "works_at", object: "Sunfield Cellars", source: "email signature", validFrom: since, recordedAt: filed, id: "f-ingrid-works" });
  await m.assert({ run: r, person: "ingrid", predicate: "email", object: "ingrid@sunfieldcellars.example", source: "email signature", validFrom: since, recordedAt: filed, id: "f-ingrid-email" });
  const terms = await m.run("renewals", "2026-10-20T10:00:00Z", "confirm the renewal terms", "run-renewals-1020");
  await m.act({ run: terms, person: "ingrid", tool: "email_send", summary: "renewal terms to ingrid@sunfieldcellars.example", at: "2026-10-20T10:00:00Z", reliedOn: ["f-ingrid-email", "f-ingrid-works"] });
  // Nov 2: she leaves for Highmoor. Nothing is recorded, and nothing arrives.
  const send = await m.run("renewals", "2026-11-06T10:00:00Z", "send the renewal notice", "run-renewals-1106");
  await m.act({ run: send, person: "ingrid", tool: "email_send", summary: "renewal notice R-121 to ingrid@sunfieldcellars.example", at: "2026-11-06T10:00:00Z", reliedOn: ["f-ingrid-email", "f-ingrid-works"] });
  await m.produce({ run: send, kind: "renewal", summary: "renewal R-121 for Sunfield Cellars", id: "out-renewal-121" });
  const call = await m.run("renewals", "2026-11-06T11:00:00Z", "book the renewal call", "run-renewals-1106-call");
  await m.act({ run: call, person: "ingrid", tool: "calendar_invite", summary: "renewal call with Sunfield Cellars, Nov 13", at: "2026-11-06T11:00:00Z", reliedOn: ["f-ingrid-works"] });
  const fc = await m.run("forecast", "2026-11-07T09:00:00Z", "build the renewals forecast", "run-forecast-1107");
  await m.use({ run: fc, output: "out-renewal-121" });
  await m.produce({ run: fc, kind: "forecast", summary: "renewals forecast: Sunfield Cellars R-121", id: "out-forecast-renewals" });

  const heard = "2026-11-09T15:00:00Z";
  const up = await m.run("crm", heard, "update the contact after a bounce", "run-crm-1109");
  await m.change({ run: up, fact: "f-ingrid-works", object: "Highmoor", source: "after a bounce", validFrom: "2026-11-02T00:00:00Z", recordedAt: heard, id: "f-ingrid-works-2" });
  await m.change({ run: up, fact: "f-ingrid-email", object: "ingrid@highmoor.example", source: "after a bounce", validFrom: "2026-11-02T00:00:00Z", recordedAt: heard, id: "f-ingrid-email-2" });
}

/**
 * The office's spring: contacts filed from signatures (email and employer) with
 * their role from call notes or, twice, guessed. Four moved; the memory heard
 * 17 to 36 days late. One guess was wrong. This is what `memory_trust` learns from.
 */
const PAST: Array<{ id: string; name: string; filed: string; company: string; role: string; guessed?: boolean;
  moved?: { on: string; to: string }; wrongRole?: { found: string; truth: string } }> = [
  { id: "megan", name: "Megan Foster", filed: "2026-03-10", company: "Pinecrest", role: "Buyer", moved: { on: "2026-04-20", to: "Stonebridge" } },
  { id: "daniel", name: "Daniel Kowalski", filed: "2026-03-18", company: "Coldharbor", role: "Operations lead", moved: { on: "2026-05-12", to: "Prairie Cargo" } },
  { id: "sophie", name: "Sophie Dubois", filed: "2026-04-02", company: "Clearwater Foods", role: "Head of logistics", moved: { on: "2026-06-03", to: "Greenfield" } },
  { id: "stefan", name: "Stefan Novak", filed: "2026-04-15", company: "Snowline", role: "Procurement", moved: { on: "2026-07-01", to: "Seaward" } },
  { id: "emily", name: "Emily Carter", filed: "2026-04-22", company: "Grand Bay", role: "CFO" },
  { id: "henrik", name: "Henrik Larsen", filed: "2026-05-05", company: "Ridgeline Textiles", role: "Buyer" },
  { id: "victoria", name: "Victoria Hughes", filed: "2026-05-14", company: "Lowland", role: "Head of sales", guessed: true, wrongRole: { found: "2026-05-20", truth: "Head of purchasing" } },
  { id: "jonas", name: "Jonas Weber", filed: "2026-05-28", company: "Tableland", role: "Operations", guessed: true },
  // Filed from an old signature in a forwarded thread: he had already left.
  { id: "ryan", name: "Ryan Mitchell", filed: "2026-06-04", company: "North Light", role: "Buyer", moved: { on: "2026-02-01", to: "Clearport" } },
];
/** Agent Sales writes to every spring contact two weeks after filing, then about monthly, until September. */
const FIRST_SEND_DAYS = 14, SEND_EVERY_DAYS = 35, SENDS_UNTIL = "2026-09-15", BOUNCE_DAYS = 3;
const plusDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * 864e5).toISOString();
const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[^a-z]/g, "");

export async function seedHistory(m: Memory) {
  for (const c of PAST) {
    await m.person(c.id, c.name);
    const at = `${c.filed}T10:00:00Z`;
    const run = await m.run("crm", at, "file a new contact from an email signature", `run-crm-${c.id}`);
    const since = "2024-01-01T00:00:00Z";
    const works = await m.assert({ run, person: c.id, predicate: "works_at", object: c.company, source: "email signature", validFrom: since, recordedAt: at, id: `f-${c.id}-works` });
    const email = await m.assert({ run, person: c.id, predicate: "email", object: `${c.id}@${slug(c.company)}.example`, source: "email signature", validFrom: since, recordedAt: at, id: `f-${c.id}-email` });
    const role = await m.assert({ run, person: c.id, predicate: "role", object: c.role, source: c.guessed ? "a guess from the signature" : "call notes", validFrom: since, recordedAt: at, id: `f-${c.id}-role` });
    // Agent Sales introduces itself by the role on file, two days after filing.
    const hi = await m.run("sales", plusDays(at, 2), `intro to ${c.name}`, `run-sales-${c.id}-intro`);
    await m.act({ run: hi, person: c.id, tool: "email_send", summary: `intro addressed to the ${c.role}`, at: plusDays(at, 2), reliedOn: [role] });
    // The sends are the memory's record of use: each one that went through proved the address
    // that day; the first one after a move bounced, and that is how the office heard.
    let heard: string | null = null;
    for (let t = plusDays(at, FIRST_SEND_DAYS), n = 1; t < `${SENDS_UNTIL}T00:00:00Z` && !heard; t = plusDays(t, SEND_EVERY_DAYS), n++) {
      const r = await m.run("sales", t, `newsletter to ${c.name}`, `run-sales-${c.id}-${n}`);
      await m.act({ run: r, person: c.id, tool: "email_send", summary: `newsletter #${n}`, at: t, reliedOn: [email] });
      if (c.moved && t >= `${c.moved.on}T00:00:00Z`) heard = plusDays(t, BOUNCE_DAYS);
    }
    if (c.moved && heard) {
      const r = await m.run("crm", heard, "update the contact after a bounce", `run-crm-${c.id}-moved`);
      await m.change({ run: r, fact: works, object: c.moved.to, source: "after a bounce", validFrom: `${c.moved.on}T00:00:00Z`, recordedAt: heard, id: `f-${c.id}-works-2` });
      await m.change({ run: r, fact: email, object: `${c.id}@${slug(c.moved.to)}.example`, source: "after a bounce", validFrom: `${c.moved.on}T00:00:00Z`, recordedAt: heard, id: `f-${c.id}-email-2` });
    }
    if (c.wrongRole) {
      const found = `${c.wrongRole.found}T10:00:00Z`;
      const r = await m.run("crm", found, "fix the contact from call notes", `run-crm-${c.id}-role`);
      await m.correct({ run: r, fact: role, object: c.wrongRole.truth, source: "call notes", recordedAt: found, id: `f-${c.id}-role-2` });
    }
  }
}

/** Marcus's reply, as `npm run demo` (or an agent through MCP) records it. */
export async function marcusReplies(m: Memory) {
  const run = await m.run("crm", STORY.marcusReplyAt, "update the contact from his reply", "run-crm-1125");
  await m.change({ run, fact: "f-marcus-works", object: "Eastgate", source: "his reply of Nov 25", validFrom: "2026-11-03T00:00:00Z", recordedAt: STORY.marcusReplyAt, id: "f-marcus-works-eastgate" });
  await m.change({ run, fact: "f-marcus-email", object: "marcus@eastgate.example", source: "his reply of Nov 25", validFrom: "2026-11-03T00:00:00Z", recordedAt: STORY.marcusReplyAt, id: "f-marcus-email-eastgate" });
  return run;
}

/** Fictional companies a contact can move to when the page's "Change the world" button is pressed. */
const NEXT_COMPANIES = ["Blue Coast", "Long Hill", "Deep River", "Three Brooks", "High Point", "Bay Hill"];

/**
 * The world changes, live: the person leaves for another company and nobody
 * tells the memory; an agent writes to them at the address the memory holds;
 * days later a bounce brings the news and the change is recorded. Dated after
 * the last thing the memory saw about the person, so it can be pressed again.
 * The same writes an agent would make through MCP.
 */
export async function moveAgain(m: Memory, person: string) {
  const held = await m.q<{ id: string; predicate: string; object: string; name: string; example: number | null; current: boolean; writer: string | null }>("live · what the memory holds", `
    MATCH (p:Person {id: $person})<-[:ABOUT]-(f:Fact) WHERE f.predicate IN ['works_at', 'email']
    OPTIONAL MATCH (w:Agent)-[:RAN]->(:Run)-[:WROTE]->(f)
    RETURN f.id AS id, f.predicate AS predicate, f.object AS object, p.name AS name, p.example AS example,
      f.ended_at IS NULL AND f.superseded_at IS NULL AS current, w.id AS writer`, { person });
  const works = held.rows.find((f) => f.current && f.predicate === "works_at");
  const email = held.rows.find((f) => f.current && f.predicate === "email");
  if (!works) throw new Error(`the memory holds no employer for ${person || "that person"}`);
  const been = new Set(held.rows.filter((f) => f.predicate === "works_at").map((f) => f.object));
  // Each example starts at its own place in the list, so they do not all move to the same company.
  const from = ((held.rows[0]?.example ?? 1) - 1) % NEXT_COMPANIES.length;
  const next = [...NEXT_COMPANIES.slice(from), ...NEXT_COMPANIES.slice(0, from)];
  const to = next.find((c) => !been.has(c)) ?? `${next[0]} ${been.size}`;
  const sender = await m.q<{ id: string }>("live · who writes to them", `
    MATCH (a:Agent)-[:RAN]->(:Run)-[act:ACTED_ON {outbound: true}]->(:Person {id: $person})
    RETURN a.id AS id ORDER BY act.at DESC LIMIT 1`, { person });
  const last = Math.max(...(await m.moments(person)).rows.map((r) => Date.parse(r.at)));
  const day0 = Math.floor(last / 864e5) * 864e5;
  const movedAt = new Date(day0 + 2 * 864e5).toISOString();
  const sentAt = new Date(day0 + 5 * 864e5 + 11 * 36e5).toISOString();
  const heardAt = new Date(day0 + 9 * 864e5 + 10 * 36e5).toISOString();
  const first = works.name.split(" ")[0];
  const by = sender.rows[0]?.id ?? works.writer ?? "sales";

  const send = await m.run(by, sentAt, `follow up with ${first}`);
  await m.act({ run: send, person, tool: "email_send", summary: `follow-up to ${email?.object ?? works.object}`, at: sentAt, reliedOn: [works.id, ...(email ? [email.id] : [])] });
  const update = await m.run(works.writer ?? by, heardAt, "update the contact after a bounce");
  await m.change({ run: update, fact: works.id, object: to, source: "after a bounce", validFrom: movedAt, recordedAt: heardAt });
  if (email) await m.change({ run: update, fact: email.id, object: `${person}@${slug(to)}.example`, source: "after a bounce", validFrom: movedAt, recordedAt: heardAt });
  return { person, run: send, to, movedAt, sentAt, heardAt };
}
