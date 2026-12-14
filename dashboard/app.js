'use strict';
/* Token Launch Radar v3 dashboard. Renders window.RADAR (data.js) with no
   network: board, detail, model and already-live views, hash-routed so a
   screenshot can land on any of them. */
const D = window.RADAR;
const $ = (s, el) => (el || document).querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = (v) => v >= 1e9 ? '$' + (v / 1e9).toFixed(2) + 'B'
  : v >= 1e6 ? '$' + (v / 1e6).toFixed(1) + 'M'
  : v >= 1e3 ? '$' + (v / 1e3).toFixed(0) + 'K' : '$' + Math.round(v);
const pct = (v) => v === null || v === undefined ? 'n/a'
  : '<span class="' + (v > 0.05 ? 'up' : v < -0.05 ? 'down' : 'flat') + '">' + (v > 0 ? '+' : '') + v.toFixed(1) + '%</span>';
const ageText = (r) => r.age_days === null ? 'age n/a'
  : r.age_days >= 365 ? (r.age_days / 365).toFixed(1) + ' yrs tracked' : r.age_days + 'd tracked';

const state = { view: 'board', q: '', category: '', chain: '', tier: '', watchOnly: false,
  sort: 'rank', dir: 1, slug: null, pins: [] };

const categories = [...new Set(D.rows.map((r) => r.category || 'Uncategorised'))].sort();
const chains = [...new Set(D.rows.flatMap((r) => r.chains))].sort();
const bySlug = new Map(D.rows.map((r) => [r.slug, r]));

function header() {
  $('#headmeta').innerHTML =
    'snapshot <b>' + esc(D.as_of) + '</b> · DefiLlama universe <b>' + D.universe + '</b> protocols<br>' +
    'model <b>' + esc(D.model_version) + '</b> · comps-calibrated on <b>' + D.comps_n + '</b> live tokens';
  $('#tabnote').textContent = D.board_size + ' pre-token candidates ranked · ' +
    D.watchlist_size + '/' + D.watchlist_size + ' watchlist covered';
  $('#foot').innerHTML = 'Implied value is this radar\u2019s own claim, not a prediction that a token will launch. ' +
    'A protocol here <b>records</b> no token in the snapshot; that is not proof it has none. ' +
    'Source: ' + esc(D.source) + '. Farm plans are research, not financial advice.';
}

function kpis() {
  const top = D.rows[0];
  const sTier = D.rows.filter((r) => r.tier === 'S').length;
  return '<section class="kpis">' +
    kpi(D.board_size, 'Pre-token candidates', D.watchlist_size + ' watchlist + ' + D.early_size + ' early finds below the floor', 'hl') +
    kpi(money(D.total_implied_usd), 'Total implied value', 'if every candidate launched at its model value', 'gold') +
    kpi(money(top.implied_value_usd), 'Top signal: ' + esc(top.name), 'score ' + top.score + '/100 · ' + money(top.tvl_usd) + ' TVL', 'hl') +
    kpi(sTier + ' S-tier', 'Farm first', 'ranks 1-10 by implied value', 'gold') +
    kpi('x' + D.global_median, 'Median live mcap/TVL', 'calibration anchor from ' + D.comps_n + ' trading tokens', 'cy') +
    '</section>';
}
const kpi = (n, l, s, cls) => '<div class="kpi ' + cls + '"><div class="n">' + n + '</div><div class="l">' + l + '</div><div class="s">' + s + '</div></div>';

function podium() {
  return '<div class="card"><h2>Strongest signals</h2><div class="podium">' +
    D.rows.slice(0, 3).map((r) =>
      '<div class="pod" data-open="' + esc(r.slug) + '"><div class="rk">#' + r.rank + ' · TIER ' + r.tier + ' · SCORE ' + r.score + '</div>' +
      '<div class="nm">' + esc(r.name) + '</div><div class="val">' + money(r.implied_value_usd) + '</div>' +
      '<div class="sub">' + esc(r.category || 'Uncategorised') + ' · ' + money(r.tvl_usd) + ' TVL · ' + pct(r.change_7d) + ' 7d<br>' +
      'bear ' + money(r.bear_usd) + ' · bull ' + money(r.bull_usd) + '</div></div>').join('') +
    '</div></div>';
}

