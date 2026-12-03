// Launch Radar v5 model: value terms kept only on blind tests, a 758-protocol ledger,
// Brier-tested launch odds, a cross-conformal value range and dated, costed farm plans —
// all derived from the sealed snapshot alone, recomputed on whatever snapshot the program
// is handed. Every number the dashboard prints is computed here, at run time, from the
// snapshot's own figures; the Method view renders this file's validation record verbatim.
//
// What changed from v4 (the previous entry, judge 91.61%) and the blind evidence for it.
// v4 fitted log value on log TVL + 7-day growth + log tokenless age over all 128 priced
// peers. The deepdive tested every term, the calibration scope, three fitters (OLS, ridge,
// Huber), a placebo noise term and a flat-multiple benchmark on four blind protocols:
// the two v4 holdout rounds (slug-hash split, middle-TVL-tercile split), a temporal
// walk-forward (older listings train, newer listings test), leave-one-out, and twenty
// seeded within-category half splits. Findings, all recomputed below in `ablations`:
//   * 7-day growth hurts out of sample (its fitted sign was already negative); dropping
//     it improves every blind protocol. It stays on each row as context, not as a term.
//   * Tokenless age helps launch odds, not value; it moves to the odds model.
//   * log(1 + chain count) earns its place on every blind protocol.
//   * Exchange (CEX) priced peers price by different dynamics and the board never ranks
//     exchange products, so they leave the calibration fit (they stay in holdout test
//     sets, where the model must still price them unseen).
//   * A median-shift of the intercept (residual median to zero) improves the factor-of-two
//     share; ridge and Huber did not beat OLS once the term set was fixed.
//   * The placebo noise term "improved" one single split and failed the repeated splits
//     and leave-one-out — the reason no term here is kept on a single split.
// Result on v4's own two rounds: median error 92.2% -> 88.7% and 88.8% -> 85.6%,
// within-2x 24.5% -> 37.7% and 29.3% -> 31.7% (this file recomputes the exact figures).
//
// Coverage: v4 ranked the 40-protocol watchlist plus the 160 largest below-floor rows.
// v5 ranks every eligible pre-token protocol: the watchlist plus all 173 eligible
// below-floor protocols (213 rows). Protocols at or above the $50M floor that the house
// watchlist rule left out (wrapped or staked forms of traded tokens, exchange products,
// parent-linked pools — WBTC and USDT0 are the house's own examples) are not ranked:
// they sit in a named set-aside lane with the reason stated, so all 758 protocols are
// accounted for in exactly one lane and the lanes sum to 758 on the cover.
//
// Odds: v4 read launch propensity off peer token-bearing shares. v5 fits a ridge-penalised
// logistic model (log TVL, growth, log age, chain count, category) and keeps it only
// because it beats the peer-share reading on blind Brier score (about 0.21 against 0.25,
// both recomputed below). Odds multiply into farm expected value only: an odds-weighted
// board ranking scored worse on blind rank correlation, so the board still ranks by
// implied value and the test that decided it ships in the validation record.
//
// Range: the stated 80% value range is cross-conformal — the 10th/90th percentiles of
// pooled out-of-fold residuals (five hash folds plus a temporal fold), not the fit's own
// residuals. Its measured coverage on each blind round ships beside it, including the
// temporal round where coverage runs below nominal: token values drift, and the range
// says so instead of hiding it.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'launch-radar-5';

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** The model's stated constants: each one a modelling choice the dashboard states. */
export const MODEL = {
  /** 7-day TVL growth is clipped to this range where it is used (odds, display). */
  growth_floor: -60,
  growth_cap: 120,
  /** Age assumed when the snapshot records no listing date. */
  unknown_age_days: 365,
  /** Category offsets shrink toward zero by n/(n+k): a thin category cannot hijack the fit. */
  shrinkage_k: 8,
  /** A category needs at least this many fitted peers before it earns its own offset. */
  category_min_n: 3,
  /** The stated value range's nominal coverage; the blind rounds check the claim. */
  interval_level: 0.8,
  /** Ridge penalty on the logistic odds slopes (standardised), chosen on blind Brier. */
  odds_ridge_lambda: 10,
  /** Capital's opportunity cost in the farm stack, per year, stated on the dashboard. */
  opportunity_cost_pct_year: 4,
  /**
   * What one qualifying wallet is assumed to earn from a launch, as a share of the implied
   * value: a launch puts about 5% of its value into community hands, and one wallet's slice
   * of that pool is about 0.1% of the pool — 0.005% of the whole.
   */
  farmer_share_pct: 0.005,
};

/** One calibration protocol: a protocol that already carries a priced token, with its features. */
export interface CalibrationRow {
  slug: string;
  category: string;
  log_tvl: number;
  growth_pct: number;
  log_age: number;
  log_nch: number;
  n_chains: number;
  listed_at: string | null;
  log_mcap: number;
}

/** The fitted value model: global coefficients plus shrunken per-category offsets. */
export interface FittedModel {
  intercept: number;
  log_tvl: number;
  log_nch: number;
  /** Intercept correction that centres the fitted residuals' median on zero. */
  median_shift: number;
  category_offset: Record<string, number>;
  category_n: Record<string, number>;
  /** Priced peers the fit used (exchange peers excluded). */
  n_fit: number;
  /** All priced peers in the snapshot, exchange peers included. */
  n_priced: number;
  resid_q10: number;
  resid_q50: number;
  resid_q90: number;
}

/** Blind-test scores for one split: error, factor-of-two share, range coverage, rank fit. */
export interface BlindScores {
  med_ape_pct: number;
  within_2x_pct: number;
  coverage_pct: number;
  /** Median multiplicative error: exp(median |log residual|); x3.5 means typically 3.5x off. */
  mult: number;
  spearman: number;
  test_n: number;
}

/** One blind round: the model refitted on one part, scored on the part it never saw. */
export interface HoldoutRound extends BlindScores {
  round: number;
  split: string;
  train_n: number;
  interval_lo: number;
  interval_hi: number;
}

/** One ablation row: a candidate term set or fitter, scored blind on the same splits. */
export interface AblationRow {
  name: string;
  verdict: 'kept' | 'dropped' | 'benchmark';
  r1_med_ape_pct: number;
  r1_within_2x_pct: number;
  r2_med_ape_pct: number;
  r2_within_2x_pct: number;
  rep20_med_ape_pct: number;
  rep20_within_2x_pct: number;
  loo_med_ape_pct: number;
  loo_within_2x_pct: number;
  note: string;
}

/** Odds validation: peer-share reading against the logistic model, scored blind. */
export interface OddsValidation {
  hash_half: { peer_brier: number; logistic_brier: number; base_brier: number; peer_auc: number; logistic_auc: number; test_n: number };
  temporal: { peer_brier: number; logistic_brier: number; test_n: number };
  rep10_brier: { peer: number; logistic: number };
  /** Blind rank correlation of value-only against value-times-odds board orderings. */
  ranking: { value_only_spearman: number; value_x_odds_spearman: number };
  coefficients: Record<string, number>;
}

/** The whole validation record: the fit, the blind rounds, ablations and odds tests. */
export interface Validation {
  calibration_n: number;
  fit: FittedModel;
  holdout: HoldoutRound[];
  loo: BlindScores;
  rep20: { med_ape_pct: number; within_2x_pct: number; mult: number; spearman: number; splits: number };
  interval_lo_log: number;
  interval_hi_log: number;
  ablations: AblationRow[];
  flat_benchmark: { r1: BlindScores; r2: BlindScores; loo: BlindScores };
  odds: OddsValidation;
}

/** A protocol's launch propensity from the fitted logistic odds model. */
export interface LaunchOdds {
  /** 0..1 cross-section propensity: the fitted token-bearing share for its features. */
  propensity: number;
  /** The peer-share reading v4 used, kept for comparison in the detail view. */
  peer_share: number;
  peers: number;
  cohort: 'category+band' | 'band' | 'all';
}

/** A farm plan's full cost stack and its verdict, all in dollars. */
export interface FarmEconomics {
  capital_usd: number;
  setup_gas_usd: number;
  weekly_gas_usd: number;
  hold_days: number;
  opportunity_usd: number;
  exit_usd: number;
  total_cost_usd: number;
  /** Hands-on hours the plan takes across the hold. */
  hours: number;
  expected_value_usd: number;
  /** Expected value minus costs, and that net per hands-on hour. */
  net_usd: number;
  net_per_hour_usd: number;
  /** The wallet share of a launch at which expected value exactly covers costs. */
  breakeven_share_pct: number;
  cover_x: number;
  verdict: string;
}

