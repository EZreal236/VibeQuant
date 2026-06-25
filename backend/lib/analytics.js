// Institutional-grade performance analytics computed from the equity curve and
// the realized trade list. All inputs are plain arrays so this works the same
// for backtests and the live forward account.

function std(xs) {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
}

// equity: [{ ts, equity, price }] (chronological)
// closes: realized CLOSE trades with { realized_pnl }
// barsPerYear: annualization factor for the candle interval
function computeAnalytics({ equity, closes, startBalance, barsPerYear = 24 * 365, exposureBars, totalBars }) {
  const eqVals = equity.map((e) => e.equity);
  const end = eqVals.length ? eqVals[eqVals.length - 1] : startBalance;

  // Period returns
  const rets = [];
  for (let i = 1; i < eqVals.length; i++) rets.push((eqVals[i] - eqVals[i - 1]) / eqVals[i - 1]);
  const meanR = rets.length ? rets.reduce((a, b) => a + b, 0) / rets.length : 0;
  const sd = std(rets);
  const downside = std(rets.filter((r) => r < 0).map((r) => r));
  const ann = Math.sqrt(barsPerYear);
  const sharpe = sd > 0 ? (meanR / sd) * ann : 0;
  const sortino = downside > 0 ? (meanR / downside) * ann : 0;

  // Drawdown
  let peak = -Infinity, maxDD = 0;
  for (const v of eqVals) { peak = Math.max(peak, v); maxDD = Math.max(maxDD, (peak - v) / peak); }

  // Trade stats
  const wins = closes.filter((t) => t.realized_pnl > 0);
  const losses = closes.filter((t) => t.realized_pnl < 0);
  const grossWin = wins.reduce((a, t) => a + t.realized_pnl, 0);
  const grossLoss = Math.abs(losses.reduce((a, t) => a + t.realized_pnl, 0));
  const winRate = closes.length ? (wins.length / closes.length) * 100 : 0;
  const avgWin = wins.length ? grossWin / wins.length : 0;
  const avgLoss = losses.length ? grossLoss / losses.length : 0;
  const profitFactor = grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? Infinity : 0;
  const payoff = avgLoss > 0 ? avgWin / avgLoss : 0;

  // Streaks
  let curW = 0, curL = 0, maxW = 0, maxL = 0;
  for (const t of closes) {
    if (t.realized_pnl > 0) { curW++; curL = 0; maxW = Math.max(maxW, curW); }
    else if (t.realized_pnl < 0) { curL++; curW = 0; maxL = Math.max(maxL, curL); }
  }

  // Benchmark: buy & hold over the same window
  const p0 = equity.length ? equity[0].price : 0;
  const pN = equity.length ? equity[equity.length - 1].price : 0;
  const hodlPct = p0 > 0 ? ((pN - p0) / p0) * 100 : 0;
  const stratPct = ((end - startBalance) / startBalance) * 100;

  return {
    end_balance: end,
    pnl_pct: stratPct,
    hodl_pct: hodlPct,
    alpha_pct: stratPct - hodlPct,
    max_drawdown_pct: maxDD * 100,
    sharpe,
    sortino,
    win_rate: winRate,
    profit_factor: profitFactor === Infinity ? 99.99 : profitFactor,
    payoff_ratio: payoff,
    avg_win: avgWin,
    avg_loss: avgLoss,
    total_trades: closes.length,
    win_trades: wins.length,
    loss_trades: losses.length,
    max_win_streak: maxW,
    max_loss_streak: maxL,
    exposure_pct: totalBars ? (exposureBars / totalBars) * 100 : 0,
  };
}

module.exports = { computeAnalytics };
