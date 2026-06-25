// Autonomous adaptive trading-agent engine.
// Pure functions: indicators -> regime detection -> signal -> paper-trade simulation.
// No external deps so it runs identically in backtest and live snapshot mode.

function ema(values, period) {
  const k = 2 / (period + 1);
  const out = new Array(values.length).fill(null);
  let prev;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (i === 0) {
      prev = v;
    } else {
      prev = v * k + prev * (1 - k);
    }
    if (i >= period - 1) out[i] = prev;
  }
  return out;
}

function rsi(closes, period = 14) {
  const out = new Array(closes.length).fill(null);
  let gain = 0;
  let loss = 0;
  for (let i = 1; i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    const up = Math.max(diff, 0);
    const dn = Math.max(-diff, 0);
    if (i <= period) {
      gain += up;
      loss += dn;
      if (i === period) {
        gain /= period;
        loss /= period;
        out[i] = loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
      }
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
    if (i === 0) {
      trs.push(c.high - c.low);
    } else {
      const p = candles[i - 1].close;
      trs.push(Math.max(c.high - c.low, Math.abs(c.high - p), Math.abs(c.low - p)));
    }
    if (i >= period - 1) {
      let sum = 0;
      for (let j = i - period + 1; j <= i; j++) sum += trs[j];
      out[i] = sum / period;
    }
  }
  return out;
}

// Stddev of closes over a trailing window -> Bollinger / regime width.
function rollingStd(values, period) {
  const out = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    let mean = 0;
    for (let j = i - period + 1; j <= i; j++) mean += values[j];
    mean /= period;
    let v = 0;
    for (let j = i - period + 1; j <= i; j++) v += (values[j] - mean) ** 2;
    out[i] = Math.sqrt(v / period);
  }
  return out;
}

// Compute the full indicator stack aligned to the candle array.
function computeIndicators(candles, cfg) {
  const closes = candles.map((c) => c.close);
  const emaFast = ema(closes, cfg.emaFast);
  const emaSlow = ema(closes, cfg.emaSlow);
  const emaTrend = ema(closes, cfg.emaTrend);
  const rsiArr = rsi(closes, cfg.rsiPeriod);
  const atrArr = atr(candles, cfg.atrPeriod);
  const smaMid = ema(closes, cfg.bbPeriod);
  const std = rollingStd(closes, cfg.bbPeriod);
  return { closes, emaFast, emaSlow, emaTrend, rsiArr, atrArr, smaMid, std };
}

// Classify market regime at index i: TREND_UP / TREND_DOWN / RANGE.
function detectRegime(ind, i, cfg) {
  const { emaFast, emaSlow, emaTrend, atrArr, closes } = ind;
  if (
    emaFast[i] == null ||
    emaSlow[i] == null ||
    emaTrend[i] == null ||
    atrArr[i] == null
  )
    return null;
  const spread = (emaFast[i] - emaSlow[i]) / closes[i];
  // ATR as % of price gauges volatility/trend strength.
  const atrPct = atrArr[i] / closes[i];
  const aboveTrend = closes[i] > emaTrend[i];
  const strongTrend = Math.abs(spread) > cfg.trendThreshold;
  if (strongTrend && spread > 0 && aboveTrend) return "TREND_UP";
  if (strongTrend && spread < 0 && !aboveTrend) return "TREND_DOWN";
  return "RANGE";
}

