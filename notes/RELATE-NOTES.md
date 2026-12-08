# Field notes for the Relate team

What we learned putting Kernl's whole memory on Relate: what we measured,
what we had to change, and what we would ask for. Every gap has a script in
[`relate-repros/`](relate-repros/) that reproduces it in a few lines (run
them from `services/kernel`, which pins the Relate client:
`bun ../../demo/relate-repros/<name>.ts`).

## 1 · How much Neo4j Cypher already runs on Relate

[`scripts/relate-cypher-check.ts`](../tools/relate-cypher-check.ts)
lifts every Cypher statement out of a codebase (TypeScript/JavaScript through
the TypeScript parser; Python, Java, Kotlin, Go, Ruby, C# with a scanner;
whole `.cypher`/`.cql` files) and asks Relate to plan it with `EXPLAIN`.
Nothing runs and no data is needed. It sets aside what is not a gap between
Neo4j and Relate: fragments the code concatenates with other text, another
engine's dialect kept in the same files (FalkorDB, Kuzu), and Neo4j-only work
(GDS, APOC, server admin).

```bash
cd services/kernel
bun scripts/relate-cypher-check.ts <repo> [--json] [--fail]
```

| Project | Plan on Relate | Fragments | Other dialect | Neo4j-only | What does not plan |
|---|---|---|---|---|---|
| Kernl | **257 / 257** (100%) | 0 | 0 | 12 | — |
| getzep/graphiti @ebef986 | **151 / 151** (100%) | 105 | 22 | 0 | — (`db.create.setNodeVectorProperty` plans since 1.4.0) |
| langchain-ai/langchain-neo4j @477121c | **30 / 31** (97%) | 4 | 0 | 5 | `WITH … WHERE` as a subquery's importing `WITH` |
| neo4j/neo4j-graphrag-python @edbdf09 | **15 / 15** (100%) | 55 | 0 | 10 | — |

On Relate 1.4.0, **453 of 454** complete Neo4j statements (99.8%) plan. Kernl uses the
same script as its test suite: a statement that stops planning fails CI.

It needs only `@relate/relate` and `typescript`: copy the file into any
repository (or set `RELATE_CLIENT_MODULE` to a client path) and run it.

## 2 · A worked example: bi-temporal agent memory in five recipes

[`relate-bitemporal-recipes/`](relate-bitemporal-recipes/) is one file and one dependency
(`@relate/relate`). It builds the model Kernl uses (facts with two timelines,
`REPLACES` with how, provenance through runs) on a three-agent story and answers
five questions in Cypher 25, each under 1 ms in the engine: what held at a
moment and whether it was known; what the memory learned in a window; why an
agent acted, with a *late information* / *wrong belief* verdict, the writer and
the lag in days; every action taken on a stale belief; and how a value evolved
along `REPLACES*0..`. It could serve as a docs example for temporal types.

## 3 · Relate in-process vs Neo4j as a server, same data and Cypher

[`scripts/bench-relate-vs-neo4j.ts`](../kernl/scripts/bench-relate-vs-neo4j.ts)
loads the same generated memory (2,000 people, 24,943 facts, 4,000 agent runs)
with the same Cypher into Relate 1.0 in-process and into Neo4j 5.22 in Docker on
the same laptop (2 GB heap, page cache 1 GB, otherwise defaults; Bolt on
loopback), then runs each query 300 times (the audit 5) after a warm-up.

| Query | Relate, app waits (engine) | Neo4j, app waits (server) | |
|---|---|---|---|
| load (batches of 500) | 2.6 s | 55.7 s | 21× |
| one node by id | 0.07 ms (0.03) | 9.85 ms (6) | 141× |
| as-of, one person | 0.93 ms (0.65) | 11.4 ms (8) | 12× |
| audit, whole memory | 463 ms (460) | 1,309 ms (1,302) | 2.8× |

p50 values. Caveats, so nobody has to find them: Neo4j ran under Docker Desktop
(a VM on macOS), which is how Kernl shipped it before, and it was not tuned; its
server time is reported in whole milliseconds. Another Neo4j container on the
same VM was paused during the run. The point is the shape: for an agent that
asks small questions often, the round trip and the per-statement server cost
dominate, and in-process removes both.

## 4 · Gaps, with repros

Re-checked on Relate 1.4.0: gaps #1, #2 and #7 no longer reproduce (since 1.3.0)
and gap #3 is fixed in 1.4.0; they stay struck through below as a record.