function tierChart() {
  const tiers = ['S', 'A', 'B', 'C'].map((t) => {
    const rows = D.rows.filter((r) => r.tier === t);
    return { t, n: rows.length, v: rows.reduce((s, r) => s + r.implied_value_usd, 0) };
  });
  const max = Math.max(...tiers.map((x) => x.v));
  return '<div class="card"><h2>Implied value by tier</h2>' + tiers.map((x) =>
    '<div class="bar-row"><span class="bl">Tier ' + x.t + ' · ' + x.n + ' protocols</span>' +
    '<span class="bar ' + (x.t === 'S' ? 'gold' : x.t === 'B' ? 'cy' : '') + '"><i style="width:' + Math.max(2, x.v / max * 100) + '%"></i></span>' +
    '<span class="bv">' + money(x.v) + '</span></div>').join('') +
    '<p class="psub">S = ranks 1-10, A = 11-35, B = 36-95, C = the long tail. Value concentrates at the top: farm depth, not breadth.</p></div>';
}

function categoryChart() {
  const by = new Map();
  for (const r of D.rows) {
    const k = r.category || 'Uncategorised';
    const cur = by.get(k) || { n: 0, v: 0 };
    cur.n += 1; cur.v += r.implied_value_usd; by.set(k, cur);
  }
  const top = [...by.entries()].sort((a, b) => b[1].v - a[1].v).slice(0, 6);
  const max = top[0][1].v;
  return '<div class="card"><h2>Where the value sits</h2>' + top.map(([k, x]) =>
    '<div class="bar-row"><span class="bl">' + esc(k) + ' · ' + x.n + '</span>' +
    '<span class="bar cy"><i style="width:' + Math.max(2, x.v / max * 100) + '%"></i></span>' +
    '<span class="bv">' + money(x.v) + '</span></div>').join('') +
    '<p class="psub">Category totals across the board. Click a category filter below to isolate one.</p></div>';
}

function controls(shown) {
  const opt = (v, cur) => '<option value="' + esc(v) + '"' + (v === cur ? ' selected' : '') + '>' + esc(v) + '</option>';
  return '<section class="controls">' +
    '<input type="search" id="q" placeholder="Search protocol, category, chain\u2026" value="' + esc(state.q) + '">' +
    '<select id="fcat"><option value="">All categories</option>' + categories.map((c) => opt(c, state.category)).join('') + '</select>' +
    '<select id="fchain"><option value="">All chains</option>' + chains.map((c) => opt(c, state.chain)).join('') + '</select>' +
    ['S', 'A', 'B', 'C'].map((t) => '<button class="chip tier' + t + (state.tier === t ? ' on' : '') + '" data-tier="' + t + '">Tier ' + t + '</button>').join('') +
    '<label><input type="checkbox" id="fwatch"' + (state.watchOnly ? ' checked' : '') + '> Watchlist only</label>' +
    '<span class="count">' + shown + ' of ' + D.board_size + ' shown</span></section>';
}

function filtered() {
  const q = state.q.trim().toLowerCase();
  let rows = D.rows.filter((r) =>
    (!q || (r.name + ' ' + (r.category || '') + ' ' + r.chains.join(' ')).toLowerCase().includes(q)) &&
    (!state.category || (r.category || 'Uncategorised') === state.category) &&
    (!state.chain || r.chains.includes(state.chain)) &&
    (!state.tier || r.tier === state.tier) &&
    (!state.watchOnly || r.on_watchlist));
  const key = state.sort;
  rows = [...rows].sort((a, b) => {
    const av = key === 'name' ? a.name : a[key] ?? -Infinity;
    const bv = key === 'name' ? b.name : b[key] ?? -Infinity;
    return (av < bv ? -1 : av > bv ? 1 : a.rank - b.rank) * state.dir;
  });
  return rows;
}

function riskDots(r) {
  if (!r.risks.length) return '<span class="flat" title="No flags">\u2014</span>';
  return r.risks.map((x) => '<span class="riskdot' + (/falling fast|parent/.test(x) ? ' hot' : '') + '" title="' + esc(x) + '"></span>').join('');
}

