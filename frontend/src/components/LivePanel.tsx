import { useEffect, useState, useCallback } from "react";
import { Radio, RefreshCw, RotateCcw, Clock } from "lucide-react";
import { fetchLive, resetLive, type LiveState, fmtUsd, fmtPct, sideZh } from "../lib/agent";
import { Card, Stat, AnalyticsGrid, TradeTable } from "./shared";
import { EquityChart } from "./charts";

export function LivePanel() {
  const [state, setState] = useState<LiveState | null>(null);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setState(await fetchLive()); } catch { /* keep last */ } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    load();
    const id = window.setInterval(load, 60_000); // gently advance the live account
    return () => window.clearInterval(id);
  }, [load]);

  const onReset = async () => {
    setResetting(true);
    try { setState(await resetLive({})); } catch { /* ignore */ } finally { setResetting(false); }
  };

  const a = state?.account;
  const an = state?.analytics;
  const pos = a?.position || "FLAT";
  const posColor = pos === "LONG" ? "#16c784" : pos === "SHORT" ? "#ff4d4f" : "#8a8f98";
  const equityNow = state?.equityNow ?? a?.start_balance ?? 0;
  const pnlPct = a ? ((equityNow - a.start_balance) / a.start_balance) * 100 : 0;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="flex items-center gap-2">
            <span className="relative flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#16c784] opacity-60" />
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-[#16c784]" />
            </span>
            <span className="text-sm font-semibold flex items-center gap-1.5"><Radio size={15} /> 实盘前瞻纸上账户</span>
            <span className="text-xs text-[var(--fg-subtle)]">{a?.pair} · {a?.interval} · 自 {a ? new Date(a.started_at).toLocaleString("en-GB", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—"} 起持续运行</span>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={load} className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /> 推进</button>
            <button onClick={onReset} disabled={resetting} className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-50"><RotateCcw size={14} className={resetting ? "animate-spin" : ""} /> 重置</button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          <Stat label="账户权益" value={`$${fmtUsd(equityNow)}`} sub={`本金 $${fmtUsd(a?.start_balance, 0)}`} />
          <Stat label="累计收益" value={fmtPct(pnlPct)} color={pnlPct >= 0 ? "#16c784" : "#ff4d4f"} />
          <Stat label="当前持仓" value={pos === "FLAT" ? "空仓" : sideZh(pos === "LONG" ? "LONG" : "SHORT")} color={posColor} sub={pos !== "FLAT" ? `${a?.qty.toFixed(4)} @ $${fmtUsd(a?.entry_price)}` : "等待信号"} />
          <Stat label="浮动盈亏" value={`${(state?.unrealized ?? 0) >= 0 ? "+" : ""}$${fmtUsd(state?.unrealized)}`} color={(state?.unrealized ?? 0) >= 0 ? "#16c784" : "#ff4d4f"} />
          <Stat label="止损位" value={a && a.stop ? `$${fmtUsd(a.stop)}` : "—"} />
        </div>

        <div className="mt-3 flex items-start gap-2 text-xs text-[var(--fg-subtle)] bg-white/[0.03] rounded-lg p-2.5 border border-white/5">
          <Clock size={14} className="mt-0.5 shrink-0" />
          <span>该账户从启动当下开始、随每根新收盘 K 线向前推进并真实记录交易（后台每 15 分钟自动结算一次）。所有成交为前瞻 out-of-sample 记录，时间戳真实可核查——这是「实盘 &gt; 回测」的核心交付物。</span>
        </div>
      </Card>

      {an && state?.equity && state.equity.length > 1 && (
        <>
          <Card className="p-4"><div className="text-sm font-semibold mb-2">实盘权益曲线 vs 买入持有</div><EquityChart equity={state.equity} /></Card>
          <Card className="p-4"><AnalyticsGrid a={an} /></Card>
        </>
      )}

      <Card className="p-4"><TradeTable trades={state?.trades || []} csvName="surf-agent-live-trades.csv" /></Card>
    </div>
  );
}
