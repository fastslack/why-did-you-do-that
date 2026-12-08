// A directory store whose wal/.cypherlite.lock is missing (e.g. a VCS or copy that skipped
// dotfiles named *.lock) cannot be opened, with an untyped internal error.
import { Database } from "@relate/relate";
import { mkdtempSync, rmSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const store = join(mkdtempSync(join(tmpdir(), "relate-wal-")), "store");
{
  const { execFileSync } = await import("node:child_process");
  // Write and exit in a child, so nothing holds the store.
  execFileSync(process.execPath, ["-e", `const {Database}=require(${JSON.stringify(import.meta.resolve("@relate/relate").replace("file://", "").replace(/index\.js$/, ""))});const d=Database.open(${JSON.stringify(store)});d.connect().query("CREATE (:X)");d.checkpoint?.()`]);
  console.log("wal/:", readdirSync(join(store, "wal"), { withFileTypes: true }).map((d) => d.name).join(" "));
  rmSync(join(store, "wal", ".cypherlite.lock"));
  try { console.log("open without wal/.cypherlite.lock: ok", JSON.stringify(Database.open(store).connect().query("MATCH (n) RETURN count(n) AS n").rows)); }
  catch (e) { console.log("open without wal/.cypherlite.lock:", e.name, JSON.stringify({ code: e.code, stage: e.stage, retryable: e.retryable }), e.message); }
}