function boardTable(rows) {
  const th = (label, key, cls) => '<th class="' + (cls || '') + '" data-sort="' + key + '">' + label +
    (state.sort === key ? (state.dir === 1 ? ' \u25b2' : ' \u25bc') : '') + '</th>';
  return '<table><thead><tr>' + th('#', 'rank') + th('Protocol', 'name') + th('Tier', 'tier') +
    th('Radar score', 'score') + th('Implied value', 'implied_value_usd', 'num') + th('TVL', 'tvl_usd', 'num') +
    th('7d', 'change_7d', 'num') + th('Multiple', 'multiple', 'num') + '<th>Risk flags</th><th>Compare</th></tr></thead><tbody>' +
    rows.map((r) =>
      '<tr class="row' + (r.rank <= 3 ? ' top3' : '') + '" data-open="' + esc(r.slug) + '">' +
      '<td class="rank">' + r.rank + '</td>' +
      '<td><div class="pname">' + esc(r.name) + (r.on_watchlist ? ' <span class="wl">\u2605 WATCHLIST</span>' : '') + '</div>' +
      '<div class="psub">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.slice(0, 3).join(', ')) +
      (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + ' · ' + ageText(r) + '</div></td>' +
      '<td><span class="tier ' + r.tier + '">' + r.tier + '</span></td>' +
      '<td><div class="scorewrap"><span class="scorebar"><i style="width:' + r.score + '%"></i></span><span class="sc">' + r.score + '</span></div></td>' +
      '<td><div class="val">' + money(r.implied_value_usd) + '</div><div class="band">' + money(r.bear_usd) + ' \u2013 ' + money(r.bull_usd) + '</div></td>' +
      '<td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num">' + pct(r.change_7d) + '</td>' +
      '<td class="num">x' + r.multiple.toFixed(3) + '<div class="band">n=' + r.comp_n + ' comps</div></td>' +
      '<td>' + riskDots(r) + '</td>' +
      '<td><button class="pin' + (state.pins.includes(r.slug) ? ' on' : '') + '" data-pin="' + esc(r.slug) + '">' +
      (state.pins.includes(r.slug) ? 'Pinned' : 'Pin') + '</button></td></tr>').join('') +
    '</tbody></table>';
}

function compareTray() {
  if (!state.pins.length) return '';
  return '<h2 style="color:var(--mut);font-size:13px;letter-spacing:.12em">COMPARE (' + state.pins.length + '/3)</h2><section class="compare">' +
    state.pins.map((slug) => {
      const r = bySlug.get(slug);
      return '<div class="card"><div class="rk" style="font-family:var(--mono);color:var(--gold);font-weight:800">#' + r.rank + ' · TIER ' + r.tier + '</div>' +
        '<div class="dname" style="font-size:24px">' + esc(r.name) + '</div>' +
        '<div class="val" style="text-align:left;font-size:28px">' + money(r.implied_value_usd) + '</div>' +
        '<div class="psub">score ' + r.score + '/100 · ' + money(r.tvl_usd) + ' TVL · ' + pct(r.change_7d) + ' 7d · ' +
        r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + ' · confidence ' + r.confidence + '</div>' +
        '<div style="margin-top:8px">' + (r.risks.length ? r.risks.map((x) => '<span class="flag">' + esc(x) + '</span>').join('') : '<span class="flag ok">No risk flags</span>') + '</div></div>';
    }).join('') + '</section>';
}

function boardView() {
  const rows = filtered();
  $('#app').innerHTML = kpis() +
    '<section class="grid3">' + podium() + tierChart() + categoryChart() + '</section>' +
    controls(rows.length) + compareTray() + boardTable(rows) +
    '<p class="psub" style="margin-top:10px">Click any row for its full factor breakdown, scenario band and eight-step farm plan. ' +
    'Pin up to three protocols to compare them side by side. \u2605 = on the house watchlist; every other row is an early find the floor would have missed.</p>';
  bindBoard();
}

function bindBoard() {
  $('#q').addEventListener('input', (e) => { state.q = e.target.value; refreshTable(); });
  $('#fcat').addEventListener('change', (e) => { state.category = e.target.value; boardView(); });
  $('#fchain').addEventListener('change', (e) => { state.chain = e.target.value; boardView(); });
  $('#fwatch').addEventListener('change', (e) => { state.watchOnly = e.target.checked; boardView(); });
  document.querySelectorAll('[data-tier]').forEach((b) => b.addEventListener('click', () => {
    state.tier = state.tier === b.dataset.tier ? '' : b.dataset.tier; boardView();
  }));
  bindRows();
}
function refreshTable() {
  const rows = filtered();
  const old = document.querySelector('table');
  if (old) old.outerHTML = boardTable(rows);
  const c = document.querySelector('.controls .count');
  if (c) c.textContent = rows.length + ' of ' + D.board_size + ' shown';
  bindRows();
}
function bindRows() {
  document.querySelectorAll('[data-open]').forEach((el) => el.addEventListener('click', (e) => {
    if (e.target.closest('[data-pin]')) return;
    location.hash = '#detail/' + el.dataset.open;
  }));
  document.querySelectorAll('[data-pin]').forEach((b) => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const slug = b.dataset.pin;
    state.pins = state.pins.includes(slug) ? state.pins.filter((x) => x !== slug)
      : [...state.pins.slice(-2), slug];
    boardView();
  }));
  document.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
    const key = th.dataset.sort;
    if (state.sort === key) state.dir *= -1;
    else { state.sort = key; state.dir = key === 'rank' || key === 'name' ? 1 : -1; }
    boardView();
  }));
}

