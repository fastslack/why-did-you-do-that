# Node client: no way to close a `Database` (or a `Connection`)

We migrate a legacy single-file store to a directory store once, then reopen it in the same process, and our tests open and drop many stores. Without a close, the only way to release a store is to end the process; we moved the migration into a child process for that.

**Environment:** `@relate/relate` 1.5.0 from npm (Node client, embedded; `dbms.components()`: Relate 1.5.0, kernel 2026.10-relate, Cypher 5/25), Node v23.9.0, macOS 27.0.1, arm64. First seen on 1.0.1; unchanged on 1.3.0, 1.4.0 and 1.5.0.

**Repro**

```js
// The Node client has no way to close a Database or a Connection.
import { Database, Connection } from "@relate/relate";
const db = Database.open(":memory:");
const c = db.connect();
console.log("Database#close:", typeof db.close, "· Connection#close:", typeof c.close);
console.log("Database methods:", Object.getOwnPropertyNames(Object.getPrototypeOf(db)).join(", "));
```

**Actual**

```
Database#close: undefined · Connection#close: undefined
Database methods: constructor, connect, checkpoint
```

**Expected:** `Database#close()` (checkpoint, release the store, make later calls on the handle throw) and `Connection#close()`. The `RelateError` docs already say "close the handle and open a new one" for `stage === "internal"`, which the Node client cannot do today.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
