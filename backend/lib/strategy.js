// ============================================================================
// Surf Trader Agent — adaptive multi-factor decision engine.
//
// Pipeline per candle:
//   1) Indicators (EMA / RSI / ATR / Bollinger)
//   2) Regime detection (trend vs range)  -> picks the active strategy
//   3) Base technical signal (trend-follow OR mean-revert) -> direction
//   4) Analyst Council: fuse orthogonal factors (momentum, sentiment, funding,
//      crowd positioning, volatility) into a CONVICTION score that scales
//      position size and can VETO low-confidence entries.
//   5) Risk-managed paper execution (ATR stop, conviction-scaled sizing, fees).
//
// The same engine powers backtests and the live forward account.
// ============================================================================
const { fearGreedVote, fundingVote, longShortVote } = require("./factors");
const { computeAnalytics } = require("./analytics");

const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));

// ---------- indicators ----------
function ema(values, period) {
  const k = 2 / (period + 1);
  const out = new Array(values.length).fill(null);
  let prev;
  for (let i = 0; i < values.length; i++) {
    prev = i === 0 ? values[i] : values[i] * k + prev * (1 - k);
    if (i >= period - 1) out[i] = prev;
  }
  return out;
}
function rsi(closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  let gain = 0, loss = 0;
  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const up = Math.max(diff, 0), dn = Math.max(-diff, 0);
    if (i <= period) {
      gain += up; loss += dn;
      if (i === period) { gain /= period; loss /= period; out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss); }
    } else {
      gain = (gain * (period - 1) + up) / period;
      loss = (loss * (period - 1) + dn) / period;
      out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
    }
  }
  return out;
}
function atr(candles, period = 14) {
  const out = new Array(candles.length).fill(null);
  const trs = [];
  for (let i = 0; i < candles.length; i++) {
    const c = candles[i];
    trs.push(i === 0 ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - candles[i - 1].close), Math.abs(c.low - candles[i - 1].close)));
    if (i >= period - 1) { let s = 0; for (let j = i - period + 1; j <= i; j++) s += trs[j]; out[i] = s / period; }
  }
  return out;
}
function rollingStd(values, period) {
  const out = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    let m = 0; for (let j = i - period + 1; j <= i; j++) m += values[j]; m /= period;
    let v = 0; for (let j = i - period + 1; j <= i; j++) v += (values[j] - m) ** 2;
    out[i] = Math.sqrt(v / period);
  }
  return out;
}
function computeIndicators(candles, cfg) {
  const closes = candles.map((c) => c.close);
  return {
    closes,
    emaFast: ema(closes, cfg.emaFast),
    emaSlow: ema(closes, cfg.emaSlow),
    emaTrend: ema(closes, cfg.emaTrend),
    rsiArr: rsi(closes, cfg.rsiPeriod),
    atrArr: atr(candles, cfg.atrPeriod),
    smaMid: ema(closes, cfg.bbPeriod),
    std: rollingStd(closes, cfg.bbPeriod),
  };
}

// ---------- regime ----------
function detectRegime(ind, i, cfg) {
  const { emaFast, emaSlow, emaTrend, atrArr, closes } = ind;
  if (emaFast[i] == null || emaSlow[i] == null || emaTrend[i] == null || atrArr[i] == null) return null;
  const spread = (emaFast[i] - emaSlow[i]) / closes[i];
  const above = closes[i] > emaTrend[i];
  const strong = Math.abs(spread) > cfg.trendThreshold;
  if (strong && spread > 0 && above) return "TREND_UP";
  if (strong && spread < 0 && !above) return "TREND_DOWN";
  return "RANGE";
}