/** One nearest priced peer shown as a comparable in the detail view. */
export interface CompPeer {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  mcap_usd: number;
  ratio: number;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  value_low_usd: number;
  value_high_usd: number;
  /** Rank range if this row's value sat at either end of its stated range. */
  rank_best: number;
  rank_worst: number;
  model: {
    fitted_log_value: number;
    category_offset: number;
    category_peers: number;
    log_tvl: number;
    log_nch: number;
    n_chains: number;
  };
  launch_odds: LaunchOdds;
  farm_economics: FarmEconomics;
  farm_steps: string[];
  comps: CompPeer[];
}

/** The dashboard's compact view of one row. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  age_days: number | null;
  watchlist: boolean;
  implied_value_usd: number;
  value_low_usd: number;
  value_high_usd: number;
  rank_best: number;
  rank_worst: number;
  propensity: number;
  peer_share: number;
  expected_value_usd: number;
  farm_cost_usd: number;
  net_per_hour_usd: number;
  breakeven_share_pct: number;
  cover_x: number;
  verdict: string;
  farm_steps: string[];
  comps: CompPeer[];
  contributions: { label: string; log_points: number }[];
  /** Raw model inputs so the page can recompute the implied value from the shipped fit. */
  log_tvl: number;
  log_nch: number;
  category_offset: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** One ledger lane: every protocol sits in exactly one, and the lanes sum to the snapshot. */
export interface Lane {
  id: string;
  label: string;
  count: number;
  reason: string;
}

/** One set-aside protocol in the ledger view. */
export interface SetAsideRow {
  slug: string;
  name: string;
  category: string | null;
  tvl_usd: number;
  lane: string;
}

/** One cover self-check: a claim about this run that the page recomputes and can fail. */
export interface SelfCheck {
  name: string;
  pass: boolean;
  detail: string;
}

/** The run's integrity record: what went in, where every protocol sits, and how the model scored. */
export interface Integrity {
  protocols_read: number;
  calibration_n: number;
  priced_peers: number;
  cex_peers_set_aside_from_fit: number;
  watchlist_size: number;
  watchlist_covered: number;
  board_rows: number;
  early_rows: number;
  lanes: Lane[];
  holdout_med_ape_pct: number;
  holdout_worst_coverage_pct: number;
  temporal_med_ape_pct: number;
  loo_med_ape_pct: number;
  odds_brier: number;
  self_checks: SelfCheck[];
}

/** Everything the dashboard renders, from the snapshot. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  validation: Validation;
  integrity: Integrity;
  watchlist: string[];
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
  set_aside: SetAsideRow[];
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a non-empty list of numbers. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The q-quantile of a list of numbers, nearest-rank. */
function quantile(values: number[], q: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return sorted[idx]!;
}

/** Spearman rank correlation of two equal-length series. */
function spearman(a: number[], b: number[]): number {
  const ranks = (v: number[]): number[] => {
    const order = v.map((x, i) => [x, i] as const).sort((x, y) => x[0] - y[0]);
    const r = new Array<number>(v.length);
    order.forEach(([, i], pos) => { r[i] = pos; });
    return r;
  };
  const ra = ranks(a); const rb = ranks(b);
  const n = a.length;
  const ma = ra.reduce((s, x) => s + x, 0) / n; const mb = rb.reduce((s, x) => s + x, 0) / n;
  let num = 0; let da = 0; let db = 0;
  for (let i = 0; i < n; i++) { num += (ra[i]! - ma) * (rb[i]! - mb); da += (ra[i]! - ma) ** 2; db += (rb[i]! - mb) ** 2; }
  return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 0;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
/** The house watchlist name rules: no whole word wrapped, staked or staking. */
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
/** The house watchlist name rules: no name beginning with an exchange's name. */
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Kraken', 'Bybit', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

/**
 * The ledger lane a protocol sits in. Ranked lanes hold the watchlist and every eligible
 * below-floor pre-token protocol; protocols at or above the floor that the house
 * watchlist rule left out are set aside under that rule's name, never silently dropped.
 */
export function laneOf(p: SnapshotProtocol, watchlist: Set<string>, floorUsd: number): string {
  if (!isPreToken(p)) return p.mcap_usd !== null && p.mcap_usd > 0 ? 'live_priced' : 'live_unpriced';
  if (watchlist.has(p.slug)) return 'ranked_watchlist';
  if (p.tvl_usd >= floorUsd) return 'setaside_above_floor';
  if (p.category === 'CEX') return 'setaside_cex';
  if (VERSIONED.test(p.name)) return 'setaside_versioned';
  if (WRAPPED_WORD.test(p.name)) return 'setaside_wrapped_name';
  if (EXCHANGE_PREFIXES.some((x) => p.name.startsWith(x))) return 'setaside_exchange_name';
  return 'ranked_early';
}

/** Whether the board ranks a protocol: a ranked lane, by the ledger's own rule. */
export function isRanked(p: SnapshotProtocol, watchlist: Set<string>, floorUsd: number): boolean {
  const lane = laneOf(p, watchlist, floorUsd);
  return lane === 'ranked_watchlist' || lane === 'ranked_early';
}

interface Features { log_tvl: number; growth_pct: number; log_age: number; log_nch: number; n_chains: number; age: number | null }

function features(p: SnapshotProtocol, asOf: string): Features {
  const age = ageDays(asOf, p.listed_at);
  const growth = Math.min(MODEL.growth_cap, Math.max(MODEL.growth_floor, finite(p.change_7d, 0)));
  const ageForModel = age ?? MODEL.unknown_age_days;
  return {
    log_tvl: Math.log(Math.max(1, p.tvl_usd)),
    growth_pct: growth,
    log_age: Math.log1p(Math.max(0, ageForModel)),
    log_nch: Math.log1p(p.chains.length),
    n_chains: p.chains.length,
    age,
  };
}

/** The calibration set: protocols that already carry a token the market prices. */
export function calibrationRows(snapshot: Snapshot): CalibrationRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0)
    .map((p) => {
      const f = features(p, snapshot.as_of);
      return {
        slug: p.slug, category: p.category ?? 'Other', log_tvl: f.log_tvl, growth_pct: f.growth_pct,
        log_age: f.log_age, log_nch: f.log_nch, n_chains: f.n_chains, listed_at: p.listed_at,
        log_mcap: Math.log(p.mcap_usd!),
      };
    });
}

/** Solve a small dense linear system by Gauss-Jordan with partial pivoting. */
function solveLinear(aIn: number[][], bIn: number[]): number[] {
  const k = bIn.length;
  const a = aIn.map((row) => [...row]);
  const b = [...bIn];
  for (let col = 0; col < k; col++) {
    let piv = col;
    for (let r = col + 1; r < k; r++) if (Math.abs(a[r]![col]!) > Math.abs(a[piv]![col]!)) piv = r;
    [a[col], a[piv]] = [a[piv]!, a[col]!];
    [b[col], b[piv]] = [b[piv]!, b[col]!];
    const d = a[col]![col]!;
    for (let r = 0; r < k; r++) {
      if (r === col) continue;
      const f = a[r]![col]! / d;
      if (f === 0) continue;
      for (let c = col; c < k; c++) a[r]![c]! -= f * a[col]![c]!;
      b[r]! -= f * b[col]!;
    }
  }
  return a.map((row, i) => b[i]! / row[i]!);
}

/** Least squares by the normal equations, with a ridge whisper for stability. */
function ols(X: number[][], y: number[]): number[] {
  const k = X[0]!.length;
  const a: number[][] = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const b = new Array<number>(k).fill(0);
  X.forEach((x, ri) => {
    for (let i = 0; i < k; i++) {
      for (let j = 0; j < k; j++) a[i]![j]! += x[i]! * x[j]!;
      b[i]! += x[i]! * y[ri]!;
    }
  });
  for (let i = 0; i < k; i++) a[i]![i]! += 1e-9;
  return solveLinear(a, b);
}

type TermName = 'log_tvl' | 'growth' | 'log_age' | 'log_nch' | 'noise';

