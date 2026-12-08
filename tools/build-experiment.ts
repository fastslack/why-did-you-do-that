/**
 * The experiment's page: docs/experiment.html, from experiment/results.json.
 * Called by `npm run build:site`. Charts are inline SVG drawn in the page from
 * the embedded results; every chart has its numbers in a table next to it.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

/** The page as a string, or null when the experiment has not been run. */
export function experimentPage(root: string): string | null {
  const src = join(root, "experiment/results.json");
  if (!existsSync(src)) return null;
  return PAGE.replace("__DATA__", readFileSync(src, "utf8").replace(/</g, "\\u003c"));
}

export function buildExperimentPage(root: string) {
  const html = experimentPage(root);
  if (html == null) { console.log("no experiment/results.json yet: run `npm run experiment` first"); return; }
  writeFileSync(join(root, "docs/experiment.html"), html);
  console.log("docs/experiment.html ready");
}

const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Check Before Sending?</title>
<meta name="description" content="An experiment on simulated offices with known truth: which model of risk should tell an agent to check before it acts.">
<style>
:root {
  color-scheme: light;
  --surface: #fcfcfb; --panel: #ffffff; --ink: #0b0b0b; --ink-2: #52514e; --muted: #7a7974; --line: #e4e2dc; --grid: #ecebe6;
  --s1: #2a78d6; --s2: #eb6834; --s3: #1baf7a; --s4: #eda100; --ref: #8d8c86;
}
@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    color-scheme: dark;
    --surface: #1a1a19; --panel: #222220; --ink: #f0efec; --ink-2: #c3c2b7; --muted: #8f8e88; --line: #353430; --grid: #2c2b28;
    --s1: #3987e5; --s2: #d95926; --s3: #199e70; --s4: #c98500; --ref: #7d7c76;
  }
}
:root[data-theme="dark"] {
  color-scheme: dark;
  --surface: #1a1a19; --panel: #222220; --ink: #f0efec; --ink-2: #c3c2b7; --muted: #8f8e88; --line: #353430; --grid: #2c2b28;
  --s1: #3987e5; --s2: #d95926; --s3: #199e70; --s4: #c98500; --ref: #7d7c76;
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--surface); color: var(--ink); font: 15px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
main { max-width: 980px; margin: 0 auto; padding: 28px 16px 64px; }
h1 { font-size: 26px; line-height: 1.2; margin: 0 0 6px; letter-spacing: -0.01em; }
h2 { font-size: 18px; margin: 40px 0 6px; }
p.lede { color: var(--ink-2); margin: 0 0 18px; max-width: 70ch; }
p, li { max-width: 72ch; }
.muted { color: var(--muted); }
small, .note { color: var(--ink-2); font-size: 13px; }
a { color: var(--s1); }
.cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 12px; margin: 18px 0; }
.card { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 14px 16px; }
.card b { display: block; font-size: 26px; line-height: 1.1; font-variant-numeric: tabular-nums; }
.card span { color: var(--ink-2); font-size: 13px; }
.fig { background: var(--panel); border: 1px solid var(--line); border-radius: 10px; padding: 14px 14px 8px; margin: 12px 0; }
.fig svg { width: 100%; height: auto; display: block; overflow: visible; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 16px; font-size: 13px; color: var(--ink-2); margin: 2px 0 8px; }
.legend i { display: inline-block; width: 14px; height: 3px; border-radius: 2px; vertical-align: middle; margin-right: 6px; }
table { width: 100%; border-collapse: collapse; font-size: 13.5px; font-variant-numeric: tabular-nums; }
th, td { text-align: right; padding: 6px 8px; border-bottom: 1px solid var(--line); }
th:first-child, td:first-child { text-align: left; }
th { color: var(--ink-2); font-weight: 600; }
tr.best td { font-weight: 700; }
.scroll { overflow-x: auto; }
details { margin: 6px 0 0; } summary { cursor: pointer; color: var(--ink-2); font-size: 13px; }
#tip { position: fixed; pointer-events: none; background: var(--panel); color: var(--ink); border: 1px solid var(--line); border-radius: 6px; padding: 6px 8px; font-size: 12.5px; box-shadow: 0 4px 14px rgba(0,0,0,.12); display: none; max-width: 280px; z-index: 5; }
.axis text { fill: var(--muted); font-size: 11px; } .axis line, .axis path { stroke: var(--line); }
.gridl { stroke: var(--grid); }
</style>
</head>
<body>
<main>
  <h1>Check before sending? What the data says</h1>
  <p class="lede">An agent is about to send something to an address its memory holds. Should it stop and check first? We built
  simulated offices with known ground truth, ran each policy through the same memory on Relate, and scored them. The models
  that looked reasonable — the age of a fact, a source's share of facts that held up, a textbook survival curve — all cost
  <em>more</em> than never checking. One model beat it: the memory's own <b>record of use</b>.</p>
  <div class="cards" id="cards"></div>

  <h2>1 · What each policy costs</h2>
  <p class="note" id="costnote"></p>
  <div class="fig"><div class="scroll"><table id="summary"></table></div></div>

  <h2>2 · When a model says 10%, is it 10%?</h2>
  <p class="note">Every send in the no-check runs, binned by the risk each model gave it, against how many of those sends really went to a dead address. On the diagonal is honest. Brier skill above 0 beats predicting the base rate for everything.</p>
  <div class="fig"><div class="legend" id="callegend"></div><svg id="cal" viewBox="0 0 640 400" role="img" aria-label="Calibration: predicted versus observed risk per model"></svg>
    <details><summary>Table</summary><div class="scroll"><table id="caltable"></table></div></details></div>

  <h2>3 · Why: the risky send is the first one, not the old one</h2>
  <p class="note">Share of sends that went to an address already dead, by the age of the fact and by whether anyone had used it before. A send that goes through proves the address that day; most stale facts are caught by the first send after they go stale.</p>
  <div class="fig"><svg id="age" viewBox="0 0 640 260" role="img" aria-label="Share of sends to a dead address by age and by first use"></svg>
    <details><summary>Table</summary><div class="scroll"><table id="agetable"></table></div></details></div>

  <h2>4 · The trade-off, threshold by threshold</h2>
  <p class="note">Each model's threshold swept on the same office: checks per 100 actions against wrong sends per 100. Down and to the left is better. Grey points are the references.</p>
  <div class="fig"><div class="legend" id="tradelegend"></div><svg id="trade" viewBox="0 0 640 400" role="img" aria-label="Checks versus wrong sends per policy family"></svg>
    <details><summary>Table</summary><div class="scroll"><table id="tradetable"></table></div></details></div>

  <h2>5 · Does it hold when the assumptions move?</h2>
  <p class="note">One assumption moved at a time; cost per 100 actions (the cost ratio changes with the scenario where it says so). The cheapest policy in each row is bold.</p>
  <div class="fig"><div class="scroll"><table id="sens"></table></div></div>

  <h2>6 · What the memory learned about its sources, against the truth</h2>
  <p class="note">Kaplan–Meier, computed in one Cypher statement, from what the memory knew at the end of the run (solid), against the curve the world was drawn from (dashed). It recovers the truth well — it answers a different question from the one the decision needs.</p>
  <div class="fig"><div class="legend" id="kmlegend"></div><svg id="km" viewBox="0 0 640 340" role="img" aria-label="Kaplan-Meier estimate versus true survival per source"></svg></div>

  <h2>How it was run</h2>
  <ul id="how"></ul>
  <h2>What this does not show</h2>
  <ul>
    <li>The world is simulated. Job changes are exponential with the BLS median; sources, lags and costs are assumptions, moved in section 5. Real offices will differ; the method — learn risk from the record of use, check when risk × cost of a mistake exceeds the cost of a check — is what transfers.</li>
    <li>Every send to a dead address bounces here. Real mail sometimes goes to a forwarding or catch-all box and nothing comes back; then a send that "went through" proves less, and the record of use is too optimistic.</li>
    <li>One fact per contact (the address), one change at most in the horizon, and a check always reveals the truth.</li>
  </ul>
  <p class="note">Reproduce: <code>npm run experiment</code> (about 10 minutes; <code>-- --quick</code> for one seed) · code in <a href="https://github.com/fastslack/why-did-you-do-that/tree/main/experiment">experiment/</a> · <span id="gen"></span></p>
