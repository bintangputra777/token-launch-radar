// Token Launch Radar v3 — the model.
//
// One sealed DefiLlama snapshot in, one ranked board out. The board covers every
// slug on the house watchlist (the floor, never the ceiling) plus every other
// protocol the snapshot itself shows to be a genuine pre-token candidate: it
// records no token (no market cap, no CoinGecko id, no symbol) and it is not a
// wrapped, staked or bridged product of a token that already trades. That
// second half is the watchlist's own exclusion rule applied to the whole
// universe: category is not Bridge / Canonical Bridge / Liquid Staking /
// Liquid Restaking / Restaked BTC / CEX, the name carries no whole word
// wrapped, staked or staking, it does not begin with an exchange's name and it
// does not end in a version marker. Protocols whose token already trades are
// never ranked; they are the calibration set and the "already live" strip.
//
// The value model (radar-3) is calibrated on the snapshot's own live tokens,
// not on a hand-picked constant:
//
//   multiple   = category median (mcap / TVL) of live protocols, shrunk toward
//                the global median by sample size: exp((n*ln(cat) + 6*ln(all))
//                / (n + 6)), clamped to [0.02, 2.5]
//   growth     = 1 + clamp(change_7d, -60, 120) / 100 * 0.5
//   maturity   = 0.6 + min(age_days, 1095) / 1095 * 0.4   (unknown age: 365)
//   breadth    = 1 + 0.05 * min(chains - 1, 4)
//   accrual    = 0.6 Risk Curators / 0.7 Onchain Capital Allocator / else 1
//   implied    = TVL * multiple * growth * maturity * breadth * accrual
//
// Every row also carries a 0-100 radar score (percentile blend of implied
// value, growth, maturity and breadth), a tier, bear/base/bull scenario values
// (x0.3 / x1 / x2.8, from the live comps' interquartile spread), a confidence
// grade from data completeness, explicit risk flags, and an eight-step farm
// plan with a cost and a time on every step. No protocol name is ever
// special-cased: the same functions score every row.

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

export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

export const MODEL_VERSION = 'radar-3';
export const LIVE_ROWS = 24;

export const MODEL = {
  shrink_k: 6,
  // Value-accrual haircut: in curator/allocator models the fees accrue to
  // vaults and curators first, so a future token would capture less of TVL.
  accrual: { 'Risk Curators': 0.6, 'Onchain Capital Allocator': 0.7 } as Record<string, number>,
  multiple_min: 0.02,
  multiple_max: 2.5,
  growth_weight: 0.5,
  growth_floor: -60,
  growth_cap: 120,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  breadth_per_chain: 0.05,
  breadth_max_extra_chains: 4,
  bear_x: 0.3,
  bull_x: 2.8,
};

export interface CompStat {
  category: string;
  n: number;
  median: number;
  multiple: number;
}

export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  listed_at: string | null;
  on_watchlist: boolean;
  age_days: number | null;
  implied_value_usd: number;
  bear_usd: number;
  bull_usd: number;
  score: number;
  tier: string;
  confidence: string;
  risks: string[];
  multiple: number;
  comp_n: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  breadth_multiplier: number;
  accrual_multiplier: number;
  farm_steps: string[];
}

export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number;
  change_7d: number | null;
  ratio: number;
}

export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model_version: string;
  model: typeof MODEL;
  universe: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  comps_n: number;
  global_median: number;
  total_implied_usd: number;
  comps: CompStat[];
  rows: BoardRow[];
  live: LiveRow[];
}

export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round2 = (v: number) => Math.round(v * 100) / 100;
const round4 = (v: number) => Math.round(v * 10000) / 10000;

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