// ---------- base technical signal (regime-gated) ----------
// Returns { target, regime, baseConv, note }.
function baseSignal(ind, i, cfg, position) {
  const regime = detectRegime(ind, i, cfg);
  if (!regime) return { target: position, regime, baseConv: 0, note: "指标预热中" };
  const close = ind.closes[i];
  const rsiV = ind.rsiArr[i];
  const mid = ind.smaMid[i], sd = ind.std[i];
  const fast = ind.emaFast[i], slow = ind.emaSlow[i];
  const fastP = ind.emaFast[i - 1], slowP = ind.emaSlow[i - 1];
  const spread = Math.abs((fast - slow) / close);

  if (regime === "TREND_UP") {
    const crossUp = fastP != null && slowP != null && fastP <= slowP && fast > slow;
    if (position !== "LONG" && (crossUp || (fast > slow && rsiV != null && rsiV > 50)))
      return { target: "LONG", regime, baseConv: clamp(0.45 + spread * 35, 0.45, 0.85), note: `上升趋势：EMA${cfg.emaFast}>${cfg.emaSlow} 且价格站上 EMA${cfg.emaTrend}，顺势做多` };
    if (position === "SHORT") return { target: "FLAT", regime, baseConv: 0, note: "状态转为上升趋势，平空" };
    return { target: position, regime, baseConv: 0, note: "持多，跟随上升趋势" };
  }
  if (regime === "TREND_DOWN") {
    const crossDn = fastP != null && slowP != null && fastP >= slowP && fast < slow;
    if (cfg.allowShort && position !== "SHORT" && (crossDn || (fast < slow && rsiV != null && rsiV < 50)))
      return { target: "SHORT", regime, baseConv: clamp(0.45 + spread * 35, 0.45, 0.85), note: `下降趋势：EMA${cfg.emaFast}<${cfg.emaSlow} 且价格跌破 EMA${cfg.emaTrend}，顺势做空` };
    if (position === "LONG") return { target: "FLAT", regime, baseConv: 0, note: "状态转为下降趋势，平多" };
    if (!cfg.allowShort && position !== "FLAT") return { target: "FLAT", regime, baseConv: 0, note: "下降趋势且禁止做空，离场观望" };
    return { target: position, regime, baseConv: 0, note: "持空，跟随下降趋势" };
  }
  // RANGE -> mean reversion
  if (mid != null && sd != null && rsiV != null) {
    const lower = mid - cfg.bbMult * sd, upper = mid + cfg.bbMult * sd;
    const width = (upper - lower) || 1;
    if (position === "FLAT") {
      if (close <= lower && rsiV < cfg.rsiOversold)
        return { target: "LONG", regime, baseConv: clamp(0.4 + (lower - close) / width + 0.2, 0.4, 0.75), note: `震荡区间：触布林下轨(${lower.toFixed(0)}) 且 RSI ${rsiV.toFixed(0)} 超卖，均值回归做多` };
      if (cfg.allowShort && close >= upper && rsiV > cfg.rsiOverbought)
        return { target: "SHORT", regime, baseConv: clamp(0.4 + (close - upper) / width + 0.2, 0.4, 0.75), note: `震荡区间：触布林上轨(${upper.toFixed(0)}) 且 RSI ${rsiV.toFixed(0)} 超买，均值回归做空` };
    } else if (position === "LONG" && close >= mid) {
      return { target: "FLAT", regime, baseConv: 0, note: `回归中轨(${mid.toFixed(0)})，多单止盈` };
    } else if (position === "SHORT" && close <= mid) {
      return { target: "FLAT", regime, baseConv: 0, note: `回归中轨(${mid.toFixed(0)})，空单止盈` };
    }
  }
  return { target: position, regime, baseConv: 0, note: "震荡区间，等待触及布林带边缘" };
}

// ---------- Analyst Council: fuse orthogonal factors into a conviction ----------
const COUNCIL_WEIGHTS = { momentum: 0.16, sentiment: 0.18, funding: 0.16, crowd: 0.12 };

