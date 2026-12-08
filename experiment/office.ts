/**
 * Replay one simulated world through the memory (Relate), day by day, under one
 * policy for "check before sending". The memory only learns what the office
 * would: a bounce, a confirmation, a linked mail, news. Its models — the
 * shipped `trust` rule and the Kaplan–Meier `survival` — are recomputed from
 * the graph every week, as known that day, and the policy decides with them.
 */
import { Memory, riskAt, riskOfUse, type Survival, type TrackRecord, type UseRecord } from "../src/memory.ts";

/**
 * The rule memory.ts shipped before this experiment, frozen here as the
 * baseline: flag a belief when its source's share of facts that held up is
 * under 0.7 (with at least 3 facts), or when it is older than the age at which
 * that source's facts usually changed. Both numbers were made up.
 */
function shippedCheck(age: number, r: TrackRecord): boolean {
  if (r.n < 3) return false;
  return r.trust < 0.7 || (r.stale_after_days != null && r.changed > 0 && age >= r.stale_after_days);
}
import type { Contact, Params } from "./world.ts";

const BASE = Date.UTC(2025, 0, 1);
export const dayIso = (d: number) => new Date(BASE + d * 864e5).toISOString();

export interface Situation {
  /** Days since the address the memory holds was filed. */
  age: number;
  source: string;
  /** Truth, for the oracle only. */
  stale: boolean;
  /** No agent has relied on or checked this fact yet. */
  first: boolean;
  /** Days since the fact was last proven: filed, used without bouncing, or checked. */
  sinceProof: number;
  survival: Map<string, Survival>;
  trust: Map<string, TrackRecord>;
  uses: UseRecord[];
}
export interface Policy { name: string; link?: boolean; check(s: Situation): boolean }

export interface Outcome {
  policy: string; actions: number; checks: number; wrongSends: number; checksThatFound: number;
  /** Days from a change to the memory knowing it, for changes learned in the window. */
  meanLagDays: number | null;
  calibration?: Array<{ risk_survival: number; risk_trust: number; risk_use: number; age: number; first: boolean; stale: boolean; source: string }>;
  survival?: Survival[];
  relateMs: number;
}

