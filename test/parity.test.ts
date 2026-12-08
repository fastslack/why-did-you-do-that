/**
 * The browser build answers the same: the whole story, run on the native
 * client and on Relate's WebAssembly build, compared query by query.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { Memory } from "../src/memory.ts";
import { wasmEngine } from "../src/engine-wasm.ts";
import { seedStory, marcusReplies, STORY } from "../src/story.ts";

const require = createRequire(import.meta.url);
const dir = require.resolve("@relate/relate-wasm").replace(/relate\.js$/, "");
const wasm = await import(dir + "relate.js");
wasm.initSync({ module: readFileSync(dir + "relate_bg.wasm") });

async function answers(m: Memory) {
  await seedStory(m);
  const out: Record<string, unknown> = {};
  const strip = (x: { rows?: unknown; ms?: number } | object) => { const { ms, ...rest } = x as { ms?: number }; return rest; };
  for (const t of ["2026-10-25T00:00:00Z", STORY.proposalAt, "2026-11-25T10:00:00Z"]) {
    out[`asOf ${t}`] = strip(await m.asOf(STORY.person, t));
    out[`trust ${t}`] = strip(await m.trust({ at: t }));
    out[`graph ${t}`] = strip(await m.graphAt(STORY.person, t));
  }
  out.people = strip(await m.people());
  out.explain = strip(await m.explain({}));
  out.audit = strip(await m.audit());
  out.repairs = strip(await m.repairs({}));
  out.history = strip(await m.history(STORY.person, "works_at"));
  out.moments = strip(await m.moments(STORY.person));
  out.whatIf = strip(await m.whatIf(STORY.person));
  out.learned = strip(await m.learnedBetween("2026-11-01T00:00:00Z", "2026-11-30T00:00:00Z"));
  const run = await m.run("renewals", "2026-11-25T10:00:00Z", "renewal", "run-parity");
  out.beforeAct = strip(await m.beforeAct({ run, person: "marcus", at: "2026-11-25T10:00:00Z" }));
  await marcusReplies(m);
  out.explainMarcus = strip(await m.explain({ person: "marcus" }));
  out.repairsMarcus = strip(await m.repairs({ person: "marcus" }));
  out.stats = strip(await m.stats());
  return out;
}

test("Relate WASM gives the same answers as the native client, for every query the memory runs", async () => {
  const native = await answers(await Memory.open(":memory:"));
  const browser = await answers(await Memory.on(wasmEngine(new wasm.RelateDb())));
  for (const k of Object.keys(native)) assert.deepEqual(browser[k], native[k], k);
});