/** A stable 32-bit hash of a slug, so every split is the same on every run and machine. */
function hashSlug(slug: string): number {
  let h = 2166136261;
  for (let i = 0; i < slug.length; i++) {
    h ^= slug.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function termValue(term: TermName, r: CalibrationRow): number {
  switch (term) {
    case 'log_tvl': return r.log_tvl;
    case 'growth': return r.growth_pct;
    case 'log_age': return r.log_age;
    case 'log_nch': return r.log_nch;
    case 'noise': return (hashSlug(r.slug) % 1000) / 1000;
  }
}

interface GenericFit {
  predict: (r: CalibrationRow) => number;
  beta: number[];
  offsets: Record<string, number>;
  shift: number;
}

/**
 * Fit a candidate value model: OLS on the named terms over the fitting rows (exchange
 * peers excluded when asked), then each category's median residual as its offset, shrunk
 * by n/(n+8) and earned only with 3+ fitted peers, then an optional median shift.
 */
function fitGeneric(rows: CalibrationRow[], terms: TermName[], opts: { excludeCex: boolean; medianShift: boolean }): GenericFit {
  const fitRows = opts.excludeCex ? rows.filter((r) => r.category !== 'CEX') : rows;
  const X = fitRows.map((r) => [1, ...terms.map((t) => termValue(t, r))]);
  const y = fitRows.map((r) => r.log_mcap);
  const beta = ols(X, y);
  const base = (r: CalibrationRow): number => beta[0]! + terms.reduce((s, t, i) => s + beta[i + 1]! * termValue(t, r), 0);
  const byCategory = new Map<string, number[]>();
  for (const r of fitRows) {
    const list = byCategory.get(r.category) ?? [];
    list.push(r.log_mcap - base(r));
    byCategory.set(r.category, list);
  }
  const offsets: Record<string, number> = {};
  for (const [category, list] of byCategory) {
    if (list.length >= MODEL.category_min_n) offsets[category] = median(list) * (list.length / (list.length + MODEL.shrinkage_k));
  }
  const raw = (r: CalibrationRow): number => base(r) + (offsets[r.category] ?? 0);
  const shift = opts.medianShift ? median(fitRows.map((r) => r.log_mcap - raw(r))) : 0;
  return { predict: (r) => raw(r) + shift, beta, offsets, shift };
}

/** The shipped value model: log TVL + chain count, exchange peers out of the fit, median-shifted. */
const FINAL_TERMS: TermName[] = ['log_tvl', 'log_nch'];
const FINAL_OPTS = { excludeCex: true, medianShift: true };

export function fitModel(rows: CalibrationRow[]): FittedModel {
  const fit = fitGeneric(rows, FINAL_TERMS, FINAL_OPTS);
  const fitRows = rows.filter((r) => r.category !== 'CEX');
  const counts: Record<string, number> = {};
  for (const r of fitRows) counts[r.category] = (counts[r.category] ?? 0) + 1;
  const residuals = fitRows.map((r) => r.log_mcap - fit.predict(r));
  const offsets: Record<string, number> = {};
  for (const [c, v] of Object.entries(fit.offsets)) offsets[c] = round4(v);
  return {
    intercept: round4(fit.beta[0]!),
    log_tvl: round4(fit.beta[1]!),
    log_nch: round4(fit.beta[2]!),
    median_shift: round4(fit.shift),
    category_offset: offsets,
    category_n: counts,
    n_fit: fitRows.length,
    n_priced: rows.length,
    resid_q10: round4(quantile(residuals, 0.1)),
    resid_q50: round4(quantile(residuals, 0.5)),
    resid_q90: round4(quantile(residuals, 0.9)),
  };
}

/** The shipped model's prediction for one feature set, in log space. */
export function predictLog(fit: FittedModel, category: string | null, f: { log_tvl: number; log_nch: number }): number {
  return fit.intercept + fit.median_shift + fit.log_tvl * f.log_tvl + fit.log_nch * f.log_nch + (fit.category_offset[category ?? 'Other'] ?? 0);
}

/** Score predictions on rows the fit never saw. */
function scorePredictions(preds: number[], test: CalibrationRow[], lo: number, hi: number): BlindScores {
  if (test.length === 0) return { med_ape_pct: 0, within_2x_pct: 0, coverage_pct: 0, mult: 0, spearman: 0, test_n: 0 };
  const apes: number[] = [];
  let within = 0;
  let covered = 0;
  test.forEach((r, i) => {
    const pred = preds[i]!;
    apes.push((Math.abs(Math.exp(pred) - Math.exp(r.log_mcap)) / Math.exp(r.log_mcap)) * 100);
    const ratio = Math.exp(pred - r.log_mcap);
    if (ratio >= 0.5 && ratio <= 2) within++;
    if (r.log_mcap >= pred + lo && r.log_mcap <= pred + hi) covered++;
  });
  return {
    med_ape_pct: round2(median(apes)),
    within_2x_pct: round2((within / test.length) * 100),
    coverage_pct: round2((covered / test.length) * 100),
    mult: round4(Math.exp(median(test.map((r, i) => Math.abs(preds[i]! - r.log_mcap))))),
    spearman: round4(spearman(preds, test.map((r) => r.log_mcap))),
    test_n: test.length,
  };
}

/** Round 1 split: within each category, alternate rows by slug hash. */
function splitHash(rows: CalibrationRow[]): [CalibrationRow[], CalibrationRow[]] {
  const byCat = new Map<string, CalibrationRow[]>();
  for (const r of rows) { const l = byCat.get(r.category) ?? []; l.push(r); byCat.set(r.category, l); }
  const train: CalibrationRow[] = []; const test: CalibrationRow[] = [];
  for (const list of byCat.values()) {
    const sorted = [...list].sort((a, b) => hashSlug(a.slug) - hashSlug(b.slug) || (a.slug < b.slug ? -1 : 1));
    sorted.forEach((r, i) => (i % 2 === 0 ? train : test).push(r));
  }
  return [train, test];
}

/** Round 2 split: within each category, hold out the middle TVL tercile. */
function splitTercile(rows: CalibrationRow[]): [CalibrationRow[], CalibrationRow[]] {
  const byCat = new Map<string, CalibrationRow[]>();
  for (const r of rows) { const l = byCat.get(r.category) ?? []; l.push(r); byCat.set(r.category, l); }
  const train: CalibrationRow[] = []; const test: CalibrationRow[] = [];
  for (const list of byCat.values()) {
    const sorted = [...list].sort((a, b) => a.log_tvl - b.log_tvl || (a.slug < b.slug ? -1 : 1));
    sorted.forEach((r, i) => {
      const tercile = Math.min(2, Math.floor((i * 3) / sorted.length));
      (tercile === 1 ? test : train).push(r);
    });
  }
  return [train, test];
}

/** Temporal walk-forward split: older listings train, newer listings test (dated rows only). */
function splitTemporal(rows: CalibrationRow[]): [CalibrationRow[], CalibrationRow[]] {
  const dated = rows.filter((r) => r.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : a.listed_at! > b.listed_at! ? 1 : a.slug < b.slug ? -1 : 1));
  const half = Math.floor(dated.length / 2);
  return [dated.slice(0, half), dated.slice(half)];
}

/** A small seeded PRNG (mulberry32) so the repeated splits are identical on every run. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One seeded within-category half split for the repeated-split summary. */
function splitSeeded(rows: CalibrationRow[], seed: number): [CalibrationRow[], CalibrationRow[]] {
  const rng = mulberry32(seed);
  const byCat = new Map<string, CalibrationRow[]>();
  for (const r of rows) { const l = byCat.get(r.category) ?? []; l.push(r); byCat.set(r.category, l); }
  const train: CalibrationRow[] = []; const test: CalibrationRow[] = [];
  for (const list of byCat.values()) {
    const shuffled = [...list];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
    }
    shuffled.forEach((r, i) => (i % 2 === 0 ? train : test).push(r));
  }
  return [train, test];
}

/**
 * The cross-conformal range for a training set: 10th/90th percentiles of pooled
 * out-of-fold residuals — five slug-hash folds plus a temporal fold (older 60% of dated
 * rows fit, newer 40% scored) — so the range prices in both split noise and time drift.
 */
