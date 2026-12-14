# DOSSIER — Token Launch Radar v3 (token-radar-01)

## What this is
A Node 22 program (`main.ts` + `lib/model.ts`, standard library only) that
reads the sealed DefiLlama snapshot, ranks every genuine pre-token protocol
by a comps-calibrated implied launch value, and writes `board.json`, the
dashboard data, the static dashboard, screenshots and `dossier.json`.

## Counts
- Universe: 758 protocols; watchlist 40/40 covered; board 198 rows
  (40 watchlist + 158 early finds below the $50M floor).
- Already-live protocols kept apart: 416; calibration comps with a market
  cap: 128; global median mcap/TVL x0.2138.
- Total implied value across the board: ~$3.50B; top signal Steakhouse
  Financial ~$487.6M (score 84), Gauntlet highest score (90).
- Farm plan: 8 steps per row, each with cost and time, tier-sized.
- Dashboard source: 3 files, ~33 KB (under the 64 KB dossier text cap).
- Screenshots: 4 real headless-Chromium renders at 1440x900, each <256 KiB
  (board, Gauntlet detail, RWA-filtered board, value-model page).

## Model (radar-3)
implied = TVL x category multiple x growth x maturity x breadth x accrual.
Category multiple = category median mcap/TVL of live tokens, shrunk toward
the global median by sample size (k=6), clamped x0.02-x2.5. Growth from 7d
TVL change clamped -60/+120% at weight 0.5. Maturity from tracked age.
Breadth from chain count. Accrual haircut x0.6 Risk Curators, x0.7
Onchain Capital Allocator. Score = percentile blend (value 50, growth 20,
maturity 15, breadth 15). Tiers S/A/B/C by rank band. Bear/bull x0.3/x2.8.
Risk flags and confidence derive from each protocol's own figures only;
no protocol name is special-cased.

## Upgrade vs the November entry (radar-2)
Flat x0.25 multiple replaced by live-comps calibration; added score, tiers,
scenario bands, confidence, risk flags, accrual haircut, compare pins,
KPI/podium/chart header, model page with comps table, 8-step plans (was 7),
4 screenshots (was 3).

## Verification
- Local gate check in `boardIssue`: 198 rows, ranks 1..198, values
  non-increasing, watchlist fully covered, farm steps 8 x 20-600 chars.
- `main.ts` run twice against the kit snapshot: byte-identical output tree.
- Screenshots visually inspected; detail-page arithmetic recomputes from
  board.json fields.
- No http/https anywhere in dashboard source; page renders offline.