/** Parse and validate the sealed snapshot; throws SnapshotError on any shape break. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot is not valid JSON');
  }
  const s = raw as Partial<Snapshot>;
  if (!s || typeof s.as_of !== 'string' || !Array.isArray(s.protocols) || !Array.isArray(s.watchlist)) {
    throw new SnapshotError('snapshot lacks as_of, protocols or watchlist');
  }
  for (const p of s.protocols) {
    if (!p || typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Array.isArray(p.chains)) {
      throw new SnapshotError(`protocol row is malformed: ${JSON.stringify(p)?.slice(0, 80)}`);
    }
  }
  return {
    as_of: s.as_of,
    source: typeof s.source === 'string' ? s.source : 'DefiLlama snapshot',
    floor_usd: typeof s.floor_usd === 'number' ? s.floor_usd : 50_000_000,
    protocols: s.protocols,
    watchlist: s.watchlist.filter((x): x is string => typeof x === 'string'),
  };
}

const EXCLUDED_CATEGORIES = new Set([
  'Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX',
]);
const EXCHANGE_PREFIXES = ['binance', 'coinbase', 'bybit', 'kraken', 'bitget', 'okx', 'bitfinex', 'gemini'];

/** True when the snapshot records a token for this protocol. */
export function recordsToken(p: SnapshotProtocol): boolean {
  return p.gecko_id !== null || p.symbol !== null || p.mcap_usd !== null;
}

/**
 * The watchlist's exclusion rule, applied to the whole universe: a wrapped,
 * staked or bridged product of a token that already trades will never launch
 * a token of its own, so it is not a radar candidate at any TVL.
 */
export function isWrappedProduct(p: SnapshotProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return true;
  const name = p.name.toLowerCase();
  if (/\b(wrapped|staked|staking)\b/.test(name)) return true;
  if (EXCHANGE_PREFIXES.some((x) => name === x || name.startsWith(`${x} `))) return true;
  if (/\s(v\d+(\.\d+)?|\d+\.0)$/i.test(p.name.trim())) return true;
  return false;
}

/** Age in days at the snapshot date; null when DefiLlama lists no start day. */
export function ageDays(p: SnapshotProtocol, asOf: string): number | null {
  if (!p.listed_at) return null;
  const t = Date.parse(`${p.listed_at}T00:00:00Z`);
  const a = Date.parse(`${asOf}T00:00:00Z`);
  if (!Number.isFinite(t) || !Number.isFinite(a)) return null;
  return Math.max(0, Math.floor((a - t) / DAY_MS));
}

/**
 * Calibrate the mcap/TVL multiple on the snapshot's live tokens: a category
 * median shrunk toward the global median, so a category with two wild comps
 * cannot hijack the board and a deep category speaks for itself.
 */
export function calibrateComps(protocols: SnapshotProtocol[]): { globalMedian: number; comps: CompStat[]; byCategory: Map<string, CompStat> } {
  const live = protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0);
  const globalMedian = median(live.map((p) => p.mcap_usd! / p.tvl_usd));
  const groups = new Map<string, number[]>();
  for (const p of live) {
    const key = p.category ?? 'Uncategorised';
    const arr = groups.get(key) ?? [];
    arr.push(p.mcap_usd! / p.tvl_usd);
    groups.set(key, arr);
  }
  const comps: CompStat[] = [];
  const byCategory = new Map<string, CompStat>();
  for (const [category, ratios] of [...groups.entries()].sort((a, b) => b[1].length - a[1].length)) {
    const med = median(ratios);
    const shrunk = Math.exp((ratios.length * Math.log(med) + MODEL.shrink_k * Math.log(globalMedian)) / (ratios.length + MODEL.shrink_k));
    const stat: CompStat = {
      category,
      n: ratios.length,
      median: round4(med),
      multiple: round4(clamp(shrunk, MODEL.multiple_min, MODEL.multiple_max)),
    };
    comps.push(stat);
    byCategory.set(category, stat);
  }
  return { globalMedian: round4(globalMedian), comps, byCategory };
}

/** The four model factors for one protocol, each stated on the dashboard. */
export function factors(p: SnapshotProtocol, asOf: string, multiple: number) {
  const growthPct = clamp(p.change_7d ?? 0, MODEL.growth_floor, MODEL.growth_cap);
  const growth = 1 + (growthPct / 100) * MODEL.growth_weight;
  const age = ageDays(p, asOf);
  const maturity = MODEL.maturity_floor + (Math.min(age ?? MODEL.unknown_age_days, MODEL.maturity_days) / MODEL.maturity_days) * MODEL.maturity_range;
  const breadth = 1 + MODEL.breadth_per_chain * Math.min(Math.max(p.chains.length - 1, 0), MODEL.breadth_max_extra_chains);
  const accrual = MODEL.accrual[p.category ?? ''] ?? 1;
  const implied = Math.max(1, Math.round(p.tvl_usd * multiple * growth * maturity * breadth * accrual));
  return { age, growthPct, growth, maturity, breadth, accrual, implied };
}

