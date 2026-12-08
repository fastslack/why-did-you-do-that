# Why did you do that? — agent memory that knows *when*, and repairs what rested on it

**Tagline:** An agent wrote to Chloé at a company she had left nine days before. This memory, an embedded Relate graph, says why, and what else has to be redone.

**Repository:** https://github.com/fastslack/why-did-you-do-that *(topic: `relate`)* · **Try it, nothing to install:** https://fastslack.github.io/why-did-you-do-that/ (Relate WebAssembly) · **Full version:** `npm install && npm run demo && npm start`

## In one question and one number

**An agent wrote to Chloé at a company she had left nine days before. Why?**

A memory that keeps only the latest value cannot say. This one answers from the graph: she moved on Nov 1, a mail from her new address reached the office on Nov 5, nobody connected it to her, and the agent sent the proposal on Nov 10. The verdict is a *missed signal*, and three pieces of work built on the old address are flagged to redo, one of them by an agent that never read her facts.

**One number:** the memory said something untrue about her for **11 days**. With that mail connected the day it arrived, **4 days**, and the proposal goes to the right address. [See it drawn](https://fastslack.github.io/why-did-you-do-that/?person=chloe&beat=5), in your browser, nothing to install.

The answers are read by Cypher, never written by a model. The rule behind "check before acting" was measured on simulated offices: 12.7 per 100 actions, against 19.8 for never checking, and [what that does not show](https://github.com/fastslack/why-did-you-do-that/blob/main/EXPERIMENT.md#what-this-does-not-show) is written down.

**What it is:** an embedded Relate graph that remembers when each belief was true and when the memory found out, tells late information from a missed signal from a wrong belief, opens a repair for every piece of work built on a stale fact, and learns from its own record of use when a check before acting is worth it.

## Inspiration

Agents that act for you will eventually act on something stale. When that happens you ask *why did you do that?*, and there is no honest answer: most agent memory keeps only the latest belief. It cannot tell "I reasoned badly" from "nobody told me in time" from "the evidence was in our inbox and nobody connected it", so the agent learns the wrong lesson. And nobody knows what else was built on the bad fact: the forecast built on the proposal is still wrong, and its agent never touched the customer.

## What it does

A memory for agents, embedded with Relate, where nothing is overwritten:

- **Facts with two timelines.** Each belief records when it was true in the world and when the memory learned it (and learned it ended, or found it was wrong), as `ZONED DATETIME`. A job move is a **change** dated the day it happened; a bad guess fixed later is a **correction**. Both keep the old fact, linked by `(:Fact)-[:REPLACES {how}]->(:Fact)`.
- **Provenance and actions.** `(:Agent)-[:RAN]->(:Run)-[:WROTE]->(:Fact)` and `(:Run)-[:ACTED_ON {tool, at}]->(:Person)`: who wrote each belief, and who acted on what.
- **"Why did you do that?" with three verdicts.** From an action to every belief it relied on that was already untrue, to what replaced it, to who wrote it. **Late information**: nothing in the office said so. **Missed signal**: a mail from the address the truth carries arrived before the action, and nobody linked it; the memory names who got it and how many days before. **Wrong belief**: it never was true.
- **The ripple.** When a belief is changed or corrected, a quantified path pattern follows `RELIED_ON`, then `PRODUCED`/`USED`, from every run that rested on it to every run built on their output, and `MERGE`s a `Repair` for each agent, with a suggestion. The forecast agent gets a repair for a customer it never touched. `memory_change` returns the repairs it opened.
- **Lessons that travel through the graph.** Before an irreversible action, `memory_before_act` returns what is believed now, how old it is, where it came from, and lessons other agents learned from acting on stale beliefs of the same kind. The recall becomes `(:Run)-[:RECALLED]->(:Lesson)`.
- **A time machine that explains itself.** It opens on one picture in 3D: one mistake as a road of days with three lanes (the world, this memory, an ordinary memory that keeps no past), told in three parts. What happened, with a red bracket that measures the gap in days. Then the same send again, asking first: the road rewinds, the agent asks the memory before sending, and one read finds a mail that names Chloé and nobody linked, so the agent holds the send (for the other kinds of mistake nothing warns it, and the page says so). Then afterwards: why it went wrong and what has to be redone, next to an ordinary memory with no answer to either. Each answer shows what it cost in Relate just now (queries, milliseconds, db hits) against a round trip to a Neo4j server, and the page counts its own calls to a server: zero, the engine is in the tab. A flat Story tab draws the same thing as two bars beside a box that gets overwritten. A second 3D view shows every fact of the person at once, asks the visitor why the send went wrong, and tells the story in nine steps, each with its own address. The ripple is drawn one arc at a time, next to a numbered list of what has to be redone. A switch replays the history with the rule on and draws the same send twice, as it happened and with the rule, over a gauge of the risk the agent was told about. Another switch shows the same office with a memory that overwrites: all green, and no answer. "Change the world" writes to the graph, and the page explains a mistake that did not exist a second before. Every answer has a chip that opens its Cypher, with Relate's timing (and PROFILE).
- **An MCP server**, in the same process: your own agent uses the memory, and you watch its writes land in the time machine live. With only these tools, Claude Sonnet 5.5 explains Agent Sales's send as a missed signal, records Marcus's move as a change dated when it happened, and closes the repair for the send it redid, in 16 calls and 34 s ([transcript](https://github.com/fastslack/why-did-you-do-that/blob/main/submission/MCP-RUN.md)).

- **When to check, learned, and tested.** Every send that goes through proves an address that day; every bounce and check is recorded too. From that *record of use* the memory estimates, per source, the chance a belief is already untrue at the moment of use (first use: the source's share already dead when first used; later uses: a rate per day since the last proof), and `before_act` marks *check* only when that risk times the cost of a mistake beats the cost of a check. `memory_trust` still shows each source's descriptive record, as known at any moment.
- **An experiment behind the rule.** `npm run experiment` replays simulated offices with known ground truth (800 contacts, 18 months, job changes at the BLS median tenure of 3.5 years) through the same memory on Relate, once per policy. Cost is counted per 100 actions, a wrong send as 10 checks. Never checking cost **19.8**. "Check facts older than 30 days" cost **96.6**; the trust rule we first shipped **76.5**; a Kaplan–Meier survival curve computed in one Cypher statement **61.7**, though it recovers the true curves well. The record of use is the only model cheaper than never checking (**17.6**), and calibrated; linking mail from new addresses is worth more (**13.8**), and both together **12.7**. The risky send is the *first* one, not the old one. Charts: `docs/experiment.html`.
- **The same memory in your browser.** Relate's WebAssembly build runs the identical Cypher in a tab: the time machine with no server, and buttons that write like an agent would. A parity test runs the whole story on both builds and compares every answer.
- **A persistent store in the repo.** `data/office/` is a Relate directory store with the whole story; `npm run cypher` reads it while the server writes to it, and your agent's writes survive a restart.

The story: Agent CRM files Chloé at Kestrel from an email signature. Chloé moves to Brightwater on Nov 1; nobody tells the memory. On Nov 5 Agent Inbox gets a mail from `chloe@brightwater.example` and files it as an unknown sender. On Nov 10 Agent Sales sends the proposal to Kestrel and books a visit there; on Nov 11 Agent Forecast builds the Q1 forecast on the proposal. On Nov 12 Agent CRM records the move as a change dated Nov 1. Asked why, the memory answers: **missed signal** — Agent Inbox had her new address five days before — so the lesson goes to Agent Inbox, not Agent Sales. The ripple opens three repairs: Agent Sales's proposal and visit, and Agent Forecast's forecast, one level down. That is one of four worked examples, each a thing that happens in any company; asked a second before the send, the memory holds three of them and says plainly it cannot catch the fourth. Hannah's role was a guess read off a signature, and one of the last two guesses like it was wrong (14% risk): a **wrong belief**. Nobody had written to Ethan in 126 days (30% risk). Ingrid left four days before her renewal notice, 17 days after the last good send: nothing warned, and it is **late information**. Two weeks later Agent Renewals is about to write to Marcus again; his address went through 17 days before, so the memory puts the risk at 6.7% — not worth a check — and hands it the lessons the office learned. When he replies from a new company, the earlier renewal notice is **late information**, and Agent Renewals gets a repair for it.

## How we built it

TypeScript on Node, `@relate/relate` embedded in-process (no server, no Docker), the MCP TypeScript SDK over Streamable HTTP, and a single HTML page for the time machine: plain HTML and CSS for the story picture, a three.js scene for the full timeline, and SVG for the graph view. The memory is one file ([`src/memory.ts`](https://github.com/fastslack/why-did-you-do-that/blob/main/src/memory.ts)); every answer carries Relate's own `elapsedMs`.

| Relate | Used for |
|---|---|
| `@relate/relate-wasm` | the same memory in a browser tab, no install; parity-tested against the native build |
| Embedded, persistent directory store | `npm install` is the whole setup; the store is committed and readable while the server writes |
| Quantified path patterns `(…){0,6}` | the ripple through outputs and the runs that used them |
| `CALL (vars) { … ORDER BY … LIMIT 1 }` | the first unconnected signal before an action |
| `ZONED DATETIME`, `duration.inDays` | both timelines and how many days late or early |
| `count(CASE …)`, `avg`, `percentileDisc` | trust per source and kind of fact, as known at any moment |
| `collect` + `UNWIND` + `reduce` over a map | a Kaplan–Meier survival curve per source in one statement |
| `COLLECT {}` subqueries over `RELIED_ON\|VERIFIED` | the record of use: first uses, later uses, days between proofs |
| Uniqueness constraints | index seeks (visible in the PROFILE panel) |
| `REPLACES*0..` | the history of a value |
| `COUNT {}`, `EXISTS {}`, `CALL () { … UNION … }` | counts, the latest fact, the moments of a timeline |
| `elapsedMs`, `PROFILE` | engine time on every answer, plans in the page |

**Numbers** (`npm run bench`): the as-of query stays at **0.08 ms p50 from 3k to 48k facts**; the ripple of one change through three levels of work built on work stays at **about 1 ms**; the audit of every action taken on a stale belief and trust over the whole history are one statement each, linear (about 540 ms and 140 ms at 48k facts on Relate 1.4.0).

## In production: Kernl

The same model runs the memory of Kernl, our self-hosted agent platform. Kernl started moving its graph from a Neo4j server to embedded Relate on Nov 11, hours before the contest opened, and finished the move during it: 257 Cypher statements, an automatic upgrade for existing installs (92k nodes copied in 58 s), and a 3D time machine over real LLM agent runs (Kernl 0.5.0). That work is context, not this entry; see *Prior work*.

## Useful beyond this project

`relate-cypher-check` lifts every Cypher statement out of a codebase and asks Relate to plan it: **453 of 454 statements (99.8%)** from Kernl, graphiti, langchain-neo4j and neo4j-graphrag-python plan on Relate 1.4.0. What didn't is written up for the Relate team with ten issue drafts, each with a script that reproduces it; re-checked on 1.5.0, four are already fixed (among them `db.create.setNodeVectorProperty` and accent folding) and six still reproduce.

## Challenges

- **Change vs correction.** The whole verdict rests on recording a job move as a change *dated when it happened*, not when we heard. Getting that into the write API (and the MCP tool descriptions, so an LLM picks the right one) mattered more than any query.
- **Judging outbound actions only.** Filing an incoming mail is not a decision; the first audit blamed the inbox agent for "acting" on a stale address. Actions now carry `outbound`.
- **Blaming only what an action relied on.** The first explain blamed the email address for a calendar invite. Actions now record `RELIED_ON`, and both the verdict and the ripple follow it.
- **A signal is evidence, not an action.** The missed-signal verdict only counts a mail from a handle the *new* fact carries, received after the world changed and before the action, and never linked to the person.
- **Our own rule lost to "never check".** The first trust rule (share kept, made-up thresholds) looked sensible in the demo. The simulator showed it cost 76.5 per 100 actions, against 19.8 for doing nothing; so did the textbook survival curve. The fix came from the data: what matters is the time since the fact was last *proven*, not its age.
- **Measuring the engine, not the event loop.** We report Relate's own `elapsedMs`, not a stopwatch around `await`.

## What we learned

"When did we learn it" is the piece of context agents are missing. Two timelines plus provenance turn an apology into an explanation, and an explanation into the right lesson. And a rule that sounds right needs a test: the record of use beat every rule we would have written by hand — and it only works if the graph is everywhere the agents are, which an embedded engine makes possible.

## What's next

Run the experiment on real office data (bounces, checks and sends are already in the graph); model forwarded or catch-all mail, where a send that goes through proves less; persisting the browser memory to OPFS so a visitor's own agent runs stay; lessons recalled by embedding similarity with Relate's vector `SEARCH`.

## Prior work (disclosed, per the rules)

The rules allow reusing your own earlier code if it is disclosed, and judge only work done during the contest (from Nov 11, 2026, 6 PM PST).

- **Before the contest: Kernl**, our earlier project (public since July 2026, Apache-2.0). On Nov 11, before 6 PM PST, its graph moved onto Relate (driver, directory store, backfill) and it gained facts with two timelines, provenance and a shared experience graph.
- **During the contest, in Kernl's repository, not submitted here:** `kernel_facts_explain`, the demo office that first told this story (Nov 12), the 3D time machine, vector and full-text `SEARCH`, and the Neo4j → Relate upgrade for existing installs.
- **During the contest, written first in Kernl's repository and included here as supporting material:** `tools/relate-cypher-check.ts` (Kernl runs the same script in its test suite), the Relate notes, issue drafts and repros in `notes/`, and the scripts in `kernl/` that replay the story inside a Kernl checkout.
- **During the contest, this repository — the entry:** the standalone memory (`src/`), a new and smaller implementation written for Relate from scratch, with the three verdicts, the ripple of repairs, the record-of-use risk and the experiment behind it, the MCP server, the persistent store, the browser build and time machine, the parity test, the tests and the benchmark. It shares the idea and the story with Kernl, not Kernl's code.

## AI use

Built with Claude Code as a pair programmer: it wrote most of the code and prose under our review, ran tests and benchmarks, and checked the page in a browser. Design, story and decisions are ours. The demo needs no LLM. The recorded MCP run is Claude Sonnet 5.5, unedited. The video's narration is a synthesized voice (OpenAI text-to-speech) reading our script; it has no music.

## Built with

Relate · Cypher · TypeScript · Node.js · MCP · three.js · SVG · Claude Code
