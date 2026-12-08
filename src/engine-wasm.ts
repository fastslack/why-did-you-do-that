/**
 * Relate compiled to WebAssembly (`@relate/relate-wasm`): the same engine in a
 * browser tab, in memory. Pass a RelateDb from an initialized module.
 */
import type { Engine, Row } from "./memory.ts";

interface RelateDb { execute(query: string, paramsJson?: string | null): string }
interface Wire { rows: Row[]; elapsed_ms: number; plan: unknown; error: string | null }

export function wasmEngine(db: RelateDb): Engine {
  return {
    name: "Relate, WebAssembly",
    async run(cypher, params) {
      const r = JSON.parse(db.execute(cypher, Object.keys(params).length ? JSON.stringify(params) : null)) as Wire;
      if (r.error) throw new Error(r.error);
      return { rows: r.rows, ms: r.elapsed_ms, plan: r.plan };
    },
    checkpoint() { /* in memory */ },
  };
}