/** Explicit risk flags from the protocol's own figures — never from its name. */
export function riskFlags(p: SnapshotProtocol, age: number | null, onWatchlist: boolean, floorUsd: number): string[] {
  const risks: string[] = [];
  if (p.change_7d !== null && p.change_7d <= -10) risks.push(`TVL falling fast (${p.change_7d.toFixed(1)}% in 7d)`);
  else if (p.change_7d !== null && p.change_7d < 0) risks.push('TVL shrinking this week');
  if (p.chains.length <= 1) risks.push('Single-chain: one ecosystem decides its fate');
  if (age !== null && age < 90) risks.push(`Newly tracked (${age}d): thin track record`);
  if (age === null) risks.push('No listing date recorded: age unverified');
  if (!onWatchlist && p.tvl_usd >= floorUsd) risks.push('Above the floor but off the watchlist: possible parent or wrapped product');
  if (p.category === 'Risk Curators' || p.category === 'Onchain Capital Allocator') {
    risks.push('Curator model: value may accrue to vaults, not a protocol token');
  }
  if (p.tvl_usd < 10_000_000) risks.push('Thin TVL: exit liquidity would be shallow');
  if (p.change_7d === null) risks.push('No 7d change reported: momentum unknown');
  return risks.slice(0, 4);
}

/** Confidence from data completeness, not from the value estimate itself. */
export function confidence(p: SnapshotProtocol, age: number | null, onWatchlist: boolean): string {
  let points = 0;
  if (p.change_7d !== null) points += 1;
  if (age !== null && age >= 180) points += 1;
  if (p.chains.length >= 3) points += 1;
  if (onWatchlist) points += 1;
  return points >= 3 ? 'High' : points === 2 ? 'Medium' : 'Low';
}

const money = (v: number) =>
  v >= 1e9 ? `$${(v / 1e9).toFixed(2)}B` : v >= 1e6 ? `$${(v / 1e6).toFixed(1)}M` : v >= 1e3 ? `$${(v / 1e3).toFixed(0)}K` : `$${v}`;

/** Position sizing by tier: what a serious farm actually commits, and for how long. */
function sizing(tier: string): { stake: string; weeks: string } {
  if (tier === 'S') return { stake: '$2,000-$10,000', weeks: '12+ weeks' };
  if (tier === 'A') return { stake: '$500-$2,500', weeks: '8-12 weeks' };
  if (tier === 'B') return { stake: '$100-$750', weeks: '6-8 weeks' };
  return { stake: '$25-$200', weeks: '4-6 weeks, then re-rank' };
}

/** The category's core farm action: what the protocol actually rewards. */
function coreAction(category: string | null): string {
  switch (category) {
    case 'Lending': return 'Supply a blue-chip asset, borrow a small amount against it, and repay on schedule so both sides of the book see your wallet';
    case 'Dexs': return 'Provide liquidity in the deepest pool and route real swaps through it weekly, not one wash trade';
    case 'Yield':
    case 'Yield Aggregator': return 'Deposit into the flagship vault and let it compound; vault share balance over time is the metric that counts';
    case 'Derivatives':
    case 'Basis Trading': return 'Open small, hedged positions and close them cleanly; volume with low liquidation risk beats one big bet';
    case 'RWA': return 'Hold the tokenised asset through a full yield cycle and claim distributions on-chain instead of auto-compounding off-chain';
    case 'Risk Curators':
    case 'Onchain Capital Allocator': return 'Deposit into a curated vault on the underlying protocol and keep the position through rebalances';
    case 'CDP':
    case 'Stablecoin Wrapper': return 'Mint a modest stablecoin position, keep the collateral ratio healthy, and use the minted asset inside the ecosystem';
    case 'Restaking':
    case 'Collateral Markets': return 'Restake through the native route and delegate to an operator with a public track record';
    case 'Chain': return 'Bridge in, use three native apps, and hold a balance across monthly snapshots';
    case 'Payments': return 'Make small recurring payments through the rail so your wallet shows a usage history, not a single deposit';
    case 'Insurance': return 'Buy a small cover policy and renew it once; policyholders are the natural first distribution list';
    default: return 'Use the core product with real size: deposit, transact, and leave a balance working between visits';
  }
}

