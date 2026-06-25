import { useEffect, useState, useCallback } from "react";
import { Activity, TrendingUp, TrendingDown, Minus, Play, Download, Brain, Gauge, Zap, RefreshCw } from "lucide-react";
import {
  fetchMarket, fetchRuns, fetchRun, runAgent, tradesToCsv,
  fmtUsd, fmtPct, fmtNum,
  type MarketSnapshot, type Run, type RunDetail,
} from "../lib/agent";
import { EquityChart, PriceChart } from "./charts";

const PAIRS = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
const INTERVALS = ["15m", "1h", "4h"];

function signalColor(s?: string) {
  if (s === "LONG") return "#16c784";
  if (s === "SHORT") return "#ff4d4f";
  return "#8a8f98";
}
function SignalIcon({ s }: { s?: string }) {
  if (s === "LONG") return <TrendingUp size={18} />;
  if (s === "SHORT") return <TrendingDown size={18} />;
  return <Minus size={18} />;
}
function regimeLabel(r?: string | null) {
  if (r === "TREND_UP") return "上升趋势";
  if (r === "TREND_DOWN") return "下降趋势";
  if (r === "RANGE") return "震荡区间";
  return "—";
}

function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-white/10 bg-white/[0.03] p-4 ${className}`}>{children}</div>
  );
}

function Stat({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <Card>
      <div className="text-xs uppercase tracking-wide text-[var(--fg-subtle)] mb-1">{label}</div>
      <div className="text-2xl font-bold" style={{ color: color || "var(--fg-base)" }}>{value}</div>
      {sub && <div className="text-xs text-[var(--fg-subtle)] mt-1">{sub}</div>}
    </Card>
  );
}

export default function Dashboard() {
  const [pair, setPair] = useState("BTCUSDT");
  const [interval, setInterval] = useState("1h");
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [loadingMkt, setLoadingMkt] = useState(true);

  const [runs, setRuns] = useState<Run[]>([]);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Strategy config
  const [risk, setRisk] = useState(2);
  const [leverage, setLeverage] = useState(3);
  const [allowShort, setAllowShort] = useState(true);
  const [limit, setLimit] = useState(500);

  const loadMarket = useCallback(async () => {
    setLoadingMkt(true);
    try {
      setMarket(await fetchMarket(pair, interval));
    } catch {
      /* transient rate-limit, keep last */
    } finally {
      setLoadingMkt(false);
    }
  }, [pair, interval]);

  const loadRuns = useCallback(async () => {
    try {
      const r = await fetchRuns();
      setRuns(r);
      if (!detail && r.length) setDetail(await fetchRun(r[0].id));
    } catch { /* ignore */ }
  }, [detail]);

  useEffect(() => { loadMarket(); }, [loadMarket]);
  useEffect(() => { loadRuns(); /* eslint-disable-next-line */ }, []);

  const onRun = async () => {
    setRunning(true);
    setErr(null);
    try {
      const res = await runAgent({
        pair, interval, limit,
        config: { riskPerTrade: risk / 100, maxLeverage: leverage, allowShort },
      });
      setDetail(await fetchRun(res.run.id));
      const r = await fetchRuns();
      setRuns(r);
    } catch (e) {
      setErr((e as Error).message?.includes("429") || (e as Error).message?.includes("RATE")
        ? "数据接口限流，请稍候几秒再运行。"
        : `运行失败：${(e as Error).message}`);
    } finally {
      setRunning(false);
    }
  };

  const downloadCsv = () => {
    if (!detail) return;
    const blob = new Blob([tradesToCsv(detail.trades)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `surf-agent-trades-run${detail.run.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const sig = market?.signal;
  const tk = market?.ticker;
  const ind = sig?.indicators;

  return (
    <div className="min-h-screen text-[var(--fg-base)]" style={{ background: "#0b0d12" }}>
      <div className="max-w-6xl mx-auto px-4 py-6">
        {/* Header */}
        <header className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "linear-gradient(135deg,#ff2882,#7b2ff7)" }}>
              <Brain size={22} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-black leading-tight">Surf Trader Agent</h1>
              <p className="text-xs text-[var(--fg-subtle)]">自适应趋势 / 均值回归 自主交易 Agent · 纸上交易</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <select value={pair} onChange={(e) => setPair(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm">
              {PAIRS.map((p) => <option key={p} value={p} className="bg-[#0b0d12]">{p}</option>)}
            </select>
            <select value={interval} onChange={(e) => setInterval(e.target.value)} className="bg-white/5 border border-white/10 rounded-lg px-3 py-1.5 text-sm">
              {INTERVALS.map((i) => <option key={i} value={i} className="bg-[#0b0d12]">{i}</option>)}
            </select>
            <button onClick={loadMarket} className="p-2 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10">
              <RefreshCw size={16} className={loadingMkt ? "animate-spin" : ""} />
            </button>
          </div>
        </header>

        {/* Live market + agent decision */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-4">
          <Card className="lg:col-span-2">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-baseline gap-3">
                <span className="text-sm text-[var(--fg-subtle)]">{market?.pair || pair}</span>
                <span className="text-3xl font-black">${fmtUsd(tk?.last)}</span>
                <span className="text-sm font-semibold" style={{ color: (tk?.change_24h_pct ?? 0) >= 0 ? "#16c784" : "#ff4d4f" }}>
                  {fmtPct(tk?.change_24h_pct)}
                </span>
              </div>
              <span className="text-xs text-[var(--fg-subtle)]">24h H ${fmtUsd(tk?.high_24h)} · L ${fmtUsd(tk?.low_24h)}</span>
            </div>
            <PriceChart candles={market?.candles || []} />
          </Card>

          <Card className="flex flex-col">
            <div className="text-xs uppercase tracking-wide text-[var(--fg-subtle)] mb-2 flex items-center gap-1.5">
              <Zap size={13} /> Agent 实时决策
            </div>
            <div className="flex items-center gap-2 mb-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-base font-bold" style={{ background: `${signalColor(sig?.signal)}1a`, color: signalColor(sig?.signal) }}>
                <SignalIcon s={sig?.signal} /> {sig?.signal || "—"}
              </span>
              <span className="text-sm px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">{regimeLabel(sig?.regime)}</span>
            </div>
            <p className="text-sm leading-relaxed text-[var(--fg-muted,#c5c8ce)] flex-1">{sig?.reason || "正在分析市场…"}</p>
            <div className="grid grid-cols-3 gap-2 mt-3 text-center">
              <div className="rounded-lg bg-white/5 py-2">
                <div className="text-[10px] text-[var(--fg-subtle)]">RSI</div>
                <div className="text-sm font-bold">{fmtNum(ind?.rsi, 0)}</div>
              </div>
              <div className="rounded-lg bg-white/5 py-2">
                <div className="text-[10px] text-[var(--fg-subtle)]">恐惧贪婪</div>
                <div className="text-sm font-bold">{market?.fearGreed?.value ?? "—"}</div>
              </div>
              <div className="rounded-lg bg-white/5 py-2">
                <div className="text-[10px] text-[var(--fg-subtle)]">资金费率</div>
                <div className="text-sm font-bold">{market?.funding?.funding_rate != null ? `${(market.funding.funding_rate * 100).toFixed(4)}%` : "—"}</div>
              </div>
            </div>
          </Card>
        </div>

        {/* Strategy control */}
        <Card className="mb-4">
          <div className="flex items-center gap-1.5 text-sm font-semibold mb-3"><Gauge size={15} /> 策略参数</div>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 items-end">
            <label className="text-sm">
              <span className="text-xs text-[var(--fg-subtle)]">单笔风险 {risk}%</span>
              <input type="range" min={0.5} max={5} step={0.5} value={risk} onChange={(e) => setRisk(+e.target.value)} className="w-full accent-[#ff2882]" />
            </label>
            <label className="text-sm">
              <span className="text-xs text-[var(--fg-subtle)]">最大杠杆 {leverage}x</span>
              <input type="range" min={1} max={10} step={1} value={leverage} onChange={(e) => setLeverage(+e.target.value)} className="w-full accent-[#ff2882]" />
            </label>
            <label className="text-sm">
              <span className="text-xs text-[var(--fg-subtle)]">回看 K 线 {limit}</span>
              <input type="range" min={150} max={1000} step={50} value={limit} onChange={(e) => setLimit(+e.target.value)} className="w-full accent-[#ff2882]" />
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={allowShort} onChange={(e) => setAllowShort(e.target.checked)} className="accent-[#ff2882] w-4 h-4" />
              <span>允许做空</span>
            </label>
            <button onClick={onRun} disabled={running}
              className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg font-semibold text-white disabled:opacity-50"
              style={{ background: "linear-gradient(135deg,#ff2882,#7b2ff7)" }}>
              {running ? <RefreshCw size={16} className="animate-spin" /> : <Play size={16} />}
              {running ? "运行中…" : "运行 Agent"}
            </button>
          </div>
          {err && <div className="mt-3 text-sm text-[#ff4d4f]">{err}</div>}
        </Card>

        {/* Backtest result */}
        {detail && (
          <>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-4">
              <Stat label="总收益" value={fmtPct(detail.run.pnl_pct)} sub={`$${fmtUsd(detail.run.start_balance, 0)} → $${fmtUsd(detail.run.end_balance, 0)}`} color={detail.run.pnl_pct >= 0 ? "#16c784" : "#ff4d4f"} />
              <Stat label="胜率" value={`${fmtNum(detail.run.win_rate, 1)}%`} sub={`${detail.run.total_trades} 笔平仓`} />
              <Stat label="最大回撤" value={`${fmtNum(detail.run.max_drawdown_pct, 1)}%`} color="#ff4d4f" />
              <Stat label="夏普比率" value={fmtNum(detail.run.sharpe, 2)} />
              <Stat label="周期" value={detail.run.interval} sub={`${new Date(detail.run.candle_from).toLocaleDateString()} →`} />
            </div>

            <Card className="mb-4">
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-1.5 text-sm font-semibold"><Activity size={15} /> 权益曲线 vs 持有 BTC</div>
              </div>
              <EquityChart detail={detail} />
            </Card>

            {/* Trade log — Bitget submission format */}
            <Card>
              <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                <div className="flex items-center gap-1.5 text-sm font-semibold">模拟交易日志 <span className="text-xs text-[var(--fg-subtle)]">（时间戳 · 交易对 · 方向 · 价格 · 数量 · 余额）</span></div>
                <button onClick={downloadCsv} className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10">
                  <Download size={14} /> 导出 CSV
                </button>
              </div>
              <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-[#0b0d12] text-[var(--fg-subtle)] text-xs">
                    <tr className="text-left">
                      <th className="py-2 pr-3 font-medium">时间</th>
                      <th className="py-2 pr-3 font-medium">方向</th>
                      <th className="py-2 pr-3 font-medium text-right">价格</th>
                      <th className="py-2 pr-3 font-medium text-right">数量</th>
                      <th className="py-2 pr-3 font-medium text-right">盈亏</th>
                      <th className="py-2 pr-3 font-medium text-right">余额</th>
                      <th className="py-2 font-medium">决策依据</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detail.trades.map((t) => {
                      const long = t.side.includes("LONG");
                      const isClose = t.action === "CLOSE";
                      return (
                        <tr key={t.id} className="border-t border-white/5">
                          <td className="py-2 pr-3 whitespace-nowrap text-xs text-[var(--fg-subtle)]">{new Date(t.ts).toLocaleString("en-GB", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                          <td className="py-2 pr-3 whitespace-nowrap">
                            <span className="font-semibold" style={{ color: long ? "#16c784" : "#ff4d4f" }}>{isClose ? "平" : "开"} {long ? "多" : "空"}</span>
                          </td>
                          <td className="py-2 pr-3 text-right whitespace-nowrap">${fmtUsd(t.price)}</td>
                          <td className="py-2 pr-3 text-right whitespace-nowrap">{fmtNum(t.qty, 4)}</td>
                          <td className="py-2 pr-3 text-right whitespace-nowrap" style={{ color: !isClose ? "var(--fg-subtle)" : t.realized_pnl >= 0 ? "#16c784" : "#ff4d4f" }}>
                            {isClose ? `${t.realized_pnl >= 0 ? "+" : ""}${fmtUsd(t.realized_pnl)}` : "—"}
                          </td>
                          <td className="py-2 pr-3 text-right whitespace-nowrap">${fmtUsd(t.balance_after)}</td>
                          <td className="py-2 text-xs text-[var(--fg-subtle)] min-w-[260px]">{t.reason}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Past runs */}
            {runs.length > 1 && (
              <div className="mt-4">
                <div className="text-sm font-semibold mb-2 text-[var(--fg-subtle)]">历史运行</div>
                <div className="flex gap-2 flex-wrap">
                  {runs.map((r) => (
                    <button key={r.id} onClick={async () => setDetail(await fetchRun(r.id))}
                      className={`text-xs px-3 py-2 rounded-lg border ${detail.run.id === r.id ? "border-[#ff2882] bg-[#ff2882]/10" : "border-white/10 bg-white/5 hover:bg-white/10"}`}>
                      <span className="font-semibold">{r.pair} {r.interval}</span>
                      <span className="ml-2" style={{ color: r.pnl_pct >= 0 ? "#16c784" : "#ff4d4f" }}>{fmtPct(r.pnl_pct)}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}

        <footer className="mt-8 text-center text-xs text-[var(--fg-subtle)]">
          Surf Trader Agent · 数据由 Surf SDK 提供 · 纯模拟纸上交易，非投资建议
        </footer>
      </div>
    </div>
  );
}