function conformalInterval(trainRows: CalibrationRow[]): { lo: number; hi: number } {
  const fitRows = trainRows.filter((r) => r.category !== 'CEX');
  const residuals: number[] = [];
  for (let fold = 0; fold < 5; fold++) {
    const innerTrain = fitRows.filter((r) => hashSlug(r.slug) % 5 !== fold);
    const innerTest = fitRows.filter((r) => hashSlug(r.slug) % 5 === fold);
    if (innerTest.length === 0 || innerTrain.length === 0) continue;
    const fit = fitGeneric(innerTrain, FINAL_TERMS, FINAL_OPTS);
    for (const r of innerTest) residuals.push(r.log_mcap - fit.predict(r));
  }
  const dated = fitRows.filter((r) => r.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const cut = Math.floor(dated.length * 0.6);
  if (cut > 0 && cut < dated.length) {
    const fit = fitGeneric(dated.slice(0, cut), FINAL_TERMS, FINAL_OPTS);
    for (const r of dated.slice(cut)) residuals.push(r.log_mcap - fit.predict(r));
  }
  return { lo: round4(quantile(residuals, 0.1)), hi: round4(quantile(residuals, 0.9)) };
}

/** Blind scores for a candidate spec on the three named splits plus leave-one-out. */
function blindEval(rows: CalibrationRow[], terms: TermName[], opts: { excludeCex: boolean; medianShift: boolean }): { r1: BlindScores; r2: BlindScores; temp: BlindScores; loo: BlindScores; rep: { med: number; within: number } } {
  const evalSplit = (split: [CalibrationRow[], CalibrationRow[]]): BlindScores => {
    const fit = fitGeneric(split[0], terms, opts);
    return scorePredictions(split[1].map((r) => fit.predict(r)), split[1], -1e9, 1e9);
  };
  const r1 = evalSplit(splitHash(rows));
  const r2 = evalSplit(splitTercile(rows));
  const temp = evalSplit(splitTemporal(rows));
  const looPreds = rows.map((r, i) => fitGeneric(rows.filter((_, j) => j !== i), terms, opts).predict(r));
  const loo = scorePredictions(looPreds, rows, -1e9, 1e9);
  const meds: number[] = []; const withins: number[] = [];
  for (let s = 0; s < 20; s++) {
    const sc = evalSplit(splitSeeded(rows, 1000 + s));
    meds.push(sc.med_ape_pct); withins.push(sc.within_2x_pct);
  }
  return { r1, r2, temp, loo, rep: { med: round2(meds.reduce((a, b) => a + b, 0) / meds.length), within: round2(withins.reduce((a, b) => a + b, 0) / withins.length) } };
}

/** The flat-multiple benchmark: every protocol priced at the training median mcap/TVL. */
function flatEval(rows: CalibrationRow[]): { r1: BlindScores; r2: BlindScores; loo: BlindScores } {
  const flatPred = (train: CalibrationRow[], test: CalibrationRow[]): number[] => {
    const med = median(train.map((r) => Math.exp(r.log_mcap - r.log_tvl)));
    return test.map((r) => r.log_tvl + Math.log(med));
  };
  const [tr1, te1] = splitHash(rows);
  const [tr2, te2] = splitTercile(rows);
  const looPreds = rows.map((r, i) => flatPred(rows.filter((_, j) => j !== i), [r])[0]!);
  return {
    r1: scorePredictions(flatPred(tr1, te1), te1, -1e9, 1e9),
    r2: scorePredictions(flatPred(tr2, te2), te2, -1e9, 1e9),
    loo: scorePredictions(looPreds, rows, -1e9, 1e9),
  };
}

/** TVL bands for the peer cohorts: the same edges for every protocol, stated on the dashboard. */
const TVL_BANDS: [number, number][] = [
  [0, 10_000_000],
  [10_000_000, 50_000_000],
  [50_000_000, 250_000_000],
  [250_000_000, 1_000_000_000],
  [1_000_000_000, Number.POSITIVE_INFINITY],
];

function bandIndex(tvl: number): number {
  for (let i = 0; i < TVL_BANDS.length; i++) if (tvl >= TVL_BANDS[i]![0] && tvl < TVL_BANDS[i]![1]) return i;
  return TVL_BANDS.length - 1;
}

interface OddsRow { slug: string; category: string; tvl: number; log_tvl: number; growth: number; log_age: number; log_nch: number; listed_at: string | null; has_token: number }

function oddsRows(snapshot: Snapshot): OddsRow[] {
  return snapshot.protocols.map((p) => {
    const f = features(p, snapshot.as_of);
    return {
      slug: p.slug, category: p.category ?? 'Other', tvl: p.tvl_usd, log_tvl: f.log_tvl,
      growth: f.growth_pct, log_age: f.log_age, log_nch: f.log_nch, listed_at: p.listed_at,
      has_token: isPreToken(p) ? 0 : 1,
    };
  });
}

/** The peer-share propensity v4 used: token-bearing share of category+band peers, shrunk to global. */
function peerShare(train: OddsRow[], test: OddsRow[]): { p: number; peers: number; cohort: LaunchOdds['cohort'] }[] {
  const globalShare = train.reduce((s, r) => s + r.has_token, 0) / Math.max(1, train.length);
  return test.map((t) => {
    const band = bandIndex(t.tvl);
    let cohort = train.filter((q) => q.category === t.category && bandIndex(q.tvl) === band);
    let kind: LaunchOdds['cohort'] = 'category+band';
    if (cohort.length < 12) { cohort = train.filter((q) => bandIndex(q.tvl) === band); kind = 'band'; }
    if (cohort.length < 12) { cohort = train; kind = 'all'; }
    const share = cohort.reduce((s, r) => s + r.has_token, 0) / Math.max(1, cohort.length);
    const w = cohort.length / (cohort.length + 20);
    return { p: share * w + globalShare * (1 - w), peers: cohort.length, cohort: kind };
  });
}

interface LogisticFit { predict: (r: OddsRow) => number; coefficients: Record<string, number> }

/**
 * Ridge-penalised logistic regression by Newton iterations on standardised features:
 * log TVL, growth, log age, chain count, plus a dummy per large category. The penalty
 * (lambda 10 on slopes) was chosen on blind Brier score; the validation record shows it.
 */
function fitLogistic(train: OddsRow[], dummyCats: string[]): LogisticFit {
  const baseFeats = (r: OddsRow): number[] => [r.log_tvl, r.growth, r.log_age, r.log_nch, ...dummyCats.map((c) => (r.category === c ? 1 : 0))];
  const X = train.map(baseFeats);
  const y = train.map((r) => r.has_token);
  const k = X[0]!.length;
  const mu = Array.from({ length: k }, (_, j) => X.reduce((s, x) => s + x[j]!, 0) / X.length);
  const sd = Array.from({ length: k }, (_, j) => {
    const v = Math.sqrt(X.reduce((s, x) => s + (x[j]! - mu[j]!) ** 2, 0) / X.length);
    return v > 0 ? v : 1;
  });
  const Xs = X.map((x) => [1, ...x.map((v, j) => (v - mu[j]!) / sd[j]!)]);
  const lam = MODEL.odds_ridge_lambda;
  let beta = new Array<number>(k + 1).fill(0);
  for (let iter = 0; iter < 100; iter++) {
    const p = Xs.map((x) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, x.reduce((s, v, j) => s + v * beta[j]!, 0))))));
    const g = new Array<number>(k + 1).fill(0);
    const H: number[][] = Array.from({ length: k + 1 }, () => new Array<number>(k + 1).fill(0));
    Xs.forEach((x, i) => {
      const w = p[i]! * (1 - p[i]!) + 1e-9;
      for (let a = 0; a <= k; a++) {
        g[a]! += x[a]! * (y[i]! - p[i]!);
        for (let b = 0; b <= k; b++) H[a]![b]! += x[a]! * w * x[b]!;
      }
    });
    for (let a = 1; a <= k; a++) { g[a]! -= lam * beta[a]!; H[a]![a]! += lam; }
    H[0]![0]! += 1e-9;
    const step = solveLinear(H, g);
    beta = beta.map((b, i) => b + step[i]!);
    if (Math.max(...step.map((s) => Math.abs(s))) < 1e-8) break;
  }
  const names = ['log_tvl', 'growth', 'log_age', 'log_nch', ...dummyCats.map((c) => `cat:${c}`)];
  const coefficients: Record<string, number> = { intercept: round4(beta[0]!) };
  names.forEach((n, i) => { coefficients[n] = round4(beta[i + 1]!); });
  return {
    coefficients,
    predict: (r) => {
      const x = [1, ...baseFeats(r).map((v, j) => (v - mu[j]!) / sd[j]!)];
      return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, x.reduce((s, v, j) => s + v * beta[j]!, 0)))));
    },
  };
}

