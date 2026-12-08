/**
 * Repro: opening a directory store another process holds fails with a bare
 * "internal error". Run from services/kernel (it loads the Relate client the
 * kernel pins):  bun ../../demo/relate-repros/store-held-open.ts
 *
 * Expected: a typed error (store locked, ideally with the holder) so a caller
 * can tell "wait and retry" from "this store is broken".
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadRelateClient } from "../../services/kernel/src/core/db-drivers/builtins/relate-graph-driver.ts";

const dir = join(mkdtempSync(join(tmpdir(), "relate-held-")), "g");
if (process.argv[2] === "--hold") {
  const mod: any = await loadRelateClient();
  const db = mod.Database.open(process.argv[3]);
  await db.connect().queryAsync("CREATE (:X {a: 1})");
  console.log("holder: store open");
  await new Promise((r) => setTimeout(r, 4000));
  process.exit(0);
}
const holder = Bun.spawn([process.execPath, import.meta.path, "--hold", dir], { stdout: "inherit", stderr: "ignore" });
await new Promise((r) => setTimeout(r, 1500));
const mod: any = await loadRelateClient();
try {
  mod.Database.open(dir);
  console.log("second open: ok");
} catch (e) {
  console.log(`second open: ${(e as Error).constructor.name}: ${(e as Error).message}`);
}
await holder.exited;
