# For judges: five minutes

Each step says what it proves. Steps 2–6 need Node ≥ 22.6 and `npm install`
(about 30 seconds; no keys, no LLM, no Docker). On Linux x86_64 with glibc
older than 2.39, use the container line in the [README](README.md#setup-and-run).

## 1. No install: the browser (1 minute)

Open the [time machine](https://fastslack.github.io/why-did-you-do-that/?person=chloe).
It draws one mistake over a ruler of days in three lanes: the world, this
memory, and an ordinary memory that keeps a single value (in 3D on a wide
screen, flat under the Story tab and on phones). Three parts:

- **What happened:** the memory said "Kestrel Logistics" for **11 days** after it
  stopped being true, and a mail with the news had been in the office since Nov 5.
- **[Asking first](https://fastslack.github.io/why-did-you-do-that/?person=chloe&beat=5):**
  the same send again, but the agent asks the memory before sending. One read
  (three Cypher queries, timed on screen) finds that mail, which names Chloé
  and nobody linked. The agent holds the send; no wrong send, nothing to redo.
- **[Afterwards](https://fastslack.github.io/why-did-you-do-that/?person=chloe&beat=6):**
  because it did go out, **why** (a missed signal, so the lesson goes to the
  inbox agent, not to the one who sent) and **what has to be redone** (three
  things, the last by an agent that never read Chloé's facts). An ordinary
  memory has no answer to either.

Asking first does not catch everything: open *Wrong belief* or *Late
information* from the last step and the agent sends anyway.

Then press **Change the world**: the page writes to the graph, and draws a
mistake that did not exist a second before.

**Proves:** the memory runs on Relate's WebAssembly build in the tab, and every
answer is read from the graph: each answer has a purple box with what it cost in Relate just now (queries, ms, db hits)
that opens its Cypher, and the column header counts the calls to a server since the page loaded: zero. The **3D** tab draws the same mistake on one timeline in space, and the
**Full history** tab shows every fact of the person at
once, with the same story in nine steps
([the ripple](https://fastslack.github.io/why-did-you-do-that/?person=chloe&step=5),
drawn one arc at a time).

## 2. The verdicts: `npm run demo` (10 seconds)

**Proves:** three different answers to "why did you do that?", straight from
the graph. Look for:

- `missed signal: true 9 days before; Agent Inbox had received it 5 days before`
  on the Nov 10 proposal;
- the four examples, each asked a second before its send: three held (a loose
  mail, a guessed role at 14% risk, an address not proven for 126 days), one
  sent anyway because nothing warned;
- `late information` on Agent Renewals's renewal: nobody could have known;
- the ripple: Agent Forecast's forecast is repaired because it was built on Agent Sales's
  proposal, although Agent Forecast never touched Chloé.

## 3. The two clocks, in Cypher (30 seconds)

```bash
npm run cypher -- "MATCH (f:Fact {predicate:'works_at'})-[:ABOUT]->(:Person {id:'chloe'}) RETURN f.object AS works_at, toString(date(f.valid_from)) AS true_from, toString(date(f.valid_to)) AS true_until, toString(date(f.recorded_at)) AS learned, toString(date(f.ended_at)) AS learned_it_ended ORDER BY true_from"
```

**Proves:** nothing is overwritten. Kestrel was true until Nov 1, and the memory
learned that on Nov 12: those 11 days are the gap every verdict is judged on.

```bash
npm run cypher -- "MATCH (r:Repair)-[:FOR]->(a:Agent) RETURN a.name AS agent, r.status AS status, r.depth AS depth ORDER BY depth"
```

**Proves:** repairs are nodes, assigned to agents, with the depth at which the
ripple reached them.

`npm run cypher` reads the committed store ([`data/office/`](data/office), a
Relate directory store) and works while `npm start` holds it open.

## 4. The tests: `npm test` (5 seconds)

**Proves:** 25 tests check the verdicts, the ripple, the lessons, the risk of a
use, and that the native and WebAssembly builds give the same rows for every
query the memory makes.

## 5. A real agent: `npm start` + MCP (optional, 2 minutes)

```bash
npm start
claude mcp add --transport http why-memory http://localhost:4747/mcp
```

Paste [`PROMPT.md`](PROMPT.md), and keep <http://localhost:4747/?person=chloe>
open: the page redraws as the agent writes. A recorded run is in
[`submission/MCP-RUN.md`](submission/MCP-RUN.md) (Claude Sonnet 5.5, 16 tool
calls, 34 s, USD 0.13, the same verdicts).

**Proves:** an agent can use the memory with no glue code, and what it writes is
in the store after a restart.

This is the only step that uses a paid service. It needs your own Claude Code
sign-in (provider: Anthropic; the recorded run used Claude Sonnet 5.5). The key
lives in the `claude` CLI, never in this repository. Steps 1–4 and 6 need no key.

## 6. The evidence (read, 1 minute)

[`EXPERIMENT.md`](EXPERIMENT.md) and its [charts](https://fastslack.github.io/why-did-you-do-that/experiment.html).

**Proves:** the "check before acting" rule was measured, not assumed. Of eight
policies on simulated offices with known ground truth, the record of use plus
linked mail cost 12.7 per 100 actions. The rules that look reasonable cost
61.7–96.6, and never checking cost 19.8.

## Where each criterion is

| Criterion | Where to look |
|---|---|
| Relate & connected context | [How it uses Relate](README.md#how-it-uses-relate): quantified path patterns for the ripple, `CALL` subqueries for the missed signal, aggregates over the history for trust, a directory store readable while written; native and WASM |
| Functionality | steps 2–5; `npm run bench` for 3k–48k facts |
| Usefulness | step 5; [In production: Kernl](README.md#in-production-kernl) |
| Documentation | the [README](README.md); four issues filed to Relate with reproductions ([`notes/relate-issues/`](notes/relate-issues/README.md)) |
| Creativity | the two clocks and the missed-signal verdict; the risk model the experiment chose |

What was built before the contest and what during it: [README](README.md#what-was-built-when--prior-work-disclosed).
