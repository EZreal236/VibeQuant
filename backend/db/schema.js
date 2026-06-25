// Drizzle ORM table definitions for the autonomous paper-trading agent.
const {
  pgTable,
  serial,
  text,
  timestamp,
  doublePrecision,
  integer,
  jsonb,
} = require("drizzle-orm/pg-core");

// One paper-trading session of the agent over a candle window.
exports.agent_runs = pgTable("agent_runs", {
  id: serial("id").primaryKey(),
  pair: text("pair").notNull(),
  exchange: text("exchange").notNull(),
  interval: text("interval").notNull(),
  config: jsonb("config").notNull(), // strategy parameters
  start_balance: doublePrecision("start_balance").notNull(),
  end_balance: doublePrecision("end_balance").notNull(),
  pnl_pct: doublePrecision("pnl_pct").notNull(),
  max_drawdown_pct: doublePrecision("max_drawdown_pct").notNull(),
  win_rate: doublePrecision("win_rate").notNull(),
  total_trades: integer("total_trades").notNull(),
  sharpe: doublePrecision("sharpe").notNull(),
  analytics: jsonb("analytics"),
  candle_from: timestamp("candle_from"),
  candle_to: timestamp("candle_to"),
  created_at: timestamp("created_at").defaultNow(),
});

// Every executed paper trade — fields match Bitget submission spec:
// timestamp, pair, direction(side), price, quantity, balance change.
exports.trades = pgTable("trades", {
  id: serial("id").primaryKey(),
  run_id: integer("run_id").notNull(),
  ts: timestamp("ts").notNull(),
  pair: text("pair").notNull(),
  side: text("side").notNull(), // LONG / SHORT / CLOSE_LONG / CLOSE_SHORT
  action: text("action").notNull(), // OPEN / CLOSE
  price: doublePrecision("price").notNull(),
  qty: doublePrecision("qty").notNull(),
  notional: doublePrecision("notional").notNull(),
  realized_pnl: doublePrecision("realized_pnl").notNull().default(0),
  balance_after: doublePrecision("balance_after").notNull(),
  regime: text("regime"),
  conviction: doublePrecision("conviction"),
  reason: text("reason"), // agent's natural-language rationale
  created_at: timestamp("created_at").defaultNow(),
});

// Equity curve points for charting.
exports.equity_points = pgTable("equity_points", {
  id: serial("id").primaryKey(),
  run_id: integer("run_id").notNull(),
  ts: timestamp("ts").notNull(),
  equity: doublePrecision("equity").notNull(),
  price: doublePrecision("price").notNull(),
});

// ---- Live forward paper-trading account (singleton, id = 1) ----
// Advances in real time: every tick processes newly-closed candles and books
// real forward-dated trades, accumulating a live track record over the
// judging window. This is the "live > backtest" deliverable.
exports.live_account = pgTable("live_account", {
  id: integer("id").primaryKey(), // always 1
  pair: text("pair").notNull(),
  exchange: text("exchange").notNull(),
  interval: text("interval").notNull(),
  config: jsonb("config").notNull(),
  start_balance: doublePrecision("start_balance").notNull(),
  balance: doublePrecision("balance").notNull(),
  position: text("position").notNull().default("FLAT"),
  qty: doublePrecision("qty").notNull().default(0),
  entry_price: doublePrecision("entry_price").notNull().default(0),
  stop: doublePrecision("stop").notNull().default(0),
  last_candle_ts: doublePrecision("last_candle_ts").notNull().default(0),
  started_at: timestamp("started_at").defaultNow(),
  updated_at: timestamp("updated_at").defaultNow(),
});

exports.live_trades = pgTable("live_trades", {
  id: serial("id").primaryKey(),
  ts: timestamp("ts").notNull(),
  pair: text("pair").notNull(),
  side: text("side").notNull(),
  action: text("action").notNull(),
  price: doublePrecision("price").notNull(),
  qty: doublePrecision("qty").notNull(),
  notional: doublePrecision("notional").notNull(),
  realized_pnl: doublePrecision("realized_pnl").notNull().default(0),
  balance_after: doublePrecision("balance_after").notNull(),
  regime: text("regime"),
  conviction: doublePrecision("conviction"),
  reason: text("reason"),
  created_at: timestamp("created_at").defaultNow(),
});

exports.live_equity = pgTable("live_equity", {
  id: serial("id").primaryKey(),
  ts: timestamp("ts").notNull(),
  equity: doublePrecision("equity").notNull(),
  price: doublePrecision("price").notNull(),
});