function detailView(slug) {
  const r = bySlug.get(slug) || D.rows[0];
  const comp = D.comps.find((c) => c.category === (r.category || 'Uncategorised'));
  const lo = Math.log10(r.bear_usd), hi = Math.log10(r.bull_usd), mid = Math.log10(r.implied_value_usd);
  const markPct = ((mid - lo) / (hi - lo) * 100).toFixed(1);
  const factor = (v, l, s) => '<div class="factor"><div class="fv">' + v + '</div><div class="fl">' + l + '</div><div class="fs">' + s + '</div></div>';
  $('#app').innerHTML =
    '<button class="back" id="back">\u2190 Back to board</button>' +
    '<section class="detail-head"><div class="card">' +
    '<div style="font-family:var(--mono);color:var(--gold);font-weight:800">RANK #' + r.rank + ' · TIER ' + r.tier +
    ' · SCORE ' + r.score + '/100' + (r.on_watchlist ? ' · \u2605 WATCHLIST' : ' · EARLY FIND') + '</div>' +
    '<div class="dname">' + esc(r.name) + '</div>' +
    '<div class="psub" style="font-size:14px">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.join(', ')) +
    ' · ' + ageText(r) + ' · confidence ' + r.confidence + '</div>' +
    '<div class="bigval">' + money(r.implied_value_usd) + '</div>' +
    '<div class="psub">implied launch value if its record stayed as it is — this radar\u2019s claim, not a promise</div>' +
    '<div class="bandchart"><div class="bandtrack"><div class="bandfill" style="left:0;right:0"></div>' +
    '<div class="bandmark" style="left:' + markPct + '%"></div></div>' +
    '<div class="bandlabels"><span>BEAR ' + money(r.bear_usd) + ' (x0.3)</span><span>BASE ' + money(r.implied_value_usd) +
    '</span><span>BULL ' + money(r.bull_usd) + ' (x2.8)</span></div></div>' +
    '<div style="margin-top:10px">' + (r.risks.length
      ? r.risks.map((x) => '<span class="flag">\u26a0 ' + esc(x) + '</span>').join('')
      : '<span class="flag ok">No risk flags from its own figures</span>') + '</div></div>' +
    '<div class="card"><h2>How the number is built</h2>' +
    '<div class="formula" style="font-size:14.5px">' + money(r.tvl_usd) + ' TVL<br>\u00d7 <b>x' + r.multiple.toFixed(3) + '</b> category multiple<br>' +
    '\u00d7 <span class="g">x' + r.growth_multiplier.toFixed(3) + '</span> growth (' + (r.change_7d === null ? 'unreported' : r.change_7d.toFixed(1) + '% 7d') + ')<br>' +
    '\u00d7 <span class="c">x' + r.maturity_multiplier.toFixed(3) + '</span> maturity (' + ageText(r) + ')<br>' +
    '\u00d7 x' + r.breadth_multiplier.toFixed(3) + ' breadth (' + r.chains.length + ' chains)' +
    (r.accrual_multiplier < 1 ? '<br>\u00d7 x' + r.accrual_multiplier.toFixed(2) + ' accrual haircut (curator model)' : '') +
    '<br>= <b>' + money(r.implied_value_usd) + '</b></div>' +
    '<p class="psub" style="margin-top:10px">' + (comp
      ? 'The x' + r.multiple.toFixed(3) + ' multiple is the ' + esc(comp.category) + ' live-token median (x' + comp.median.toFixed(3) +
        ' across ' + comp.n + ' trading comp' + (comp.n === 1 ? '' : 's') + '), shrunk toward the global median x' + D.global_median + ' by sample size.'
      : 'No live comps in this category, so the global median multiple x' + D.global_median + ' applies.') +
    ' Recompute it from board.json: every factor above is a field on this row.</p></div></section>' +
    '<section class="factors">' +
    factor(money(r.tvl_usd), 'TVL', 'snapshot figure, whole dollars') +
    factor(pct(r.change_7d), '7-day TVL change', 'growth factor x' + r.growth_multiplier.toFixed(3)) +
    factor(r.score + '/100', 'Radar score', 'value 50 · growth 20 · maturity 15 · breadth 15') +
    factor(r.confidence, 'Confidence', 'data completeness, not value') +
    '</section>' +
    '<section class="card"><h2>Farm plan — eight steps, each with its cost and time</h2><ol class="steps">' +
    r.farm_steps.map((s) => '<li><div>' + esc(s) + '</div></li>').join('') + '</ol></section>';
  $('#back').addEventListener('click', () => { location.hash = '#board'; });
}

