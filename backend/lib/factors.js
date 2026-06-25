// Multi-factor data layer: fetches heterogeneous market signals (sentiment,
// derivatives positioning, crowd leverage) and exposes time-aligned lookups so
// the agent can fuse them with technicals at every candle — in both backtest
// and live mode.
const { dataApi } = require("@surf-ai/sdk/server");

// Build a step-function lookup over a sorted [{t, v}] series: for a query
// timestamp it returns the most recent known value at or before that time
// (carry-forward). Returns null before the first observation.
function stepLookup(series) {
  const arr = (series || []).filter((p) => p.t != null && p.v != null).sort((a, b) => a.t - b.t);
  return (ts) => {
    if (!arr.length) return null;
    // binary search for last t <= ts
    let lo = 0, hi = arr.length - 1, ans = null;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (arr[mid].t <= ts) { ans = arr[mid].v; lo = mid + 1; }
      else hi = mid - 1;
    }
    return ans;
  };
}

async function fetchFearGreed(fromSec) {
  try {
    const res = await dataApi.market.fear_greed(fromSec ? { from: fromSec } : {});
    return (res?.data || []).map((d) => ({ t: d.timestamp, v: d.value }));
  } catch { return []; }
}

async function fetchFunding({ pair, exchange, fromSec }) {
  try {
    const res = await dataApi.exchange.funding_history({ pair, exchange, from: fromSec, limit: 200 });
    return (res?.data || []).map((d) => ({ t: d.timestamp, v: d.funding_rate }));
  } catch { return []; }
}

async function fetchLongShort({ pair, exchange, interval, fromSec }) {
  try {
    const res = await dataApi.exchange.long_short_ratio({ pair, exchange, interval, from: fromSec, limit: 500 });
    return (res?.data || []).map((d) => ({ t: d.timestamp, v: d.long_short_ratio }));
  } catch { return []; }
}

// Assemble the full factor context (lookups + latest snapshot) for a candle window.
const _fcCache = new Map();
async function buildFactorContext({ pair = "BTCUSDT", exchange = "binance", interval = "1h", fromSec } = {}) {
  const key = `${pair}:${exchange}:${interval}:${Math.floor((fromSec || 0) / 3600)}`;
  const hit = _fcCache.get(key);
  if (hit && Date.now() - hit.t < 90_000) return hit.v;
  const [fg, funding, ls] = await Promise.all([
    fetchFearGreed(fromSec),
    fetchFunding({ pair, exchange, fromSec }),
    fetchLongShort({ pair, exchange, interval, fromSec }),
  ]);
  const fgLook = stepLookup(fg);
  const fundLook = stepLookup(funding);
  const lsLook = stepLookup(ls);
  const latest = (s) => (s.length ? s[s.length - 1].v : null);
  const v = {
    fearGreedAt: fgLook,
    fundingAt: fundLook,
    longShortAt: lsLook,
    snapshot: {
      fearGreed: latest(fg.slice().sort((a, b) => a.t - b.t)),
      funding: latest(funding.slice().sort((a, b) => a.t - b.t)),
      longShort: latest(ls.slice().sort((a, b) => a.t - b.t)),
    },
    counts: { fearGreed: fg.length, funding: funding.length, longShort: ls.length },
  };
  _fcCache.set(key, { t: Date.now(), v });
  return v;
}

// --- Factor vote functions -------------------------------------------------
// Each returns { vote: [-1..1] aligned to *bullishness*, note } where +1 is
// maximally bullish. The council later aligns these against a proposed side.

// Fear & Greed is contrarian: extreme fear (low value) is bullish.
function fearGreedVote(value) {
  if (value == null) return { vote: 0, note: "情绪数据缺失" };
  const bias = (50 - value) / 50; // +1 at 0 (extreme fear), -1 at 100 (extreme greed)
  let label = "中性";
  if (value <= 25) label = "极度恐惧→逆向看多";
  else if (value <= 45) label = "恐惧偏多";
  else if (value >= 75) label = "极度贪婪→逆向看空";
  else if (value >= 55) label = "贪婪偏空";
  return { vote: Math.max(-1, Math.min(1, bias)), note: `恐惧贪婪 ${value}（${label}）` };
}

// Funding rate: crowded longs (high positive funding) are contrarian-bearish.
function fundingVote(rate) {
  if (rate == null) return { vote: 0, note: "资金费率缺失" };
  // Typical 8h funding ~ ±0.01% (0.0001). Normalize around that scale.
  const norm = Math.max(-1, Math.min(1, -rate / 0.0003));
  const pct = (rate * 100).toFixed(4);
  let label;
  if (rate > 0.0002) label = "多头拥挤→偏空";
  else if (rate < -0.0001) label = "空头付费→偏多";
  else label = "中性";
  return { vote: norm, note: `资金费率 ${pct}%（${label}）` };
}

// Long/short account ratio: extreme crowding is contrarian.
function longShortVote(ratio) {
  if (ratio == null) return { vote: 0, note: "多空比缺失" };
  // ratio ~1 balanced; >1.5 crowd long (bearish), <0.8 crowd short (bullish)
  const bias = Math.max(-1, Math.min(1, (1 - ratio) / 0.6));
  let label = "均衡";
  if (ratio >= 1.6) label = "散户极度看多→逆向偏空";
  else if (ratio >= 1.2) label = "偏多拥挤";
  else if (ratio <= 0.8) label = "散户看空→逆向偏多";
  return { vote: bias, note: `多空比 ${ratio.toFixed(2)}（${label}）` };
}

module.exports = {
  buildFactorContext,
  stepLookup,
  fearGreedVote,
  fundingVote,
  longShortVote,
};
