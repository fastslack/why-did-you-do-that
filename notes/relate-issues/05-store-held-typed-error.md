# Opening a store another process holds: untyped `internal error` (no code that says "locked")

Our app restarts over itself (a restart script, a dev server reloading): the new process starts while the old one still holds the store. `Database.open` then throws an error a caller cannot tell apart from a broken store, so the first version of our app gave up and ran with no graph at all.

**Environment:** `@relate/relate` 1.0.1 (Node client, embedded; `dbms.components()`: Relate 1.0.1, kernel 2026.10-relate, Cypher 5/25), Node v23.9.0, macOS 27.0.1, arm64.

**Repro** (Node; spawns a holder process)

```js
// Opening a store another process holds fails with an untyped internal error.
import { Database } from "@relate/relate";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawn } from "node:child_process";
if (process.argv[2] === "--hold") {
  Database.open(process.argv[3]).connect().query("CREATE (:X)");
  console.log("holder: store open");
  setTimeout(() => {}, 4000);
} else {
  const dir = join(mkdtempSync(join(tmpdir(), "relate-held-")), "store");
  const holder = spawn(process.execPath, [process.argv[1], "--hold", dir], { stdio: ["ignore", "inherit", "ignore"] });
  await new Promise((r) => setTimeout(r, 1500));
  try { Database.open(dir); console.log("second open: ok"); }
  catch (e) { console.log("second open:", e.name, JSON.stringify({ code: e.code, gqlStatus: e.gqlStatus, stage: e.stage, retryable: e.retryable }), e.message); }
  holder.kill();
}
```

**Actual**

```
holder: store open
second open: RelateError {"code":"Neo.DatabaseError.General.UnknownError","gqlStatus":"42000","stage":"internal","retryable":false} internal error
```

**Expected:** a typed error for "the store is held by another writer", ideally with the holder's PID, and `retryable: true` or a dedicated code so callers can wait and retry. `stage: "internal"` currently tells us to discard the handle, which is the wrong advice here.

**Workaround:** we retry the open for up to 15 s.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
