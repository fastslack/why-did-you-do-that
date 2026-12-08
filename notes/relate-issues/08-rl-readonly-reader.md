# A single-file `.rl` store cannot be opened read-only while another process holds it (a directory store can)

Our app is an MCP server that holds its store open for writing; a second command (`npm run cypher`) opens the same store with `{ readOnly: true }` to inspect it. With a directory store that works. With a single-file `.rl` store the read-only open fails with an untyped `internal error`, and only succeeds once the writer exits. We moved to a directory store because of it.

**Environment:** `@relate/relate` 1.5.0 from npm (Node client, embedded; default snapshot format and durability mode), Node v23.9.0, macOS 27.0.1, arm64. Same on 1.0.1, 1.3.0 and 1.4.0.

**Repro:** [`repros/08-rl-readonly-reader.mjs`](repros/08-rl-readonly-reader.mjs) (spawns a holder process for each kind of store).

**Actual**

```
holder: store open
directory   read-only open while held: ok [{"n":1}]
holder: store open
single file read-only open while held: RelateError {"code":"Neo.DatabaseError.General.UnknownError","stage":"internal","retryable":false} internal error
```

**Expected:** the same behaviour for both kinds of store: a read-only reader alongside one writer. If the single-file format cannot support that, a typed error that says so (and a line in the docs on choosing between the two), rather than `stage: "internal"`.

The error shape is covered by #1087 (the embedded error now carries the engine's message and kind), which is not in 1.5.0 yet. This report is about the behaviour: the directory store allows a read-only reader next to the writer and the single-file store does not.

**Workaround:** use a directory store.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
