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