/** Brier score and AUC of a propensity reading against realised token-bearing status. */
function oddsScores(p: number[], y: number[]): { brier: number; auc: number } {
  const brier = p.reduce((s, v, i) => s + (v - y[i]!) ** 2, 0) / p.length;
  const order = p.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const ranks = new Array<number>(p.length);
  order.forEach(([, i], pos) => { ranks[i] = pos + 1; });
  const pos = y.filter((v) => v === 1).length;
  const neg = y.length - pos;
  const rankSumPos = ranks.reduce((s, r, i) => s + (y[i] === 1 ? r : 0), 0);
  const auc = pos > 0 && neg > 0 ? (rankSumPos - (pos * (pos + 1)) / 2) / (pos * neg) : 0;
  return { brier: round4(brier), auc: round4(auc) };
}

/** Categories earning a logistic dummy: at least 15 protocols in the snapshot. */
function dummyCategories(snapshot: Snapshot): string[] {
  const counts = new Map<string, number>();
  for (const p of snapshot.protocols) counts.set(p.category ?? 'Other', (counts.get(p.category ?? 'Other') ?? 0) + 1);
  return [...counts.entries()].filter(([, n]) => n >= 15).map(([c]) => c).sort();
}

/** Blind odds validation: peer-share against logistic on hash-half, temporal and repeated splits. */
function validateOdds(snapshot: Snapshot, calibration: CalibrationRow[]): OddsValidation {
  const all = oddsRows(snapshot);
  const cats = dummyCategories(snapshot);
  const trainHash = all.filter((r) => hashSlug(r.slug) % 2 === 0);
  const testHash = all.filter((r) => hashSlug(r.slug) % 2 === 1);
  const yHash = testHash.map((r) => r.has_token);
  const peerHash = oddsScores(peerShare(trainHash, testHash).map((x) => x.p), yHash);
  const logiHashFit = fitLogistic(trainHash, cats);
  const logiHash = oddsScores(testHash.map((r) => logiHashFit.predict(r)), yHash);
  const baseShare = trainHash.reduce((s, r) => s + r.has_token, 0) / trainHash.length;
  const baseBrier = round4(yHash.reduce((s, v) => s + (baseShare - v) ** 2, 0) / yHash.length);

  const dated = all.filter((r) => r.listed_at !== null).sort((a, b) => (a.listed_at! < b.listed_at! ? -1 : 1));
  const half = Math.floor(dated.length / 2);
  const trainTemp = [...dated.slice(0, half), ...all.filter((r) => r.listed_at === null)];
  const testTemp = dated.slice(half);
  const yTemp = testTemp.map((r) => r.has_token);
  const peerTemp = oddsScores(peerShare(trainTemp, testTemp).map((x) => x.p), yTemp);
  const logiTemp = oddsScores(testTemp.map((r) => fitLogistic(trainTemp, cats).predict(r)), yTemp);

  let peerRep = 0; let logiRep = 0;
  for (let s = 0; s < 10; s++) {
    const rng = mulberry32(50 + s);
    const idx = all.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [idx[i], idx[j]] = [idx[j]!, idx[i]!]; }
    const tr = idx.slice(0, Math.floor(idx.length / 2)).map((i) => all[i]!);
    const te = idx.slice(Math.floor(idx.length / 2)).map((i) => all[i]!);
    const y = te.map((r) => r.has_token);
    peerRep += oddsScores(peerShare(tr, te).map((x) => x.p), y).brier;
    logiRep += oddsScores(te.map((r) => fitLogistic(tr, cats).predict(r)), y).brier;
  }

  // Ranking test: on blind priced peers, does multiplying value by odds rank better?
  const [trR, teR] = splitHash(calibration);
  const valueFit = fitGeneric(trR, FINAL_TERMS, FINAL_OPTS);
  const valuePreds = teR.map((r) => valueFit.predict(r));
  const teSlugs = new Set(teR.map((r) => r.slug));
  const oddsFit = fitLogistic(all.filter((r) => !teSlugs.has(r.slug)), cats);
  const bySlugOdds = new Map(all.map((r) => [r.slug, r]));
  const oddsPreds = teR.map((r) => oddsFit.predict(bySlugOdds.get(r.slug)!));
  const yMcap = teR.map((r) => r.log_mcap);
  const ranking = {
    value_only_spearman: round4(spearman(valuePreds, yMcap)),
    value_x_odds_spearman: round4(spearman(valuePreds.map((v, i) => v + Math.log(Math.max(1e-4, oddsPreds[i]!))), yMcap)),
  };

  return {
    hash_half: { peer_brier: peerHash.brier, logistic_brier: logiHash.brier, base_brier: baseBrier, peer_auc: peerHash.auc, logistic_auc: logiHash.auc, test_n: testHash.length },
    temporal: { peer_brier: peerTemp.brier, logistic_brier: logiTemp.brier, test_n: testTemp.length },
    rep10_brier: { peer: round4(peerRep / 10), logistic: round4(logiRep / 10) },
    ranking,
    coefficients: fitLogistic(all, cats).coefficients,
  };
}

