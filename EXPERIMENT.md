# Check before sending? — the experiment

An agent is about to send something to an address its memory holds. Checking
first costs a little (a question, a lookup); sending to a dead address costs a
lot (a proposal lost, a customer annoyed). Which beliefs are worth a check?

We first shipped a rule that sounded right: check when the source's share of
facts that held up is low, or when the fact is older than its source's facts
usually last. Then we tested it, and it lost to doing nothing. This page is how
we found out, and where the rule the memory uses now came from.

Charts: [`docs/experiment.html`](https://fastslack.github.io/why-did-you-do-that/experiment.html)
· code: [`experiment/`](experiment) · reproduce: `npm run experiment` (about
ten minutes on a laptop; `-- --quick` runs one office and skips the sweeps).

## The set-up

**A world with known truth** ([`experiment/world.ts`](experiment/world.ts)).
800 contacts filed over 15 months from four sources, followed for 18 months.

| Source | Share | Never right (typo, OCR) | Already outdated when filed |
|---|---|---|---|
| email signature | 45% | 1% | 3% |
| web form | 25% | 4% | 0% |
| imported list | 20% | 5% | 30% |
| business card scan | 10% | 10% | 5% |

People change jobs at random with a **median of 3.5 years** — the median tenure
with the current employer of private-sector wage and salary workers in the US,
January 2024 (BLS, *Employee Tenure in 2024*; 3.9 years for all workers). The
draw is exponential, which is an assumption: real hazard falls with tenure.
An agent sends to each contact about every 40 days; people write in from their
current address about every 75 days; the office hears of a change by other
means after about 120 days; a bounce brings the new address in 5 days. All of
these are assumptions, and section *Sensitivity* moves them.

**The memory is the real one** ([`experiment/office.ts`](experiment/office.ts)).
Every filing, send, check, bounce and change goes into the same `Memory` on
Relate that the demo uses (`assert`, `act` with `relied_on`, `verify`,
`change`, `correct`). Each model is recomputed from the graph every simulated
week, *as known that day*, so no model can see the future. A policy decides,
for each action, whether to check first. A check reveals the truth; a send to
a dead address is a wrong send and bounces.

**Scoring.** Cost = checks + 10 × wrong sends, per 100 actions (a wrong send
costs as much as ten checks: an assumption, moved to 3 and 50 below). Actions in
the first nine months only teach the memory; from day 270 on they are scored.
Three offices (seeds 1–3), every policy on exactly the same people.

## The models

- **Age**: check if the fact is older than N days.
- **Shipped trust**: the rule this repository first shipped, frozen in
  `office.ts`: check if the source kept under 70% of its facts (with at least
  3), or if the fact is older than the median age at which that source's facts
  changed.
- **Survival**: a Kaplan–Meier curve per source, computed by Relate in one
  Cypher statement (`Memory.survival`): the chance a fact from that source has
  changed by its age. Check if that chance ≥ 1/10.
- **Record of use**: what the memory now ships (`Memory.useRecord`,
  `assessUse`). Every send that goes through proves the address that day.
  So: on a fact's **first use**, the risk is the share of that source's first
  uses that found the fact already dead (shrunk toward the pooled rate); on a
  **later use**, it is the chance of going stale in the days since the last
  proof, at a rate per day learned from all later uses. Check if ≥ 1/10.
- **Linked mail**: no check at all, but a mail that arrives from a person's new
  address is linked to them (the missed signal of the story). Combined with the
  record of use in one policy.
- **Oracle**: knows the truth, checks exactly the stale ones. The floor.

## Results

Cost per 100 actions, mean of three offices (range in brackets):

| Policy | Cost | Checks / 100 | Wrong sends / 100 | Days to learn a change |
|---|---|---|---|---|
| always check | 100.0 | 100.0 | 0.00 | 29 |
| check if older than 30 days | 96.6 (95.9–97.0) | 92.6 | 0.40 | 30 |
| the shipped trust rule | 76.5 (76.1–77.2) | 73.6 | 0.30 | 30 |
| survival, risk ≥ 0.1 | 61.7 (55.3–65.8) | 54.5 | 0.71 | 30 |
| never check | 19.8 (18.6–20.9) | 0 | 1.98 | 32 |
| **record of use, risk ≥ 0.1** | **17.6 (17.3–17.8)** | 1.8 | 1.58 | 32 |
| never check + linked mail | 13.8 (11.6–15.7) | 0 | 1.39 | 23 |
| **record of use + linked mail** | **12.7 (10.9–14.1)** | 1.4 | 1.13 | 23 |
| oracle | 1.7 (1.6–1.9) | 1.7 | 0.00 | 29 |

Three of the four models of risk cost **three to five times more than never
checking**. The record of use is the only one cheaper than doing nothing, in
every office (−11%). Linking mail is worth more (−30%), and both together −36%.

**Calibration** (11,788 sends in the no-check runs, 2.4% to a dead address).
Brier score, and skill against predicting 2.4% for everything:

| Model | Brier | Skill |
|---|---|---|
| record of use | 0.0223 | +0.04 |
| shipped trust (1 − share kept) | 0.0468 | −1.01 |
| survival (Kaplan–Meier) | 0.0475 | −1.04 |

The two descriptive models are worse than a constant: they put 20–40% on
sends that are almost all fine. The record of use, binned: said 0.4% → 0.7%
really dead; 1.4% → 2.7%; 3.1% → 3.9%; 6.9% → 7.7%; 12% → 18%; 27% → 23%.

**Where the dead addresses are.** Share of sends that went to a dead address:

| Age of the fact | Sends | Dead |
|---|---|---|
| 0–30 days | 711 | 7.9% |
| 30–90 days | 1,711 | 3.6% |
| 90–180 days | 2,851 | 1.6% |
| 180–365 days | 5,052 | 1.6% |
| over a year | 1,463 | 2.4% |
| **first use of the fact** | 1,130 | **9.5%** |
| used before | 10,658 | 1.6% |

The risk is highest when the fact is *young* and on its *first* use — the
opposite of what an age rule assumes.

**The trade-off** (office 1, thresholds swept; checks / wrong sends per 100):
age 7 → 365 days runs from 98.2 / 0.10 to 12.4 / 1.80; trust below 0.6 → 0.9
from 0 / 2.09 through 14.1 / 1.61 to 61.3 / 0.38; survival 0.05 → 0.5 from
77.0 / 0.19 through 23.1 / 1.44 to 0 / 2.09; the record of use from 22.3 / 0.77 (at 2%) through 5.1 / 1.38 (5%)
and 2.3 / 1.55 (10%). At any number of checks, the record of use avoids the
most wrong sends.

## Why the reasonable rules lose

Old facts are mostly **safe**. A fact that has been sent to every month for a
year has been proven twelve times; a stale address is found by the first send
after it goes stale, and the bounce corrects the memory. So the share of sends
that go to a dead address *falls* with the fact's age, and age-based rules
check exactly the wrong ones.

The survival curve makes the same mistake more elegantly. It recovers the true
curves well (section 6 of the charts), but it answers *has this address changed
since it was filed?* The decision needs *has it changed **and nobody noticed
yet**?* — and every send that went through since says no. The record of use
asks that question directly: risk from the time since the last proof, and the
first use treated as what it is, the moment a source's errors surface.

The largest single gain is not a model of risk at all. Linking mail from a new
address catches changes before anyone sends, which no amount of checking can
do cheaply. That is why, in the story, the lesson goes to the inbox agent, and
why `before_act` hands Agent Renewals lessons about listening rather than a *check*.

## Sensitivity

One assumption moved at a time, office 1; cost per 100 actions, with the
threshold at 1 / cost ratio:

| Scenario | Never | Age > 30 d | Shipped trust | Survival | Record of use | + linked mail |
|---|---|---|---|---|---|---|
| jobs change faster (median 2 y) | 31.0 | 96.1 | 66.1 | 67.9 | 29.1 | **20.5** |
| jobs change slower (median 6 y) | 16.1 | 98.0 | 82.4 | 55.4 | 13.2 | **10.4** |
| the office hears fast (30 d) | 10.7 | 96.0 | 73.7 | 68.2 | 10.6 | **8.5** |
| the office hears slowly (a year) | 26.3 | 98.1 | 78.0 | 66.5 | 22.1 | **17.0** |
| all sources as good as signatures | 17.2 | 94.5 | 78.2 | 50.4 | 17.2 | **12.4** |
| a wrong send costs 3 checks | 6.3 | 94.3 | 72.7 | 8.8 | 6.3 | **4.7** |
| a wrong send costs 50 checks | 104.5 | 112.9 | 95.3 | 81.5 | 60.9 | **51.2** |

The record of use never costs more than never checking; where there is little
to learn (good sources, a cheap mistake, fast news) it ties, because it rarely
asks. Its edge grows with the cost of a mistake: at 50 checks per wrong send it
saves 42%. The ordering of the rest does not move, and linking mail is the best
policy in every row.

## What this does not show

- **The world is simulated.** The anchors are public (BLS tenure), the rest are
  assumptions. The claim is about the method — learn the risk of a use from the
  memory's own record of use, check when risk × cost of a mistake beats the cost
  of a check — not about these exact numbers.
- **Every wrong send bounces here.** Real mail sometimes reaches a forwarding
  or catch-all box and nothing comes back; then a send that went through proves
  less, and the record of use is optimistic. Modelling that is the next step.
- **Informative censoring.** Contacts the office stops writing to drop out of
  the record of use, which can bias it in ways this simulation does not have.
- One fact per contact (the address), at most one change in the horizon, and a
  check that always tells the truth.
- The gain of the record of use over never checking is real but modest (about
  a tenth of the cost); its calibration is what earns it the place in
  `before_act`: when it says 5%, about 5% are dead.
