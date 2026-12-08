/**
 * The time machine with no server: Relate's WebAssembly build runs the same
 * memory in this browser tab. The story is seeded on load; the buttons write
 * to the graph the way an agent would through MCP, and the page redraws.
 *
 * Built into docs/ by `npm run build:site` (GitHub Pages serves it as is).
 */
import init, { RelateDb } from "@relate/relate-wasm";
import { Memory } from "./memory.ts";
import { wasmEngine } from "./engine-wasm.ts";
import { seedStory, marcusReplies } from "./story.ts";
import { readApi, writeApi } from "./api.ts";

// The page's own state and navigation (web/index.html, a classic script: shared global scope).
declare const S: { moments: Array<{ at: string }> };
declare function go(t: number): void;
declare function choosePerson(id: string): Promise<void>;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function start(bar: HTMLElement) {
  const t0 = performance.now();
  await init();
  const memory = await Memory.on(wasmEngine(new RelateDb()));
  await seedStory(memory);
  const ready = performance.now() - t0;
  (window as unknown as { relateReadyAt: number }).relateReadyAt = performance.now();
  const api = readApi(memory);
  // The page's own write ("Change the world"), on the same in-tab graph.
  (window as unknown as { memoryDo: unknown }).memoryDo = writeApi(memory);

  // After a write: open that person, then jump to the newest moment, where the write shows.
  const show = async (person: string) => {
    await wait(1700); // the page notices the new graph version on its next poll
    await choosePerson(person);
    go(Math.max(...S.moments.map((m) => +new Date(m.at))));
  };
  const actions: Array<{ label: string; title: string; run: () => Promise<void> }> = [
    { label: "Marcus replies · Nov 25", title: "memory_change ×2: he joined Eastgate on Nov 3. Watch the ripple reach Agent Renewals's renewal.",
      run: async () => { await marcusReplies(memory); await show("marcus"); } },
    { label: "Agent Sales resends the proposal", title: "memory_resolve_repair on the proposal's repair: the action stops being drawn red.",
      run: async () => {
        const at = "2026-11-12T16:00:00Z";
        const run = await memory.run("sales", at, "resend the Q1 proposal to Brightwater", "run-sales-1112");
        await memory.act({ run, person: "chloe", tool: "email_send", summary: "Q1 proposal resent to chloe@brightwater.example", at, reliedOn: ["f-email-brightwater", "f-works-brightwater"] });
        const rep = (await memory.repairs({ person: "chloe", status: "open" })).rows.find((r) => r.run === "run-sales-1110");
        if (rep) await memory.resolveRepair({ repair: rep.id, note: "resent to chloe@brightwater.example", run, at });
        await show("chloe");
      } },
  ];
  bar.hidden = false;
  bar.innerHTML = `<span><b>No server:</b> this memory runs in your tab on Relate's WebAssembly build — seeded in ${Math.round(ready)} ms. Act like an agent:</span>`;
  for (const a of actions) {
    const b = document.createElement("button");
    b.textContent = a.label; b.title = a.title; b.className = "primary";
    b.onclick = async () => { b.disabled = true; try { await a.run(); } catch (err) { console.error(err); b.disabled = false; } };
    bar.append(b);
  }
  const again = document.createElement("button");
  again.textContent = "Start over"; again.onclick = () => location.reload();
  const more = document.createElement("span");
  more.innerHTML = `· Run it with your own agent over MCP: <a href="https://github.com/fastslack/why-did-you-do-that">the repository</a>`;
  bar.append(again, more);
  return api;
}
