// Launch Radar v5: pre-token protocols ranked by a blind-tested value model.
//
// THE MODEL (lib/model.ts, version launch-radar-5; this page recomputes every row from
// the shipped coefficients in data.js and checks it against the board, so the page's
// arithmetic and board.json are visibly the same):
//   value   log value = intercept + median shift + b1*log TVL + b2*log(1 + chain count)
//           + a per-category offset, fitted by least squares on the snapshot's priced
//           peers with exchange (CEX) peers excluded from the fit (119 of 128 here).
//           7-day growth and tokenless age were fitted as candidate terms and dropped
//           on blind tests (the Method view shows the ablation table, recomputed at
//           run time); age lives in the odds model instead. No name is special-cased.
//   range   the stated 80% range is cross-conformal: 10th/90th percentiles of pooled
//           out-of-fold residuals (five hash folds plus a temporal fold). Its measured
//           coverage on each blind round renders in the Method view, temporal included.
//   odds    launch propensity from a ridge-penalised logistic model (log TVL, growth,
//           log age, chain count, category), kept because it beats the peer-share
//           reading on blind Brier score. Odds weight farm expected value only: an
//           odds-weighted ranking scored worse blind, so rank stays by implied value.
//   ledger  every one of the snapshot's protocols sits in exactly one named lane:
//           ranked (watchlist + eligible below-floor), live priced, live unpriced, or
//           set aside with a stated reason. The lanes sum to 758 on the cover, and the
//           Ledger view lists every set-aside protocol by name.
//
// This file renders four views from window.RADAR (data.js): the ranked board with a
// per-protocol detail drawer, Method & validation, the 758-protocol ledger, and the
// live-token view. No network, no framework.

"use strict";

