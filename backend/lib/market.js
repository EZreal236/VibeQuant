const { dataApi } = require("@surf-ai/sdk/server");

// Fetch up to `limit` OHLCV candles for a pair, normalized & sorted ascending.
async function getCandles({ pair = "BTCUSDT", interval = "1h", exchange = "binance", limit = 500 } = {}) {
  const res = await dataApi.exchange.klines({ pair, interval, exchange, limit });
  const group = res?.data?.[0];
  const candles = (group?.candles || [])
    .map((c) => ({
      timestamp: c.timestamp,
      open: c.open,
      high: c.high,
      low: c.low,
      close: c.close,
      volume: c.volume,
    }))
    .filter((c) => c.close != null)
    .sort((a, b) => a.timestamp - b.timestamp);
  return { candles, pair: group?.pair || pair, interval, exchange };
}

async function getTicker({ pair = "BTCUSDT", exchange = "binance" } = {}) {
  const res = await dataApi.exchange.price({ pair, exchange });
  return res?.data?.[0] || null;
}

async function getFearGreed() {
  try {
    const res = await dataApi.market.fear_greed({});
    return res?.data?.[0] || null;
  } catch {
    return null;
  }
}

async function getFunding({ pair = "BTCUSDT", exchange = "binance" } = {}) {
  try {
    const res = await dataApi.exchange.funding_history({ pair, exchange, limit: 1 });
    return res?.data?.[0] || null;
  } catch {
    return null;
  }
}

module.exports = { getCandles, getTicker, getFearGreed, getFunding };