/**
 * Eight concrete steps per protocol, derived from its category, chains, TVL,
 * age and tier. Every step carries a cost or a time; none is a slogan.
 */
export function farmPlan(p: SnapshotProtocol, tier: string, implied: number, age: number | null): string[] {
  const chain = p.chains[0] ?? 'its home chain';
  const size = sizing(tier);
  const weekly = tier === 'S' || tier === 'A' ? 'twice a week' : 'once a week';
  return [
    `Set up one clean wallet for ${p.name} on ${chain}: fund it with ${size.stake} plus $20 of gas money, and never reuse a sybil-flagged address (15 minutes, one-time).`,
    `${coreAction(p.category)} — start at the low end of ${size.stake} and scale only after two clean weeks (30-45 minutes to enter).`,
    p.chains.length > 1
      ? `Repeat a smaller position on a second chain (${p.chains[1]}): multi-chain users survive snapshot designs that single-chain farmers miss (20 minutes, $2-$10 in bridge and gas fees).`
      : `Stay on ${chain} and deepen there instead of spreading thin: one chain, one position, topped up ${weekly} (10 minutes per top-up).`,
    `Keep the position live for ${size.weeks} minimum. Implied value here is ${money(implied)} on ${money(p.tvl_usd)} of TVL, so time-in-protocol, not a one-day deposit, is what a launch snapshot would reward.`,
    `Do one governance-adjacent action ${weekly}: vote, delegate, join the forum or testnet, and keep the receipts in the same wallet (10 minutes each, usually free).`,
    age !== null && age < 180
      ? `This protocol is young (${age} days tracked): cap total exposure at the low end of the range and re-check TVL every week; young TVL can leave as fast as it came (5 minutes weekly).`
      : `Re-check the radar weekly: if 7d TVL change turns below -10% for two straight weeks, halve the position instead of averaging down blindly (5 minutes weekly).`,
    `Stay claim-ready: keep $10 of gas on ${chain}, follow the official announcement channel, and never click claim links from DMs or search ads (5 minutes to set up alerts).`,
    `Budget the whole farm honestly: ${size.stake} of working capital, roughly $15-$60 in gas and bridge fees over ${size.weeks}, and about 2-4 hours of total attention. If that budget hurts, farm a lower tier instead.`,
  ];
}

/** Percentile of each value within the board, 0-100, ties sharing the lower rank. */
function percentiles(values: number[]): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  return values.map((v) => {
    let lo = 0;
    while (lo < sorted.length && sorted[lo]! < v) lo += 1;
    return sorted.length <= 1 ? 100 : (lo / (sorted.length - 1)) * 100;
  });
}

function tierOf(rank: number): string {
  return rank <= 10 ? 'S' : rank <= 35 ? 'A' : rank <= 95 ? 'B' : 'C';
}

