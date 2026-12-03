# token-radar-01 — Launch Radar v5

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/luciferyasin/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/luciferyasin/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar that ranks pre-token protocols by implied value — rebuilt after a
fitting deepdive in which every value term, the calibration scope and the odds model had
to earn their place on blind tests. **213 ranked rows** (the snapshot's full 40-protocol
watchlist plus all 173 eligible below-floor protocols), a **758-protocol ledger** in
which every protocol sits in exactly one named lane, a cross-conformal value range, and
dated, costed farm plans ending in net dollars per hour.

## What the deepdive changed, and the blind evidence

The previous version (v4) fitted log value on log TVL + 7-day growth + log tokenless age
over all 128 priced peers: blind median error 92.2% / 88.8%, within-2x 24.5% / 29.3%.
Candidates were tested on four blind protocols — v4's two holdout rounds, a temporal
walk-forward (older listings train, newer test), leave-one-out, and twenty seeded
within-category half splits — with a placebo noise term as control:

1. **Terms kept on blind tests.** 7-day growth hurt out of sample and tokenless age
   helped odds, not value; both left the value model (age lives in the odds model).
   log(1 + chain count) earned its place. Exchange (CEX) priced peers left the
   calibration fit (119 of 128 peers fit; exchange peers stay in blind test sets).
   A median-shift of the intercept lifted the within-2x share. Shipped fit on this
   snapshot: `log value = 7.8627 + 0.0739 + 0.4716·log TVL − 0.0488·log(1+chains) + offset`.
   Blind rounds now read: median error **88.65% / 85.59%**, within-2x **37.7% / 31.7%**,
   temporal **81.63%**, leave-one-out **84.93%** (blind miss x3.6 against a flat
   multiple's x5.1). The placebo term won single splits and lost leave-one-out — the
   reason no term here is kept on one split. The full ablation table recomputes at
   run time and ships in `validation.json`.
2. **A 758-protocol ledger.** v4 ranked 200 rows (watchlist + the 160 largest
   below-floor rows). v5 ranks all 213 eligible pre-token protocols and accounts for
   the rest in named lanes: 128 live priced, 288 live unpriced, 92 above the $50M
   floor but left out by the house watchlist rule (wrapped/staked forms of traded
   tokens, exchange and parent-linked products), 37 below-floor set-asides by stated
   reason. The lanes sum to 758 on the cover; the Ledger view lists every set-aside
   protocol by name.
3. **Brier-tested odds.** Launch propensity now comes from a ridge-penalised logistic
   model (log TVL, growth, log age, chain count, category), kept because it beats the
   peer-share reading blind: Brier **0.2052 vs 0.2452** (base rate 0.2471) on a
   slug-hash half, and on temporal and repeated splits too. Odds weight farm expected
   value only — an odds-weighted ranking scored worse blind, so rank stays by value.
4. **An honest range.** The stated 80% value range is cross-conformal (pooled
   out-of-fold residuals, temporal fold included): measured coverage **81.1% / 92.7%**
   on rounds 1-2 and **68.8%** on the temporal round, where drift runs coverage below
   nominal — reported, not hidden. Each row also carries its rank range across the
   stated value range.
5. **Dated, costed farm plans.** Nine dated steps per protocol (day, cost, time,
   transaction count) ending in a verdict with net dollars per hands-on hour and the
   break-even launch share. The 213 verdicts discriminate: 128 farm, 41 farm small,
   27 marginal, 17 skip on economics.

The dashboard cover carries nine self-checks that recompute from the run's own records
(ledger sum, watchlist coverage, board recomputation from shipped coefficients, range
coverage, odds Brier against base rate) and show PASS/FAIL live; the page re-derives
every row's implied value from the shipped fit and compares it to the board.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

Outputs: `board.json` (the ranked board), `validation.json` (the fit, blind rounds,
ablations, odds tests), `integrity.json` (ledger lanes, counts, self-checks),
`data.js` + `dashboard/` (the page), `screenshots/`, `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=21g0x4j8&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