</main>
<div id="tip"></div>
<script id="data" type="application/json">__DATA__</script>
<script>
const D = JSON.parse(document.getElementById("data").textContent);
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const f1 = (x) => x == null ? "—" : x.toFixed(1), f2 = (x) => x == null ? "—" : x.toFixed(2), pc = (x) => x == null ? "—" : (100 * x).toFixed(1) + "%";
const tip = $("tip");
function hover(el, html) {
  el.addEventListener("pointermove", (e) => { tip.innerHTML = html; tip.style.display = "block"; tip.style.left = Math.min(innerWidth - 290, e.clientX + 14) + "px"; tip.style.top = (e.clientY + 14) + "px"; });
  el.addEventListener("pointerleave", () => tip.style.display = "none");
}
const NS = "http://www.w3.org/2000/svg";
const el = (tag, attrs, parent) => { const n = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v); parent?.appendChild(n); return n; };
const txt = (s, attrs, parent) => { const n = el("text", attrs, parent); n.textContent = s; return n; };
function axes(svg, { W, H, m, x, y, xt, yt, xl, yl, xf = (v) => v, yf = (v) => v }) {
  const g = el("g", { class: "axis" }, svg);
  for (const v of yt) { el("line", { x1: m.l, x2: W - m.r, y1: y(v), y2: y(v), class: "gridl" }, g); txt(yf(v), { x: m.l - 6, y: y(v) + 4, "text-anchor": "end" }, g); }
  for (const v of xt) txt(xf(v), { x: x(v), y: H - m.b + 16, "text-anchor": "middle" }, g);
  el("line", { x1: m.l, x2: W - m.r, y1: H - m.b, y2: H - m.b }, g);
  txt(xl, { x: (m.l + W - m.r) / 2, y: H - 4, "text-anchor": "middle" }, g);
  const yl_ = txt(yl, { x: 12, y: (m.t + H - m.b) / 2, "text-anchor": "middle", transform: \`rotate(-90 12 \${(m.t + H - m.b) / 2})\` }, g);
  return g;
}
/** End labels that do not overlap: sorted by y, pushed apart by at least 15px. */
function spread(items) {
  items.sort((a, b) => a.y - b.y);
  for (let i = 1; i < items.length; i++) if (items[i].y - items[i - 1].y < 15) items[i].y = items[i - 1].y + 15;
  return items;
}
const legend = (id, items) => $(id).innerHTML = items.map(([c, n, dash]) => \`<span><i style="background:\${c};\${dash ? "background:repeating-linear-gradient(90deg," + c + " 0 4px,transparent 4px 7px)" : ""}"></i>\${esc(n)}</span>\`).join("");

// Headline
const S = D.summary, by = (p) => S.find((s) => s.policy.startsWith(p));
const nev = by("never check"), use = S.find((s) => s.policy.startsWith("record of use") && !s.policy.includes("linked")), useL = S.find((s) => s.policy.startsWith("record of use") && s.policy.includes("linked"));
const age = by("check if older"), tr = by("shipped trust"), sv = by("survival"), orc = by("oracle"), nevL = S.find((s) => s.policy === "never check + linked mail");
const cal = Object.fromEntries(D.calibration.models.map((m) => [m.key, m]));
$("cards").innerHTML = [
  [f1(age.cost / nev.cost) + "×", "what “check if older than 30 days” costs, against never checking"],
  [f1(sv.cost / nev.cost) + "×", "the same for a textbook survival curve — it recovers the truth, and still loses"],
  [(100 * (1 - use.cost / nev.cost)).toFixed(0) + "% less", "cost with the record of use: the only model that beats never checking"],
  [(100 * (1 - useL.cost / nev.cost)).toFixed(0) + "% less", "adding the missed-signal link: listening does what caution cannot"],
].map(([b, s]) => \`<div class="card"><b>\${b}</b><span>\${s}</span></div>\`).join("");
$("costnote").innerHTML = \`Cost = checks + \${D.costRatio} × wrong sends, per 100 actions (a wrong send costs as much as \${D.costRatio} checks). Mean over \${D.seeds.length} simulated office\${D.seeds.length > 1 ? "s" : ""} (range in brackets); actions from day \${D.evalFromDay} on, after the memory had nine months to learn.\`;
const best = Math.min(...S.filter((s) => !s.policy.startsWith("oracle")).map((s) => s.cost));
$("summary").innerHTML = "<tr><th>Policy</th><th>Cost / 100</th><th>Checks / 100</th><th>Wrong sends / 100</th><th>Days to learn a change</th></tr>" +
  S.map((s) => \`<tr class="\${s.cost === best ? "best" : ""}"><td>\${esc(s.policy)}</td><td>\${f1(s.cost)} <span class="muted">(\${f1(s.costMin)}–\${f1(s.costMax)})</span></td><td>\${f1(s.checksPer100)}</td><td>\${f2(s.wrongPer100)}</td><td>\${s.lagDays == null ? "—" : s.lagDays.toFixed(0)}</td></tr>\`).join("");

// Calibration
{
  const svg = $("cal"), W = 640, H = 400, m = { l: 56, r: 20, t: 12, b: 40 };
  const max = 0.45, x = (v) => m.l + (Math.min(v, max) / max) * (W - m.l - m.r), y = (v) => H - m.b - (Math.min(v, max) / max) * (H - m.t - m.b);
  const ticks = [0, 0.1, 0.2, 0.3, 0.4];
  axes(svg, { W, H, m, x, y, xt: ticks, yt: ticks, xl: "risk the model gave", yl: "share that really went to a dead address", xf: (v) => v * 100 + "%", yf: (v) => v * 100 + "%" });
  el("line", { x1: x(0), y1: y(0), x2: x(max), y2: y(max), stroke: "var(--ref)", "stroke-dasharray": "4 4", "stroke-width": 1.5 }, svg);
  const cols = { risk_use: "var(--s1)", risk_survival: "var(--s2)", risk_trust: "var(--s3)" };
  const calLabels = [];
  for (const mdl of D.calibration.models) {
    const pts = mdl.bins.filter((b) => b.n >= 20);
    el("path", { d: pts.map((b, i) => (i ? "L" : "M") + x(b.predicted) + " " + y(b.observed)).join(" "), fill: "none", stroke: cols[mdl.key], "stroke-width": 2 }, svg);
    for (const b of pts) {
      const c = el("circle", { cx: x(b.predicted), cy: y(b.observed), r: 4 + Math.min(5, Math.sqrt(b.n) / 8), fill: cols[mdl.key], stroke: "var(--panel)", "stroke-width": 2 }, svg);
      hover(c, \`<b>\${esc(mdl.model)}</b><br>said \${pc(b.predicted)} on \${b.n} sends<br>really \${pc(b.observed)}\`);
    }
    const last = pts[pts.length - 1];
    if (last) calLabels.push({ x: Math.min(x(last.predicted) + 8, W - 110), y: y(last.observed) - 8, t: mdl.model.split(" (")[0] });
  }
  for (const l of spread(calLabels)) txt(l.t, { x: l.x, y: l.y, fill: "var(--ink-2)", "font-size": 12 }, svg);
  legend("callegend", D.calibration.models.map((m) => [cols[m.key], \`\${m.model} · Brier skill \${m.skill >= 0 ? "+" : ""}\${m.skill.toFixed(2)}\`]).concat([["var(--ref)", "perfectly honest", true]]));
  $("caltable").innerHTML = "<tr><th>Model</th><th>Bin</th><th>Sends</th><th>Said</th><th>Really</th></tr>" + D.calibration.models.flatMap((m) => m.bins.map((b) => \`<tr><td>\${esc(m.model)}</td><td>\${pc(b.lo)}–\${pc(Math.min(1, b.hi))}</td><td>\${b.n}</td><td>\${pc(b.predicted)}</td><td>\${pc(b.observed)}</td></tr>\`)).join("") + \`<tr><td colspan="5" class="muted">Base rate \${pc(D.calibration.baseRate)} over \${D.calibration.n} sends.</td></tr>\`;
}

// Age vs first use
{
  const svg = $("age"), W = 640, H = 260, m = { l: 56, r: 16, t: 14, b: 40 };
  const rows = D.calibration.byAge.map((a) => ({ label: a.hi > 5000 ? a.lo + "+ days" : a.lo + "–" + a.hi + " days", v: a.stale, n: a.n }))
    .concat([{ gap: true }], D.calibration.byUse.map((u) => ({ label: u.first ? "first use" : "used before", v: u.stale, n: u.n, use: true })));
  const max = Math.max(...rows.filter((r) => !r.gap).map((r) => r.v)) * 1.15;
  const slot = (W - m.l - m.r) / rows.length, y = (v) => H - m.b - (v / max) * (H - m.t - m.b);
  const ticks = [0, 0.05, 0.1, 0.15].filter((t) => t <= max);
  axes(svg, { W, H, m, x: () => 0, y, xt: [], yt: ticks, xl: "", yl: "sent to a dead address", yf: (v) => v * 100 + "%" });
  rows.forEach((r, i) => {
    if (r.gap) return;
    const bw = Math.min(56, slot * 0.6), cx = m.l + slot * (i + 0.5);
    const h = H - m.b - y(r.v);
    const b = el("path", { d: \`M\${cx - bw / 2} \${H - m.b} V\${y(r.v) + 4} q0 -4 4 -4 H\${cx + bw / 2 - 4} q4 0 4 4 V\${H - m.b} Z\`, fill: r.use ? "var(--s1)" : "var(--ref)" }, svg);
    hover(b, \`<b>\${esc(r.label)}</b><br>\${pc(r.v)} of \${r.n} sends\`);
    txt(pc(r.v), { x: cx, y: y(r.v) - 6, "text-anchor": "middle", fill: "var(--ink-2)", "font-size": 11 }, svg);
    txt(r.label, { x: cx, y: H - m.b + 16, "text-anchor": "middle", fill: "var(--muted)", "font-size": 11 }, svg);
  });
  $("agetable").innerHTML = "<tr><th>Group</th><th>Sends</th><th>To a dead address</th></tr>" + rows.filter((r) => !r.gap).map((r) => \`<tr><td>\${esc(r.label)}</td><td>\${r.n}</td><td>\${pc(r.v)}</td></tr>\`).join("");
}

// Trade-off
{
  const svg = $("trade"), W = 640, H = 400, m = { l: 56, r: 24, t: 12, b: 40 };
  const fams = [...new Set(D.sweep.map((s) => s.family))];
  const cols = { "record of use, risk ≥ x": "var(--s1)", "survival, risk ≥ x": "var(--s2)", "shipped trust below x": "var(--s3)", "check if older than N days": "var(--s4)" };
  const refs = S.filter((s) => ["never check", "never check + linked mail", "always check"].includes(s.policy) || s.policy.startsWith("record of use") && s.policy.includes("linked"));
  const all = D.sweep.concat(refs.map((r) => ({ checks: r.checksPer100, wrong: r.wrongPer100 })));
  const xmax = 100, ymax = Math.max(...all.map((p) => p.wrong)) * 1.1;
  const lx = (v) => Math.log10(Math.max(0.5, v)), x = (v) => m.l + (lx(v) - lx(0.5)) / (lx(xmax) - lx(0.5)) * (W - m.l - m.r), y = (v) => H - m.b - (v / ymax) * (H - m.t - m.b);
  axes(svg, { W, H, m, x, y, xt: [0.5, 1, 3, 10, 30, 100], yt: [0, 0.5, 1, 1.5, 2, 2.5].filter((v) => v <= ymax), xl: "checks per 100 actions (log scale)", yl: "wrong sends per 100 actions" });
  for (const f of fams) {
    const pts = D.sweep.filter((s) => s.family === f).sort((a, b) => a.checks - b.checks);
    el("path", { d: pts.map((p, i) => (i ? "L" : "M") + x(p.checks) + " " + y(p.wrong)).join(" "), fill: "none", stroke: cols[f], "stroke-width": 2 }, svg);
    for (const p of pts) { const c = el("circle", { cx: x(p.checks), cy: y(p.wrong), r: 5, fill: cols[f], stroke: "var(--panel)", "stroke-width": 2 }, svg); hover(c, \`<b>\${esc(p.policy)}</b><br>\${f1(p.checks)} checks, \${f2(p.wrong)} wrong sends per 100\`); }
  }
  for (const r of refs) {
    const c = el("rect", { x: x(r.checksPer100) - 5, y: y(r.wrongPer100) - 5, width: 10, height: 10, rx: 2, fill: "var(--ref)", stroke: "var(--panel)", "stroke-width": 2 }, svg);
    hover(c, \`<b>\${esc(r.policy)}</b><br>\${f1(r.checksPer100)} checks, \${f2(r.wrongPer100)} wrong sends per 100\`);
    const right = x(r.checksPer100) > W - 140;
    txt(r.policy.replace("record of use, risk ≥ 0.1", "record of use"), { x: x(r.checksPer100) + (right ? -9 : 9), y: y(r.wrongPer100) + (right ? -8 : 4), "text-anchor": right ? "end" : "start", fill: "var(--ink-2)", "font-size": 11 }, svg);
  }
  legend("tradelegend", fams.map((f) => [cols[f], f]).concat([["var(--ref)", "references"]]));
  $("tradetable").innerHTML = "<tr><th>Policy</th><th>Checks / 100</th><th>Wrong / 100</th></tr>" + D.sweep.map((p) => \`<tr><td>\${esc(p.policy)}</td><td>\${f1(p.checks)}</td><td>\${f2(p.wrong)}</td></tr>\`).join("");
}

// Sensitivity
{
  const scen = [...new Set(D.sensitivity.map((s) => s.scenario))], pols = [...new Set(D.sensitivity.map((s) => s.policy))];
  $("sens").innerHTML = "<tr><th>Scenario</th>" + pols.map((p) => \`<th>\${esc(p)}</th>\`).join("") + "</tr>" + scen.map((sc) => {
    const rs = D.sensitivity.filter((s) => s.scenario === sc), lo = Math.min(...rs.map((r) => r.cost));
    return \`<tr><td>\${esc(sc)}</td>\` + pols.map((p) => { const r = rs.find((x) => x.policy === p); return \`<td style="\${r.cost === lo ? "font-weight:700" : ""}">\${f1(r.cost)}</td>\`; }).join("") + "</tr>";
  }).join("");
}

// Kaplan–Meier vs truth
{
  const svg = $("km"), W = 640, H = 340, m = { l: 56, r: 130, t: 12, b: 40 };
  const cols = ["var(--s1)", "var(--s2)", "var(--s3)", "var(--s4)"];
  const kmLabels = [];
  const x = (v) => m.l + (v / 480) * (W - m.l - m.r), y = (v) => H - m.b - ((v - 0.4) / 0.6) * (H - m.t - m.b);
  axes(svg, { W, H, m, x, y, xt: [0, 120, 240, 360, 480], yt: [0.4, 0.6, 0.8, 1], xl: "days since the address was filed", yl: "still right", yf: (v) => v * 100 + "%" });
  D.survival.forEach((s, i) => {
    const pts = [{ t: 0, s: 1 }, ...s.estimate.filter((p) => p.t <= 480)];
    let d = \`M\${x(0)} \${y(1)}\`; let prev = 1;
    for (const p of pts.slice(1)) { d += \` H\${x(p.t)} V\${y(p.s)}\`; prev = p.s; }
    d += \` H\${x(480)}\`;
    el("path", { d, fill: "none", stroke: cols[i], "stroke-width": 2 }, svg);
    el("path", { d: s.truth.map((p, j) => (j ? "L" : "M") + x(p.t) + " " + y(p.s)).join(" "), fill: "none", stroke: cols[i], "stroke-width": 1.5, "stroke-dasharray": "4 4" }, svg);
    const end = s.truth[s.truth.length - 1];
    kmLabels.push({ y: y(end.s) + 4, s, pts });
  });
  for (const l of spread(kmLabels)) {
    const { s, pts } = l;
    const lab = txt(s.source, { x: x(480) + 6, y: l.y, fill: "var(--ink-2)", "font-size": 12 }, svg);
    hover(lab, \`<b>\${esc(s.source)}</b><br>\${s.n} facts, \${s.events} events seen<br>estimate at 360 days: \${pc((pts.filter((p) => p.t <= 360).pop() || { s: 1 }).s)}<br>truth: \${pc(s.truth.find((p) => p.t === 360).s)}\`);
  }
  legend("kmlegend", D.survival.map((s, i) => [cols[i], s.source]).concat([["var(--ref)", "dashed: the truth", true]]));
}

// How
const P = D.params;
$("how").innerHTML = [
  \`\${P.contacts} contacts per office, filed over 15 months from four sources; \${P.days} days; \${D.seeds.length} offices (seeds \${D.seeds.join(", ")}), every policy on the same ones.\`,
  \`People change jobs at random with a median of \${(P.tenureMedianDays / 365).toFixed(1)} years — the BLS median tenure with the current employer for private-sector workers, January 2024 (exponential: an assumption).\`,
  \`Sources: \${P.sources.map((s) => \`\${s.name} (\${(s.share * 100).toFixed(0)}% of contacts, \${(s.wrong * 100).toFixed(0)}% never right, \${(s.stale * 100).toFixed(0)}% already outdated when filed)\`).join("; ")}.\`,
  \`An agent sends to each contact about every \${P.actionGapDays} days; people write in from their current address about every \${P.signalGapDays} days; the office hears of a change by other means after about \${P.organicLagDays} days; a bounce brings the new address in \${P.bounceLagDays} days.\`,
  \`The memory is the one in this repository, on Relate: every filing, send, check, bounce and change goes into the graph, and each model is recomputed weekly from it as known that day — so no model can see the future.\`,
].map((s) => "<li>" + s + "</li>").join("");
$("gen").textContent = "results generated " + D.generated.slice(0, 10) + (D.quick ? " (quick run)" : "");
</script>
</body>
</html>`;