/** Build the ranked board, the live-token strip and everything the page needs. */
export function buildRadar(snapshot: Snapshot): { board: BoardRow[]; radar: RadarData } {
  const watchlist = new Set(snapshot.watchlist);
  const { globalMedian, comps, byCategory } = calibrateComps(snapshot.protocols);
  const candidates = snapshot.protocols.filter(
    (p) => watchlist.has(p.slug) || (!recordsToken(p) && !isWrappedProduct(p)),
  );
  const scored = candidates.map((p) => {
    const comp = byCategory.get(p.category ?? 'Uncategorised');
    const multiple = comp?.multiple ?? globalMedian;
    const f = factors(p, snapshot.as_of, multiple);
    return { p, comp, multiple, ...f };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : 1));

  const valuePct = percentiles(scored.map((s) => Math.log10(Math.max(1, s.implied))));
  const growthPct = percentiles(scored.map((s) => s.growthPct));
  const maturityPct = percentiles(scored.map((s) => s.maturity));
  const breadthPct = percentiles(scored.map((s) => s.breadth));

  const board: BoardRow[] = scored.map((s, i) => {
    const rank = i + 1;
    const tier = tierOf(rank);
    const onWatchlist = watchlist.has(s.p.slug);
    const score = Math.round(0.5 * valuePct[i]! + 0.2 * growthPct[i]! + 0.15 * maturityPct[i]! + 0.15 * breadthPct[i]!);
    return {
      rank,
      slug: s.p.slug,
      name: s.p.name,
      category: s.p.category,
      chains: s.p.chains,
      tvl_usd: s.p.tvl_usd,
      change_7d: s.p.change_7d === null ? null : round2(s.p.change_7d),
      listed_at: s.p.listed_at,
      on_watchlist: onWatchlist,
      age_days: s.age,
      implied_value_usd: s.implied,
      bear_usd: Math.max(1, Math.round(s.implied * MODEL.bear_x)),
      bull_usd: Math.round(s.implied * MODEL.bull_x),
      score,
      tier,
      confidence: confidence(s.p, s.age, onWatchlist),
      risks: riskFlags(s.p, s.age, onWatchlist, snapshot.floor_usd),
      multiple: round4(s.multiple),
      comp_n: s.comp?.n ?? 0,
      growth_multiplier: round4(s.growth),
      maturity_multiplier: round4(s.maturity),
      breadth_multiplier: round4(s.breadth),
      accrual_multiplier: round4(s.accrual),
      farm_steps: farmPlan(s.p, tier, s.implied, s.age),
    };
  });

  const liveAll = snapshot.protocols.filter((p) => recordsToken(p));
  const live: LiveRow[] = liveAll
    .filter((p) => p.mcap_usd !== null && p.mcap_usd > 0)
    .sort((a, b) => b.mcap_usd! - a.mcap_usd!)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd!,
      change_7d: p.change_7d === null ? null : round2(p.change_7d),
      ratio: round4(p.mcap_usd! / Math.max(1, p.tvl_usd)),
    }));

  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model_version: MODEL_VERSION,
    model: MODEL,
    universe: snapshot.protocols.length,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: board.filter((r) => !r.on_watchlist).length,
    live_size: liveAll.length,
    comps_n: snapshot.protocols.filter((p) => p.mcap_usd !== null && p.mcap_usd > 0 && p.tvl_usd > 0).length,
    global_median: globalMedian,
    total_implied_usd: board.reduce((sum, r) => sum + r.implied_value_usd, 0),
    comps,
    rows: board,
    live,
  };
  return { board, radar };
}

/** The gate's board rules, checked locally so a bad board never ships. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  if (board.length < 100 || board.length > 4000) return `board holds ${board.length} rows, gate wants 100-4000`;
  const slugs = new Set(snapshot.protocols.map((p) => p.slug));
  const seen = new Set<string>();
  let prev = Number.POSITIVE_INFINITY;
  for (const [i, row] of board.entries()) {
    if (row.rank !== i + 1) return `rank ${row.rank} at position ${i + 1}`;
    if (!slugs.has(row.slug)) return `slug ${row.slug} is not in the snapshot`;
    if (seen.has(row.slug)) return `slug ${row.slug} appears twice`;
    seen.add(row.slug);
    if (!Number.isInteger(row.implied_value_usd) || row.implied_value_usd <= 0) return `${row.slug} implied value`;
    if (row.implied_value_usd > prev) return `implied value rises at rank ${row.rank}`;
    prev = row.implied_value_usd;
    if (row.farm_steps.length < 3 || row.farm_steps.length > 12) return `${row.slug} farm steps count`;
    for (const step of row.farm_steps) {
      if (step.trim().length < 20 || step.trim().length > 600) return `${row.slug} farm step length`;
    }
  }
  for (const slug of snapshot.watchlist) {
    if (!seen.has(slug)) return `watchlist slug ${slug} missing from board`;
  }
  return null;
}

/** The dashboard's data file: one assignment, no network, deterministic bytes. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR = ${JSON.stringify(radar)};\n`;
}
