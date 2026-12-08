# Issues for Relate

Relate accepts issue reports only: pull requests are off for accounts outside the
maintainer team (CONTRIBUTING.md). Each draft follows what CONTRIBUTING asks for:
version and platform, a minimal reproduction with expected behaviour, the use case
first for feature requests, and a one-line AI-use disclosure. Each repro is a
self-contained script in `repros/` (`npm install`, then `node repros/<file>.mjs`),
first run on `@relate/relate` 1.0.1 (8 and 9 also on 1.3.0); the "Actual" blocks are that output.
Re-checked on 1.4.0 (2026-12-01) and on 1.5.0 (2026-12-02): 1, 2 and 3 already
pass on 1.3.0 and 4 is fixed in 1.4.0, so those four are kept only as a record
and are not to be filed. 5 and 9 are about the error shape, which #1087 fixes on
`main` (not in 1.5.0): wait for the next release and re-check before filing.
Filed on 2026-12-02: 6, 7, 8 and 10 (#1135–#1138). `repros/` still pins 1.4.0; on 1.5.0 the
lock markers are `.relate.lock` / `.relate.writer` instead of `.cypherlite.*`.

| # | Draft | Kind | On 1.5.0 |
|---|---|---|---|
| 1 | [`db.index.fulltext.queryNodes` refuses the options map](01-fulltext-options.md) | compatibility | passes (since 1.3.0) |
| 2 | [Prefix wildcards and fuzzy terms find nothing](02-lucene-syntax.md) | compatibility | passes (since 1.3.0) |
| 3 | [No accent folding; the analyzer option is accepted and ignored](03-accent-folding.md) | feature + silent no-op | passes (since 1.3.0): `standard-folding` folds; the default analyzer does not, as in Neo4j |
| 4 | [`db.create.setNodeVectorProperty` is not found](04-set-vector-property.md) | compatibility | fixed in 1.4.0 |
| 5 | [Store held by another process: untyped internal error](05-store-held-typed-error.md) | error handling | still reproduces; #1087 on `main`, wait |
| 6 | [Node client: no way to close a Database](06-close.md) | client API | filed: relatedb/relate#1135 |
| 7 | [`AllNodesScan` notice on an index-driven `SEARCH`](07-allnodesscan-on-search.md) | notifications | filed: relatedb/relate#1136 (low priority; a label avoids it) |
| 8 | [A single-file `.rl` store refuses a read-only reader while held](08-rl-readonly-reader.md) | storage + error handling | filed: relatedb/relate#1137 |
| 9 | [A directory store without `wal/.cypherlite.lock` will not open](09-missing-wal-lock.md) | storage + error handling | still reproduces (marker now `wal/.relate.lock`); #1087 on `main`, wait |
| 10 | [`librelate_ffi.so` in `@relate/relate-linux-x64` needs glibc 2.39](10-ffi-glibc-floor.md) | packaging | filed: relatedb/relate#1138 (#786 fixed only the CLI) |

Not filed: `WITH c WHERE …` as the importing WITH of a `CALL { … UNION … }`
(langchain-neo4j's checkpoint upsert). Relate's message matches Neo4j 5's own
rule for importing WITH clauses; confirm Neo4j 5 accepts the statement before
reporting it.

To post one (only by hand, after reading it): open
https://github.com/relatedb/relate/issues/new, paste the title (the `#` line) and
the rest as the body, or `gh issue create -R relatedb/relate --title "…" --body-file 0N-….md`
after removing the title line.
