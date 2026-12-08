/**
 * npm run build:site — the static time machine in docs/ (GitHub Pages serves
 * that folder as is): the page from web/, the memory compiled from src/ by tsc,
 * and Relate's WebAssembly build copied from node_modules.
 */
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { execFileSync } from "node:child_process";
import { buildExperimentPage } from "./build-experiment.ts";
import { threeFiles } from "../src/three-files.ts";

const root = join(dirname(new URL(import.meta.url).pathname), "..");
const out = join(root, "docs");
for (const d of ["app", "relate", "vendor"]) rmSync(join(out, d), { recursive: true, force: true });

const require = createRequire(join(root, "package.json"));
execFileSync(process.execPath, [require.resolve("typescript/bin/tsc"), "-p", join(root, "tsconfig.site.json")], { stdio: "inherit" });

const wasmDir = dirname(require.resolve("@relate/relate-wasm"));
mkdirSync(join(out, "relate"), { recursive: true });
for (const f of ["relate.js", "relate_bg.wasm", "snippets", "LICENSE", "README.md"]) {
  try { cpSync(join(wasmDir, f), join(out, "relate", f), { recursive: true }); } catch { /* optional file */ }
}

// The 3D view and three.js.
for (const [at, file] of Object.entries(threeFiles(join(root, "package.json")))) {
  mkdirSync(dirname(join(out, at)), { recursive: true });
  cpSync(file, join(out, at));
}
cpSync(join(root, "web/view3d.js"), join(out, "view3d.js"));
cpSync(join(root, "web/scene3d.js"), join(out, "scene3d.js"));

// The same page, booted on the in-tab memory before its own script starts polling.
const boot = `<script>window.memoryReady = new Promise((ok, no) => { window.__boot = { ok, no }; });</script>
<script type="module">
  import("./app/browser.js").then((m) => m.start(document.getElementById("inbrowser")))
    .then((api) => { window.memoryApi = api; window.__boot.ok(); }, (err) => window.__boot.no(err));
</script>
`;
const page = readFileSync(join(root, "web/index.html"), "utf8")
  .replace("<title>Memory Time Machine</title>", "<title>Memory Time Machine</title>\n<meta name=\"description\" content=\"Agent memory that knows when, running in your browser on Relate's WebAssembly build.\">")
  .replace('"three/addons/": "./vendor/addons/" } }', '"three/addons/": "./vendor/addons/", "@relate/relate-wasm": "./relate/relate.js" } }')
  .replace("<script>\nconst $ =", `${boot}<script>\nconst $ =`);
if (!page.includes('"@relate/relate-wasm": "./relate/relate.js"')) throw new Error("could not extend the import map in web/index.html");
if (!page.includes("window.memoryReady = new Promise")) throw new Error("could not place the boot script in web/index.html");
writeFileSync(join(out, "index.html"), page);
writeFileSync(join(out, ".nojekyll"), "");
buildExperimentPage(root);
console.log("docs/ ready: open it with `npm run site`, or publish the folder with GitHub Pages");
