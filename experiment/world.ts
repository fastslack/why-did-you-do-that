/**
 * A simulated office with known ground truth: contacts filed from sources of
 * different quality, whose email addresses change when they change jobs,
 * people who write in from their new address, and agents who send to them.
 *
 * Everything here is the *world*; the memory never sees it directly. It only
 * learns what an office would: a reply, a bounce, a confirmation, news.
 * One seed, one world: every policy is tested on exactly the same people.
 */

/** What is anchored in public data, and what is an assumption (varied in the sensitivity runs). */
export interface Params {
  days: number;
  contacts: number;
  /**
   * Median time a person stays at an employer. Anchor: BLS, *Employee Tenure in
   * 2024* — median tenure with the current employer 3.5 years for private-sector
   * wage and salary workers (3.9 for all). Modelled as exponential (memoryless):
   * an assumption, since real hazard falls with tenure.
   */
  tenureMedianDays: number;
  /** Mean days between outbound actions on one contact. Assumption. */
  actionGapDays: number;
  /** Mean days between mails a person sends the office from their current address. Assumption. */
  signalGapDays: number;
  /** Mean days until the office hears of a change some other way (news, a colleague). Assumption. */
  organicLagDays: number;
  /** Days from a bounce to the new address being known. Assumption. */
  bounceLagDays: number;
  /** Sources: share of contacts, chance the address never was right, chance it was already outdated when filed. Assumptions. */
  sources: Array<{ name: string; share: number; wrong: number; stale: number }>;
}

export const DEFAULTS: Params = {
  days: 540,
  contacts: 800,
  tenureMedianDays: Math.round(3.5 * 365),
  actionGapDays: 40,
  signalGapDays: 75,
  organicLagDays: 120,
  bounceLagDays: 5,
  sources: [
    { name: "email signature", share: 0.45, wrong: 0.01, stale: 0.03 },
    { name: "web form", share: 0.25, wrong: 0.04, stale: 0.0 },
    { name: "imported list", share: 0.2, wrong: 0.05, stale: 0.3 },
    { name: "business card scan", share: 0.1, wrong: 0.1, stale: 0.05 },
  ],
};

export interface Contact {
  id: string;
  source: string;
  filed: number;
  /** The filed address never was right (a typo, an OCR error). */
  wrong: boolean;
  /** Day the filed address stopped being right (may be before `filed`, or never: Infinity). */
  changed: number;
  /** Days the person writes in from their real address (only those after it differs from the filed one matter). */
  signals: number[];
  /** Day the office would hear of it with no help (Infinity if never within the horizon). */
  organic: number;
  /** Days an agent wants to send this person something. */
  actions: number[];
}

/** mulberry32: small, fast, seeded. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { next, exp: (mean: number) => -Math.log(1 - next()) * mean };
}

/** Arrivals of a Poisson process with this mean gap, from `from` to `to` (exclusive). */
function arrivals(r: ReturnType<typeof rng>, from: number, to: number, gap: number) {
  const out: number[] = [];
  for (let t = from + r.exp(gap); t < to; t += r.exp(gap)) out.push(Math.floor(t));
  return out;
}

export function makeWorld(seed: number, p: Params = DEFAULTS): Contact[] {
  const r = rng(seed);
  const tenureMean = p.tenureMedianDays / Math.LN2;
  const contacts: Contact[] = [];
  for (let i = 0; i < p.contacts; i++) {
    // Filed over the first 15 months, so the memory keeps growing and young facts are always censored.
    const filed = Math.floor(r.next() * p.days * 0.83);
    let u = r.next(), src = p.sources[p.sources.length - 1];
    for (const s of p.sources) { if (u < s.share) { src = s; break; } u -= s.share; }
    const wrong = r.next() < src.wrong;
    const staleAtFiling = !wrong && r.next() < src.stale;
    const changed = wrong ? filed
      : staleAtFiling ? filed - Math.floor(r.next() * 365)
      : filed + Math.floor(r.exp(tenureMean));
    const differs = Math.max(changed, filed);
    contacts.push({
      id: `c${i}`, source: src.name, filed, wrong, changed: changed < p.days ? changed : Infinity,
      signals: changed < p.days ? arrivals(r, differs, p.days, p.signalGapDays) : [],
      organic: changed < p.days ? differs + Math.floor(r.exp(p.organicLagDays)) : Infinity,
      actions: arrivals(r, filed, p.days, p.actionGapDays),
    });
  }
  return contacts;
}

/** Truth, for the plots: the share of a source's filed addresses still right `age` days after filing. */
export function trueSurvival(p: Params, source: string, age: number) {
  const s = p.sources.find((x) => x.name === source)!;
  return (1 - s.wrong) * (1 - s.stale) * Math.exp(-age * Math.LN2 / p.tenureMedianDays);
}
