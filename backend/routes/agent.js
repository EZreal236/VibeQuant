const { Router } = require("express");
const { dbQuery } = require("@surf-ai/sdk/db");
const { getCandles } = require("../lib/market");
const { simulate, DEFAULT_CFG } = require("../lib/strategy");

const router = Router();

const tsToDate = (sec) => new Date(sec * 1000);

// POST /api/agent/run
// Body: { pair, interval, exchange, limit, config:{...overrides} }
// Runs the adaptive agent over historical candles as a paper-trading session,
// persists the run + every trade + the equity curve, returns a full summary.
router.post("/run", async (req, res) => {
  try {
    const {
      pair = "BTCUSDT",
      interval = "1h",
      exchange = "binance",
      limit = 500,
      config = {},
    } = req.body || {};

    const { candles, pair: niceName } = await getCandles({
      pair,
      interval,
      exchange,
      limit: Math.min(Number(limit) || 500, 1000),
    });
    if (candles.length < 80) {
      return res.status(400).json({ error: "Not enough candle history to run the agent." });
    }

    const result = simulate(candles, config);
    const s = result.summary;
    const candleFrom = tsToDate(candles[0].timestamp);
    const candleTo = tsToDate(candles[candles.length - 1].timestamp);

    const { rows: runRows } = await dbQuery(
      `INSERT INTO agent_runs
       (pair, exchange, interval, config, start_balance, end_balance, pnl_pct,
        max_drawdown_pct, win_rate, total_trades, sharpe, candle_from, candle_to)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
       RETURNING *`,
      [
        niceName,
        exchange,
        interval,
        JSON.stringify(result.cfg),
        s.start_balance,
        s.end_balance,
        s.pnl_pct,
        s.max_drawdown_pct,
        s.win_rate,
        s.total_trades,
        s.sharpe,
        candleFrom,
        candleTo,
      ]
    );
    const run = runRows[0];

    // Persist trades.
    for (const t of result.trades) {
      await dbQuery(
        `INSERT INTO trades
         (run_id, ts, pair, side, action, price, qty, notional, realized_pnl, balance_after, regime, reason)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [
          run.id,
          tsToDate(t.ts),
          t.pair,
          t.side,
          t.action,
          t.price,
          t.qty,
          t.notional,
          t.realized_pnl,
          t.balance_after,
          t.regime,
          t.reason,
        ]
      );
    }

    // Persist a downsampled equity curve (<=300 points) to keep payloads light.
    const eq = result.equity;
    const step = Math.max(1, Math.ceil(eq.length / 300));
    for (let i = 0; i < eq.length; i += step) {
      const p = eq[i];
      await dbQuery(
        `INSERT INTO equity_points (run_id, ts, equity, price) VALUES ($1,$2,$3,$4)`,
        [run.id, tsToDate(p.ts), p.equity, p.price]
      );
    }

    res.json({ run, summary: s, trades: result.trades });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/agent/runs — list recent runs.
router.get("/runs", async (_req, res) => {
  try {
    const { rows } = await dbQuery(
      `SELECT * FROM agent_runs ORDER BY created_at DESC LIMIT 50`
    );
    res.json(rows);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/agent/run/:id — one run with its trades + equity curve.
router.get("/run/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);
    const { rows: runRows } = await dbQuery(`SELECT * FROM agent_runs WHERE id=$1`, [id]);
    if (!runRows.length) return res.status(404).json({ error: "Run not found" });
    const { rows: trades } = await dbQuery(
      `SELECT * FROM trades WHERE run_id=$1 ORDER BY ts ASC, id ASC`,
      [id]
    );
    const { rows: equity } = await dbQuery(
      `SELECT ts, equity, price FROM equity_points WHERE run_id=$1 ORDER BY ts ASC`,
      [id]
    );
    res.json({ run: runRows[0], trades, equity });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// GET /api/agent/defaults — expose default strategy config for the UI.
router.get("/defaults", (_req, res) => res.json(DEFAULT_CFG));

module.exports = router;
