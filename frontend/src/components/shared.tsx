import { TrendingUp, TrendingDown, Minus, ShieldAlert, Download } from "lucide-react";
import {
  type Analytics, type Trade, type CouncilFactor,
  fmtUsd, fmtPct, fmtNum, sideZh, signalColor, regimeLabel, downloadCsv,
} from "../lib/agent";

export function Card({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <div className={`rounded-xl border border-white/10 bg-white/[0.03] ${className}`}>{children}</div>;
}

export function Stat({ label, value, sub, color, hint }: { label: string; value: string; sub?: string; color?: string; hint?: string }) {
  return (
    <Card className="p-3.5">
      <div className="text-[11px] uppercase tracking-wide text-[var(--fg-subtle)] mb-1" title={hint}>{label}</div>
      <div className="text-xl font-bold tabular-nums" style={{ color: color || "var(--fg-base)" }}>{value}</div>
      {sub && <div className="text-[11px] text-[var(--fg-subtle)] mt-0.5">{sub}</div>}
    </Card>
  );
}

export function SignalIcon({ s, size = 18 }: { s?: string; size?: number }) {
  if (s === "LONG") return <TrendingUp size={size} />;
  if (s === "SHORT") return <TrendingDown size={size} />;
  return <Minus size={size} />;
}

// Conviction meter — visualizes the council's confidence 0..100%.
export function ConvictionBar({ value, vetoed }: { value: number | null; vetoed?: boolean }) {
  if (value == null) return null;
  const pct = Math.round(value * 100);
  const color = vetoed ? "#ff9f0a" : pct >= 60 ? "#16c784" : pct >= 40 ? "#5b8def" : "#ff9f0a";
  return (
    <div>
      <div className="flex justify-between text-[11px] mb-1">
        <span className="text-[var(--fg-subtle)]">议会置信度</span>
        <span className="font-semibold tabular-nums" style={{ color }}>{pct}%{vetoed ? " · 已否决" : ""}</span>
      </div>
      <div className="h-2 rounded-full bg-white/10 overflow-hidden">
        <div className="h-full rounded-full transition-all" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}

// Analyst council factor breakdown — each factor's agreement with the trade.
export function CouncilPanel({ council }: { council: CouncilFactor[] }) {
  if (!council?.length) return null;
  return (
    <div className="space-y-2">
      {council.map((c) => {
        const agree = c.agree;
        const color = agree > 0.1 ? "#16c784" : agree < -0.1 ? "#ff4d4f" : "#8a8f98";
        const w = Math.min(Math.abs(agree) * 50, 50);
        return (
          <div key={c.name} className="flex items-center gap-3 text-xs">
            <span className="w-8 shrink-0 font-medium">{c.name}</span>
            <div className="flex-1 flex items-center">
              <div className="w-1/2 flex justify-end"><div className="h-1.5 rounded-l" style={{ width: `${agree < 0 ? w : 0}%`, background: color }} /></div>
              <div className="w-px h-3 bg-white/20" />
              <div className="w-1/2"><div className="h-1.5 rounded-r" style={{ width: `${agree > 0 ? w : 0}%`, background: color }} /></div>
            </div>
            <span className="shrink-0 text-[var(--fg-subtle)] truncate max-w-[180px]" title={c.note}>{c.note}</span>
          </div>
        );
      })}
    </div>
  );
}

const A_DEFS: { key: keyof Analytics; label: string; fmt: (n: number) => string; color?: (n: number) => string; hint: string }[] = [
  { key: "alpha_pct", label: "超额收益 α", fmt: (n) => fmtPct(n), color: (n) => (n >= 0 ? "#16c784" : "#ff4d4f"), hint: "策略收益 − 买入持有收益" },
  { key: "pnl_pct", label: "总收益", fmt: (n) => fmtPct(n), color: (n) => (n >= 0 ? "#16c784" : "#ff4d4f"), hint: "策略期末收益率" },
  { key: "hodl_pct", label: "买入持有", fmt: (n) => fmtPct(n), color: (n) => (n >= 0 ? "#16c784" : "#ff4d4f"), hint: "同期单纯持有 BTC 的收益" },
  { key: "sharpe", label: "夏普比率", fmt: (n) => fmtNum(n, 2), hint: "年化风险调整收益" },
  { key: "sortino", label: "索提诺比率", fmt: (n) => fmtNum(n, 2), hint: "只惩罚下行波动的风险调整收益" },
  { key: "max_drawdown_pct", label: "最大回撤", fmt: (n) => `${fmtNum(n, 1)}%`, color: () => "#ff4d4f", hint: "权益从高点的最大跌幅" },
  { key: "profit_factor", label: "盈亏比 PF", fmt: (n) => fmtNum(n, 2), hint: "总盈利 / 总亏损" },
  { key: "win_rate", label: "胜率", fmt: (n) => `${fmtNum(n, 1)}%`, hint: "盈利平仓占比" },
  { key: "payoff_ratio", label: "盈亏赔率", fmt: (n) => fmtNum(n, 2), hint: "平均盈利 / 平均亏损" },
  { key: "exposure_pct", label: "持仓敞口", fmt: (n) => `${fmtNum(n, 0)}%`, hint: "处于持仓状态的时间占比" },
  { key: "max_loss_streak", label: "最大连亏", fmt: (n) => `${n} 笔`, hint: "连续亏损的最大次数" },
  { key: "total_trades", label: "总交易", fmt: (n) => `${n} 笔`, hint: "完成的平仓交易数" },
];

export function AnalyticsGrid({ a }: { a: Analytics }) {
  return (
    <div className="grid grid-cols-3 md:grid-cols-6 gap-2.5">
      {A_DEFS.map((d) => {
        const v = a[d.key] as number;
        return <Stat key={d.key} label={d.label} value={d.fmt(v)} color={d.color?.(v)} hint={d.hint} />;
      })}
    </div>
  );
}

// Full trade log table matching the Bitget submission spec + CSV export.
export function TradeTable({ trades, csvName, maxHeight = 420 }: { trades: Trade[]; csvName: string; maxHeight?: number }) {
  return (
    <div>
      <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
        <div className="text-sm font-semibold">
          模拟交易日志 <span className="text-xs text-[var(--fg-subtle)]">（时间戳 · 交易对 · 方向 · 价格 · 数量 · 账户余额）</span>
        </div>
        <button onClick={() => downloadCsv(trades, csvName)} disabled={!trades.length}
          className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 hover:bg-white/10 disabled:opacity-40">
          <Download size={14} /> 导出 CSV
        </button>
      </div>
      {!trades.length ? (
        <div className="text-sm text-[var(--fg-subtle)] py-10 text-center">暂无交易记录</div>
      ) : (
        <div className="overflow-x-auto overflow-y-auto" style={{ maxHeight }}>
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-[#0b0d12] text-[var(--fg-subtle)] text-xs z-10">
              <tr className="text-left">
                <th className="py-2 pr-3 font-medium">时间</th>
                <th className="py-2 pr-3 font-medium">方向</th>
                <th className="py-2 pr-3 font-medium text-right">价格</th>
                <th className="py-2 pr-3 font-medium text-right">数量</th>
                <th className="py-2 pr-3 font-medium text-right">置信</th>
                <th className="py-2 pr-3 font-medium text-right">盈亏</th>
                <th className="py-2 pr-3 font-medium text-right">余额</th>
                <th className="py-2 font-medium">决策依据</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => {
                const long = t.side.includes("LONG");
                const isClose = t.action === "CLOSE";
                return (
                  <tr key={t.id} className="border-t border-white/5 align-top">
                    <td className="py-2 pr-3 whitespace-nowrap text-xs text-[var(--fg-subtle)]">{new Date(t.ts).toLocaleString("en-GB", { month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })}</td>
                    <td className="py-2 pr-3 whitespace-nowrap"><span className="font-semibold" style={{ color: long ? "#16c784" : "#ff4d4f" }}>{sideZh(t.side)}</span></td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">${fmtUsd(t.price)}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">{fmtNum(t.qty, 4)}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums text-[var(--fg-subtle)]">{t.conviction != null ? `${Math.round(t.conviction * 100)}%` : "—"}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums" style={{ color: !isClose ? "var(--fg-subtle)" : t.realized_pnl >= 0 ? "#16c784" : "#ff4d4f" }}>{isClose ? `${t.realized_pnl >= 0 ? "+" : ""}${fmtUsd(t.realized_pnl)}` : "—"}</td>
                    <td className="py-2 pr-3 text-right whitespace-nowrap tabular-nums">${fmtUsd(t.balance_after)}</td>
                    <td className="py-2 text-xs text-[var(--fg-subtle)] min-w-[280px]">{t.reason}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

export { signalColor, regimeLabel, ShieldAlert };
