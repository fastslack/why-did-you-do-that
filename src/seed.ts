/**
 * npm run seed — rebuild the persistent store, data/office/, from the story.
 * This is the directory committed to the repository: open it with `npm run cypher`,
 * `npm start`, or the Relate CLI.
 */
import { rmSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { Memory } from "./memory.ts";
import { seedStory } from "./story.ts";

export const STORE = process.env.MEMORY_PATH?.trim() || "data/office";

const path = STORE;
mkdirSync(dirname(path), { recursive: true });
rmSync(path, { recursive: true, force: true });
const m = await Memory.open(path);
await seedStory(m);
m.checkpoint();
const st = await m.stats();
console.log(`${path}: ${st.nodes.reduce((s, n) => s + n.count, 0)} nodes, ${st.relationships.reduce((s, r) => s + r.count, 0)} relationships`);
console.log(`  ${st.nodes.map((n) => `${n.count} ${n.label}`).join(" · ")}`);