function councilDecision(ind, i, cfg, position, factorsAt) {
  const base = baseSignal(ind, i, cfg, position);
  // Holds / exits don't need a conviction vote.
  if (base.target === position || base.target === "FLAT")
    return { ...base, conviction: null, sizeMult: 0, council: [], vetoed: false };

  const sideSign = base.target === "LONG" ? 1 : -1;
  const rsiV = ind.rsiArr[i];
  const atrPct = ind.atrArr[i] != null ? ind.atrArr[i] / ind.closes[i] : 0;

  // Momentum vote (bullishness from RSI position).
  const momBull = rsiV != null ? clamp((rsiV - 50) / 25, -1, 1) : 0;
  const momentum = { vote: momBull, note: `动量 RSI ${rsiV != null ? rsiV.toFixed(0) : "—"}` };

  // External orthogonal factors (contrarian models live in factors.js).
  const useF = cfg.useFactors !== false && factorsAt;
  const sentiment = useF ? fearGreedVote(factorsAt.fearGreed) : { vote: 0, note: "情绪因子未启用" };
  const funding = useF ? fundingVote(factorsAt.funding) : { vote: 0, note: "资金因子未启用" };
  const crowd = useF ? longShortVote(factorsAt.longShort) : { vote: 0, note: "结构因子未启用" };

  const defs = [
    { name: "动量", weight: COUNCIL_WEIGHTS.momentum, ...momentum },
    { name: "情绪", weight: COUNCIL_WEIGHTS.sentiment, ...sentiment },
    { name: "资金", weight: COUNCIL_WEIGHTS.funding, ...funding },
    { name: "结构", weight: COUNCIL_WEIGHTS.crowd, ...crowd },
  ];

  let conviction = base.baseConv;
  const council = defs.map((d) => {
    const agree = d.vote * sideSign; // [-1..1]: does this factor support the trade?
    conviction += d.weight * agree;
    return { name: d.name, note: d.note, weight: d.weight, agree: +agree.toFixed(2) };
  });
  // Volatility penalty: extreme ATR widens risk -> trim conviction.
  const volPenalty = clamp((atrPct - 0.02) * 4, 0, 0.2);
  conviction = clamp(conviction - volPenalty, 0, 1);

  const vetoed = conviction < cfg.minConviction;
  // Size multiplier scales risk with conviction (0.5x..1.4x), 0 if vetoed.
  const sizeMult = vetoed ? 0 : clamp(0.5 + conviction, 0.5, 1.4);

  const supportN = council.filter((c) => c.agree > 0.1).length;
  const reason = vetoed
    ? `${base.note}｜议会置信度 ${(conviction * 100).toFixed(0)}% < 阈值，因子分歧，放弃入场`
    : `${base.note}｜分析师议会置信度 ${(conviction * 100).toFixed(0)}%（${supportN}/4 因子支持），仓位×${sizeMult.toFixed(2)}`;

  return { ...base, conviction, sizeMult, council, vetoed, reason };
}

// ---------- defaults ----------
const DEFAULT_CFG = {
  emaFast: 12, emaSlow: 26, emaTrend: 50,
  rsiPeriod: 14, atrPeriod: 14, bbPeriod: 20, bbMult: 2,
  trendThreshold: 0.004, rsiOversold: 35, rsiOverbought: 65,
  riskPerTrade: 0.02, atrStopMult: 2.5, maxLeverage: 3,
  allowShort: true, useFactors: true, minConviction: 0.35,
  feeBps: 5, startBalance: 10000,
};

const BARS_PER_YEAR = { "15m": 4 * 24 * 365, "1h": 24 * 365, "4h": 6 * 365, "1d": 365 };