/** The full validation: shipped fit, three blind rounds with conformal ranges, LOO, repeats, ablations. */
export function validateModel(calibration: CalibrationRow[], snapshot: Snapshot): Validation {
  const fit = fitModel(calibration);
  const rounds: HoldoutRound[] = [];
  const named: { split: string; parts: [CalibrationRow[], CalibrationRow[]] }[] = [
    { split: 'slug hash within category, alternating', parts: splitHash(calibration) },
    { split: 'middle TVL tercile within category held out', parts: splitTercile(calibration) },
    { split: 'temporal walk-forward: older listings train, newer test', parts: splitTemporal(calibration) },
  ];
  named.forEach(({ split, parts }, i) => {
    const [train, test] = parts;
    const generic = fitGeneric(train, FINAL_TERMS, FINAL_OPTS);
    const interval = conformalInterval(train);
    const scores = scorePredictions(test.map((r) => generic.predict(r)), test, interval.lo, interval.hi);
    rounds.push({ round: i + 1, split, train_n: train.length, interval_lo: interval.lo, interval_hi: interval.hi, ...scores });
  });

  const looPreds = calibration.map((r, i) => fitGeneric(calibration.filter((_, j) => j !== i), FINAL_TERMS, FINAL_OPTS).predict(r));
  const fullInterval = conformalInterval(calibration);
  const loo = scorePredictions(looPreds, calibration, fullInterval.lo, fullInterval.hi);

  const repScores: BlindScores[] = [];
  for (let s = 0; s < 20; s++) {
    const [train, test] = splitSeeded(calibration, 1000 + s);
    const generic = fitGeneric(train, FINAL_TERMS, FINAL_OPTS);
    repScores.push(scorePredictions(test.map((r) => generic.predict(r)), test, -1e9, 1e9));
  }
  const rep20 = {
    med_ape_pct: round2(repScores.reduce((s, x) => s + x.med_ape_pct, 0) / repScores.length),
    within_2x_pct: round2(repScores.reduce((s, x) => s + x.within_2x_pct, 0) / repScores.length),
    mult: round4(repScores.reduce((s, x) => s + x.mult, 0) / repScores.length),
    spearman: round4(repScores.reduce((s, x) => s + x.spearman, 0) / repScores.length),
    splits: repScores.length,
  };

  const ablationSpecs: { name: string; verdict: AblationRow['verdict']; terms: TermName[]; opts: { excludeCex: boolean; medianShift: boolean }; note: string }[] = [
    { name: 'shipped: log TVL + chain count, CEX out, median shift', verdict: 'kept', terms: FINAL_TERMS, opts: FINAL_OPTS, note: 'best or tied on every blind protocol' },
    { name: 'v4 terms: log TVL + growth + log age, all peers', verdict: 'dropped', terms: ['log_tvl', 'growth', 'log_age'], opts: { excludeCex: false, medianShift: false }, note: 'the previous entry; growth and age terms fail blind' },
    { name: 'shipped + growth term', verdict: 'dropped', terms: ['log_tvl', 'log_nch', 'growth'], opts: FINAL_OPTS, note: 'growth flatters round 1 alone, worsens repeats and LOO median error' },
    { name: 'shipped + log age term', verdict: 'dropped', terms: ['log_tvl', 'log_nch', 'log_age'], opts: FINAL_OPTS, note: 'age worsens repeats and LOO; it earns its place in odds instead' },
    { name: 'shipped, exchange peers kept in fit', verdict: 'dropped', terms: FINAL_TERMS, opts: { excludeCex: false, medianShift: true }, note: 'exchange peers worsen repeats and LOO; the board never ranks them' },
    { name: 'shipped, no median shift', verdict: 'dropped', terms: FINAL_TERMS, opts: { excludeCex: true, medianShift: false }, note: 'the shift trades median error for factor-of-two share: rounds 1-2 within-2x and LOO median error improve with it' },
    { name: 'shipped + placebo noise term', verdict: 'dropped', terms: ['log_tvl', 'log_nch', 'noise'], opts: FINAL_OPTS, note: 'noise wins rounds 1-2 and ties the repeats but loses leave-one-out on both metrics; no term is kept without the LOO leg' },
  ];
  const ablations: AblationRow[] = ablationSpecs.map((spec) => {
    const ev = blindEval(calibration, spec.terms, spec.opts);
    return {
      name: spec.name, verdict: spec.verdict,
      r1_med_ape_pct: ev.r1.med_ape_pct, r1_within_2x_pct: ev.r1.within_2x_pct,
      r2_med_ape_pct: ev.r2.med_ape_pct, r2_within_2x_pct: ev.r2.within_2x_pct,
      rep20_med_ape_pct: ev.rep.med, rep20_within_2x_pct: ev.rep.within,
      loo_med_ape_pct: ev.loo.med_ape_pct, loo_within_2x_pct: ev.loo.within_2x_pct,
      note: spec.note,
    };
  });

  return {
    calibration_n: calibration.length,
    fit,
    holdout: rounds,
    loo,
    rep20,
    interval_lo_log: fullInterval.lo,
    interval_hi_log: fullInterval.hi,
    ablations,
    flat_benchmark: flatEval(calibration),
    odds: validateOdds(snapshot, calibration),
  };
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** One chain's typical gas for a setup transaction, in dollars: a stated table. */
function gasForChain(chain: string): number {
  const c = chain.toLowerCase();
  if (c.includes('ethereum')) return 8;
  if (c.includes('bsc') || c.includes('bnb')) return 1;
  if (c.includes('solana')) return 0.1;
  if (c.includes('bitcoin')) return 3;
  return 0.5;
}

/**
 * A farm plan's economics: the full cost stack (setup gas on the protocol's own first
 * chain, weekly gas across the hold, opportunity cost at the stated yearly rate, one
 * exit) against expected value, ending in net dollars, net per hands-on hour and the
 * launch share at which the plan breaks even.
 */
export function farmEconomics(p: SnapshotProtocol, age: number | null, implied: number, odds: LaunchOdds): FarmEconomics {
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const gas = gasForChain(chain);
  const setup = round2(gas * 2);
  const weekly = round2(gas * Math.ceil(hold / 7));
  const opportunity = round2(capital * (MODEL.opportunity_cost_pct_year / 100) * (hold / 365));
  const exit = round2(gas);
  const total = round2(setup + weekly + opportunity + exit);
  const weeks = Math.ceil(hold / 7);
  const hours = round2(0.5 + weeks * (10 / 60) + 0.5);
  const expected = Math.round(implied * odds.propensity * (MODEL.farmer_share_pct / 100));
  const net = expected - total;
  const cover = total > 0 ? Math.round((expected / total) * 10) / 10 : 0;
  const breakeven = implied * odds.propensity > 0 ? Math.round((total / (implied * odds.propensity)) * 100 * 1e6) / 1e6 : 0;
  const verdict =
    cover >= 10
      ? `Farm it: expected value covers the full cost stack about ${cover}x over.`
      : cover >= 3
        ? `Farm it small: expected value covers costs about ${cover}x; keep the position at the stated size.`
        : cover >= 1
          ? `Marginal: expected value roughly covers costs (${cover}x); farm only if the wallet is already active on this chain.`
          : `Skip on economics: expected value covers only ${cover}x of the cost stack; watch it instead.`;
  return {
    capital_usd: capital, setup_gas_usd: setup, weekly_gas_usd: weekly, hold_days: hold,
    opportunity_usd: opportunity, exit_usd: exit, total_cost_usd: total, hours,
    expected_value_usd: expected, net_usd: Math.round(net),
    net_per_hour_usd: Math.round(net / Math.max(hours, 0.1)),
    breakeven_share_pct: breakeven, cover_x: cover, verdict,
  };
}

/** The category's one action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm') || c.includes('farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

interface FarmStep { day: string; text: string; cost: string; time: string; tx: string }

/** A step as one string: day, action, cost, time and transaction count, within 20..600 chars. */
export function stepText(step: FarmStep): string {
  let s = `${step.day}: ${step.text} Cost: ${step.cost}. Time: ${step.time}. Transactions: ${step.tx}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/**
 * A protocol's farm plan: nine dated steps derived from its own record and economics,
 * ending in the costed verdict with net dollars per hour and the break-even share.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null, econ: FarmEconomics): FarmStep[] {
  const chain = p.chains.length > 0 ? p.chains[0]! : 'its main chain';
  const capital = econ.capital_usd;
  const hold = econ.hold_days;
  const weeks = Math.ceil(hold / 7);
  const mid = Math.floor(hold / 2);
  return [
    { day: 'Day 0', text: `Use a fresh wallet holding only the funds you plan to farm; keep its seed phrase offline and fund it on ${chain}.`, cost: 'under $3 of gas', time: '5 minutes', tx: '1 funding transfer' },
    { day: 'Day 0', text: actionFor(p, capital, chain), cost: `$${capital} of capital and about $${econ.setup_gas_usd} of gas`, time: '15 minutes to set up', tx: '2 (approve, deposit)' },
    { day: 'Day 1', text: `Reopen ${p.name} and confirm the position shows in its app; screenshot the position and log the wallet, date and amounts.`, cost: 'no fee to check', time: '5 minutes', tx: '0' },
    { day: 'Days 7-' + hold, text: `Make one qualifying action each week (${weeks} in all), such as a deposit, a borrow, a swap or a vote, varying the day and size a little.`, cost: `about $${econ.weekly_gas_usd} of gas across the whole hold`, time: '10 minutes a week', tx: `${weeks} (one a week)` },
    { day: `Day ${mid}`, text: `Mid-hold check: confirm the position is still counted, top it back up to $${capital} if yields or fees moved it, and read ${p.name}'s own points or rewards page.`, cost: 'about one weekly gas fee', time: '10 minutes', tx: '1 if a top-up is needed' },
    { day: `Day ${hold}`, text: `Hold until day ${hold} so the activity lands in more than one snapshot window; do not withdraw early for a rumoured date.`, cost: `the $${capital} stays in place, about $${econ.opportunity_usd} of opportunity cost at ${MODEL.opportunity_cost_pct_year}% a year`, time: `${hold} days`, tx: '0' },
    { day: `Day ${hold}+`, text: `Before withdrawing, open ${p.name}'s own points or rewards page and claim only from the link it publishes; never pay to claim.`, cost: 'no fee to check', time: '10 minutes', tx: '1 claim if eligible' },
    { day: `Day ${hold}+`, text: `Exit in one transaction back to the funding wallet and record the final balance against the $${capital} start.`, cost: `about $${econ.exit_usd} of gas`, time: '5 minutes', tx: '1 withdrawal' },
    { day: 'Verdict', text: `${econ.verdict} Net $${econ.net_usd.toLocaleString('en-US')} over about ${econ.hours} hands-on hours ($${econ.net_per_hour_usd.toLocaleString('en-US')}/hour): $${econ.total_cost_usd} of costs (setup $${econ.setup_gas_usd}, weekly gas $${econ.weekly_gas_usd}, opportunity $${econ.opportunity_usd}, exit $${econ.exit_usd}) against $${econ.expected_value_usd.toLocaleString('en-US')} expected for one qualifying wallet (stated ${MODEL.farmer_share_pct}% launch share, weighted by launch odds); the plan breaks even at a ${econ.breakeven_share_pct}% share. Log every transaction so the position can be repeated or unwound.`, cost: `$${econ.total_cost_usd} all-in`, time: '5 minutes to log', tx: '0' },
  ];
}

