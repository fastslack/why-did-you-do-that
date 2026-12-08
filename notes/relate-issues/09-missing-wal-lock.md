# A directory store without `wal/.cypherlite.lock` cannot be opened: untyped `internal error`

We commit a small directory store to a repository so others can open it after `git clone`. Our first `.gitignore` left out the `.cypherlite.lock` files, assuming they were runtime locks; the store then failed to open with `internal error`. Of the four marker files, only `wal/.cypherlite.lock` is needed (its content is fixed: `CYPHERLITE-LOCK-v1 wal`); removing the root `.cypherlite.lock` or either `.cypherlite.writer` is harmless.

**Environment:** `@relate/relate` 1.3.0 and 1.0.1 (Node client, embedded), Node v23.9.0, macOS 27.0, arm64.

**Repro:** [`repros/09-missing-wal-lock.mjs`](repros/09-missing-wal-lock.mjs) (writes a store in a child process, removes the file, opens it).

**Actual**

```
wal/: .cypherlite.lock .cypherlite.writer 00000002.log
open without wal/.cypherlite.lock: RelateError {"code":"Neo.DatabaseError.General.UnknownError","stage":"internal","retryable":false} internal error
```

**Expected:** either the open recreates a missing marker (it holds no state), or a typed error naming the missing file. A note in the docs on which files of a store are safe to leave out of version control or a backup would help too.

**Workaround:** commit every file of the store, including the `.cypherlite.*` markers.

*Drafted with AI assistance; reproduced and reviewed by me on the environment above.*