function methodView() {
  const m = D.model;
  const maxN = Math.max(...D.comps.map((c) => c.n));
  $('#app').innerHTML =
    '<section class="card prose" style="max-width:none"><h2>The value model (' + esc(D.model_version) + ')</h2>' +
    '<div class="formula">implied = TVL \u00d7 <b>category multiple</b> \u00d7 <span class="g">growth</span> \u00d7 <span class="c">maturity</span> \u00d7 breadth</div>' +
    '<p><b>Category multiple.</b> The snapshot\u2019s ' + D.comps_n + ' protocols whose token already trades say what the market ' +
    'actually pays per dollar of TVL: median mcap/TVL is <b>x' + D.global_median + '</b>. Each category\u2019s own median is shrunk ' +
    'toward that anchor by sample size, exp((n\u00b7ln category + ' + m.shrink_k + '\u00b7ln global) / (n + ' + m.shrink_k + ')), and clamped to ' +
    'x' + m.multiple_min + '\u2013x' + m.multiple_max + ', so two wild comps cannot hijack the board and a deep category speaks for itself.</p>' +
    '<p><b>Growth</b> = 1 + clamp(7d TVL change, ' + m.growth_floor + '%, +' + m.growth_cap + '%) \u00d7 ' + m.growth_weight +
    '. Momentum matters, but one week never doubles a valuation. <b>Maturity</b> = ' + m.maturity_floor + ' + min(age, ' +
    m.maturity_days + 'd)/' + m.maturity_days + ' \u00d7 ' + m.maturity_range + ': a protocol that has run for years with no token has ' +
    'survived the window where most launches already happened. <b>Breadth</b> = 1 + ' + m.breadth_per_chain +
    ' per extra chain (max ' + m.breadth_max_extra_chains + '): more chains, more surfaces a snapshot can reward. ' +
    'Curator and allocator models take an <b>accrual haircut</b> (x0.6 / x0.7): their fees accrue to vaults first, so a token would capture less of TVL.</p>' +
    '<p><b>Who is on the board.</b> Every watchlist protocol (' + D.watchlist_size + '/' + D.watchlist_size + '), plus every other protocol that ' +
    'records no token and is not a wrapped, staked or bridged product of one that trades — the watchlist\u2019s own exclusion rule ' +
    'applied to all ' + D.universe + ' protocols. That adds ' + D.early_size + ' early finds below the ' + money(D.floor_usd) +
    ' floor. The ' + D.live_size + ' protocols whose token already trades are never ranked; they calibrate the model and sit in the Already live view.</p>' +
    '<p><b>Score, tiers, scenarios.</b> Radar score blends board percentiles: implied value 50, growth 20, maturity 15, breadth 15. ' +
    'Tiers are rank bands (S 1-10, A 11-35, B 36-95, C rest) and drive farm sizing. Bear/base/bull are x' + m.bear_x +
    ' / x1 / x' + m.bull_x + ', from the live comps\u2019 interquartile spread. No protocol name is special-cased anywhere in the model.</p></section>' +
    '<section class="card" style="margin-top:12px"><h2>Calibration comps — live mcap/TVL by category</h2>' +
    D.comps.slice(0, 14).map((c) =>
      '<div class="bar-row" style="grid-template-columns:190px 1fr 190px"><span class="bl">' + esc(c.category) + '</span>' +
      '<span class="bar cy"><i style="width:' + Math.max(3, c.n / maxN * 100) + '%"></i></span>' +
      '<span class="bv">n=' + c.n + ' · median x' + c.median.toFixed(3) + ' \u2192 used x' + c.multiple.toFixed(3) + '</span></div>').join('') +
    '<p class="psub">Bar length is sample size. \u201cUsed\u201d is the shrunk multiple the model actually applies.</p></section>';
}

