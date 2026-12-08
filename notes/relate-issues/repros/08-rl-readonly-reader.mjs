// A single-file .rl store cannot be opened read-only while another process holds it;
// a directory store can.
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
  const base = mkdtempSync(join(tmpdir(), "relate-ro-"));
  for (const store of [join(base, "store"), join(base, "store.rl")]) {
    const holder = spawn(process.execPath, [process.argv[1], "--hold", store], { stdio: ["ignore", "inherit", "ignore"] });
    await new Promise((r) => setTimeout(r, 1500));
    try {
      const rows = Database.open(store, { readOnly: true }).connect().query("MATCH (n) RETURN count(n) AS n").rows;
      console.log(`${store.endsWith(".rl") ? "single file" : "directory  "} read-only open while held: ok ${JSON.stringify(rows)}`);
    } catch (e) {
      console.log(`${store.endsWith(".rl") ? "single file" : "directory  "} read-only open while held:`, e.name, JSON.stringify({ code: e.code, stage: e.stage, retryable: e.retryable }), e.message);
    }
    holder.kill();
    await new Promise((r) => setTimeout(r, 500));
  }
}
