const { Router } = require("express");
const { getCandles, getTicker, getFearGreed, getFunding } = require("../lib/market");
const { liveSignal } = require("../lib/strategy");

const router = Router();

// GET /api/market?pair=BTCUSDT&interval=1h
// Live market snapshot + the agent's current decision.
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

    const signal = candles.length > 60 ? liveSignal(candles) : null;

    res.json({
      pair: ticker?.pair || "BTC/USDT",
      ticker,
      fearGreed: fg,
      funding,
      signal,
      candles: candles.slice(-120), // recent candles for the chart
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
