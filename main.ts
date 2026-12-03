// token-radar-01 entry point. Node 22, standard library only.
//
// The run, in order: read the sealed snapshot; fit the v5 value model (log TVL + chain
// count, exchange peers out of the fit, median-shifted) on the snapshot's priced peers;
// validate it blind four ways (two holdout rounds, a temporal walk-forward, leave-one-out,
// twenty seeded splits) with term ablations and a placebo control; fit the logistic
// launch-odds model and score it blind against the peer-share reading; rank every
// eligible pre-token protocol (the 40-protocol watchlist plus all eligible below-floor
// protocols) with a cross-conformal value range, dated costed farm plans and nearest
// priced peers; write the board, the validation record and the integrity record with its
// 758-protocol ledger and cover self-checks; write the dashboard dataset; copy the
// dashboard and screenshots; then write dossier.json last with the vendored helper.
//
// Outside the grading container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { boardIssue, buildRadar, dataScript, describeBands, parseSnapshot, summarizeBoard } from "./lib/model.ts";
import { buildDossier } from "./vendor/makefun-board.ts";

const rootDir = fileURLToPath(new URL(".", import.meta.url));

/** Caps the scorer enforces (see reference/gate.json): the text cap shapes the dossier bytes, the rest refuse outright. */
const DOSSIER_TEXT_CAP = 65_536;
const SHOT_LIMITS = { max: 4, max_bytes: 524_288 };
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** Read a `--key <value>` argument, or fall back when it is absent. */
function flagValue(key: string, fallback: string): string {
  const pos = process.argv.indexOf(`--${key}`);
  if (pos >= 0 && pos + 1 < process.argv.length) return process.argv[pos + 1]!;
  const joined = process.argv.find((a) => a.startsWith(`--${key}=`));
  if (joined === undefined) return fallback;
  return joined.slice(key.length + 3);
}

const inputOpt = flagValue("input", "/input");
const snapshotPath = inputOpt.endsWith(".json") ? inputOpt : join(inputOpt, "snapshot.json");
if (!existsSync(snapshotPath)) {
  process.stderr.write(`token radar: cannot find a snapshot at ${snapshotPath}; pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const outDir = flagValue("output", process.env.MAKEFUN_OUTPUT_DIR ?? "/output");

const snap = parseSnapshot(readFileSync(snapshotPath, "utf8"));
const { board, radar, validation, integrity } = buildRadar(snap);
const problem = boardIssue(board, snap);
if (problem !== null) {
  process.stderr.write(`token radar: the board fails the gate: ${problem}\n`);
  process.exit(1);
}
const boardTotals = summarizeBoard(board, snap);
const holdoutLine = validation.holdout
  .map((r) => `round ${r.round} (train ${r.train_n}, held out ${r.test_n}): median error ${r.med_ape_pct}%, x${r.mult} blind miss, ${r.within_2x_pct}% within 2x, range coverage ${r.coverage_pct}%`)
  .join("; ");
const checksLine = integrity.self_checks.map((c) => `${c.name}: ${c.pass ? "PASS" : "FAIL"}`).join("; ");
const laneLine = integrity.lanes.map((l) => `${l.id}=${l.count}`).join(", ");
const failedChecks = integrity.self_checks.filter((c) => !c.pass);
if (failedChecks.length > 0) {
  process.stderr.write(`token radar: warning: ${failedChecks.length} cover self-check(s) fail and will show as FAIL: ${failedChecks.map((c) => c.name).join(", ")}\n`);
}
process.stdout.write(
  `token radar: fitted on ${validation.fit.n_fit} priced peers (${validation.fit.n_priced} priced, ${integrity.cex_peers_set_aside_from_fit} exchange peers set aside from the fit): log value = ${validation.fit.intercept} + ${validation.fit.median_shift} shift + ${validation.fit.log_tvl} x log TVL + ${validation.fit.log_nch} x log(1+chains), plus shrunken category offsets\n` +
    `token radar: blind validation: ${holdoutLine}; leave-one-out median error ${validation.loo.med_ape_pct}% (x${validation.loo.mult}); 20-split mean ${validation.rep20.med_ape_pct}%; flat-multiple LOO x${validation.flat_benchmark.loo.mult}; stated 80% range [${validation.interval_lo_log}, ${validation.interval_hi_log}] in log space\n` +
    `token radar: odds: logistic Brier ${validation.odds.hash_half.logistic_brier} vs peer-share ${validation.odds.hash_half.peer_brier} vs base ${validation.odds.hash_half.base_brier} (blind hash-half, n=${validation.odds.hash_half.test_n})\n` +
    `token radar: board value $${boardTotals.total_implied_value_usd.toLocaleString("en-US")} across ${boardTotals.rows} rows, median $${boardTotals.median_implied_value_usd.toLocaleString("en-US")}; ${boardTotals.watchlist_rows} watchlist rows; top category ${boardTotals.top_category ?? "none"}\n` +
    `token radar: value bands: ${describeBands(board)}\n` +
    `token radar: self-checks: ${checksLine}\n` +
    `token radar: ledger lanes: ${laneLine}\n`,
);

mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, "board.json"), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(outDir, "validation.json"), `${JSON.stringify(validation, null, 2)}\n`);
writeFileSync(join(outDir, "integrity.json"), `${JSON.stringify(integrity, null, 2)}\n`);
writeFileSync(join(outDir, "data.js"), dataScript(radar));

/** Copy a directory's plain files into `dest`, skipping dotfiles, and return the names copied. */
function copyPlainFiles(src: string, dest: string): string[] {
  if (!existsSync(src)) return [];
  mkdirSync(dest, { recursive: true });
  const names: string[] = [];
  for (const entry of readdirSync(src)) {
    if (entry.startsWith(".")) continue;
    const full = join(src, entry);
    if (!statSync(full).isFile()) continue;
    copyFileSync(full, join(dest, entry));
    names.push(entry);
  }
  return names;
}

copyPlainFiles(join(rootDir, "dashboard"), join(outDir, "dashboard"));
const shots = copyPlainFiles(join(rootDir, "screenshots"), join(outDir, "screenshots"));
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ has ${shots.length} image${shots.length === 1 ? "" : "s"}; hand in 3: the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const shot of shots) {
  if (!SHOT_NAME.test(shot)) {
    process.stderr.write(`token radar: screenshots/${shot}: names are letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// Dossier last: the scorer rebuilds it from this output and compares bytes.
writeFileSync(join(outDir, "dossier.json"), buildDossier(outDir, { text_max_bytes: DOSSIER_TEXT_CAP, screenshots: SHOT_LIMITS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snap.protocols.length} protocols read in ${integrity.lanes.length} ledger lanes summing to ${integrity.lanes.reduce((s, l) => s + l.count, 0)}, ${board.length} rows ranked (${radar.early_size} early, ${radar.live_size} live shown), ${radar.set_aside.length} set aside with reasons\n` +
    `token radar: wrote ${join(outDir, "board.json")}, ${join(outDir, "validation.json")}, ${join(outDir, "integrity.json")}, ${join(outDir, "data.js")}, ${join(outDir, "dashboard")} (3 files), ${join(outDir, "screenshots")} (${shots.length} images) and ${join(outDir, "dossier.json")}\n`,
);