// ---------- paper-trade simulation ----------
function simulate(candles, userCfg, factorCtx, interval = "1h") {
  const cfg = { ...DEFAULT_CFG, ...(userCfg || {}) };
  const ind = computeIndicators(candles, cfg);
  const pair = "BTC/USDT";
  const fee = (n) => (n * cfg.feeBps) / 10000;

  let balance = cfg.startBalance, position = "FLAT", qty = 0, entryPrice = 0, stop = 0;
  const trades = [], equity = [];
  let exposureBars = 0;

  const factorsAt = (ts) =>
    factorCtx
      ? { fearGreed: factorCtx.fearGreedAt(ts), funding: factorCtx.fundingAt(ts), longShort: factorCtx.longShortAt(ts) }
      : null;

  const close = (i, price, prefix) => {
    const dir = position === "LONG" ? 1 : -1;
    const pnl = dir * (price - entryPrice) * qty - fee(price * qty);
    balance += pnl;
    trades.push({ ts: candles[i].timestamp, pair, side: position === "LONG" ? "CLOSE_LONG" : "CLOSE_SHORT", action: "CLOSE", price, qty, notional: price * qty, realized_pnl: pnl, balance_after: balance, regime: null, conviction: null, reason: `${prefix}｜平${position === "LONG" ? "多" : "空"} @ ${price.toFixed(1)}，盈亏 ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}` });
    position = "FLAT"; qty = 0; entryPrice = 0; stop = 0;
  };
  const open = (i, price, target, regime, reason, conviction, sizeMult, council) => {
    const atrV = ind.atrArr[i];
    if (atrV == null || atrV <= 0) return;
    const stopDist = cfg.atrStopMult * atrV;
    let size = (balance * cfg.riskPerTrade * sizeMult) / stopDist;
    const maxNotional = balance * cfg.maxLeverage;
    if (size * price > maxNotional) size = maxNotional / price;
    if (size <= 0) return;
    qty = size; entryPrice = price; position = target;
    stop = target === "LONG" ? price - stopDist : price + stopDist;
    balance -= fee(price * qty);
    trades.push({ ts: candles[i].timestamp, pair, side: target, action: "OPEN", price, qty, notional: price * qty, realized_pnl: 0, balance_after: balance, regime, conviction, reason, council });
  };

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i], price = c.close;
    if (position === "LONG" && c.low <= stop) close(i, stop, `风控：触发止损 @ ${stop.toFixed(1)}`);
    else if (position === "SHORT" && c.high >= stop) close(i, stop, `风控：触发止损 @ ${stop.toFixed(1)}`);

    const d = councilDecision(ind, i, cfg, position, factorsAt(c.timestamp));
    if (d.target !== position) {
      if (position !== "FLAT") close(i, price, "信号反转");
      if (d.target !== "FLAT" && !d.vetoed) open(i, price, d.target, d.regime, d.reason, d.conviction, d.sizeMult, d.council);
    }

    let unreal = 0;
    if (position === "LONG") unreal = (price - entryPrice) * qty;
    else if (position === "SHORT") unreal = (entryPrice - price) * qty;
    if (position !== "FLAT") exposureBars++;
    equity.push({ ts: c.timestamp, equity: balance + unreal, price });
  }
  if (position !== "FLAT" && candles.length) close(candles.length - 1, candles[candles.length - 1].close, "回测结束平仓");

  const closes = trades.filter((t) => t.action === "CLOSE");
  const analytics = computeAnalytics({
    equity, closes, startBalance: cfg.startBalance,
    barsPerYear: BARS_PER_YEAR[interval] || 24 * 365,
    exposureBars, totalBars: candles.length - 1,
  });
  return { cfg, trades, equity, summary: analytics, indicators: ind };
}

// ---------- live "what would the agent do now" ----------
function liveSignal(candles, cfg, factorsSnapshot) {
  const c = { ...DEFAULT_CFG, ...(cfg || {}) };
  const ind = computeIndicators(candles, c);
  const i = candles.length - 1;
  const d = councilDecision(ind, i, c, "FLAT", factorsSnapshot || null);
  return {
    regime: d.regime, signal: d.target, conviction: d.conviction, vetoed: d.vetoed,
    reason: d.reason || d.note, council: d.council || [],
    indicators: {
      price: ind.closes[i], emaFast: ind.emaFast[i], emaSlow: ind.emaSlow[i], emaTrend: ind.emaTrend[i],
      rsi: ind.rsiArr[i], atr: ind.atrArr[i], bbMid: ind.smaMid[i], bbStd: ind.std[i],
    },
  };
}

module.exports = { simulate, liveSignal, computeIndicators, detectRegime, baseSignal, councilDecision, DEFAULT_CFG, BARS_PER_YEAR };
