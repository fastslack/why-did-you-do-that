# Bi-temporal agent memory on Relate

Five Cypher recipes, one file, no framework: how an agent's memory can say not
only what it believes, but **what it believed when it acted**, and whether a
bad decision was **late information** or a **wrong belief**. Extracted from
[Kernl](https://github.com/fastslack/kernl), where the same model runs its agents' memory.

```bash
npm i @relate/relate     # or point RELATE_CLIENT_MODULE at a client
bun bitemporal.ts
```

[`output.txt`](output.txt) is a run, with the engine's own time for each recipe.

## The model

```
(:Person)<-[:ABOUT]-(:Fact {predicate, object, source,
                            valid_from, valid_to,        // true in the world
                            recorded_at, ended_at,       // when the system learned it, and learned it ended
                            superseded_at})              // when it was found to be a mistake
(:Fact)-[:REPLACES {how: 'change' | 'correction'}]->(:Fact)
(:Agent)-[:RAN]->(:AgentRun)-[:TOUCHED {tool, at}]->(:Fact | :Person)
```

All five times are `ZONED DATETIME`, compared inside the engine. A **change**
ends a fact that was true (Chloé moved jobs); a **correction** supersedes one
that never was (the role was a guess). Nothing is deleted.

## The recipes

| # | Question | Shape |
|---|---|---|
| 1 | What held for this person at moment T, and did the system know it? | one index seek, two boolean timelines → *known*, *stale*, *not yet known* |
| 2 | What did the memory learn between T1 and T2? | three timestamps per fact folded into one event list |
| 3 | Why did the agent do that? | the facts held at the action's moment that were already untrue; `REPLACES.how` gives the verdict, `duration.inDays` the lag, provenance the writer |
| 4 | Every action any agent took on a stale belief | one traversal over runs, actions and facts |
| 5 | How did this value evolve? | variable-length `REPLACES*0..` from the current fact |

Recipe 3 on the story:

```
acted 2026-10-15 · role     · believed "Head of sales"  · by Anna · CRM from a guess           · wrong belief
acted 2026-11-10 · works_at · believed "Kestrel"         · by Anna · CRM from email signature · late information · true 9 days before, learned 2 days after
```

## Why Relate

The memory has to be wherever the agents are: in a desktop app, in a container,
in a test. Relate runs this in-process, with the same Cypher as Neo4j, native
temporal types, and the engine's own timing and `PROFILE` on every statement.
In Kernl the as-of query (recipe 1) stays at **0.6 ms p50 from 62k to 250k
facts**.
