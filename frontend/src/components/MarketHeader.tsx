import { Zap, RefreshCw } from "lucide-react";
import { type MarketSnapshot, fmtUsd, fmtPct, fmtNum } from "../lib/agent";
import { Card, SignalIcon, ConvictionBar, CouncilPanel, signalColor, regimeLabel } from "./shared";
import { PriceChart } from "./charts";

export function MarketHeader({ market, loading, onRefresh }: { market: MarketSnapshot | null; loading: boolean; onRefresh: () => void }) {
  const tk = market?.ticker;
  const sig = market?.signal;
  const ind = sig?.indicators;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 mb-4">
      <Card className="lg:col-span-3 p-4">
        <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
          <div className="flex items-baseline gap-3">
            <span className="text-sm text-[var(--fg-subtle)]">{market?.pair || "BTC/USDT"}</span>
            <span className="text-3xl font-black tabular-nums">${fmtUsd(tk?.last)}</span>
            <span className="text-sm font-semibold tabular-nums" style={{ color: (tk?.change_24h_pct ?? 0) >= 0 ? "#16c784" : "#ff4d4f" }}>{fmtPct(tk?.change_24h_pct)}</span>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-[var(--fg-subtle)]">24h ${fmtUsd(tk?.high_24h)} / ${fmtUsd(tk?.low_24h)}</span>
            <button onClick={onRefresh} className="p-1.5 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10"><RefreshCw size={14} className={loading ? "animate-spin" : ""} /></button>
          </div>
        </div>
        <PriceChart candles={market?.candles || []} />
        <div className="grid grid-cols-4 gap-2 mt-2">
          {[
            { l: "RSI", v: fmtNum(ind?.rsi, 0) },
            { l: "恐惧贪婪", v: market?.fearGreed?.value != null ? `${market.fearGreed.value}` : "—" },
            { l: "资金费率", v: market?.funding?.funding_rate != null ? `${(market.funding.funding_rate * 100).toFixed(4)}%` : "—" },
            { l: "多空比", v: market?.longShort != null ? fmtNum(market.longShort, 2) : "—" },
          ].map((x) => (
            <div key={x.l} className="rounded-lg bg-white/5 py-2 text-center">
              <div className="text-[10px] text-[var(--fg-subtle)]">{x.l}</div>
              <div className="text-sm font-bold tabular-nums">{x.v}</div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="lg:col-span-2 p-4 flex flex-col">
        <div className="text-xs uppercase tracking-wide text-[var(--fg-subtle)] mb-2 flex items-center gap-1.5"><Zap size={13} /> 分析师议会 · 实时决策</div>
        <div className="flex items-center gap-2 mb-3">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-base font-bold" style={{ background: `${signalColor(sig?.signal)}1a`, color: signalColor(sig?.signal) }}>
            <SignalIcon s={sig?.signal} /> {sig?.vetoed ? "观望" : sig?.signal || "—"}
          </span>
          <span className="text-sm px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">{regimeLabel(sig?.regime)}</span>
        </div>
        {sig?.conviction != null && <div className="mb-3"><ConvictionBar value={sig.conviction} vetoed={sig.vetoed} /></div>}
        <CouncilPanel council={sig?.council || []} />
        <p className="text-xs leading-relaxed text-[var(--fg-muted,#c5c8ce)] mt-3 flex-1">{sig?.reason || "正在融合多因子分析市场…"}</p>
      </Card>
    </div>
  );
}
