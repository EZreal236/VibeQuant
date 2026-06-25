const { Router } = require("express");
const { dbQuery } = require("@surf-ai/sdk/db");
const { getCandles } = require("../lib/market");
const { buildFactorContext } = require("../lib/factors");
const { simulate, DEFAULT_CFG } = require("../lib/strategy");

const router = Router();
const tsToDate = (sec) => new Date(sec * 1000);

// POST /api/agent/run — backtest the multi-factor agent over historical candles.
router.post("/run", async (req, res) => {
  try {
    const { pair = "BTCUSDT", interval = "1h", exchange = "binance", limit = 500, config = {} } = req.body || {};
    const { candles, pair: niceName } = await getCandles({
      pair, interval, exchange, limit: Math.min(Number(limit) || 500, 1000),
    });
    if (candles.length < 80) return res.status(400).json({ error: "历史 K 线不足，无法运行 Agent。" });

    // Build the aligned multi-factor context covering the candle window.
    const fromSec = candles[0].timestamp;
    let factorCtx = null;
    if (config.useFactors !== false) {
      try { factorCtx = await buildFactorContext({ pair, exchange, interval, fromSec }); } catch { factorCtx = null; }
    }

    const result = simulate(candles, config, factorCtx, interval);
    const s = result.summary;
    const { rows: runRows } = await dbQuery(
      `INSERT INTO agent_runs
       (pair, exchange, interval, config, start_balance, end_balance, pnl_pct, max_drawdown_pct, win_rate, total_trades, sharpe, analytics, candle_from, candle_to)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING *`,
      [niceName, exchange, interval, JSON.stringify(result.cfg), result.cfg.startBalance,
       s.end_balance, s.pnl_pct, s.max_drawdown_pct, s.win_rate, s.total_trades, s.sharpe, JSON.stringify(s),
       tsToDate(candles[0].timestamp), tsToDate(candles[candles.length - 1].timestamp)]
    );
    const run = runRows[0];

    for (const t of result.trades) {
      await dbQuery(
        `INSERT INTO trades (run_id, ts, pair, side, action, price, qty, notional, realized_pnl, balance_after, regime, conviction, reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)`,
        [run.id, tsToDate(t.ts), t.pair, t.side, t.action, t.price, t.qty, t.notional, t.realized_pnl, t.balance_after, t.regime, t.conviction ?? null, t.reason]
      );
    }
    const eq = result.equity;
    const step = Math.max(1, Math.ceil(eq.length / 300));
    for (let i = 0; i < eq.length; i += step) {
      await dbQuery(`INSERT INTO equity_points (run_id, ts, equity, price) VALUES ($1,$2,$3,$4)`,
        [run.id, tsToDate(eq[i].ts), eq[i].equity, eq[i].price]);
    }

    res.json({ run, summary: s, analytics: s });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get("/runs", async (_req, res) => {
  try {
    const { rows } = await dbQuery(`SELECT * FROM agent_runs ORDER BY created_at DESC LIMIT 50`);
    res.json(rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get("/run/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { rows: runRows } = await dbQuery(`SELECT * FROM agent_runs WHERE id=$1`, [id]);
    if (!runRows.length) return res.status(404).json({ error: "Run not found" });
    const { rows: trades } = await dbQuery(`SELECT * FROM trades WHERE run_id=$1 ORDER BY ts ASC, id ASC`, [id]);
    const { rows: equity } = await dbQuery(`SELECT ts, equity, price FROM equity_points WHERE run_id=$1 ORDER BY ts ASC`, [id]);
    res.json({ run: runRows[0], trades, equity });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

router.get("/defaults", (_req, res) => res.json(DEFAULT_CFG));

module.exports = router;