// Decide the desired position for index i given current position.
// Returns { target: 'LONG'|'SHORT'|'FLAT', reason, regime }.
function decide(ind, i, cfg, position) {
  const regime = detectRegime(ind, i, cfg);
  if (!regime) return { target: position, reason: "warming up indicators", regime };

  const close = ind.closes[i];
  const rsiV = ind.rsiArr[i];
  const mid = ind.smaMid[i];
  const std = ind.std[i];
  const fast = ind.emaFast[i];
  const slow = ind.emaSlow[i];
  const fastPrev = ind.emaFast[i - 1];
  const slowPrev = ind.emaSlow[i - 1];

  if (regime === "TREND_UP") {
    // Trend-following: ride momentum, enter on pullback completion.
    const crossUp = fastPrev != null && slowPrev != null && fastPrev <= slowPrev && fast > slow;
    if (position !== "LONG" && (crossUp || (fast > slow && rsiV != null && rsiV > 50))) {
      return {
        target: "LONG",
        regime,
        reason: `Uptrend regime (EMA${cfg.emaFast}>${cfg.emaSlow}, price above EMA${cfg.emaTrend}). RSI ${rsiV?.toFixed(0)} confirms momentum → go LONG with the trend.`,
      };
    }
    if (position === "SHORT") {
      return { target: "FLAT", regime, reason: "Regime flipped to uptrend → cover SHORT." };
    }
    return { target: position, regime, reason: "Holding with uptrend." };
  }

  if (regime === "TREND_DOWN") {
    const crossDn = fastPrev != null && slowPrev != null && fastPrev >= slowPrev && fast < slow;
    if (cfg.allowShort && position !== "SHORT" && (crossDn || (fast < slow && rsiV != null && rsiV < 50))) {
      return {
        target: "SHORT",
        regime,
        reason: `Downtrend regime (EMA${cfg.emaFast}<${cfg.emaSlow}, price below EMA${cfg.emaTrend}). RSI ${rsiV?.toFixed(0)} weak → go SHORT with the trend.`,
      };
    }
    if (position === "LONG") {
      return { target: "FLAT", regime, reason: "Regime flipped to downtrend → exit LONG." };
    }
    if (!cfg.allowShort && position !== "FLAT") {
      return { target: "FLAT", regime, reason: "Downtrend & shorting disabled → move to cash." };
    }
    return { target: position, regime, reason: "Holding with downtrend." };
  }

  // RANGE → mean reversion around Bollinger bands.
  if (mid != null && std != null && rsiV != null) {
    const lower = mid - cfg.bbMult * std;
    const upper = mid + cfg.bbMult * std;
    if (position === "FLAT") {
      if (close <= lower && rsiV < cfg.rsiOversold) {
        return {
          target: "LONG",
          regime,
          reason: `Range regime. Price tagged lower Bollinger (${lower.toFixed(0)}) with RSI ${rsiV.toFixed(0)} oversold → mean-reversion LONG.`,
        };
      }
      if (cfg.allowShort && close >= upper && rsiV > cfg.rsiOverbought) {
        return {
          target: "SHORT",
          regime,
          reason: `Range regime. Price tagged upper Bollinger (${upper.toFixed(0)}) with RSI ${rsiV.toFixed(0)} overbought → mean-reversion SHORT.`,
        };
      }
    } else if (position === "LONG" && close >= mid) {
      return { target: "FLAT", regime, reason: `Range LONG reverted to mean (${mid.toFixed(0)}) → take profit.` };
    } else if (position === "SHORT" && close <= mid) {
      return { target: "FLAT", regime, reason: `Range SHORT reverted to mean (${mid.toFixed(0)}) → take profit.` };
    }
  }
  return { target: position, regime, reason: "Range — waiting for a band tag." };
}

const DEFAULT_CFG = {
  emaFast: 12,
  emaSlow: 26,
  emaTrend: 50,
  rsiPeriod: 14,
  atrPeriod: 14,
  bbPeriod: 20,
  bbMult: 2,
  trendThreshold: 0.004,
  rsiOversold: 35,
  rsiOverbought: 65,
  riskPerTrade: 0.02, // fraction of equity risked per trade (ATR-based sizing)
  atrStopMult: 2.5, // stop distance in ATR units
  allowShort: true,
  feeBps: 5, // taker fee per side, basis points
  startBalance: 10000,
};

