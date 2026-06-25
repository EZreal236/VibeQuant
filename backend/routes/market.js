const { Router } = require("express");
const { getCandles, getTicker, getFearGreed, getFunding } = require("../lib/market");
const { buildFactorContext } = require("../lib/factors");
const { liveSignal } = require("../lib/strategy");

const router = Router();

// GET /api/market?pair=BTCUSDT&interval=1h
// Live market snapshot + the agent's current multi-factor decision.
router.get("/", async (req, res) => {
  try {
    const pair = req.query.pair || "BTCUSDT";
    const interval = req.query.interval || "1h";
    const exchange = req.query.exchange || "binance";

    const [{ candles }, ticker, fg, funding] = await Promise.all([
      getCandles({ pair, interval, exchange, limit: 300 }),
      getTicker({ pair, exchange }),
      getFearGreed(),
      getFunding({ pair, exchange }),
    ]);

    // Pull the latest crowd-positioning factor for the council snapshot.
    let factorSnap = { fearGreed: fg?.value ?? null, funding: funding?.funding_rate ?? null, longShort: null };
    try {
      const fc = await buildFactorContext({ pair, exchange, interval, fromSec: candles.length ? candles[0].timestamp : undefined });
      factorSnap = { fearGreed: fc.snapshot.fearGreed ?? fg?.value ?? null, funding: fc.snapshot.funding ?? funding?.funding_rate ?? null, longShort: fc.snapshot.longShort ?? null };
    } catch { /* fall back to basic snapshot */ }

    const signal = candles.length > 60 ? liveSignal(candles, {}, factorSnap) : null;

    res.json({
      pair: ticker?.pair || "BTC/USDT",
      ticker, fearGreed: fg, funding,
      longShort: factorSnap.longShort,
      signal,
      candles: candles.slice(-120),
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