| # | Gap | Who hits it | Repro | Today's workaround |
|---|---|---|---|---|
| ~~1~~ | ~~`db.index.fulltext.queryNodes(index, query, {limit, skip, …})`: the third argument is refused (*expected 2, got 3*)~~ **works since 1.3.0** | neo4j-graphrag-python; Kernl rewrote its calls | `fulltext-options.ts` | `… YIELD node, score … LIMIT n` |
| ~~2~~ | ~~Lucene query syntax in full-text search: a prefix wildcard finds nothing; a fuzzy term matches only the exact term~~ **works since 1.3.0** (`Ch*` and `Laurant~` match as on Neo4j) | any name lookup written for Neo4j's Lucene index | `fulltext-query-syntax.ts` | exact words only |
| ~~3~~ | ~~`db.create.setNodeVectorProperty` is not found~~ **fixed in 1.4.0** | Graphiti, storing embeddings | `set-vector-property.ts` | `SET n.p = vector($v, dim, FLOAT32)` |
| 4 | Opening a directory store another process holds fails with a bare `RelateError: internal error` | any app that restarts over itself (Kernl did, and came up with no graph) | `store-held-open.ts` | Kernl now retries the open for up to 15 s |
| 5 | A store cannot be closed from the client | migrations, tests | — | Kernl moves a legacy store in a child process |
| 6 | `WITH c WHERE …` as the importing `WITH` of a `CALL { … UNION … }` is refused (*InvalidImportingWith*) | langchain-neo4j checkpoints | statement in the table above | rewrite the filter inside the subquery; to confirm whether Neo4j 5 accepts it |
| ~~7~~ | ~~Full-text search does not fold accents: `Chloe` does not find *Chloé*, `Andre` does not find *André*~~ **works since 1.3.0** with the `standard-folding` analyzer in the index options, as on Neo4j | any app with Spanish, Portuguese or French names | — | Kernl keeps a folded copy (`search_fold`, written by one `reduce(… replace …)` statement in the background) in the index and folds the query too |
| 8 | `EXPLAIN` of `MATCH (n) SEARCH n IN (FULLTEXT INDEX …)` reports *AllNodesScan* ("the scan matches every node"), though the plan starts from the index (`start: index-0`, 1 db hit) | anyone reading the planner's notices (Kernl surfaces them in its engine room) | — | ignore that notice on SEARCH |
| 9 | A single-file `.rl` store cannot be opened `{readOnly: true}` while another process holds it (a directory store can): bare `internal error` | an MCP server plus a CLI that inspects its store | `08-rl-readonly-reader.mjs` | a directory store |
| 10 | A directory store without `wal/.cypherlite.lock` (a fixed marker, no state) will not open: bare `internal error` | anyone committing or backing up a store and skipping `*.lock` | `09-missing-wal-lock.mjs` | keep every file of the store |

For #4, a typed error (store locked, ideally with the holder's pid) would let a
caller tell "wait and retry" from "this store is broken".

## 5 · What we changed to move Kernl from Neo4j

- No `apoc.*` anywhere; GDS work (PageRank, communities) runs only when the
  driver reports `capabilities.gds`, and has a portable fallback.
- Full-text calls drop the options map and use `LIMIT` (gap #1), and on Relate
  they use `SEARCH … IN (FULLTEXT INDEX …)`: Relate's planner marks
  `db.index.fulltext.queryNodes` as deprecated. Kernl picks the form by a probed
  capability, so the same code still runs the procedure on Neo4j.
- The planner's own notices drove two fixes: a uniqueness constraint on the
  backfill marker (*MissingIndex* on every boot's lookup) and the full-text
  migration above. Kernl's engine room EXPLAINs the reads it runs most and
  shows each notice with its remedy; a suggested `CREATE INDEX` applies on a click.
- Counts are read with `Number(v)`: the driver returns Neo4j-style integers.
- Temporal values: Kernl's driver returns them as ISO text, exactly as
  `toISOString()`, so readers see what they saw before; queries compare them
  with `datetime(…)`.
- Embeddings became `VECTOR<FLOAT32>` with filter properties on the index, so
  `SEARCH` filters inside the index instead of after it.
- A legacy single-file store moves to a directory store once, in a child
  process (gap #5).

## 6 · What worked better than we expected

- **`ZONED DATETIME` in the engine.** Kernl's facts keep two timelines;
  asking what held at any moment is one traversal: **0.6 ms p50**, flat from
  62k to 250k facts (`scripts/bench-time-machine.ts`, engine time).
- **`elapsedMs` and its phase split.** A stopwatch around `await` counted the
  event loop and earlier writes (10–350 ms); the engine's own number is steady
  (1.5–2.4 ms live). Kernl now shows it in the UI.
- **`PROFILE` (`relate.plan/v1`).** Per operator: rows, db hits, node reads,
  neighbour walks, memory, and how the walk started. The time machine's
  as-of query for one person: **8 rows, 33 db hits, 19 node reads, 14
  neighbour walks, 6.8 KB**, starting from the `Person.id` index. Kernl shows
  the profile next to the query.
- **One writer, several readers, in-process.** A one-node lookup that waited
  3,125 ms behind a slow agent read now takes 2 ms.
- **`SEARCH` with filters in the vector index.** Filtered lesson recall went
  from 0.3 to 10 useful hits out of 10.
- **Uniqueness constraints.** `MERGE` on `Fact.id` at 20k facts: 162 → 14 ms.

## 7 · What we would ask for next

1. A typed "store is locked" error and a way to close a store (gaps #4–5).
2. The engine time on the plain query result (today it is on `consume()`),
   so drivers surface it by default.
