import { useEffect, useState, useCallback } from "react";
import { Brain, Radio, FlaskConical } from "lucide-react";
import { fetchMarket, type MarketSnapshot } from "../lib/agent";
import { MarketHeader } from "./MarketHeader";
import { LivePanel } from "./LivePanel";
import { BacktestPanel } from "./BacktestPanel";

export default function Dashboard() {
  const [tab, setTab] = useState<"live" | "backtest">("live");
  const [pair, setPair] = useState("BTCUSDT");
  const [interval, setInterval] = useState("1h");
  const [market, setMarket] = useState<MarketSnapshot | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMarket = useCallback(async () => {
    setLoading(true);
    try { setMarket(await fetchMarket(pair, interval)); } catch { /* keep last */ } finally { setLoading(false); }
  }, [pair, interval]);

  useEffect(() => { loadMarket(); }, [loadMarket]);

  return (
    <div className="min-h-screen text-[var(--fg-base)]" style={{ background: "#0b0d12" }}>
      <div className="max-w-6xl mx-auto px-4 py-6">
        <header className="flex items-center justify-between mb-6 flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: "linear-gradient(135deg,#ff2882,#7b2ff7)" }}>
              <Brain size={22} className="text-white" />
            </div>
            <div>
              <h1 className="text-xl font-black leading-tight">Surf Trader Agent</h1>
              <p className="text-xs text-[var(--fg-subtle)]">多因子分析师议会 · 自适应趋势/均值回归 · 自主交易 Agent</p>
            </div>
          </div>
          <a href="https://bitget-ai.gitbook.io/hackathon" target="_blank" rel="noreferrer" className="text-xs px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-[var(--fg-subtle)] hover:bg-white/10">交易 Agent 赛道</a>
        </header>

        <MarketHeader market={market} loading={loading} onRefresh={loadMarket} />

        <div className="flex gap-2 mb-4 border-b border-white/10">
          <button onClick={() => setTab("live")} className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors ${tab === "live" ? "border-[#ff2882] text-[var(--fg-base)]" : "border-transparent text-[var(--fg-subtle)] hover:text-[var(--fg-base)]"}`}>
            <Radio size={15} /> 实盘前瞻
          </button>
          <button onClick={() => setTab("backtest")} className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold border-b-2 -mb-px transition-colors ${tab === "backtest" ? "border-[#ff2882] text-[var(--fg-base)]" : "border-transparent text-[var(--fg-subtle)] hover:text-[var(--fg-base)]"}`}>
            <FlaskConical size={15} /> 历史回测
          </button>
        </div>

        {tab === "live" ? <LivePanel /> : (
          <BacktestPanel pair={pair} interval={interval} onPairChange={(p, i) => { setPair(p); setInterval(i); }} />
        )}

        <footer className="mt-8 text-center text-xs text-[var(--fg-subtle)]">
          Surf Trader Agent · 数据由 Surf SDK 提供 · 多因子融合 + 风险平价仓位 + ATR 止损 · 纯模拟纸上交易，非投资建议
        </footer>
      </div>
    </div>
  );
}
