/**
 * The native embedded client (`@relate/relate`), under Node: the engine runs
 * in this process and keeps its store on disk.
 */
import { createRequire } from "node:module";
import type { Engine, Row } from "./memory.ts";

// The client is CommonJS; load it the same way under Node and Bun.
const require = createRequire(import.meta.url);
const relate = require(process.env.RELATE_CLIENT_MODULE?.trim() || "@relate/relate");

export function nativeEngine(path: string, opts: { readOnly?: boolean } = {}): Engine {
  const handle = relate.Database.open(path, opts.readOnly ? { readOnly: true } : undefined);
  const conn = handle.connect();
  return {
    name: "Relate, native (Node)",
    async run(cypher, params) {
      const r = await conn.queryAsync(cypher, params);
      const s = r.consume();
      return { rows: r.rows as Row[], ms: s.elapsedMs, plan: s.plan };
    },
    checkpoint() { try { handle.checkpoint(); } catch { /* in-memory store */ } },
  };
}
