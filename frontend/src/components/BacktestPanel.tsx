import { useEffect, useState, useCallback } from "react";
import { Play, RefreshCw, Gauge, FlaskConical } from "lucide-react";
import { fetchRuns, fetchRun, runAgent, type Run, type RunDetail, fmtPct } from "../lib/agent";
import { Card, AnalyticsGrid, TradeTable } from "./shared";
import { EquityChart } from "./charts";

const PAIRS = ["BTCUSDT", "ETHUSDT", "SOLUSDT"];
const INTERVALS = ["15m", "1h", "4h"];

export function BacktestPanel({ pair, interval, onPairChange }: { pair: string; interval: string; onPairChange: (p: string, i: string) => void }) {
  const [runs, setRuns] = useState<Run[]>([]);
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [running, setRunning] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [risk, setRisk] = useState(2);
  const [leverage, setLeverage] = useState(3);
  const [allowShort, setAllowShort] = useState(true);
  const [useFactors, setUseFactors] = useState(true);
  const [minConv, setMinConv] = useState(35);
  const [limit, setLimit] = useState(500);

  const loadRuns = useCallback(async () => {
    try {
      const r = await fetchRuns();
      setRuns(r);
      if (!detail && r.length) setDetail(await fetchRun(r[0].id));
    } catch { /* ignore */ }
  }, [detail]);

  useEffect(() => { loadRuns(); /* eslint-disable-next-line */ }, []);

  const onRun = async () => {
    setRunning(true); setErr(null);
    try {
      const res = await runAgent({
        pair, interval, limit,
        config: { riskPerTrade: risk / 100, maxLeverage: leverage, allowShort, useFactors, minConviction: minConv / 100 },
      });
      setDetail(await fetchRun(res.run.id));
      setRuns(await fetchRuns());
    } catch (e) {
      const m = (e as Error).message || "";
      setErr(m.includes("429") || m.includes("RATE") ? "数据接口限流，请稍候几秒再运行。" : `运行失败：${m}`);
    } finally { setRunning(false); }
  };

  const an = detail?.run.analytics;

  return (
    <div className="space-y-4">
      <Card className="p-4">
        <div className="flex items-center gap-1.5 text-sm font-semibold mb-3"><FlaskConical size={15} /> 历史回测 · 多因子策略参数</div>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-3">
          <label className="text-sm">
            <span className="text-xs text-[var(--fg-subtle)]">交易对</span>
            <select value={pair} onChange={(e) => onPairChange(e.target.value, interval)} className="w-full mt-1 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-sm">
              {PAIRS.map((p) => <option key={p} value={p} className="bg-[#0b0d12]">{p}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="text-xs text-[var(--fg-subtle)]">周期</span>
            <select value={interval} onChange={(e) => onPairChange(pair, e.target.value)} className="w-full mt-1 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-sm">
              {INTERVALS.map((i) => <option key={i} value={i} className="bg-[#0b0d12]">{i}</option>)}
            </select>
          </label>
          <label className="text-sm">
            <span className="text-xs text-[var(--fg-subtle)]">单笔风险 {risk}%</span>
            <input type="range" min={0.5} max={5} step={0.5} value={risk} onChange={(e) => setRisk(+e.target.value)} className="w-full mt-2 accent-[#ff2882]" />
          </label>
          <label className="text-sm">
            <span className="text-xs text-[var(--fg-subtle)]">最大杠杆 {leverage}x</span>
            <input type="range" min={1} max={10} step={1} value={leverage} onChange={(e) => setLeverage(+e.target.value)} className="w-full mt-2 accent-[#ff2882]" />
          </label>
          <label className="text-sm">
            <span className="text-xs text-[var(--fg-subtle)]">回看 K 线 {limit}</span>
            <input type="range" min={150} max={1000} step={50} value={limit} onChange={(e) => setLimit(+e.target.value)} className="w-full mt-2 accent-[#ff2882]" />
          </label>
          <label className="text-sm">
            <span className="text-xs text-[var(--fg-subtle)]">议会否决阈值 {minConv}%</span>
            <input type="range" min={0} max={60} step={5} value={minConv} onChange={(e) => setMinConv(+e.target.value)} className="w-full mt-2 accent-[#ff2882]" />
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer pt-4">
            <input type="checkbox" checked={allowShort} onChange={(e) => setAllowShort(e.target.checked)} className="accent-[#ff2882] w-4 h-4" /><span>允许做空</span>
          </label>
          <label className="flex items-center gap-2 text-sm cursor-pointer pt-4">
            <input type="checkbox" checked={useFactors} onChange={(e) => setUseFactors(e.target.checked)} className="accent-[#ff2882] w-4 h-4" /><span>启用多因子议会</span>
          </label>
        </div>
        <button onClick={onRun} disabled={running} className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg font-semibold text-white disabled:opacity-50 w-full md:w-auto" style={{ background: "linear-gradient(135deg,#ff2882,#7b2ff7)" }}>
          {running ? <RefreshCw size={16} className="animate-spin" /> : <Play size={16} />}{running ? "回测运行中…" : "运行回测"}
        </button>
        {err && <div className="mt-3 text-sm text-[#ff4d4f]">{err}</div>}
      </Card>

      {detail && (
        <>
          {an && <Card className="p-4"><AnalyticsGrid a={an} /></Card>}
          {!an && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <Card className="p-3.5"><div className="text-[11px] text-[var(--fg-subtle)]">总收益</div><div className="text-xl font-bold" style={{ color: detail.run.pnl_pct >= 0 ? "#16c784" : "#ff4d4f" }}>{fmtPct(detail.run.pnl_pct)}</div></Card>
            </div>
          )}
          <Card className="p-4"><div className="flex items-center gap-1.5 text-sm font-semibold mb-2"><Gauge size={15} /> 权益曲线 vs 买入持有 BTC</div><EquityChart equity={detail.equity} /></Card>
          <Card className="p-4"><TradeTable trades={detail.trades} csvName={`surf-agent-backtest-run${detail.run.id}.csv`} /></Card>

          {runs.length > 1 && (
            <div>
              <div className="text-sm font-semibold mb-2 text-[var(--fg-subtle)]">历史回测</div>
              <div className="flex gap-2 flex-wrap">
                {runs.map((r) => (
                  <button key={r.id} onClick={async () => setDetail(await fetchRun(r.id))} className={`text-xs px-3 py-2 rounded-lg border ${detail.run.id === r.id ? "border-[#ff2882] bg-[#ff2882]/10" : "border-white/10 bg-white/5 hover:bg-white/10"}`}>
                    <span className="font-semibold">{r.pair} {r.interval}</span>
                    <span className="ml-2" style={{ color: r.pnl_pct >= 0 ? "#16c784" : "#ff4d4f" }}>{fmtPct(r.pnl_pct)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