// Walk the candles and simulate the agent's paper trading.
function simulate(candles, userCfg) {
  const cfg = { ...DEFAULT_CFG, ...(userCfg || {}) };
  const ind = computeIndicators(candles, cfg);
  const pair = "BTC/USDT";

  let balance = cfg.startBalance;
  let position = "FLAT"; // FLAT / LONG / SHORT
  let qty = 0;
  let entryPrice = 0;
  let stop = 0;
  const trades = [];
  const equity = [];
  let peakEquity = balance;
  let maxDD = 0;
  const returns = [];
  let lastEquity = balance;

  const fee = (notional) => (notional * cfg.feeBps) / 10000;

  const closePosition = (i, price, reasonPrefix) => {
    const dir = position === "LONG" ? 1 : -1;
    const pnl = dir * (price - entryPrice) * qty - fee(price * qty);
    balance += pnl + entryPrice * qty * 0; // margin model: realized PnL added to balance
    // For a cash-settled paper model, equity = balance (we book notional separately).
    const side = position === "LONG" ? "CLOSE_LONG" : "CLOSE_SHORT";
    trades.push({
      ts: candles[i].timestamp,
      pair,
      side,
      action: "CLOSE",
      price,
      qty,
      notional: price * qty,
      realized_pnl: pnl,
      balance_after: balance,
      regime: null,
      reason: `${reasonPrefix} | exit ${position} @ ${price.toFixed(1)}, PnL ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}`,
    });
    position = "FLAT";
    qty = 0;
    entryPrice = 0;
    stop = 0;
  };

  const openPosition = (i, price, target, regime, reason) => {
    const atrV = ind.atrArr[i];
    if (atrV == null || atrV <= 0) return;
    const stopDist = cfg.atrStopMult * atrV;
    const riskCapital = balance * cfg.riskPerTrade;
    let size = riskCapital / stopDist; // units of BTC
    // Cap leverage so notional <= balance * maxLeverage.
    const maxNotional = balance * (cfg.maxLeverage || 3);
    if (size * price > maxNotional) size = maxNotional / price;
    if (size <= 0) return;
    qty = size;
    entryPrice = price;
    position = target;
    stop = target === "LONG" ? price - stopDist : price + stopDist;
    balance -= fee(price * qty);
    trades.push({
      ts: candles[i].timestamp,
      pair,
      side: target,
      action: "OPEN",
      price,
      qty,
      notional: price * qty,
      realized_pnl: 0,
      balance_after: balance,
      regime,
      reason,
    });
  };

  for (let i = 1; i < candles.length; i++) {
    const c = candles[i];
    const price = c.close;

    // 1) Risk management first: stop-loss check using candle extremes.
    if (position === "LONG" && c.low <= stop) {
      closePosition(i, stop, `Risk: stop-loss hit @ ${stop.toFixed(1)}`);
    } else if (position === "SHORT" && c.high >= stop) {
      closePosition(i, stop, `Risk: stop-loss hit @ ${stop.toFixed(1)}`);
    }

    // 2) Strategy decision.
    const { target, reason, regime } = decide(ind, i, cfg, position);
    if (target !== position) {
      if (position !== "FLAT") closePosition(i, price, "Signal change");
      if (target !== "FLAT") openPosition(i, price, target, regime, reason);
    }

    // 3) Mark-to-market equity.
    let unreal = 0;
    if (position === "LONG") unreal = (price - entryPrice) * qty;
    else if (position === "SHORT") unreal = (entryPrice - price) * qty;
    const eq = balance + unreal;
    equity.push({ ts: c.timestamp, equity: eq, price });
    peakEquity = Math.max(peakEquity, eq);
    const dd = (peakEquity - eq) / peakEquity;
    maxDD = Math.max(maxDD, dd);
    returns.push((eq - lastEquity) / lastEquity);
    lastEquity = eq;
  }

  // Close any open position at the last price.
  if (position !== "FLAT" && candles.length) {
    closePosition(candles.length - 1, candles[candles.length - 1].close, "End of window");
  }

  const endBalance = balance;
  const closes = trades.filter((t) => t.action === "CLOSE");
  const wins = closes.filter((t) => t.realized_pnl > 0).length;
  const winRate = closes.length ? wins / closes.length : 0;
  const meanR = returns.length ? returns.reduce((a, b) => a + b, 0) / returns.length : 0;
  const varR = returns.length
    ? returns.reduce((a, b) => a + (b - meanR) ** 2, 0) / returns.length
    : 0;
  const sharpe = varR > 0 ? (meanR / Math.sqrt(varR)) * Math.sqrt(365 * 24) : 0; // hourly-ish annualization

  return {
    cfg,
    trades,
    equity,
    summary: {
      start_balance: cfg.startBalance,
      end_balance: endBalance,
      pnl_pct: ((endBalance - cfg.startBalance) / cfg.startBalance) * 100,
      max_drawdown_pct: maxDD * 100,
      win_rate: winRate * 100,
      total_trades: closes.length,
      sharpe,
    },
    indicators: ind,
  };
}

// Live decision for the most recent candle (no trade execution) — used for the
// "what would the agent do right now" panel.
function liveSignal(candles, userCfg) {
  const cfg = { ...DEFAULT_CFG, ...(userCfg || {}) };
  const ind = computeIndicators(candles, cfg);
  const i = candles.length - 1;
  const regime = detectRegime(ind, i, cfg);
  const d = decide(ind, i, cfg, "FLAT");
  return {
    regime,
    signal: d.target,
    reason: d.reason,
    indicators: {
      price: ind.closes[i],
      emaFast: ind.emaFast[i],
      emaSlow: ind.emaSlow[i],
      emaTrend: ind.emaTrend[i],
      rsi: ind.rsiArr[i],
      atr: ind.atrArr[i],
      bbMid: ind.smaMid[i],
      bbStd: ind.std[i],
    },
  };
}

module.exports = { simulate, liveSignal, computeIndicators, DEFAULT_CFG };
