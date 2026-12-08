# The same story, inside Kernl

> **How to run this.** These scripts run from a checkout of
> [Kernl](https://github.com/fastslack/kernl): copy `scripts/*` into
> `services/kernel/scripts/` and apply `readme-and-npm-scripts.patch` with
> `git apply`, then follow the steps below from `services/kernel`. Paths like
> `services/…` below are Kernl's. The 3D time machine, library, constellation
> and engine room need Kernl 0.5.0 or later, which ships the learning views; checked on 0.6.0 (Relate 1.4.0, bun ≥ 1.4).
> For a judge-runnable version of the idea,
> use the root of this repository (`npm run demo`, `npm start`).

# Demo: "Why did you do that?"

Agents that act for you make mistakes. Most memory layers can only say what an
agent knows *now*. Kernl keeps, in an embedded [Relate](https://relatedb.ai)
graph, what was true **and when Kernl learned it**, who wrote each belief, and
which agent did what — so an agent can tell a wrong decision from late
information, fix it, and remember.

## The story

All fictional (`.example` domains), dated relative to when you run it.

1. Forty days ago Anna · CRM recorded Chloé Laurent from an email signature:
   she works at Kestrel Logistics.
2. Eleven days ago Chloé moved to Brightwater. Nobody told Kernl.
3. Two days ago Bruno · Sales sent her a proposal — to her Kestrel address.
4. **Now** her mail arrives from her new address. The office handles it:
   - **Iris · Inbox** files the sender as a contact and hands over to Anna
     (an office chain).
   - **Anna · CRM** records the change of job as a *change* dated the day it
     happened — not a correction — and finds the duplicate: same name, and
     the new company is where the facts now say Chloé works. She merges them.
5. You ask **Bruno · Sales** why the proposal went to the old address. He asks
   Kernl what it believed when he sent it (`kernel_facts_explain`): *Kernl
   believed Kestrel, written by Anna from an email signature; she had moved nine
   days before the send, and Kernl learned it two days after —
   **late information, not a wrong decision**.* He acts on what is true now and
   keeps the lesson.

## Run it

Needs [Bun](https://bun.sh) 1.4 or later and this repo: `cd services/kernel`, `npm ci`, then
`bun run build:extensions` (the CRM and the agent runners are extensions; a
fresh checkout has them unbuilt, and the agents would not start).

**Kernl's own agents, on a real LLM** — one command, checked at the end:

```bash
cd services/kernel
npm run demo
```

The agents run in the Claude Code CLI with the Claude session Kernl keeps
(sign in to Claude once in Kernl, Settings → AI). Or on any provider with an
API key:

```bash
AGENTS_DEFAULT_MODEL_CHAIN='[{"provider":"claude","model":"claude-sonnet-5-5"}]' \
ANTHROPIC_API_KEY=… npm run demo -- --executor=native
```

It seeds a fresh data directory, starts a kernel beside any other (port 3187,
scheduled jobs off), delivers the mail, asks the question, then checks the
outcome in the kernel's own tables and writes `demo-transcript.md`: every tool
call each agent made, its answers, and the checks. `--keep` leaves the kernel
running so you can open the dashboard (`/agents-flow` for the office in 3D,
`/graph` for the graph).

**Your own agent plays the office** — the same story through MCP, with any LLM:

```bash
npm run demo -- --serve --dir /tmp/kernl-demo
claude --mcp-config /tmp/kernl-demo/mcp.json      # paste PROMPT.md
npm run demo -- --check --dir /tmp/kernl-demo      # same checks
```

## Watch it in 3D: the time machine

The office lives in Kernl's 3D building (`/agents-flow`). Open its time machine
on Chloé and the graph rises above the Sales office as a hologram:

```bash
npm run demo -- --open --dir <the demo's dir>     # a kernel on a demo that already ran
# then http://127.0.0.1:3187/agents-flow?tm=Chloé%20Laurent
```

- **Scrub** the timeline: each moment is one Cypher query on Relate
  (`/api/time-machine/at`, `kernel_facts_as_of`) that walks
  `(:Fact)-[:ABOUT]->(:Person)`, the writer through
  `(:Agent)-[:RAN]->(:AgentRun)-[:TOUCHED]->(:Fact)` and
  `(:Fact)-[:REPLACES]->(:Fact)`, and sorts every fact by both timelines:
  **known** (green), **stale** — Kernl believed it, it was no longer true (red),
  **not yet known** — true, Kernl had not learned it (amber ghost).
- **Play** it: the recorded agent events replay in the office — the mail
  arrives, Iris hands over to Anna, tool calls light up, Bruno keeps a lesson —
  while the hologram changes its mind.
- On Nov 10, when Bruno sent the proposal, it reads *2 stale beliefs · 2 truths
  not yet known — acted on late information, not a wrong decision*.

- **Any agent**, too: its drawer has a ⏱ button (or `?tm-agent=<name>`). The
  agent sits at the centre; around it, what its runs had touched by then — a
  person it acted on with a stale belief shows red, with the beliefs — and, on
  an inner ring, the lessons it held. Bruno on Nov 10: *acted on Chloé
  Laurent with stale beliefs · 0 lessons*; on Nov 12: *everything current ·
  lesson kept*. One traversal from the agent:
  `(:Agent)-[:LEARNED]->(:AgentLearning)`, `(:Agent)-[:RAN]->(:AgentRun)-[:TOUCHED]->(n)`.

How fast, as memory grows (`bun scripts/bench-time-machine.ts`, in-process,
on a laptop, Kernl 0.6.0 on Relate 1.4.0): 125,000 facts about 10,000 people,
the as-of traversal answers in **0.55 ms p50, 0.60 ms p95** (engine time), flat
as memory grows; the whole-memory audit over 20,000 runs takes 1.5 s.

## Watch them learn from each other

Lessons travel between agents through Relate: before a run, a vector `SEARCH`
filtered inside the index finds what *other* agents learned in situations like
this one. Kernl records every step of it — `(:AgentRun)-[:RECALLED]->(:AgentLearning)`,
an event when a lesson is recalled, created, reinforced or retired, and each
lesson's confidence history — and draws it in the same building:

- **The lesson thread.** A violet thread from the desk of the agent that learned
  a lesson to the head of the one using it, as thick as its score, with why it
  travelled. When the run ends, a spark goes back: green if the lesson helped,
  red if not, and the owner's confidence moves.
- **Did it help?** Expand a lesson event in an agent's LIVE feed: the runs that
  carried it against the same agents' runs without it, who used it, how its
  confidence moved.
- **The experience library** — `/agents-flow?library` (or View → Experience
  library). A pavilion on a free lot: a bookcase per agent, a book per lesson.
  A slider replays the weeks. Pick a book and its **lineage** (one
  quantified-path query, three hops) is drawn between the desks it reached;
  `?library=<lesson id>` opens on one.
- **The constellation** — `/agents-flow?sky`. Every lesson a star over the
  building, placed by meaning (`vector.similarity.cosine` over every pair, in
  one statement); alike lessons form named constellations.

## Relate's engine room

`/agents-flow?engine` (or View → Relate engine room). Every statement the kernel
runs climbs a rack as a pulse — reads blue, writes amber, longer the longer the
engine took. The panel lists the costliest statements; pick a read and its
`PROFILE` hangs on the wall as a tree. The other wall is the graph's blueprint
(`db.schema.visualization`, with counts and indexes). *How do they connect?*
answers with `SHORTEST` paths, floating over the rack.

The room also `EXPLAIN`s the reads Kernl runs most and shows what Relate's
planner says, with its remedy; a suggested `CREATE INDEX` applies on a click.
On this demo it found three things in Kernl's own Cypher, all fixed: a lookup
without an index on every boot, `db.index.fulltext.queryNodes` deprecated in
favour of `SEARCH`, and name search that missed *Chloé* when asked for *Chloe*.

## What the checks hold it to

- one Chloé, reachable at both addresses; a duplicate, if one was filed, merged with a snapshot to undo it
- she works at Brightwater per the facts, dated the day she moved
- Kestrel was *ended* (a change), not erased (a correction)
- the audit trail names the agent that tied her new address to her record
- Bruno asked Kernl what it knew, said the information was late, and kept a lesson
- `kernel_facts_explain` answers `late_information`

## Where it lives

| Piece | Code |
|---|---|
| Facts with two timelines, and "what did Kernl believe at T" | `services/kernel/src/modules/brain/facts.ts`, `explain.ts` |
| Who did what (tool provenance), projected as `(:AgentRun)-[:TOUCHED]->(n)` | `services/kernel/src/modules/provenance/` |
| One person across sources: identities, duplicates, merge, 360° | `services/kernel/assets/extensions/people/crm/_module/people.ts` |
| The embedded graph (Relate) | `services/kernel/src/core/db-drivers/builtins/relate-graph-driver.ts` |
| The time machine: as-of traversal, story, 3D hologram | `services/kernel/src/modules/brain/time-machine.ts`, `services/dashboard/src/routes/agents-flow/TimeMachine.svelte`, `office3d/hologram.ts` |
| Shared lessons, `RECALLED`, confidence history, did-it-help, lineage, library | `services/kernel/src/modules/agents/services/experience-graph.ts`, `memory-service.ts` |
| The constellation | `services/kernel/src/modules/agents/services/learning-constellation.ts`, `office3d/constellation.ts` |
| The engine room, blueprint and paths | `services/kernel/src/core/graph-engine-tap.ts`, `src/modules/graph-query/engine.ts`, `office3d/engine-room.ts` |
| The 3D pieces | `services/dashboard/src/routes/agents-flow/office3d/` (`lesson-thread.ts`, `library.ts`, `engine-room.ts`, `constellation.ts`) |
| The story and the runner | `services/kernel/scripts/demo-seed-explain.ts`, `demo-run.ts` |
