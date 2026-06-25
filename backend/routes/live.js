const { Router } = require("express");
const { dbQuery } = require("@surf-ai/sdk/db");
const { tick, loadAccount, initAccount } = require("../lib/live");
const { computeAnalytics } = require("../lib/analytics");
const { BARS_PER_YEAR } = require("../lib/strategy");

const router = Router();

async function buildState() {
  let acc = await loadAccount();
  if (!acc) acc = await initAccount();
  const { rows: trades } = await dbQuery("SELECT * FROM live_trades ORDER BY ts DESC, id DESC LIMIT 200");
  const { rows: equityDesc } = await dbQuery("SELECT ts, equity, price FROM live_equity ORDER BY ts ASC");
  const closes = trades.filter((t) => t.action === "CLOSE");
  const analytics = equityDesc.length
    ? computeAnalytics({
        equity: equityDesc.map((e) => ({ ts: e.ts, equity: e.equity, price: e.price })),
        closes,
        startBalance: acc.start_balance,
        barsPerYear: BARS_PER_YEAR[acc.interval] || 24 * 365,
        exposureBars: 0,
        totalBars: equityDesc.length,
      })
    : null;
  const lastPrice = equityDesc.length ? equityDesc[equityDesc.length - 1].price : acc.entry_price;
  let unreal = 0;
  if (acc.position === "LONG") unreal = (lastPrice - acc.entry_price) * acc.qty;
  else if (acc.position === "SHORT") unreal = (acc.entry_price - lastPrice) * acc.qty;
  return { account: acc, equity: equityDesc, trades, analytics, unrealized: unreal, equityNow: acc.balance + unreal };
}

// GET /api/live — advance the account (catch-up tick) then return full state.
router.get("/", async (_req, res) => {
  try {
    try { await tick(); } catch (e) { /* rate-limit tolerant: serve last state */ void e; }
    res.json(await buildState());
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/live/tick — force an advance (manual / cron-style).
router.post("/tick", async (_req, res) => {
  try {
    const r = await tick();
    res.json({ booked: r.booked, ...(await buildState()) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// POST /api/live/reset — restart the live account (optionally reconfigure).
router.post("/reset", async (req, res) => {
  try {
    const acc = await initAccount(req.body || {});
    await tick().catch(() => {});
    res.json({ account: acc, ...(await buildState()) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