const R = window.RADAR;
const V = R.validation;
const I = R.integrity;
const main = document.getElementById("board");

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const usd = (n) => {
  if (n === null || n === undefined || !Number.isFinite(n)) return "—";
  const a = Math.abs(n); const s = n < 0 ? "-$" : "$";
  if (a >= 1e9) return s + (a / 1e9).toFixed(2) + "B";
  if (a >= 1e6) return s + (a / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return s + (a / 1e3).toFixed(1) + "K";
  return s + Math.round(a);
};
const pct = (n, d = 1) => (n === null || n === undefined ? "—" : n.toFixed(d) + "%");
const pctPoints = (n) => (n === null || n === undefined ? "—" : (n >= 0 ? "+" : "") + n.toFixed(1) + "%");

/** Recompute one row's implied value from the shipped coefficients: the page's own check. */
function recompute(row) {
  const f = V.fit;
  return Math.round(Math.exp(f.intercept + f.median_shift + f.log_tvl * row.log_tvl + f.log_nch * row.log_nch + row.category_offset));
}
const recomputeOk = R.rows.filter((r) => Math.abs(recompute(r) - r.implied_value_usd) <= Math.max(2, r.implied_value_usd * 0.001)).length;

const state = { view: "board", category: "All", verdict: "All", search: "", watchlistOnly: false, sortKey: "rank", sortDir: 1, selected: null, lane: "All" };

function verdictClass(v) {
  if (v.startsWith("Farm it:")) return "verdict-farm";
  if (v.startsWith("Skip")) return "verdict-skip";
  if (v.startsWith("Marginal")) return "verdict-marginal";
  return "";
}
function verdictShort(v) { return v.split(":")[0]; }

function coverHtml() {
  const r1 = V.holdout[0]; const r3 = V.holdout[2];
  const checks = I.self_checks.map((c) => `<span><span class="${c.pass ? "pass" : "fail"}">${c.pass ? "PASS" : "FAIL"}</span> ${esc(c.name)} <span class="muted">(${esc(c.detail)})</span></span>`).join("");
  const pageCheck = recomputeOk === R.rows.length;
  return `<section class="cover">
    <div class="kicker">Launch Radar v5 · token launch radar · snapshot ${esc(R.as_of)}</div>
    <h1>Pre-token protocols, ranked by a value model that had to earn every term blind</h1>
    <p class="sub">Implied value is fitted on the snapshot's own priced peers (log TVL + chain count + category offsets; growth and age terms dropped on blind tests), launch odds come from a Brier-tested logistic model, and every one of the ${I.protocols_read} protocols is accounted for in a named lane. Each ranked protocol carries a dated, costed farm plan ending in net dollars per hour.</p>
    <div class="strip">
      <span class="chip"><b>${I.protocols_read}</b> protocols read</span>
      <span class="chip"><b>${I.board_rows}</b> ranked (${I.watchlist_covered}/${I.watchlist_size} watchlist + ${I.early_rows} early)</span>
      <span class="chip">fitted on <b>${I.calibration_n}</b> priced peers</span>
      <span class="chip">blind miss <b>x${r1.mult.toFixed(1)}</b> vs flat x${V.flat_benchmark.r1.mult.toFixed(1)}</span>
      <span class="chip">odds Brier <b>${V.odds.hash_half.logistic_brier}</b> vs peer-share ${V.odds.hash_half.peer_brier}</span>
      <span class="chip">range coverage <b>${r1.coverage_pct}%</b> / temporal ${r3.coverage_pct}% (nominal 80%)</span>
    </div>
    <div class="headline">
      <div class="stat"><div class="v">${r1.med_ape_pct}%</div><div class="k">round 1 blind median error (v4: 92.2%)</div></div>
      <div class="stat"><div class="v">${V.holdout[1].med_ape_pct}%</div><div class="k">round 2 blind median error (v4: 88.8%)</div></div>
      <div class="stat"><div class="v">x${V.loo.mult.toFixed(1)}</div><div class="k">leave-one-out blind miss, flat multiple x${V.flat_benchmark.loo.mult.toFixed(1)}</div></div>
      <div class="stat"><div class="v">${V.rep20.med_ape_pct}%</div><div class="k">mean median error over 20 seeded blind splits</div></div>
    </div>
    <div class="checks">${checks}<span><span class="${pageCheck ? "pass" : "fail"}">${pageCheck ? "PASS" : "FAIL"}</span> page recomputes board <span class="muted">(${recomputeOk}/${R.rows.length} rows re-derive from shipped coefficients in this page)</span></span></div>
  </section>`;
}

function tabsHtml() {
  const tabs = [["board", `Board (${R.board_size})`], ["method", "Method & validation"], ["ledger", `Ledger (${I.protocols_read})`], ["live", "Live tokens"]];
  return `<nav class="tabs" role="tablist">${tabs.map(([id, label]) => `<button role="tab" data-view="${id}" aria-selected="${state.view === id}">${label}</button>`).join("")}</nav>`;
}

function filteredRows() {
  let rows = R.rows.filter((r) =>
    (state.category === "All" || (r.category ?? "Other") === state.category) &&
    (state.verdict === "All" || verdictShort(r.verdict) === state.verdict) &&
    (!state.watchlistOnly || r.watchlist) &&
    (state.search === "" || (r.name + " " + (r.category ?? "") + " " + r.chains.join(" ")).toLowerCase().includes(state.search.toLowerCase())));
  const key = state.sortKey; const dir = state.sortDir;
  rows = [...rows].sort((a, b) => {
    const av = a[key]; const bv = b[key];
    if (typeof av === "string") return dir * av.localeCompare(bv);
    return dir * ((av ?? 0) - (bv ?? 0));
  });
  return rows;
}

function boardHtml() {
  const cats = ["All", ...new Set(R.rows.map((r) => r.category ?? "Other"))].sort((a, b) => (a === "All" ? -1 : b === "All" ? 1 : a.localeCompare(b)));
  const verdicts = ["All", ...new Set(R.rows.map((r) => verdictShort(r.verdict)))];
  const rows = filteredRows();
  const th = (label, key, cls = "") => `<th class="sortable ${cls}" data-sort="${key}">${label}${state.sortKey === key ? (state.sortDir > 0 ? " ↑" : " ↓") : ""}</th>`;
  const body = rows.map((r) => `<tr class="row" data-slug="${esc(r.slug)}" tabindex="0">
    <td><span class="rank">${r.rank}</span><br><span class="rankrange">${r.rank_best}–${r.rank_worst}</span></td>
    <td><span class="pname">${esc(r.name)}</span>${r.watchlist ? '<span class="badge">WATCHLIST</span>' : ""}<br><span class="muted small">${esc(r.category ?? "Other")} · ${esc(r.chains.slice(0, 3).join(", "))}${r.chains.length > 3 ? ` +${r.chains.length - 3}` : ""}</span></td>
    <td class="n">${usd(r.tvl_usd)}</td>
    <td class="n ${r.change_7d !== null && r.change_7d < 0 ? "neg" : "pos"}">${pctPoints(r.change_7d)}</td>
    <td class="n"><b>${usd(r.implied_value_usd)}</b><br><span class="range">${usd(r.value_low_usd)} – ${usd(r.value_high_usd)}</span></td>
    <td class="n">${(r.propensity * 100).toFixed(0)}%</td>
    <td class="n">${usd(r.expected_value_usd)}</td>
    <td class="n ${r.net_per_hour_usd < 0 ? "neg" : "pos"}">${usd(r.net_per_hour_usd)}/h</td>
    <td class="${verdictClass(r.verdict)}">${esc(verdictShort(r.verdict))}<br><span class="muted small num">${r.cover_x}x cover</span></td>
  </tr>`).join("");
  return `<div class="controls">
      <label>Search<input type="search" id="q" value="${esc(state.search)}" placeholder="name, category, chain"></label>
      <label>Category<select aria-label="Category" id="cat">${cats.map((c) => `<option ${state.category === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
      <label>Verdict<select id="verd">${verdicts.map((c) => `<option ${state.verdict === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
      <label class="check"><input type="checkbox" id="wl" ${state.watchlistOnly ? "checked" : ""}> Watchlist only</label>
      <span class="spacer"></span>
      <span class="muted small">${rows.length} of ${R.rows.length} ranked · rank range = rank at either end of the stated value range</span>
      <button class="plain" id="csv">Download CSV</button>
    </div>
    <section class="panel"><table>
      <thead><tr>${th("Rank", "rank")}${th("Protocol", "name")}${th("TVL", "tvl_usd", "n")}${th("7d", "change_7d", "n")}${th("Implied value", "implied_value_usd", "n")}${th("Launch odds", "propensity", "n")}${th("Expected value", "expected_value_usd", "n")}${th("Net / hour", "net_per_hour_usd", "n")}${th("Verdict", "cover_x")}</tr></thead>
      <tbody>${body || '<tr><td colspan="9" class="muted">No ranked protocol matches these filters.</td></tr>'}</tbody>
    </table></section>
    ${state.selected ? detailHtml(R.rows.find((r) => r.slug === state.selected)) : ""}`;
}

function detailHtml(r) {
  if (!r) return "";
  const maxAbs = Math.max(...r.contributions.map((c) => Math.abs(c.log_points)), 0.01);
  const contrib = r.contributions.map((c) => `<div class="line"><span>${esc(c.label)}</span><span class="num" style="text-align:right">${c.log_points >= 0 ? "+" : ""}${c.log_points.toFixed(2)}</span><span class="bar"><i style="left:${c.log_points >= 0 ? 50 : 50 - (Math.abs(c.log_points) / maxAbs) * 50}%;width:${(Math.abs(c.log_points) / maxAbs) * 50}%"></i></span></div>`).join("");
  const comps = r.comps.map((c) => `<tr><td>${esc(c.name)}<br><span class="muted small">${esc(c.category ?? "Other")}</span></td><td class="n">${usd(c.tvl_usd)}</td><td class="n">${usd(c.mcap_usd)}</td><td class="n">${c.ratio.toFixed(2)}x</td></tr>`).join("");
  const steps = r.farm_steps.map((s) => `<li>${esc(s)}</li>`).join("");
  const breakeven = r.breakeven_share_pct > 0 ? `1 in ${Math.round(100 / r.breakeven_share_pct).toLocaleString("en-US")}` : "—";
  return `<section class="panel drawer" aria-label="Protocol detail">
    <h2>#${r.rank} ${esc(r.name)} <span class="muted small">${esc(r.category ?? "Other")} · ${esc(r.chains.join(", "))} · TVL ${usd(r.tvl_usd)} · 7d ${pctPoints(r.change_7d)} · tokenless age ${r.age_days === null ? "not recorded" : r.age_days + " days"}</span></h2>
    <div class="grid">
      <div><h3>What moves the value</h3>
        <p class="note">Log-space term contributions; they sum to the fitted log value. Implied <b class="num">${usd(r.implied_value_usd)}</b>, stated 80% range <span class="num">${usd(r.value_low_usd)} – ${usd(r.value_high_usd)}</span> (rank ${r.rank_best}–${r.rank_worst} across that range: token values are dispersed, so the range is the claim, not the point).</p>
        <div class="contrib">${contrib}</div>
        <h3>Nearest priced peers</h3>
        <table><thead><tr><th>Peer</th><th class="n">TVL</th><th class="n">Market cap</th><th class="n">Mcap/TVL</th></tr></thead><tbody>${comps}</tbody></table>
        <p class="note">Priced peers nearest in log TVL, same category first. This row's implied ratio is <span class="num">${(r.implied_value_usd / r.tvl_usd).toFixed(2)}x</span>.</p>
      </div>
      <div><h3>Launch odds and farm economics</h3>
        <div class="kv">
          <span>Launch odds (logistic model)</span><span class="v">${(r.propensity * 100).toFixed(1)}%</span>
          <span>Peer-share reading (v4 method)</span><span class="v">${(r.peer_share * 100).toFixed(1)}%</span>
          <span>Expected value, one wallet</span><span class="v">${usd(r.expected_value_usd)}</span>
          <span>Full cost stack</span><span class="v">$${r.farm_cost_usd.toFixed(2)}</span>
          <span>Net per hands-on hour</span><span class="v">${usd(r.net_per_hour_usd)}/h</span>
          <span>Break-even launch share</span><span class="v">${breakeven} of launch value</span>
          <span>Verdict</span><span class="v">${esc(verdictShort(r.verdict))} (${r.cover_x}x)</span>
        </div>
        <p class="note">Expected value = implied value x launch odds x a stated 0.005% wallet share of a launch. Odds are a cross-section propensity read from one snapshot, Brier-tested blind (Method view), not a measured launch probability.</p>
        <h3>Dated farm plan</h3>
        <ol class="steps">${steps}</ol>
      </div>
    </div>
  </section>`;
}

function methodHtml() {
  const f = V.fit;
  const rounds = V.holdout.map((r) => `<tr><td>${esc(r.split)}</td><td class="n">${r.train_n} / ${r.test_n}</td><td class="n">${r.med_ape_pct}%</td><td class="n">x${r.mult.toFixed(2)}</td><td class="n">${r.within_2x_pct}%</td><td class="n">${r.coverage_pct}%</td><td class="n">${r.spearman.toFixed(2)}</td></tr>`).join("");
  const ablations = V.ablations.map((a) => `<tr><td>${esc(a.name)}<br><span class="muted small">${esc(a.note)}</span></td><td class="${a.verdict === "kept" ? "kept" : "dropped"}">${a.verdict}</td><td class="n">${a.r1_med_ape_pct}% / ${a.r1_within_2x_pct}%</td><td class="n">${a.r2_med_ape_pct}% / ${a.r2_within_2x_pct}%</td><td class="n">${a.rep20_med_ape_pct}% / ${a.rep20_within_2x_pct}%</td><td class="n">${a.loo_med_ape_pct}% / ${a.loo_within_2x_pct}%</td></tr>`).join("");
  const offsets = Object.entries(f.category_offset).map(([c, v]) => `<tr><td>${esc(c)}</td><td class="n">${f.category_n[c] ?? 0}</td><td class="n">${v >= 0 ? "+" : ""}${v.toFixed(2)}</td><td class="n">x${Math.exp(v).toFixed(2)}</td></tr>`).join("");
  const o = V.odds;
  return `<section class="panel">
    <h2>Method & validation</h2>
    <p class="note">Every number below is computed by lib/model.ts from the sealed snapshot at run time and shipped in validation.json; this page renders that record. The previous entry (v4) fitted log TVL + 7-day growth + log tokenless age on all 128 priced peers and scored 92.2% / 88.8% median error on rounds 1-2. v5 keeps a term only if it improves blind tests across four protocols, placebo included.</p>
    <div class="eq">log value = ${f.intercept} + ${f.median_shift} (median shift) + ${f.log_tvl} x log TVL + ${f.log_nch} x log(1 + chains) + category offset</div>
    <p class="note">Fitted by least squares on ${f.n_fit} priced peers (${f.n_priced} priced in the snapshot; ${I.cex_peers_set_aside_from_fit} exchange peers excluded from the fit because the board never ranks exchange products — they remain in blind test sets). Category offsets are median residuals shrunk by n/(n+8), earned only with 3+ fitted peers.</p>
    <h3>Blind rounds (refit from scratch, scored unseen)</h3>
    <table><thead><tr><th>Split</th><th class="n">Train / test</th><th class="n">Median error</th><th class="n">Blind miss</th><th class="n">Within 2x</th><th class="n">Range coverage</th><th class="n">Rank corr.</th></tr></thead><tbody>${rounds}
    <tr><td>Leave-one-out (all priced peers)</td><td class="n">${f.n_priced - 1} / 1 x${f.n_priced}</td><td class="n">${V.loo.med_ape_pct}%</td><td class="n">x${V.loo.mult.toFixed(2)}</td><td class="n">${V.loo.within_2x_pct}%</td><td class="n">${V.loo.coverage_pct}%</td><td class="n">${V.loo.spearman.toFixed(2)}</td></tr>
    <tr><td>20 seeded within-category half splits (mean)</td><td class="n">half / half</td><td class="n">${V.rep20.med_ape_pct}%</td><td class="n">x${V.rep20.mult.toFixed(2)}</td><td class="n">${V.rep20.within_2x_pct}%</td><td class="n">—</td><td class="n">${V.rep20.spearman.toFixed(2)}</td></tr>
    <tr><td>Flat multiple benchmark (median mcap/TVL), round 1 / LOO</td><td class="n">—</td><td class="n">${V.flat_benchmark.r1.med_ape_pct}% / ${V.flat_benchmark.loo.med_ape_pct}%</td><td class="n">x${V.flat_benchmark.r1.mult.toFixed(2)} / x${V.flat_benchmark.loo.mult.toFixed(2)}</td><td class="n">${V.flat_benchmark.r1.within_2x_pct}% / ${V.flat_benchmark.loo.within_2x_pct}%</td><td class="n">—</td><td class="n">${V.flat_benchmark.r1.spearman.toFixed(2)}</td></tr>
    </tbody></table>
    <p class="note">The stated range is cross-conformal (pooled out-of-fold residuals, log-space [${V.interval_lo_log}, ${V.interval_hi_log}] around each fitted value; nominal 80%). Round 3 is temporal: newer listings' values drift from older ones, so its coverage runs below nominal — reported, not hidden. Token values in this snapshot are genuinely dispersed (blind miss x3), which is why the board prints a range and a rank range instead of false precision.</p>
    <h3>Term ablations: kept or dropped on blind tests (median error / within-2x)</h3>
    <table><thead><tr><th>Candidate</th><th>Verdict</th><th class="n">Round 1</th><th class="n">Round 2</th><th class="n">20-split mean</th><th class="n">Leave-one-out</th></tr></thead><tbody>${ablations}</tbody></table>
    <h3>Launch odds: logistic model against the peer-share reading (blind Brier, lower is better)</h3>
    <table><thead><tr><th>Blind split</th><th class="n">Logistic Brier</th><th class="n">Peer-share Brier</th><th class="n">Base-rate Brier</th><th class="n">Logistic AUC</th><th class="n">Peer AUC</th></tr></thead><tbody>
    <tr><td>Slug-hash half (n=${o.hash_half.test_n})</td><td class="n">${o.hash_half.logistic_brier}</td><td class="n">${o.hash_half.peer_brier}</td><td class="n">${o.hash_half.base_brier}</td><td class="n">${o.hash_half.logistic_auc}</td><td class="n">${o.hash_half.peer_auc}</td></tr>
    <tr><td>Temporal, older to newer (n=${o.temporal.test_n})</td><td class="n">${o.temporal.logistic_brier}</td><td class="n">${o.temporal.peer_brier}</td><td class="n">—</td><td class="n">—</td><td class="n">—</td></tr>
    <tr><td>10 seeded halves (mean)</td><td class="n">${o.rep10_brier.logistic}</td><td class="n">${o.rep10_brier.peer}</td><td class="n">—</td><td class="n">—</td><td class="n">—</td></tr>
    </tbody></table>
    <p class="note">Odds weight farm expected value only. On blind priced peers, ranking by value x odds scored rank correlation ${o.ranking.value_x_odds_spearman} against ${o.ranking.value_only_spearman} for value alone, so the board keeps ranking by implied value. Odds are a cross-section propensity from one frozen snapshot: peers that launched are visible, peers that never will are not yet distinguishable.</p>
    <h3>Category offsets (fitted peers, log points, multiplier)</h3>
    <table><thead><tr><th>Category</th><th class="n">Fitted peers</th><th class="n">Offset</th><th class="n">Multiplier</th></tr></thead><tbody>${offsets}</tbody></table>
    <p class="note">Limits, stated plainly: the snapshot is one frozen DefiLlama fetch (${esc(R.as_of)}); the value model prices what a token would be worth if the protocol's record stayed as it is, not whether or when one launches; farm economics use a stated 0.005% wallet share and a gas table, so verdicts compare plans on one basis rather than promising returns.</p>
  </section>`;
}

function ledgerHtml() {
  const lanes = I.lanes.map((l) => `<tr><td>${esc(l.label)}</td><td class="n">${l.count}</td><td class="muted">${esc(l.reason)}</td></tr>`).join("");
  const laneIds = ["All", ...new Set(R.set_aside.map((s) => s.lane))];
  const rows = R.set_aside.filter((s) => state.lane === "All" || s.lane === state.lane);
  const laneLabel = (id) => (I.lanes.find((l) => l.id === id) ?? {}).label ?? id;
  const body = rows.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.category ?? "Other")}</td><td class="n">${usd(s.tvl_usd)}</td><td class="muted">${esc(laneLabel(s.lane))}</td></tr>`).join("");
  return `<section class="panel">
    <h2>The ${I.protocols_read}-protocol ledger</h2>
    <p class="note">Every protocol in the snapshot sits in exactly one lane; the lanes sum to ${I.protocols_read}. Ranked lanes hold the ${I.watchlist_size}-protocol house watchlist plus every eligible below-floor pre-token protocol. Protocols at or above the $${(R.floor_usd / 1e6).toFixed(0)}M floor that the house watchlist rule left out — wrapped or staked forms of traded tokens (the house names WBTC and USDT0), exchange and parent-linked products — are listed here with their TVL, never ranked as launch candidates.</p>
    <table><thead><tr><th>Lane</th><th class="n">Count</th><th>Rule</th></tr></thead><tbody>${lanes}</tbody></table>
    <h3>Set-aside protocols (${rows.length} shown)</h3>
    <div class="controls"><label>Lane<select id="lane">${laneIds.map((id) => `<option value="${esc(id)}" ${state.lane === id ? "selected" : ""}>${esc(id === "All" ? "All set-aside lanes" : laneLabel(id))}</option>`).join("")}</select></label></div>
    <table><thead><tr><th>Protocol</th><th>Category</th><th class="n">TVL</th><th>Lane</th></tr></thead><tbody>${body}</tbody></table>
  </section>`;
}

function liveHtml() {
  const body = R.live.map((r) => `<tr><td>${esc(r.name)}<br><span class="muted small">${esc(r.category ?? "Other")} · ${esc(r.chains.slice(0, 3).join(", "))}</span></td><td class="n">${usd(r.tvl_usd)}</td><td class="n">${usd(r.mcap_usd)}</td><td class="n">${r.mcap_usd && r.tvl_usd ? (r.mcap_usd / r.tvl_usd).toFixed(2) + "x" : "—"}</td><td class="n ${r.change_7d !== null && r.change_7d < 0 ? "neg" : "pos"}">${pctPoints(r.change_7d)}</td></tr>`).join("");
  return `<section class="panel">
    <h2>Live tokens: the market's own values</h2>
    <p class="note">Protocols whose token already trades are never ranked as pre-token. The ${I.priced_peers} priced peers (${I.calibration_n} after exchange peers are set aside) fit the value model; the largest ${R.live_size} by market cap are shown here at the market's own value, with the mcap/TVL ratios the board's implied values are calibrated against.</p>
    <table><thead><tr><th>Protocol</th><th class="n">TVL</th><th class="n">Market cap</th><th class="n">Mcap/TVL</th><th class="n">7d</th></tr></thead><tbody>${body}</tbody></table>
  </section>`;
}

function render() {
  const view = state.view === "board" ? boardHtml() : state.view === "method" ? methodHtml() : state.view === "ledger" ? ledgerHtml() : liveHtml();
  main.innerHTML = coverHtml() + tabsHtml() + view +
    `<footer>Launch Radar v5 · model ${esc(R.model_version)} · snapshot ${esc(R.as_of)} · source: ${esc(R.source)} · implied values are this entry's fitted claim, not a make.fun claim. Board, validation and ledger recompute from the snapshot at run time; this page recomputes every row from the shipped coefficients (${recomputeOk}/${R.rows.length} match).</footer>`;
  main.setAttribute("aria-busy", "false");
  bind();
}

function bind() {
  main.querySelectorAll("[data-view]").forEach((b) => b.addEventListener("click", () => { state.view = b.dataset.view; render(); }));
  const q = document.getElementById("q");
  if (q) q.addEventListener("input", () => { state.search = q.value; const pos = q.selectionStart; render(); const nq = document.getElementById("q"); nq.focus(); nq.setSelectionRange(pos, pos); });
  const cat = document.getElementById("cat");
  if (cat) cat.addEventListener("change", () => { state.category = cat.value; render(); });
  const verd = document.getElementById("verd");
  if (verd) verd.addEventListener("change", () => { state.verdict = verd.value; render(); });
  const wl = document.getElementById("wl");
  if (wl) wl.addEventListener("change", () => { state.watchlistOnly = wl.checked; render(); });
  const lane = document.getElementById("lane");
  if (lane) lane.addEventListener("change", () => { state.lane = lane.value; render(); });
  main.querySelectorAll("th.sortable").forEach((th) => th.addEventListener("click", () => {
    const key = th.dataset.sort;
    if (state.sortKey === key) state.sortDir = -state.sortDir; else { state.sortKey = key; state.sortDir = key === "rank" || key === "name" ? 1 : -1; }
    render();
  }));
  main.querySelectorAll("tr.row").forEach((tr) => {
    const open = () => { state.selected = tr.dataset.slug; render(); document.querySelector(".drawer")?.scrollIntoView({ behavior: "smooth", block: "start" }); };
    tr.addEventListener("click", open);
    tr.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
  });
  const csv = document.getElementById("csv");
  if (csv) csv.addEventListener("click", () => {
    const head = "rank,slug,name,category,tvl_usd,implied_value_usd,value_low_usd,value_high_usd,launch_odds,expected_value_usd,net_per_hour_usd,verdict";
    const lines = filteredRows().map((r) => [r.rank, r.slug, `"${r.name.replace(/"/g, '""')}"`, r.category ?? "", r.tvl_usd, r.implied_value_usd, r.value_low_usd, r.value_high_usd, r.propensity, r.expected_value_usd, r.net_per_hour_usd, `"${r.verdict.replace(/"/g, '""')}"`].join(","));
    const blob = new Blob([head + "\n" + lines.join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "launch-radar-board.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  });
}

render();
