// Live forward paper-trading engine.
// Maintains a singleton account that advances through newly-closed candles on
// every tick (triggered by page loads AND a cron job), booking real
// forward-dated trades. Reuses the exact same council decision logic as the
// backtest, so the live record is a faithful out-of-sample continuation.
const { dbQuery } = require("@surf-ai/sdk/db");
const { getCandles } = require("./market");
const { buildFactorContext } = require("./factors");
const { computeIndicators, councilDecision, DEFAULT_CFG } = require("./strategy");

const DEFAULT_LIVE = {
  pair: "BTCUSDT",
  exchange: "binance",
  interval: "1h",
  config: { ...DEFAULT_CFG },
  start_balance: 10000,
};

async function loadAccount() {
  const { rows } = await dbQuery("SELECT * FROM live_account WHERE id = 1");
  return rows[0] || null;
}

async function initAccount(opts = {}) {
  const cfg = { ...DEFAULT_LIVE.config, ...(opts.config || {}) };
  const pair = opts.pair || DEFAULT_LIVE.pair;
  const exchange = opts.exchange || DEFAULT_LIVE.exchange;
  const interval = opts.interval || DEFAULT_LIVE.interval;
  const startBalance = opts.start_balance || DEFAULT_LIVE.start_balance;

  // Anchor to the latest closed candle so the account starts flat "now" and
  // accrues a genuine forward track record (no instant replay of history).
  const { candles } = await getCandles({ pair, interval, exchange, limit: 50 });
  const anchorTs = candles.length >= 2 ? candles[candles.length - 2].timestamp : 0;

  await dbQuery("DELETE FROM live_trades");
  await dbQuery("DELETE FROM live_equity");
  await dbQuery(
    `INSERT INTO live_account (id, pair, exchange, interval, config, start_balance, balance, position, qty, entry_price, stop, last_candle_ts, started_at, updated_at)
     VALUES (1,$1,$2,$3,$4,$5,$5,'FLAT',0,0,0,$6, now(), now())
     ON CONFLICT (id) DO UPDATE SET pair=$1, exchange=$2, interval=$3, config=$4, start_balance=$5, balance=$5,
       position='FLAT', qty=0, entry_price=0, stop=0, last_candle_ts=$6, started_at=now(), updated_at=now()`,
    [pair, exchange, interval, JSON.stringify(cfg), startBalance, anchorTs]
  );
  return loadAccount();
}

// Advance the account through all candles newer than last_candle_ts (excluding
// the still-forming latest candle). Returns the number of newly booked trades.
async function tick() {
  let acc = await loadAccount();
  if (!acc) acc = await initAccount();

  const cfg = { ...DEFAULT_CFG, ...(acc.config || {}) };
  const { pair, exchange, interval } = acc;
  const { candles } = await getCandles({ pair, interval, exchange, limit: 400 });
  if (candles.length < 60) return { booked: 0, acc };

  const ind = computeIndicators(candles, cfg);
  const fromSec = candles[0].timestamp;
  const factorCtx = await buildFactorContext({ pair, exchange, interval, fromSec });
  const factorsAt = (ts) => ({
    fearGreed: factorCtx.fearGreedAt(ts),
    funding: factorCtx.fundingAt(ts),
    longShort: factorCtx.longShortAt(ts),
  });

  let { balance, position, qty, entry_price: entryPrice, stop } = acc;
  let lastTs = Number(acc.last_candle_ts) || 0;
  const fee = (n) => (n * cfg.feeBps) / 10000;
  const newTrades = [];
  const pairName = "BTC/USDT";

  const closePos = (ts, price, prefix) => {
    const dir = position === "LONG" ? 1 : -1;
    const pnl = dir * (price - entryPrice) * qty - fee(price * qty);
    balance += pnl;
    newTrades.push({ ts, side: position === "LONG" ? "CLOSE_LONG" : "CLOSE_SHORT", action: "CLOSE", price, qty, notional: price * qty, realized_pnl: pnl, balance_after: balance, regime: null, conviction: null, reason: `${prefix}｜平${position === "LONG" ? "多" : "空"} @ ${price.toFixed(1)}，盈亏 ${pnl >= 0 ? "+" : ""}${pnl.toFixed(2)}` });
    position = "FLAT"; qty = 0; entryPrice = 0; stop = 0;
  };
  const openPos = (ts, price, i, d) => {
    const atrV = ind.atrArr[i];
    if (atrV == null || atrV <= 0) return;
    const stopDist = cfg.atrStopMult * atrV;
    let size = (balance * cfg.riskPerTrade * d.sizeMult) / stopDist;
    const maxNotional = balance * cfg.maxLeverage;
    if (size * price > maxNotional) size = maxNotional / price;
    if (size <= 0) return;
    qty = size; entryPrice = price; position = d.target;
    stop = d.target === "LONG" ? price - stopDist : price + stopDist;
    balance -= fee(price * qty);
    newTrades.push({ ts, side: d.target, action: "OPEN", price, qty, notional: price * qty, realized_pnl: 0, balance_after: balance, regime: d.regime, conviction: d.conviction, reason: d.reason });
  };

  // Process candles strictly older than the forming one.
  for (let i = 1; i < candles.length - 1; i++) {
    const c = candles[i];
    if (c.timestamp <= lastTs) continue;
    const price = c.close;
    if (position === "LONG" && c.low <= stop) closePos(c.timestamp, stop, `风控：触发止损 @ ${stop.toFixed(1)}`);
    else if (position === "SHORT" && c.high >= stop) closePos(c.timestamp, stop, `风控：触发止损 @ ${stop.toFixed(1)}`);

    const d = councilDecision(ind, i, cfg, position, factorsAt(c.timestamp));
    if (d.target !== position) {
      if (position !== "FLAT") closePos(c.timestamp, price, "信号反转");
      if (d.target !== "FLAT" && !d.vetoed) openPos(c.timestamp, price, i, d);
    }
    lastTs = c.timestamp;
  }

  // Persist new trades.
  for (const t of newTrades) {
    await dbQuery(
      `INSERT INTO live_trades (ts, pair, side, action, price, qty, notional, realized_pnl, balance_after, regime, conviction, reason)
       VALUES (to_timestamp($1),$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [t.ts, pairName, t.side, t.action, t.price, t.qty, t.notional, t.realized_pnl, t.balance_after, t.regime, t.conviction, t.reason]
    );
  }

  // Mark-to-market equity at the latest closed price.
  const lastPrice = candles[candles.length - 2].close;
  let unreal = 0;
  if (position === "LONG") unreal = (lastPrice - entryPrice) * qty;
  else if (position === "SHORT") unreal = (entryPrice - lastPrice) * qty;
  const equity = balance + unreal;

  await dbQuery(
    `INSERT INTO live_equity (ts, equity, price) VALUES (to_timestamp($1),$2,$3)`,
    [candles[candles.length - 2].timestamp, equity, lastPrice]
  );
  await dbQuery(
    `UPDATE live_account SET balance=$1, position=$2, qty=$3, entry_price=$4, stop=$5, last_candle_ts=$6, updated_at=now() WHERE id=1`,
    [balance, position, qty, entryPrice, stop, lastTs]
  );

  return { booked: newTrades.length, acc: await loadAccount() };
}

module.exports = { tick, loadAccount, initAccount, DEFAULT_LIVE };