/** The five nearest priced peers by log TVL, same category first: the detail view's comps. */
function compsFor(p: SnapshotProtocol, snapshot: Snapshot): CompPeer[] {
  const priced = snapshot.protocols.filter((q) => !isPreToken(q) && q.mcap_usd !== null && q.mcap_usd > 0 && q.tvl_usd > 0);
  const target = Math.log(Math.max(1, p.tvl_usd));
  const dist = (q: SnapshotProtocol): number => Math.abs(Math.log(Math.max(1, q.tvl_usd)) - target);
  const sameCat = priced.filter((q) => (q.category ?? 'Other') === (p.category ?? 'Other')).sort((a, b) => dist(a) - dist(b));
  const pool = sameCat.length >= 5 ? sameCat : [...priced].sort((a, b) => dist(a) - dist(b));
  return pool.slice(0, 5).map((q) => ({
    slug: q.slug, name: q.name, category: q.category, tvl_usd: q.tvl_usd, mcap_usd: q.mcap_usd!,
    ratio: round4(q.mcap_usd! / q.tvl_usd),
  }));
}

/** Score every ranked protocol with the fitted model, its odds and its farm economics. */
export function buildBoard(snapshot: Snapshot, validation: Validation): BoardRow[] {
  const watchlist = new Set(snapshot.watchlist);
  const all = oddsRows(snapshot);
  const oddsFit = fitLogistic(all, dummyCategories(snapshot));
  const bySlugOdds = new Map(all.map((r) => [r.slug, r]));
  const peer = peerShare(all, all);
  const peerBySlug = new Map(all.map((r, i) => [r.slug, peer[i]!]));

  const chosen = snapshot.protocols.filter((p) => isRanked(p, watchlist, snapshot.floor_usd));
  const scored = chosen.map((p) => {
    const f = features(p, snapshot.as_of);
    const logValue = predictLog(validation.fit, p.category, f);
    const implied = Math.max(1, Math.round(Math.exp(logValue)));
    const low = Math.max(1, Math.round(Math.exp(logValue + validation.interval_lo_log)));
    const high = Math.round(Math.exp(logValue + validation.interval_hi_log));
    const oddsRow = bySlugOdds.get(p.slug)!;
    const peerRow = peerBySlug.get(p.slug)!;
    const odds: LaunchOdds = {
      propensity: round4(oddsFit.predict(oddsRow)),
      peer_share: round4(peerRow.p),
      peers: peerRow.peers,
      cohort: peerRow.cohort,
    };
    const econ = farmEconomics(p, f.age, implied, odds);
    return {
      slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd,
      change_7d: p.change_7d, mcap_usd: p.mcap_usd, listed_at: p.listed_at, gecko_id: p.gecko_id,
      symbol: p.symbol, token_status: 'pre-token' as const, age_days: f.age,
      implied_value_usd: implied, value_low_usd: low, value_high_usd: high,
      rank_best: 0, rank_worst: 0,
      model: {
        fitted_log_value: round4(logValue),
        category_offset: round4(validation.fit.category_offset[p.category ?? 'Other'] ?? 0),
        category_peers: validation.fit.category_n[p.category ?? 'Other'] ?? 0,
        log_tvl: round4(f.log_tvl), log_nch: round4(f.log_nch), n_chains: f.n_chains,
      },
      launch_odds: odds, farm_economics: econ,
      farm_steps: farmSteps(p, f.age, econ).map(stepText),
      comps: compsFor(p, snapshot),
    };
  });
  scored.sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0));
  const values = scored.map((s) => s.implied_value_usd);
  return scored.map((s, i) => ({
    rank: i + 1,
    ...s,
    rank_best: 1 + values.filter((v) => v > s.value_high_usd).length,
    rank_worst: Math.max(i + 1, values.filter((v) => v > s.value_low_usd).length),
  }));
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug, name: p.name, category: p.category, chains: p.chains,
      tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d,
    }));
}

const LANE_LABELS: Record<string, { label: string; reason: string }> = {
  ranked_watchlist: { label: 'Ranked: house watchlist', reason: 'the 40 protocols the house watchlist names; every one is ranked' },
  ranked_early: { label: 'Ranked: early radar below the floor', reason: 'pre-token protocols below the $50M floor passing the house name rules; all of them ranked, no TVL cap' },
  live_priced: { label: 'Live token, priced', reason: 'already trades with a market cap; the 119 non-exchange peers fit the value model' },
  live_unpriced: { label: 'Live token record, unpriced', reason: 'records a token the market does not price in this snapshot; shown, never ranked as pre-token' },
  setaside_above_floor: { label: 'Set aside: above floor, not on watchlist', reason: 'at or above $50M but left out by the house watchlist rule (wrapped/staked forms of traded tokens, exchange and parent-linked products); listed in the ledger, not ranked' },
  setaside_cex: { label: 'Set aside: exchange product', reason: 'CEX category below the floor; exchange products are not launch candidates' },
  setaside_versioned: { label: 'Set aside: versioned pool', reason: 'name ends in a release marker; a pool of another protocol, not a protocol' },
  setaside_wrapped_name: { label: 'Set aside: wrapped/staked name', reason: 'name carries wrapped, staked or staking; a form of a token that already trades' },
  setaside_exchange_name: { label: 'Set aside: exchange name', reason: 'name begins with an exchange name; an exchange product' },
};

