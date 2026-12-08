# Why did you do that?

**An agent wrote to Chloé at a company she had left nine days before. Why?**

A memory that keeps only the latest value cannot say. This one answers from the
graph: she moved on Nov 1, a mail from her new address reached the office on
Nov 5, nobody connected it to her, and the agent sent the proposal on Nov 10.
The verdict is a *missed signal*, and three pieces of work built on the old
address are flagged to redo, one of them by an agent that never read her facts.

**One number:** the memory said something untrue about her for **11 days**. With
that mail connected the day it arrived, **4 days**, and the proposal goes to
the right address. [See it drawn](https://fastslack.github.io/why-did-you-do-that/?person=chloe&beat=5), in your browser, nothing to install.

**What it is.** Agent memory that knows *when*, and repairs what rested on it:
an embedded [Relate](https://github.com/relatedb/relate) graph that keeps, for
every belief an agent holds, when it was true in the world **and** when the
memory learned it, who wrote it, what replaced it, and every piece of work that
relied on it. The answers are read by Cypher, never written by a model.

**In 30 seconds**

- **Two clocks on every belief:** when it was true in the world, and when the
  memory learned it. So it can judge an action by what the agent *could have
  known* at that moment: late information, a missed signal, or a wrong belief.
- **The ripple:** when a belief changes, every run that relied on it, and every
  run built on their output, gets a repair, in one quantified path pattern.
- **Check before acting, measured:** the risk an agent is told about comes from
  the memory's own record of use. In simulated offices it cost 12.7 per 100
  actions, against 19.8 for never checking and 96.6 for "check anything older
  than 30 days". [What this does not show](EXPERIMENT.md#what-this-does-not-show)
  is written down too.
- **Real:** a Claude agent over MCP reaches the same verdicts
  ([transcript](submission/MCP-RUN.md)); the same model runs Kernl's memory in
  production; native and WebAssembly builds agree row by row.

**Judging?** [`JUDGES.md`](JUDGES.md): five minutes, and what each step proves.

**Try it with nothing installed:** [the time machine in your browser](https://fastslack.github.io/why-did-you-do-that/?person=chloe),
running on Relate's WebAssembly build (the same memory, the same Cypher). Or
`npm install && npm run demo && npm start` for the full thing, with MCP.

![The time machine. Three lanes over the same days: the world, where Chloé moved from Kestrel Logistics to Brightwater on Nov 1; this memory, which still said Kestrel Logistics for 11 days; and an ordinary memory, which keeps only the latest value. Below, the same two questions asked of both: the ordinary memory has no answer, this one answers missed signal and 3 things to redo, each from one Cypher query timed in Relate](docs/time-machine.jpg)

## Use case

Agents that act for you will eventually act on something stale: a proposal to
an old address, a visit booked at a company someone already left. Most agent
memory only keeps the latest belief, so it cannot say what went wrong, and
nobody knows what else was built on the bad fact.

This memory answers three questions for every action, straight from the graph:

1. **Why?** For each outbound action, what it relied on that was already
   untrue, who wrote it and from what source, and a verdict:
   - **late information**: the world changed and nothing in the office said so;
   - **missed signal**: the office *had* received evidence (a mail from the new
     address) before the action, and nobody connected it. It names who got it
     and how many days before;
   - **wrong belief**: it never was true; the memory made a mistake.
2. **What else is wrong now?** The *ripple*: when a belief is changed or
   corrected, every run that relied on it, and every run that built on *their*
   output, gets a `Repair` assigned to its agent. Agents who never touched the
   person get theirs too.
3. **What should the next agent check?** Before acting, an agent gets the
   current beliefs with their age and source, the **chance each one is already
   untrue**, learned from the memory's own *record of use* (every send that went
   through, every check, every bounce), a reason to check any belief whose risk
   is worth a check, and the lessons other agents learned from the same kind of
   mistake. Nobody configures it, and the model was not guessed: it is the one
   that won [an experiment](#evidence-check-before-sending) against the rules
   that look reasonable.

**How this differs from a memory that marks facts stale.** Keeping only when a
fact was true (or which revision replaced which) answers "what is true now, or
on date X?". That is not enough to say whether an agent did the right thing:
on Nov 10 Chloé had already moved, but nobody had said so, so sending to her
old address was *late information*, not a mistake, unless a mail from her new
address had already arrived (it had, five days before: a *missed signal*). Only
the second clock, when the memory learned each thing, tells those apart. It
is also what lets the memory learn, as of any date, how often each source turns
out stale.

**Who it is for:** anyone building agents that act on facts about people or
things that change (CRM, sales, support, operations). The model is one file of
TypeScript and Cypher ([`src/memory.ts`](src/memory.ts)) that you can lift into
your own agent, or use as is through MCP.

### The story in the store

All fictional: five agents in a small sales office, and four worked examples,
each a thing that happens in any company. The page lists exactly these four.

| # | Example | What happened | Asked a second before the send | Afterwards |
|---|---|---|---|---|
| 1 | **Chloé** changed jobs, and the news sat in the inbox | Proposal and visit go to her old company; the forecast is built on the proposal | **Holds the send**: a mail that names her, received 5 days before and never linked | *missed signal* · 3 things to redo |
| 2 | **Hannah**'s role was a guess | Agent CRM read "Head of purchasing" off a signature; the contract goes to someone who cannot sign it | **Holds the send**: the role is a guess, and 1 of the last 2 like it were wrong (14% risk) | *wrong belief* · 3 things to redo |
| 3 | Nobody had written to **Ethan** in months | He left in October; a November campaign goes to a dead address | **Holds the send**: the address last went through 126 days ago (30% risk) | *late information* · 3 things to redo |
| 4 | **Ingrid** left last week, and nothing said so | Her renewal notice goes to a dead address 17 days after the last good send | **Sends anyway**: no loose mail, every belief under 10%. Asking does not catch everything | *late information* · 3 things to redo |

Behind them, the office has a past: nine contacts filed in the spring, four job
changes heard 17–36 days late, two guessed roles, one of them wrong. The risks
above are computed from that record; nobody wrote a rule.

Chloé's story, day by day:

| When | What happens |
|---|---|
| Oct 2 | **Agent CRM** files Chloé from an email signature: Kestrel Logistics. |
| Nov 1 | Chloé moves to Brightwater. Nobody tells the memory. |
| Nov 5 | **Agent Inbox** gets a mail from `chloe@brightwater.example` and files it as an unknown sender. |
| Nov 10 | Agent Sales sends the Q1 proposal to her Kestrel address, and books a visit at Kestrel's office. |
| Nov 11 | **Agent Forecast** builds the Q1 forecast on that proposal. |
| Nov 12 | Her mail arrives again; Agent CRM records the move as a *change* dated Nov 1. |

What the graph answers (`npm run demo`):

```
2026-11-10 14:30 · Agent Sales · email_send · Q1 proposal to chloe.laurent@kestrel-logistics.example
   believed works_at = "Kestrel Logistics" (written by Agent CRM from email signature) · now "Brightwater"
   → missed signal: true 9 days before; Agent Inbox had received it 5 days before

The ripple
   open Agent Sales: redo email_send "Q1 proposal …" — it relied on works_at = Kestrel Logistics; now Brightwater.
      ↳ open Agent Forecast: recompute forecast "Q1 forecast: Kestrel Logistics 40k" — built on the proposal.
   open Agent Sales: redo calendar_invite "visit at Kestrel Logistics's office, Nov 20"

The four examples: the same send, asking the memory a second before
   Chloé Laurent   asked first → holds the send: a mail that names her, received 5 days before and never linked
   Hannah Becker     asked first → holds the send: role at 14% risk — 1 of 2 first uses of this source found it already untrue
   Ethan Caldwell  asked first → holds the send: email at 30% risk — it last went through 126 days ago
   Ingrid Solberg     asked first → sends anyway: no loose mail, every belief under 10% risk

The record of use, as known on Nov 25
   email from "email signature"  first uses 14 · 1 already dead   later uses 23 · 7 gone stale over 869 days between uses

Nov 25, before Agent Renewals writes to Marcus again
   email     marcus@southport.example  email signature (Agent CRM) · 6.7% it last went through 17 days ago;
             email facts go stale between uses at about 12% a month (7 of 23 later uses found one gone)
   Under 1 in 10: not worth a check. The lessons, though, are about listening:
   lesson from Agent Inbox: A mail from an unknown address signed with the name of someone we know may be that person …
```

The lesson from the proposal goes to Agent Inbox, not Agent Sales: the evidence was in her
inbox. On Nov 25 Agent Renewals is about to write to Marcus again; his address went
through 17 days before, so the memory puts the risk at 6.7%, not worth a check
— and hands it the lessons the office learned: about linking mail, and about old contacts.
When Marcus writes in from a new company, his renewal from Nov 8 is *late
information* (nothing said so), and Agent Renewals gets a repair. Why a check would not
have paid, and what would have, is measured in [the evidence](#evidence-check-before-sending).

## How it uses Relate

**Mode: embedded, in-process, with a persistent directory store**
(`Database.open("data/office")`). The memory lives where the agent runs: one
`npm install`, no database server, no Docker, no keys. A directory store (not a
single `.rl` file) so that `npm run cypher` and the Relate CLI can read it
**while** `npm start` holds it open for writing. Tests and the benchmark use
`":memory:"`.

**And in the browser: Relate WebAssembly** (`@relate/relate-wasm`,
`new RelateDb()`), for the [no-install time machine](https://fastslack.github.io/why-did-you-do-that/?person=chloe).
The memory talks to an `Engine` interface ([`src/memory.ts`](src/memory.ts)),
with two implementations of a dozen lines each:
[`engine-native.ts`](src/engine-native.ts) and [`engine-wasm.ts`](src/engine-wasm.ts).
The page seeds the story in the tab (about 170 ms) and two buttons write to the
graph the way an agent would. A parity test ([`test/parity.test.ts`](test/parity.test.ts))
runs the whole story on both builds and compares every query the memory makes,
row by row: they agree.

**What the graph models.** A belief is never overwritten: it is *ended* (the
world changed) or *superseded* (it never was true), and the new one points back
to it. Work, its inputs and its outputs are nodes too, so "what rested on this"
is a path, not a log search.

```
(:Agent)-[:RAN]->(:Run)-[:WROTE]->(:Fact)-[:ABOUT]->(:Person)
(:Run)-[:ACTED_ON {tool, at, outbound}]->(:Person)
(:Run)-[:RELIED_ON]->(:Fact)                       what the action rested on
(:Run)-[:PRODUCED]->(:Output)<-[:USED]-(:Run)       work built on work
(:Fact)-[:REPLACES {how: 'change' | 'correction'}]->(:Fact)
(:Fact)-[:HANDLE]->(:Handle)<-[:FROM]-(:Signal)<-[:RECEIVED]-(:Run)
                                                    a mail from an address a fact carries
(:Repair)-[:FIXES]->(:Run), -[:OF]->(old Fact), -[:BECAUSE]->(new Fact), -[:FOR]->(:Agent)
(:Agent)-[:LEARNED]->(:Lesson)-[:FROM]->(:Run)<-…  (:Run)-[:RECALLED]->(:Lesson)

Fact: valid_from, valid_to     true in the world
      recorded_at, ended_at    when the memory learned it, and learned it ended
      superseded_at            when it was found to be a mistake
```

- **The ripple is one quantified path pattern** ([`ripple`](src/memory.ts)):
  `(r0)(()-[:PRODUCED]->(:Output)<-[:USED]-()){0,6}(r:Run)` from every run that
  relied on the old fact after it stopped being true, keeping the shortest depth
  per run, then `MERGE`s one `Repair` per run and fix, so replaying a change
  never duplicates work.
- **The missed signal is a `CALL` subquery** ([`explain`](src/memory.ts)): from
  the person to the handle the *new* fact carries, to a `Signal` from that
  handle received after the world changed and before the action, that nobody
  linked to the person. `ORDER BY sig.at LIMIT 1` gives the first one.
- **Lessons travel through the graph** ([`beforeAct`](src/memory.ts)): a lesson
  about a stale `email` reaches any agent about to act on someone whose memory
  holds an `email`, and the recall becomes an edge.
- **Trust is an aggregate over the memory's own history** ([`trust`](src/memory.ts)):
  every `Fact` written from a source about a predicate, recorded by `t`;
  `count(CASE WHEN o.ended_at <= t …)` for the ones found changed,
  `superseded_at` for the wrong ones, `avg(duration.inDays(valid_to, ended_at))`
  for how late, `percentileDisc(…, 0.5)` for how long they usually held. The
  same aggregate runs as a `CALL` subquery per belief in `before_act`, and per
  action in `explain` (the record *as it stood then*).

| Relate feature | Used for |
|---|---|
| Embedded, persistent directory store, `checkpoint()` | the memory on disk, committed to the repo, readable while the server writes |
| Quantified path patterns `(…){0,6}` | the ripple through outputs and the runs that used them |
| `CALL (vars) { … ORDER BY … LIMIT 1 }` | the first unconnected signal before an action |
| `ZONED DATETIME`, `duration.inDays` | both timelines, and the days late or early |
| Aggregates over the history: `count(CASE …)`, `avg`, `percentileDisc` | trust per source and kind of fact, as known at any moment |
| `COUNT {}` / `EXISTS {}` / pattern comprehensions | open repairs per action, "nobody linked it", the time machine's view |
| Variable-length `REPLACES*0..` | the history of a value |
| `MERGE` on nodes and relationships, uniqueness constraints | idempotent repairs and recalls; index seeks (see PROFILE) |
| `elapsedMs`, `PROFILE` plans | the engine time on every answer, the plan in the page |

**At scale** (`npm run bench`, Relate 1.4.0's own time, M-series laptop): the
as-of query for one person stays at **0.08 ms p50** from 3,000 to 48,000 facts,
and the ripple of one change through three levels of work built on work stays
at about **1 ms** (0.56 → 0.85 ms p50; 1.0 ms in the slowest of three runs).
The whole-memory audit and trust over every fact grow linearly (audit 32 →
about 540 ms, trust 9 → 140 ms; on 1.3.0 they were 679 and 163 ms).

## Evidence: check before sending?

The rule that tells an agent to check a belief was not made up; it came out of
an experiment ([`EXPERIMENT.md`](EXPERIMENT.md), charts in
[`docs/experiment.html`](https://fastslack.github.io/why-did-you-do-that/experiment.html)).
Simulated offices with known ground truth (800 contacts, 18 months, job changes
at the BLS median tenure) run through this same memory on Relate, once per
policy, on the same people. Cost = checks + 10 × sends to a dead address, per
100 actions, mean of three offices:

| Policy | Cost / 100 actions |
|---|---|
| check if the fact is older than 30 days | 96.6 |
| the trust rule this repository first shipped | 76.5 |
| survival curve (Kaplan–Meier, in Cypher) at 10% risk | 61.7 |
| never check | 19.8 |
| **record of use** at 10% risk | **17.6** |
| never check, but link mail from new addresses | 13.8 |
| **record of use + linked mail** | **12.7** |
| an oracle that knows the truth | 1.7 |

What looked reasonable cost three to five times more than never checking: old
facts are mostly *safe*, because every send that goes through proves the
address, and most stale facts are caught by the first send after they go stale.
The risky send is the **first** use of a fact (9.5% went to a dead address vs 1.6% of later ones), not the
old one. The survival curve recovers the truth well and still loses: it answers
"has it changed?", while the decision needs "has it changed *and nobody
noticed*?". The record of use answers that one, is calibrated, and is what
`memory_before_act` now uses. The largest gain, though, is listening: linking
the mail that arrives from a new address.

## Setup and run

Needs Node ≥ 22.6 (it runs the TypeScript directly). Three commands, no keys, no LLM:

```bash
npm install
npm run demo      # the whole story in the terminal, in about a second
npm start         # the time machine + an MCP server, on http://localhost:4747
```

Checked from a clean copy on macOS (arm64) and Linux (arm64 and x86_64).
**Linux x86_64:** Relate's native library there needs glibc 2.39 or later
(Ubuntu 24.04, Debian 13, Fedora 40 or newer); arm64 needs 2.35. On an older
distribution, run it in a container instead:

```bash
docker run --rm -it -p 4747:4747 -e HOST=0.0.0.0 -v "$PWD":/w -w /w node:22-trixie-slim \
  sh -c "npm ci && npm run demo && npm start"
```

Or skip the install: the [browser version](https://fastslack.github.io/why-did-you-do-that/)
runs the same memory on Relate's WebAssembly build.

| Command | What it does |
|---|---|
| `npm test` | checks the answers: the three verdicts, the ripple, the lessons, the risk of a use, and native ↔ WASM parity (25 tests) |
| `npm run cypher -- "<query>"` | any Cypher against the store, read-only, even while `npm start` runs |
| `npm run seed` | puts the store back to the story as committed |
| `npm run bench` | the as-of query, the ripple, the audit and trust at 3k–48k facts |
| `npm run experiment` | the experiment behind the risk model: simulated offices, every policy, about 10 minutes (`-- --quick`: one seed) |
| `npm run build:site` · `npm run site` | rebuild the in-browser version into `docs/` · serve it on <http://localhost:4748> |

### The time machine — <http://localhost:4747/?person=chloe>

The story is one mistake, told in three parts. On a wide screen the page opens
on the **3D** tab ([`web/scene3d.js`](web/scene3d.js), `?view=scene`): time is
a road with a ruler of days and three lanes. *The world* changes value; *this
memory* turns red for as long as it says something untrue; *an ordinary memory*
is a single tile that rides "now", with nothing behind it. The flat picture is
the **Story** tab (`?view=story`), and what phones get.

1. **What happened.** The world changes, the news arrives, the agent sends, the
   memory finds out; a red bracket measures how many days it was behind.
2. **Asking first.** The road rewinds to the day of the send and the agent asks
   the memory before sending (`/api/ask`, the read behind the MCP tool
   `memory_before_act`, run at that moment in the past). The panel shows the
   question with what it cost in Relate just now, what came back (each belief
   with its risk, and any mail that names the person and nobody linked), and
   what the agent does. For Chloé the read finds the mail of Nov 5: the agent
   holds the send, and the days after it are drawn again, with no wrong send.
   For the other two kinds of mistake nothing warns it and it sends anyway:
   asking does not catch everything, and the page says so.
3. **Afterwards.** Why it went wrong and what has to be redone, next to an
   ordinary memory that has no answer to either, with numbered arcs from the
   send to each piece of work.

Relate is in every answer, in purple: what it cost in the engine just now
(queries, milliseconds, db hits from `PROFILE`), a bar against the least a
Neo4j server made our app wait per query (9.85 ms,
[the benchmark](notes/RELATE-NOTES.md)), and a click opens its Cypher. The
header of the last table says where the engine runs: inside the app's process,
or, on the published site, inside the tab, with the browser's own count of
calls to a server since it loaded (zero). Each step has its own address
(`?beat=5` is the question). *Change the world* writes to the graph and draws
the mistake it causes.

The **Full history** tab shows every fact of the person at once
([three.js](https://threejs.org), fed by one read, `memory.timeline`): time
runs left to right, and each kind of fact is a pair of bars with the value
written on them, *the world* above in grey and *the memory* below: green where
it is right, red where it is wrong, and amber on the world's bar for what the
memory does not know yet. A ruler along the bottom marks weeks and months, and
pins on it name the dates the story turns on (the world changes, a mail arrives
and is not linked, the agent sends, the memory finds out), each with a line up
to the bars. A caption above the scene says what is happening in plain
words, and the camera moves in on it. Agents stand in front with a beam to the
belief they used, the unconnected mail points at the truth it carried, and when
the memory learns, red arcs mark every action to redo, on to the forecast built
on one of them. The *graph* button switches to the 2D view.

The page is built to be understood without the README:

- The full history **tells the same story in nine steps**, starting with a
  question: the visitor picks why the send went wrong before the memory
  answers. Each step has its own address (`?step=4`); `?view=3d&tour=0` opens
  the timeline without it.
- A red bracket on the scene **measures the gap between the two clocks**, in days.
- The verdict is shown as **one of three answers** (wrong belief, late
  information, missed signal) with a chip that opens the Cypher query behind
  it. Each of the three opens a send that got that answer, anywhere in the office.
- **"A memory that overwrites"** replays the same office with one value per
  fact: every bar is green, the value the agent read is gone, and there is no
  verdict to give. This is what the two clocks are for.
- **The ripple is drawn one arc at a time**, in the order the graph walks it:
  the actions that read the untrue fact, then the work built on them. The same
  list lights up beside it, numbered, with the path query one click away.
- **"What if the rule had been on?"** replays the history with mail connected
  on arrival and the risk check the experiment chose (`memory.whatIf`,
  read-only): it shows which sends would have used the truth, and says plainly
  which ones it would still have got wrong. Beside the scene, **the same send
  is drawn twice on the same days**, as it happened and with the rule on: red
  is how long the memory said something untrue. Under it, a gauge shows the
  question the agent asks before sending, and where the answer fell against
  the 10% that triggers a check.
- **"Change the world"** writes to the graph (`moveAgain` in
  [`src/story.ts`](src/story.ts), the same calls an agent makes through MCP):
  the person changes job, nobody tells the memory, an agent writes to them, and
  the office hears later. The page is recomputed from the graph and tells the
  new story, with the Cypher of the write one click away. It works on the
  server and in the browser build. On the server it is saved to the store;
  `npm run seed` puts the story back.

Scrub a person's memory through time. Each fact is **known** (true and
believed), **stale** (believed, no longer true) or **not yet known** (true, not
yet learned). The unconnected mail shows up as a box with a dashed line to the
address it should have been tied to; actions turn red once a repair is open on
them; the ripple panel lists who has to fix what; the trust panel shows each source's
record as it was known at that moment, so scrubbing back shows what the office
could have known then. The side panel shows every
Cypher statement behind the view with Relate's own timing, and **PROFILE**
shows the plan.

### Let your agent use it — MCP

The same process serves the memory as MCP tools at `http://localhost:4747/mcp`
(Streamable HTTP). Every write is checkpointed to the store, and the page
redraws from the same graph, so you **watch your agent's writes land**.

```bash
claude mcp add --transport http why-memory http://localhost:4747/mcp
```

Then paste the prompt in [`PROMPT.md`](PROMPT.md). A real run, every tool call
and what the memory answered, is in [`submission/MCP-RUN.md`](submission/MCP-RUN.md):
Claude Sonnet 5.5, 16 calls, 34 s, USD 0.13, and it reaches the same verdicts.

This is the only part that uses a paid service, and it is optional. It needs
your own agent: with Claude Code, that is your Anthropic sign-in or
`ANTHROPIC_API_KEY` in your shell (the recorded run used `claude-sonnet-5-5`).
No key goes in this repository, and nothing else here calls a model.

| Tool | What it does |
|---|---|
| `memory_start_run` | a run id: everything the agent writes or does hangs from it |
| `memory_before_act` | before an irreversible action: current beliefs with age, source and writer, the chance each is already untrue and why, `check` when that is worth a check, plus lessons other agents learned (recorded as `RECALLED`) |
| `memory_verify` | record that a belief was checked; a check that holds is proof, and goes into the record of use |
| `memory_trust` | each source's record per kind of fact (how many changed or were wrong, how late), as known at `at`; descriptive — the experiment shows it is not a risk |
| `memory_act` | record an action and, optionally, the facts it `relied_on` |
| `memory_produce` / `memory_use` | work other runs build on, and building on it |
| `memory_receive` | something that came in (a mail), linked to a person or not |
| `memory_assert` / `memory_change` / `memory_correct` | a new belief / the world changed / the memory was wrong; change and correct return the repairs they opened |
| `memory_explain` | why: late information, missed signal or wrong belief, with who, from what, and how many days |
| `memory_repairs` / `memory_resolve_repair` | the open repairs, with a suggestion each, and closing one |
| `memory_as_of` · `memory_history` · `memory_learned_between` · `memory_audit` | the memory at a moment · how a value evolved · what was learned in a window · every action on an untrue belief |
| `memory_learn` | keep a lesson, tied to the run it came from |

## Where the data lives

In **[`data/office/`](data/office)**, a Relate directory store committed to the
repository (about 25 KB: Parquet files for nodes and relationships, a manifest,
the schema and the write-ahead log). It holds the story above: 212 nodes and 453
relationships.

```bash
npm run cypher                                   # what is in the store
npm run cypher -- "MATCH (r:Repair)-[:FOR]->(a:Agent) RETURN a.name, r.status, r.depth"
```

`npm start` opens the same directory and writes to it; what your agent does
through MCP is still there after a restart. `npm run seed` rebuilds it from
[`src/story.ts`](src/story.ts). `MEMORY_PATH` points the server, the seed and
`npm run cypher` elsewhere, including `":memory:"`.

The in-browser version keeps its graph in the tab's memory and starts from the
story on every load. (Relate's WASM build can also persist to OPFS from a
worker; we left that out so every visitor starts from the same story.)

## In production: Kernl

The same model runs the memory of [Kernl](https://github.com/fastslack/kernl),
a self-hosted agent platform, which started moving its whole graph from a Neo4j
server to embedded Relate on Nov 11, hours before the contest opened, and
finished during it (see *What was built when*). There the agents are real LLM runs, the
memory spans every module (mail, CRM, calendar…), and the time machine is a 3D
office. [`kernl/`](kernl/README.md) has the scripts that replay this story with
Kernl's own agents, and its benchmarks against Neo4j.

## Also in this repository

- **[`tools/relate-cypher-check.ts`](tools/relate-cypher-check.ts)** — *will
  this codebase's Cypher run on Relate?* Lifts every Cypher statement out of a
  repository (TypeScript/JavaScript, Python, Java, Go, Ruby, C#, `.cypher`) and
  asks Relate to plan it. `npm run cypher-check -- <dir>`. On Kernl and three
  open-source agent-memory/GraphRAG projects written for Neo4j, **453 of 454
  statements (99.8%)** plan on Relate 1.4.0.
- **[`notes/RELATE-NOTES.md`](notes/RELATE-NOTES.md)** — field notes for the
  Relate team from moving a real application, and [`notes/relate-issues/`](notes/relate-issues/README.md):
  ten issue drafts, each with a reproduction (re-checked on 1.5.0: four are
  fixed, six still reproduce).
- **[`notes/relate-bitemporal-recipes/`](notes/relate-bitemporal-recipes/README.md)** —
  the first, single-file version of the memory: five Cypher recipes.

## What was built when — prior work, disclosed

The rules ask for new projects and allow reusing your own earlier code if
disclosed. Times are PST; the contest started Nov 11, 2026, 6:00 PM.

- **Before the contest:** Kernl (public since July 2026, Apache-2.0). On Nov 11
  before 6 PM, Kernl moved its graph onto Relate and gained *facts with two
  timelines*, cross-source person identity, provenance and a shared experience
  graph.
- **During the contest, in Kernl** (for context, not what is judged here):
  `kernel_facts_explain`, the demo office that first told this story (Nov 12),
  the 3D time machine, vector and full-text `SEARCH`, the Neo4j → Relate
  upgrade for existing installs.
- **During the contest, first in Kernl's repository, included here as
  supporting material:** `tools/relate-cypher-check.ts` (Kernl runs the same
  script in its test suite), the Relate notes, issue drafts and repros in
  `notes/`, and the scripts in [`kernl/`](kernl/README.md).
- **During the contest, this repository** — what we submit: the standalone
  memory (`src/`) with the three verdicts, the ripple of repairs, the
  record-of-use risk and the experiment behind it, its MCP server, the
  persistent store, the browser build and web time machine, the parity test,
  the tests and the benchmark, and the lesson recall through the graph. The
  memory here is a new, smaller implementation written for Relate from
  scratch; it shares the idea and the story with Kernl, not Kernl's code.

## AI use

Built with **Claude Code** (Anthropic) as a pair programmer: it wrote most of
the code and prose under review, ran the tests and benchmarks, and drove the
browser to check the page. The design, the story and every decision on what to
keep are ours. The demo itself needs no LLM; the MCP part works with any agent.
The recorded MCP run is Claude Sonnet 5.5, unedited. The demo video was
assembled by us from captures of the page; its narration is a synthesized
voice (OpenAI text-to-speech) reading our script, and it has no music.

## License

Apache-2.0 — see [`LICENSE`](LICENSE). Relate is Apache-2.0 too. Relate and
Neo4j are trademarks of Neo4j, Inc.; this project is not endorsed by Neo4j.
