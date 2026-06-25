const { dataApi } = require("@surf-ai/sdk/server");

// Lightweight in-memory TTL cache to absorb repeated reads and survive the
// upstream rate limit during a live demo (judges clicking around).
const _cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = _cache.get(key);
  const now = Date.now();
  if (hit && now - hit.t < ttlMs) return hit.v;
  try {
    const v = await fn();
    _cache.set(key, { t: now, v });
    return v;
  } catch (e) {
    // On failure (e.g. 429), serve the last good value if we have one.
    if (hit) return hit.v;
    throw e;
  }
}

// Fetch up to `limit` OHLCV candles for a pair, normalized & sorted ascending.
async function getCandles({ pair = "BTCUSDT", interval = "1h", exchange = "binance", limit = 500 } = {}) {
  return cached(`klines:${pair}:${interval}:${exchange}:${limit}`, 45_000, async () => {
    const res = await dataApi.exchange.klines({ pair, interval, exchange, limit });
    const group = res?.data?.[0];
    const candles = (group?.candles || [])
      .map((c) => ({ timestamp: c.timestamp, open: c.open, high: c.high, low: c.low, close: c.close, volume: c.volume }))
      .filter((c) => c.close != null)
      .sort((a, b) => a.timestamp - b.timestamp);
    return { candles, pair: group?.pair || pair, interval, exchange };
  });
}

async function getTicker({ pair = "BTCUSDT", exchange = "binance" } = {}) {
  return cached(`ticker:${pair}:${exchange}`, 15_000, async () => {
    const res = await dataApi.exchange.price({ pair, exchange });
    return res?.data?.[0] || null;
  });
}

async function getFearGreed() {
  try {
    return await cached("fg:latest", 5 * 60_000, async () => {
      const res = await dataApi.market.fear_greed({});
      return res?.data?.[0] || null;
    });
  } catch { return null; }
}

async function getFunding({ pair = "BTCUSDT", exchange = "binance" } = {}) {
  try {
    return await cached(`funding:${pair}:${exchange}`, 60_000, async () => {
      const res = await dataApi.exchange.funding_history({ pair, exchange, limit: 1 });
      return res?.data?.[0] || null;
    });
  } catch { return null; }
}

module.exports = { getCandles, getTicker, getFearGreed, getFunding, cached };