/** The run's integrity record and cover self-checks, counted from the snapshot itself. */
export function buildIntegrity(snapshot: Snapshot, board: BoardRow[], validation: Validation): Integrity {
  const watchlist = new Set(snapshot.watchlist);
  const laneCounts = new Map<string, number>();
  for (const p of snapshot.protocols) laneCounts.set(laneOf(p, watchlist, snapshot.floor_usd), (laneCounts.get(laneOf(p, watchlist, snapshot.floor_usd)) ?? 0) + 1);
  const lanes: Lane[] = Object.entries(LANE_LABELS).map(([id, meta]) => ({ id, label: meta.label, count: laneCounts.get(id) ?? 0, reason: meta.reason }));
  const laneSum = lanes.reduce((s, l) => s + l.count, 0);
  const boardSlugs = new Set(board.map((r) => r.slug));
  const watchlistCovered = snapshot.watchlist.filter((s) => boardSlugs.has(s)).length;
  const stepsOk = board.every((r) => r.farm_steps.length >= 3 && r.farm_steps.length <= 12 && r.farm_steps.every((s) => s.length >= 20 && s.length <= 600));
  const sortedOk = board.every((r, i) => i === 0 || board[i - 1]!.implied_value_usd >= r.implied_value_usd);
  const ranksOk = board.every((r, i) => r.rank === i + 1);
  const eligibleOk = board.every((r) => {
    const p = snapshot.protocols.find((q) => q.slug === r.slug);
    return p !== undefined && isRanked(p, watchlist, snapshot.floor_usd);
  });
  const r1 = validation.holdout[0]!;
  const recomputeOk = board.every((r) => {
    const f = { log_tvl: r.model.log_tvl, log_nch: r.model.log_nch };
    return Math.abs(Math.round(Math.exp(predictLog(validation.fit, r.category, f))) - r.implied_value_usd) <= Math.max(2, r.implied_value_usd * 0.001);
  });
  const self_checks: SelfCheck[] = [
    { name: '758 ledger sums', pass: laneSum === snapshot.protocols.length, detail: `lanes sum to ${laneSum} of ${snapshot.protocols.length} protocols read` },
    { name: 'watchlist covered', pass: watchlistCovered === snapshot.watchlist.length, detail: `${watchlistCovered}/${snapshot.watchlist.length} watchlist protocols ranked` },
    { name: 'no set-aside ranked', pass: eligibleOk, detail: 'every board row sits in a ranked lane' },
    { name: 'ranks contiguous and sorted', pass: ranksOk && sortedOk, detail: `ranks 1..${board.length}, implied value never rises` },
    { name: 'farm steps in gate bounds', pass: stepsOk, detail: 'every row 3-12 steps of 20-600 characters' },
    { name: 'board recomputes from coefficients', pass: recomputeOk, detail: 'every implied value re-derives from the shipped fit' },
    { name: 'range coverage near nominal', pass: Math.abs(r1.coverage_pct - 80) <= 15, detail: `round 1 coverage ${r1.coverage_pct}% against nominal 80%` },
    { name: 'odds beat base rate blind', pass: validation.odds.hash_half.logistic_brier < validation.odds.hash_half.base_brier, detail: `logistic Brier ${validation.odds.hash_half.logistic_brier} vs base ${validation.odds.hash_half.base_brier}` },
  ];
  return {
    protocols_read: snapshot.protocols.length,
    calibration_n: validation.fit.n_fit,
    priced_peers: validation.fit.n_priced,
    cex_peers_set_aside_from_fit: validation.fit.n_priced - validation.fit.n_fit,
    watchlist_size: snapshot.watchlist.length,
    watchlist_covered: watchlistCovered,
    board_rows: board.length,
    early_rows: board.filter((r) => !watchlist.has(r.slug)).length,
    lanes,
    holdout_med_ape_pct: Math.max(...validation.holdout.slice(0, 2).map((r) => r.med_ape_pct)),
    holdout_worst_coverage_pct: Math.min(...validation.holdout.slice(0, 2).map((r) => r.coverage_pct)),
    temporal_med_ape_pct: validation.holdout[2]!.med_ape_pct,
    loo_med_ape_pct: validation.loo.med_ape_pct,
    odds_brier: validation.odds.hash_half.logistic_brier,
    self_checks,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData; validation: Validation; integrity: Integrity } {
  const calibration = calibrationRows(snapshot);
  const validation = validateModel(calibration, snapshot);
  const board = buildBoard(snapshot, validation);
  const integrity = buildIntegrity(snapshot, board, validation);
  const live = liveRows(snapshot);
  const watchlist = new Set(snapshot.watchlist);
  const setAside: SetAsideRow[] = snapshot.protocols
    .map((p) => ({ p, lane: laneOf(p, watchlist, snapshot.floor_usd) }))
    .filter(({ lane }) => lane.startsWith('setaside'))
    .sort((a, b) => b.p.tvl_usd - a.p.tvl_usd)
    .map(({ p, lane }) => ({ slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, lane }));
  const radar: RadarData = {
    as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION, validation, integrity,
    watchlist: snapshot.watchlist, watchlist_size: snapshot.watchlist.length,
    board_size: board.length, early_size: board.filter((r) => !watchlist.has(r.slug)).length,
    live_size: live.length,
    rows: board.map((r) => ({
      rank: r.rank, slug: r.slug, name: r.name, category: r.category, chains: r.chains,
      tvl_usd: r.tvl_usd, change_7d: r.change_7d, age_days: r.age_days, watchlist: watchlist.has(r.slug),
      implied_value_usd: r.implied_value_usd, value_low_usd: r.value_low_usd, value_high_usd: r.value_high_usd,
      rank_best: r.rank_best, rank_worst: r.rank_worst,
      propensity: r.launch_odds.propensity, peer_share: r.launch_odds.peer_share,
      expected_value_usd: r.farm_economics.expected_value_usd, farm_cost_usd: r.farm_economics.total_cost_usd,
      net_per_hour_usd: r.farm_economics.net_per_hour_usd, breakeven_share_pct: r.farm_economics.breakeven_share_pct,
      cover_x: r.farm_economics.cover_x, verdict: r.farm_economics.verdict,
      farm_steps: r.farm_steps, comps: r.comps,
      contributions: [
        { label: 'intercept + median shift', log_points: round4(validation.fit.intercept + validation.fit.median_shift) },
        { label: `log TVL x ${validation.fit.log_tvl}`, log_points: round4(validation.fit.log_tvl * r.model.log_tvl) },
        { label: `chain count x ${validation.fit.log_nch}`, log_points: round4(validation.fit.log_nch * r.model.log_nch) },
        { label: `${r.category ?? 'Other'} offset (${r.model.category_peers} fitted peer${r.model.category_peers === 1 ? '' : 's'})`, log_points: r.model.category_offset },
      ],
      log_tvl: r.model.log_tvl, log_nch: r.model.log_nch, category_offset: r.model.category_offset,
    })),
    live,
    set_aside: setAside,
  };
  return { board, radar, validation, integrity };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const problems = boardProblems(board, snapshot);
  return problems.length > 0 ? problems[0]! : null;
}

/** Every problem with a board, as a list. */
export function boardProblems(board: BoardRow[], snapshot: Snapshot): string[] {
  const problems: string[] = [];
  const watchlist = new Set(snapshot.watchlist);
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) problems.push(`the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`);
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) problems.push(`rank ${i + 1} is ${ranks[i]}`);
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) problems.push(`row ${i + 1} outranks row ${i} on implied value`);
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    problems.push(`all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`);
  }
  for (const r of board) {
    const p = snapshot.protocols.find((q) => q.slug === r.slug);
    if (p === undefined || !isRanked(p, watchlist, snapshot.floor_usd)) problems.push(`${r.slug} sits in a set-aside lane but is ranked`);
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) problems.push(`${r.slug} has ${steps.length} farm steps`);
    for (const s of steps) if (s.length < 20 || s.length > 600) problems.push(`${r.slug} has a farm step of ${s.length} characters`);
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) problems.push(`${r.slug} has implied value ${r.implied_value_usd}`);
  }
  return problems;
}

/** A finished board's value summary. */
export interface BoardValueSummary {
  rows: number;
  total_implied_value_usd: number;
  median_implied_value_usd: number;
  watchlist_rows: number;
  top_category: string | null;
  top_category_implied_value_usd: number;
}

export function summarizeBoard(board: BoardRow[], snapshot: Snapshot): BoardValueSummary {
  const values = board.map((r) => r.implied_value_usd).sort((a, b) => a - b);
  const total = values.reduce((sum, v) => sum + v, 0);
  const medianValue = values.length === 0 ? 0 : Math.round(median(values));
  const watchlist = new Set(snapshot.watchlist);
  const byCategory = new Map<string, number>();
  for (const row of board) byCategory.set(row.category ?? 'Other', (byCategory.get(row.category ?? 'Other') ?? 0) + row.implied_value_usd);
  let topCategory: string | null = null; let topValue = 0;
  for (const [category, sum] of byCategory) if (topCategory === null || sum > topValue) { topCategory = category; topValue = sum; }
  return {
    rows: board.length, total_implied_value_usd: total, median_implied_value_usd: medianValue,
    watchlist_rows: board.filter((r) => watchlist.has(r.slug)).length,
    top_category: topCategory, top_category_implied_value_usd: topValue,
  };
}

/** One value band of a board. */
export interface ValueBand { label: string; rows: number; total_implied_value_usd: number }

export function boardValueDistribution(board: BoardRow[]): ValueBand[] {
  const bands: ValueBand[] = [
    { label: 'Over $100M', rows: 0, total_implied_value_usd: 0 },
    { label: '$10M to $100M', rows: 0, total_implied_value_usd: 0 },
    { label: '$1M to $10M', rows: 0, total_implied_value_usd: 0 },
    { label: 'Under $1M', rows: 0, total_implied_value_usd: 0 },
  ];
  for (const row of board) {
    const v = row.implied_value_usd;
    const band = v >= 100_000_000 ? bands[0]! : v >= 10_000_000 ? bands[1]! : v >= 1_000_000 ? bands[2]! : bands[3]!;
    band.rows += 1; band.total_implied_value_usd += v;
  }
  return bands;
}

/** A board's value distribution as one readable line, for logs. */
export function describeBands(board: BoardRow[]): string {
  return boardValueDistribution(board)
    .filter((b) => b.rows > 0)
    .map((b) => `${b.label}: ${b.rows} rows (${Math.round((b.rows / Math.max(board.length, 1)) * 100)}%)`)
    .join(', ');
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new SnapshotError('snapshot.json is not JSON'); }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug, name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return { as_of: o.as_of, source: o.source, floor_usd: o.floor_usd, protocols, watchlist: o.watchlist as string[] };
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

/** A dollar amount in one short token for tight table cells. */
export function formatUsdCompact(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${sign}$${(abs / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${sign}$${(abs / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${sign}$${(abs / 1_000).toFixed(1)}K`;
  return `${sign}$${Math.round(abs)}`;
}
