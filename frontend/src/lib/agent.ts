import { api } from "./api";

export type Candle = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };

export type CouncilFactor = { name: string; note: string; weight: number; agree: number };

export type Signal = {
  regime: string | null;
  signal: string;
  conviction: number | null;
  vetoed: boolean;
  reason: string;
  council: CouncilFactor[];
  indicators: {
    price?: number; emaFast?: number; emaSlow?: number; emaTrend?: number;
    rsi?: number; atr?: number; bbMid?: number; bbStd?: number;
  };
};

export type MarketSnapshot = {
  pair: string;
  ticker: {
    last?: number; bid?: number; ask?: number; high_24h?: number; low_24h?: number;
    change_24h_pct?: number; volume_24h_base?: number;
  } | null;
  fearGreed: { value?: number; classification?: string } | null;
  funding: { funding_rate?: number } | null;
  longShort: number | null;
  signal: Signal | null;
  candles: Candle[];
};

export type Trade = {
  id: number; ts: string; pair: string; side: string; action: string;
  price: number; qty: number; notional: number; realized_pnl: number; balance_after: number;
  regime: string | null; conviction: number | null; reason: string | null;
};

export type Analytics = {
  end_balance: number; pnl_pct: number; hodl_pct: number; alpha_pct: number;
  max_drawdown_pct: number; sharpe: number; sortino: number; win_rate: number;
  profit_factor: number; payoff_ratio: number; avg_win: number; avg_loss: number;
  total_trades: number; win_trades: number; loss_trades: number;
  max_win_streak: number; max_loss_streak: number; exposure_pct: number;
};

export type Run = {
  id: number; pair: string; exchange: string; interval: string; config: Record<string, number | boolean>;
  start_balance: number; end_balance: number; pnl_pct: number; max_drawdown_pct: number;
  win_rate: number; total_trades: number; sharpe: number; analytics: Analytics | null;
  candle_from: string; candle_to: string; created_at: string;
};

export type RunDetail = { run: Run; trades: Trade[]; equity: { ts: string; equity: number; price: number }[] };

export type LiveAccount = {
  id: number; pair: string; exchange: string; interval: string; config: Record<string, number | boolean>;
  start_balance: number; balance: number; position: string; qty: number;
  entry_price: number; stop: number; started_at: string; updated_at: string;
};

export type LiveState = {
  account: LiveAccount;
  equity: { ts: string; equity: number; price: number }[];
  trades: Trade[];
  analytics: Analytics | null;
  unrealized: number;
  equityNow: number;
  booked?: number;
};

async function jget<T>(path: string): Promise<T> {
  const r = await fetch(api(path));
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}
async function jpost<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(api(path), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || `${r.status}`);
  }
  return r.json();
}

export const fetchMarket = (pair: string, interval: string) => jget<MarketSnapshot>(`market?pair=${pair}&interval=${interval}`);
export const fetchRuns = () => jget<Run[]>("agent/runs");
export const fetchRun = (id: number) => jget<RunDetail>(`agent/run/${id}`);
export const runAgent = (body: unknown) => jpost<{ run: Run; summary: Analytics }>("agent/run", body);

export const fetchLive = () => jget<LiveState>("live");
export const tickLive = () => jpost<LiveState>("live/tick", {});
export const resetLive = (body: unknown) => jpost<LiveState>("live/reset", body);

export const fmtUsd = (n?: number, d = 2) => (n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
export const fmtPct = (n?: number, d = 2) => (n == null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(d)}%`);
export const fmtNum = (n?: number, d = 2) => (n == null ? "—" : n.toFixed(d));

export function tradesToCsv(trades: Trade[]): string {
  const header = ["timestamp", "pair", "direction", "action", "price", "quantity", "notional", "realized_pnl", "balance_after", "conviction", "regime", "reason"];
  const rows = trades.map((t) => [
    new Date(t.ts).toISOString(), t.pair, t.side, t.action, t.price, t.qty, t.notional,
    t.realized_pnl, t.balance_after, t.conviction ?? "", t.regime ?? "", `"${(t.reason ?? "").replace(/"/g, "'")}"`,
  ].join(","));
  return [header.join(","), ...rows].join("\n");
}

export function downloadCsv(trades: Trade[], name: string) {
  const blob = new Blob([tradesToCsv(trades)], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = name; a.click();
  URL.revokeObjectURL(url);
}

export const regimeLabel = (r?: string | null) =>
  r === "TREND_UP" ? "上升趋势" : r === "TREND_DOWN" ? "下降趋势" : r === "RANGE" ? "震荡区间" : "—";
export const sideZh = (side: string) => {
  const close = side.includes("CLOSE");
  const long = side.includes("LONG");
  return `${close ? "平" : "开"}${long ? "多" : "空"}`;
};
export const signalColor = (s?: string) => (s === "LONG" ? "#16c784" : s === "SHORT" ? "#ff4d4f" : "#8a8f98");