export async function replay(world: Contact[], p: Params, policy: Policy, opts: { evalFrom: number; calibrate?: boolean }): Promise<Outcome> {
  const m = await Memory.open(":memory:");
  await m.agent("crm", "Agent CRM");
  const byDay = new Map<number, Array<{ kind: "file" | "signal" | "organic" | "bounce" | "act"; c: Contact }>>();
  const at = (d: number, e: { kind: "file" | "signal" | "organic" | "bounce" | "act"; c: Contact }) => { if (d < p.days) byDay.set(d, [...(byDay.get(d) ?? []), e]); };
  for (const c of world) {
    at(c.filed, { kind: "file", c });
    for (const d of c.signals) at(d, { kind: "signal", c });
    if (c.organic < p.days) at(c.organic, { kind: "organic", c });
    for (const d of c.actions) at(d, { kind: "act", c });
  }
  const state = new Map<string, { fact: string; learned: number | null; proof: number; used: boolean }>();
  let run = "", runDay = -1;
  const dayRun = async (d: number) => { if (runDay !== d) { run = await m.run("crm", dayIso(d), "keep the contacts", `run-${d}`); runDay = d; } return run; };
  let survival = new Map<string, Survival>(), trust = new Map<string, TrackRecord>(), uses: UseRecord[] = [];
  let relateMs = 0;
  const out: Outcome = { policy: policy.name, actions: 0, checks: 0, wrongSends: 0, checksThatFound: 0, meanLagDays: null, relateMs: 0 };
  const lags: number[] = [];
  if (opts.calibrate) out.calibration = [];

  const learn = async (c: Contact, d: number, how: string) => {
    const st = state.get(c.id)!;
    if (st.learned !== null) return;
    const r = await dayRun(d);
    const next = { run: r, fact: st.fact, object: `${c.id}@new.example`, source: how, recordedAt: dayIso(d) };
    st.fact = c.wrong ? await m.correct(next) : await m.change({ ...next, validFrom: dayIso(c.changed) });
    st.learned = d; st.proof = d; st.used = false;
    if (d >= opts.evalFrom) lags.push(d - Math.max(c.changed, c.filed));
  };

  for (let d = 0; d < p.days; d++) {
    if (d % 7 === 0) {
      const [sv, tr, us] = await Promise.all([m.survival({ at: dayIso(d) }), m.trust({ at: dayIso(d) }), m.useRecord({ at: dayIso(d) })]);
      relateMs += sv.ms + tr.ms + us.ms;
      uses = us.rows;
      survival = new Map(sv.rows.map((x) => [x.source, x]));
      trust = new Map(tr.rows.map((x) => [x.source, x]));
    }
    for (const e of byDay.get(d) ?? []) {
      const c = e.c;
      if (e.kind === "file") {
        await m.person(c.id, c.id);
        const fact = await m.assert({ run: await dayRun(d), person: c.id, predicate: "email", object: `${c.id}@old.example`, source: c.source, validFrom: dayIso(c.filed - 1000), recordedAt: dayIso(d) });
        state.set(c.id, { fact, learned: null, proof: d, used: false });
        continue;
      }
      const st = state.get(c.id);
      if (!st) continue;
      const differs = c.changed !== Infinity && d >= Math.max(c.changed, c.filed);
      if (e.kind === "organic") await learn(c, d, "news");
      else if (e.kind === "bounce") await learn(c, d, "after a bounce");
      else if (e.kind === "signal" && policy.link && differs) await learn(c, d, "a linked mail");
      else if (e.kind === "act") {
        const stale = st.learned === null && differs;
        const source = st.learned === null ? c.source : "after a check";
        const age = d - (st.learned ?? c.filed);
        const sit: Situation = { age, source, stale, first: !st.used, sinceProof: d - st.proof, survival, trust, uses };
        const check = policy.check(sit);
        const scored = d >= opts.evalFrom;
        if (scored) { out.actions++; if (check) out.checks++; }
        if (opts.calibrate && scored && st.learned === null) {
          const rec = trust.get(source);
          out.calibration!.push({ risk_survival: riskAt(survival.get(source)?.curve, age), risk_trust: rec ? 1 - rec.trust : 0,
            risk_use: riskOfUse(uses, { source, predicate: "email", first: !st.used, days: d - st.proof }), age, first: !st.used, stale, source });
        }
        // Both go into the graph: the record of use is what the use-based model learns from.
        const r = await dayRun(d);
        if (check) {
          await m.verify({ run: r, fact: st.fact, at: dayIso(d) });
          if (stale) { if (scored) out.checksThatFound++; await learn(c, d, "after a check"); }
          else { st.used = true; st.proof = d; }
        }
        if (!check || !stale) {
          await m.act({ run: r, person: c.id, tool: "email_send", summary: "send", at: dayIso(d), reliedOn: [st.fact] });
          if (stale) { if (scored) out.wrongSends++; at(d + p.bounceLagDays, { kind: "bounce", c }); }
          else { st.used = true; st.proof = d; }
        }
      }
    }
  }
  out.meanLagDays = lags.length ? lags.reduce((a, b) => a + b, 0) / lags.length : null;
  if (opts.calibrate) out.survival = (await m.survival({ at: dayIso(p.days) })).rows;
  out.relateMs = relateMs;
  return out;
}

// ── The policies ─────────────────────────────────────────────────────

export const never: Policy = { name: "never check", check: () => false };
export const always: Policy = { name: "always check", check: () => true };
export const oracle: Policy = { name: "oracle (knows the truth)", check: (s) => s.stale };
export const olderThan = (days: number): Policy => ({ name: `check if older than ${days} days`, check: (s) => s.age > days });
/** What memory.ts shipped before this experiment: the share that held up, with made-up thresholds. */
export const shippedTrust = (below?: number): Policy => ({
  name: below === undefined ? "shipped trust rule" : `trust below ${below}`,
  check: (s) => {
    const record = s.trust.get(s.source);
    if (!record) return false;
    if (below === undefined) return shippedCheck(s.age, record);
    return record.n >= 3 && record.trust < below;
  },
});
/** The record of use: check when the chance this use finds the fact already untrue is worth a check. */
export const useRisk = (threshold: number, link = false): Policy => ({
  name: `record of use, risk ≥ ${threshold}${link ? " + linked mail" : ""}`, link,
  check: (s) => riskOfUse(s.uses, { source: s.source, predicate: "email", first: s.first, days: s.sinceProof }) >= threshold,
});
/** Kaplan–Meier: check when the chance the address already changed is worth a check. */
export const survivalRisk = (threshold: number, link = false): Policy => ({
  name: `survival, risk ≥ ${threshold}${link ? " + linked mail" : ""}`, link,
  check: (s) => riskAt(s.survival.get(s.source)?.curve, s.age) >= threshold,
});
