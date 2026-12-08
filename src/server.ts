/**
 * npm start — one process, one embedded Relate graph, two ways in:
 *
 *   http://localhost:4747       the time machine (scrub a person's memory through time)
 *   http://localhost:4747/mcp   an MCP server (Streamable HTTP) any agent can use
 *
 * The agent writes through MCP and the page redraws from the same graph, so
 * you watch the memory change as the agent works.
 *
 *   PORT=4747                  where to listen
 *   HOST=127.0.0.1             the interface (0.0.0.0 inside a container)
 *   MEMORY_PATH=data/office    the persistent store, a directory (":memory:" works too)
 *   SEED=1                     load the story when the store is empty (SEED=0 to start blank)
 *
 * Every write is checkpointed to the store, so what your agent does is still
 * there after a restart. `npm run seed` puts the story back as it was.
 */
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { Memory } from "./memory.ts";
import { seedStory } from "./story.ts";
import { handleMcp } from "./mcp.ts";
import { readApi, writeApi } from "./api.ts";
import { threeFiles } from "./three-files.ts";
import { experimentPage } from "../tools/build-experiment.ts";

const port = Number(process.env.PORT ?? 4747);
const host = process.env.HOST?.trim() || "127.0.0.1";
const path = process.env.MEMORY_PATH?.trim() || "data/office";
if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
const memory = await Memory.open(path);
if (process.env.SEED !== "0" && (await memory.isEmpty())) { await seedStory(memory); memory.checkpoint(); }
let saved = memory.version;
const save = () => { if (memory.version !== saved) { memory.checkpoint(); saved = memory.version; } };
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => { save(); process.exit(0); });

const page = fileURLToPath(new URL("../web/index.html", import.meta.url));
// The 3D view and three.js, served next to the page (the static build copies the same files).
const assets: Record<string, string> = {
  "/view3d.js": fileURLToPath(new URL("../web/view3d.js", import.meta.url)),
  "/scene3d.js": fileURLToPath(new URL("../web/scene3d.js", import.meta.url)),
};
for (const [at, file] of Object.entries(threeFiles(import.meta.url))) assets[`/${at}`] = file;

function send(res: ServerResponse, status: number, body: unknown, type = "application/json") {
  res.writeHead(status, { "content-type": `${type}; charset=utf-8`, "cache-control": "no-store" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString("utf8");
  return text ? JSON.parse(text) : undefined;
}

const api = readApi(memory), act = writeApi(memory);

createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
  try {
    if (url.pathname === "/mcp") {
      if (req.method !== "POST") return send(res, 405, { error: "POST JSON-RPC here (stateless Streamable HTTP)" });
      await handleMcp(memory, req, res, await readBody(req));
      return save();
    }
    if (url.pathname === "/" || url.pathname === "/index.html") return send(res, 200, readFileSync(page, "utf8"), "text/html");
    if (url.pathname === "/experiment.html") {
      // The evidence page, built from experiment/results.json (the static site ships the same page).
      const html = experimentPage(fileURLToPath(new URL("..", import.meta.url)));
      return html ? send(res, 200, html, "text/html") : send(res, 404, "No experiment results yet: run `npm run experiment`.", "text/plain");
    }
    if (assets[url.pathname]) return send(res, 200, readFileSync(assets[url.pathname], "utf8"), "text/javascript");
    if (url.pathname === "/api/do" && req.method === "POST") {
      // The page's "Change the world" button: a write, checkpointed like an agent's.
      const done = await act(await readBody(req));
      save();
      return send(res, 200, done);
    }
    if (url.pathname.startsWith("/api/") && req.method === "GET") {
      const body = await api(url.pathname + url.search);
      if (body !== undefined) return send(res, 200, body);
    }
    send(res, 404, { error: "not found" });
  } catch (err) {
    if (!res.headersSent) send(res, 500, { error: String((err as Error).message ?? err) });
  }
}).listen(port, host, () => {
  console.log(`Why did you do that? — memory on Relate (${path === ":memory:" ? "in memory" : `store: ${path}`})
  time machine  http://localhost:${port}/?person=chloe
  MCP           http://localhost:${port}/mcp
                claude mcp add --transport http why-memory http://localhost:${port}/mcp`);
});
