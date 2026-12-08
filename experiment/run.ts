/**
 * npm run experiment [-- --quick] — does "check before you send" pay, and
 * which model of risk should decide it? Every policy runs on the same
 * simulated worlds (world.ts), through the memory on Relate (office.ts).
 *
 *   1. Main comparison: every policy, several seeds, cost per 100 actions.
 *   2. Calibration: when a model says 10%, is it 10%? (on the no-check runs)
 *   3. Trade-off: each model's threshold swept, checks vs wrong sends.
 *   4. Sensitivity: the assumptions moved one at a time.
 *
 * Writes experiment/results.json; `npm run build:site` turns it into
 * docs/experiment.html. Actions in the first 9 months only teach the
 * memory; they are not scored.
 */
import { writeFileSync } from "node:fs";
import { DEFAULTS, makeWorld, trueSurvival, type Params } from "./world.ts";
import { replay, never, always, oracle, olderThan, shippedTrust, survivalRisk, useRisk, type Policy, type Outcome } from "./office.ts";

const quick = process.argv.includes("--quick");
const SEEDS = quick ? [1] : [1, 2, 3];
const EVAL_FROM = 270;
/** A wrong send costs this many checks: a proposal lost to a dead address vs. one short question. Assumption; varied below. */
const COST_RATIO = 10;
const threshold = (ratio: number) => 1 / ratio;

const linked = (p: Policy): Policy => ({ ...p, name: `${p.name} + linked mail`, link: true });
const cost = (o: Outcome, ratio = COST_RATIO) => (o.checks + ratio * o.wrongSends) / o.actions * 100;
const t0 = performance.now();
const log = (s: string) => console.log(`${((performance.now() - t0) / 1000).toFixed(0).padStart(4)}s  ${s}`);

// 1 · Main comparison
const MAIN: Policy[] = [never, always, olderThan(30), shippedTrust(), survivalRisk(threshold(COST_RATIO)), useRisk(threshold(COST_RATIO)),
  linked(never), useRisk(threshold(COST_RATIO), true), oracle];
const main: Array<{ policy: string; seed: number; actions: number; checks: number; wrong: number; found: number; lag: number | null; cost: number }> = [];
const calibration: NonNullable<Outcome["calibration"]> = [];
let km: Outcome["survival"] = [];
for (const seed of SEEDS) {
  const world = makeWorld(seed, DEFAULTS);
  for (const pol of MAIN) {
    const o = await replay(world, DEFAULTS, pol, { evalFrom: EVAL_FROM, calibrate: pol === never });
    if (o.calibration) calibration.push(...o.calibration);
    if (pol === never && seed === SEEDS[0]) km = o.survival;
    main.push({ policy: pol.name, seed, actions: o.actions, checks: o.checks, wrong: o.wrongSends, found: o.checksThatFound, lag: o.meanLagDays, cost: cost(o) });
    log(`seed ${seed} · ${pol.name}: ${o.checks} checks, ${o.wrongSends} wrong sends, cost ${cost(o).toFixed(1)}`);
  }
}

// 2 · Calibration, pooled over seeds
const BINS = [0, 0.01, 0.02, 0.05, 0.1, 0.2, 0.4, 1.0001];
const MODELS = { risk_use: "record of use", risk_survival: "survival (Kaplan–Meier)", risk_trust: "shipped trust (1 − share kept)" } as const;
const base = calibration.filter((r) => r.stale).length / calibration.length;
const calib = Object.entries(MODELS).map(([k, name]) => {
  const key = k as keyof typeof MODELS;
  const brier = calibration.reduce((s, r) => s + (r[key] - (r.stale ? 1 : 0)) ** 2, 0) / calibration.length;
  const bins = BINS.slice(0, -1).map((lo, i) => {
    const b = calibration.filter((r) => r[key] >= lo && r[key] < BINS[i + 1]);
    return { lo, hi: BINS[i + 1], n: b.length, predicted: b.length ? b.reduce((s, r) => s + r[key], 0) / b.length : null, observed: b.length ? b.filter((r) => r.stale).length / b.length : null };
  }).filter((b) => b.n > 0);
  return { model: name, key, brier, skill: 1 - brier / (base * (1 - base)), bins };
});
const byAge = [[0, 30], [30, 90], [90, 180], [180, 365], [365, 9999]].map(([lo, hi]) => {
  const b = calibration.filter((r) => r.age >= lo && r.age < hi);
  return { lo, hi, n: b.length, stale: b.filter((r) => r.stale).length / Math.max(1, b.length) };
});
const byUse = [true, false].map((first) => { const b = calibration.filter((r) => r.first === first); return { first, n: b.length, stale: b.filter((r) => r.stale).length / b.length }; });
log(`calibration: base rate ${(base * 100).toFixed(2)}% · ${calib.map((c) => `${c.model} Brier ${c.brier.toFixed(4)} (skill ${c.skill.toFixed(2)})`).join(" · ")}`);