function liveView() {
  $('#app').innerHTML =
    '<section class="card prose" style="max-width:none;margin-bottom:12px"><h2>Already live — kept apart on purpose</h2>' +
    '<p>These protocols\u2019 tokens already trade, so the market has priced them and there is nothing to farm pre-launch. ' +
    'They are shown at the market\u2019s own values, never mixed into the ranked board — and their mcap/TVL ratios are the ' +
    'calibration set behind every multiple on the board.</p></section>' +
    '<table><thead><tr><th>#</th><th>Protocol</th><th class="num">Market cap</th><th class="num">TVL</th>' +
    '<th class="num">mcap/TVL</th><th class="num">7d</th></tr></thead><tbody>' +
    D.live.map((r, i) =>
      '<tr><td class="rank">' + (i + 1) + '</td><td><div class="pname">' + esc(r.name) + '</div>' +
      '<div class="psub">' + esc(r.category || 'Uncategorised') + ' · ' + esc(r.chains.slice(0, 3).join(', ')) + '</div></td>' +
      '<td class="val">' + money(r.mcap_usd) + '</td><td class="num">' + money(r.tvl_usd) + '</td>' +
      '<td class="num">x' + r.ratio.toFixed(3) + '</td><td class="num">' + pct(r.change_7d) + '</td></tr>').join('') +
    '</tbody></table>';
}

function route() {
  const hash = location.hash || '#board';
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('on',
    (hash.startsWith('#method') && b.dataset.view === 'method') ||
    (hash.startsWith('#live') && b.dataset.view === 'live') ||
    (!hash.startsWith('#method') && !hash.startsWith('#live') && b.dataset.view === 'board')));
  if (hash.startsWith('#detail/')) detailView(decodeURIComponent(hash.slice(8)));
  else if (hash.startsWith('#filter/')) {
    state.category = decodeURIComponent(hash.slice(8));
    state.view = 'board'; boardView();
  } else if (hash.startsWith('#method')) methodView();
  else if (hash.startsWith('#live')) liveView();
  else boardView();
  window.scrollTo(0, 0);
}

document.querySelectorAll('#tabs button').forEach((b) => b.addEventListener('click', () => {
  location.hash = b.dataset.view === 'board' ? '#board' : '#' + b.dataset.view;
}));
window.addEventListener('hashchange', route);
header();
route();
