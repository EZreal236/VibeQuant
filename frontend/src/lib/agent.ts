import { api } from "./api";

export type Candle = { timestamp: number; open: number; high: number; low: number; close: number; volume: number };

export type MarketSnapshot = {
  pair: string;
  ticker: {
    last?: number; bid?: number; ask?: number; high_24h?: number; low_24h?: number;
    change_24h_pct?: number; volume_24h_base?: number; exchange?: string; pair?: string;
  } | null;
  fearGreed: { value?: number; classification?: string } | null;
  funding: { funding_rate?: number } | null;
  signal: {
    regime: string | null;
    signal: string;
    reason: string;
    indicators: {
      price?: number; emaFast?: number; emaSlow?: number; emaTrend?: number;
      rsi?: number; atr?: number; bbMid?: number; bbStd?: number;
    };
  } | null;
  candles: Candle[];
};

export type Trade = {
  id: number; run_id: number; ts: string; pair: string; side: string; action: string;
  price: number; qty: number; notional: number; realized_pnl: number; balance_after: number;
  regime: string | null; reason: string | null;
};

export type Run = {
  id: number; pair: string; exchange: string; interval: string; config: Record<string, number | boolean>;
  start_balance: number; end_balance: number; pnl_pct: number; max_drawdown_pct: number;
  win_rate: number; total_trades: number; sharpe: number; candle_from: string; candle_to: string; created_at: string;
};

export type RunDetail = { run: Run; trades: Trade[]; equity: { ts: string; equity: number; price: number }[] };

async function jget<T>(path: string): Promise<T> {
  const r = await fetch(api(path));
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}
async function jpost<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(api(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    throw new Error(e.error || `${r.status}`);
  }
  return r.json();
}

export const fetchMarket = (pair: string, interval: string) =>
  jget<MarketSnapshot>(`market?pair=${pair}&interval=${interval}`);
export const fetchRuns = () => jget<Run[]>("agent/runs");
export const fetchRun = (id: number) => jget<RunDetail>(`agent/run/${id}`);
export const runAgent = (body: unknown) =>
  jpost<{ run: Run; summary: Record<string, number>; trades: Trade[] }>("agent/run", body);

export const fmtUsd = (n?: number, d = 2) =>
  n == null ? "—" : n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const fmtPct = (n?: number, d = 2) => (n == null ? "—" : `${n >= 0 ? "+" : ""}${n.toFixed(d)}%`);
export const fmtNum = (n?: number, d = 2) => (n == null ? "—" : n.toFixed(d));

export function tradesToCsv(trades: Trade[]): string {
  const header = ["timestamp", "pair", "direction", "action", "price", "quantity", "notional", "realized_pnl", "balance_after", "regime", "reason"];
  const rows = trades.map((t) => [
    new Date(t.ts).toISOString(), t.pair, t.side, t.action,
    t.price, t.qty, t.notional, t.realized_pnl, t.balance_after,
    t.regime ?? "", `"${(t.reason ?? "").replace(/"/g, "'")}"`,
  ].join(","));
  return [header.join(","), ...rows].join("\n");
}