// 3 · Trade-off curves (first seed)
const SWEEP: Array<{ family: string; policies: Policy[] }> = quick ? [] : [
  { family: "check if older than N days", policies: [7, 30, 90, 180, 365].map(olderThan) },
  { family: "shipped trust below x", policies: [0.6, 0.7, 0.8, 0.9].map((x) => shippedTrust(x)) },
  { family: "survival, risk ≥ x", policies: [0.05, 0.1, 0.2, 0.3, 0.5].map((x) => survivalRisk(x)) },
  { family: "record of use, risk ≥ x", policies: [0.02, 0.05, 0.1, 0.2, 0.4].map((x) => useRisk(x)) },
];
const sweep: Array<{ family: string; policy: string; checks: number; wrong: number }> = [];
const w1 = makeWorld(SEEDS[0], DEFAULTS);
for (const f of SWEEP) for (const pol of f.policies) {
  const o = await replay(w1, DEFAULTS, pol, { evalFrom: EVAL_FROM });
  sweep.push({ family: f.family, policy: pol.name, checks: o.checks / o.actions * 100, wrong: o.wrongSends / o.actions * 100 });
  log(`sweep · ${pol.name}: ${(o.checks / o.actions * 100).toFixed(1)} checks, ${(o.wrongSends / o.actions * 100).toFixed(2)} wrong per 100`);
}

// 4 · Sensitivity: one assumption at a time
const SCENARIOS: Array<{ name: string; p: Params; ratio: number }> = quick ? [] : [
  { name: "people change jobs faster (median 2 years)", p: { ...DEFAULTS, tenureMedianDays: 730 }, ratio: COST_RATIO },
  { name: "people change jobs slower (median 6 years)", p: { ...DEFAULTS, tenureMedianDays: 2190 }, ratio: COST_RATIO },
  { name: "the office hears fast (news in 30 days)", p: { ...DEFAULTS, organicLagDays: 30 }, ratio: COST_RATIO },
  { name: "the office hears slowly (news in a year)", p: { ...DEFAULTS, organicLagDays: 365 }, ratio: COST_RATIO },
  { name: "sources all as good as signatures", p: { ...DEFAULTS, sources: DEFAULTS.sources.map((s) => ({ ...s, wrong: 0.01, stale: 0.03 })) }, ratio: COST_RATIO },
  { name: "a wrong send costs 3 checks", p: DEFAULTS, ratio: 3 },
  { name: "a wrong send costs 50 checks", p: DEFAULTS, ratio: 50 },
];
const sensitivity: Array<{ scenario: string; policy: string; cost: number; checks: number; wrong: number }> = [];
for (const sc of SCENARIOS) {
  const world = makeWorld(SEEDS[0], sc.p);
  const th = threshold(sc.ratio);
  for (const pol of [never, olderThan(30), shippedTrust(), survivalRisk(th), useRisk(th), useRisk(th, true)]) {
    const o = await replay(world, sc.p, pol, { evalFrom: EVAL_FROM });
    sensitivity.push({ scenario: sc.name, policy: pol.name.replace(/ ≥ [\d.]+/, ""), cost: cost(o, sc.ratio), checks: o.checks / o.actions * 100, wrong: o.wrongSends / o.actions * 100 });
  }
  log(`sensitivity · ${sc.name}: ${sensitivity.filter((x) => x.scenario === sc.name).map((x) => `${x.policy} ${x.cost.toFixed(1)}`).join(" · ")}`);
}

// Kaplan–Meier as the memory had it at the end, against the truth the world was drawn from.
const survival = (km ?? []).filter((s) => DEFAULTS.sources.some((x) => x.name === s.source)).map((s) => ({
  source: s.source, n: s.n, events: s.events,
  estimate: s.curve.map((x) => ({ t: x.t, s: x.s })),
  truth: [0, 30, 60, 90, 120, 180, 240, 300, 360, 420, 480].map((t) => ({ t, s: trueSurvival(DEFAULTS, s.source, t) })),
}));

// Summary per policy over seeds.
const summary = MAIN.map((p) => {
  const rs = main.filter((r) => r.policy === p.name);
  const mean = (k: "cost" | "checks" | "wrong" | "actions") => rs.reduce((s, r) => s + r[k], 0) / rs.length;
  const lags = rs.map((r) => r.lag).filter((x): x is number => x !== null);
  return { policy: p.name, cost: mean("cost"), costMin: Math.min(...rs.map((r) => r.cost)), costMax: Math.max(...rs.map((r) => r.cost)),
    checksPer100: mean("checks") / mean("actions") * 100, wrongPer100: mean("wrong") / mean("actions") * 100,
    lagDays: lags.length ? lags.reduce((a, b) => a + b, 0) / lags.length : null };
});
console.log("\npolicy                                         cost/100 actions   checks/100   wrong sends/100   days to learn a change");
for (const s of summary) console.log(`${s.policy.padEnd(46)} ${s.cost.toFixed(1).padStart(7)} (${s.costMin.toFixed(1)}–${s.costMax.toFixed(1)})  ${s.checksPer100.toFixed(1).padStart(8)}  ${s.wrongPer100.toFixed(2).padStart(12)}  ${s.lagDays?.toFixed(0).padStart(14)}`);

writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify({
  generated: new Date().toISOString(), quick, seeds: SEEDS, evalFromDay: EVAL_FROM, costRatio: COST_RATIO, params: DEFAULTS,
  summary, main, calibration: { baseRate: base, n: calibration.length, models: calib, byAge, byUse }, sweep, sensitivity, survival,
}, null, 1));
log("wrote experiment/results.json");
