import ReactECharts from "echarts-for-react";
import type { RunDetail } from "../lib/agent";

const AXIS = "#8a8f98";
const GRID = "rgba(255,255,255,0.06)";

// Equity curve vs underlying BTC price (normalized to % from start).
export function EquityChart({ detail }: { detail: RunDetail }) {
  const eq = detail.equity || [];
  if (eq.length < 2) return <div className="text-sm text-[var(--fg-subtle)] p-8 text-center">暂无权益曲线数据</div>;
  const t = eq.map((p) => new Date(p.ts).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
  const e0 = eq[0].equity;
  const p0 = eq[0].price;
  const equityPct = eq.map((p) => ((p.equity - e0) / e0) * 100);
  const pricePct = eq.map((p) => ((p.price - p0) / p0) * 100);

  const option = {
    backgroundColor: "transparent",
    grid: { left: 48, right: 16, top: 28, bottom: 28 },
    tooltip: { trigger: "axis", valueFormatter: (v: number) => `${v?.toFixed(2)}%` },
    legend: { data: ["Agent 权益", "BTC 持有"], textStyle: { color: AXIS }, top: 0, right: 0 },
    xAxis: { type: "category", data: t, axisLine: { lineStyle: { color: GRID } }, axisLabel: { color: AXIS }, boundaryGap: false },
    yAxis: { type: "value", axisLabel: { color: AXIS, formatter: "{value}%" }, splitLine: { lineStyle: { color: GRID } } },
    series: [
      { name: "Agent 权益", type: "line", data: equityPct, smooth: true, showSymbol: false, lineStyle: { width: 2.5, color: "#ff2882" }, areaStyle: { color: "rgba(255,40,130,0.12)" } },
      { name: "BTC 持有", type: "line", data: pricePct, smooth: true, showSymbol: false, lineStyle: { width: 1.5, color: "#5b8def", type: "dashed" } },
    ],
  };
  return <ReactECharts option={option} style={{ height: 320 }} notMerge />;
}

// Recent price candles with the agent's live indicator overlays.
export function PriceChart({ candles, ema }: { candles: { timestamp: number; close: number }[]; ema?: { fast?: number; slow?: number } }) {
  if (!candles?.length) return null;
  const t = candles.map((c) => new Date(c.timestamp * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit" }));
  const closes = candles.map((c) => c.close);
  const option = {
    backgroundColor: "transparent",
    grid: { left: 56, right: 12, top: 16, bottom: 28 },
    tooltip: { trigger: "axis", valueFormatter: (v: number) => `$${v?.toLocaleString()}` },
    xAxis: { type: "category", data: t, axisLine: { lineStyle: { color: GRID } }, axisLabel: { color: AXIS, show: false }, boundaryGap: false },
    yAxis: { type: "value", scale: true, axisLabel: { color: AXIS, formatter: (v: number) => `$${(v / 1000).toFixed(0)}k` }, splitLine: { lineStyle: { color: GRID } } },
    series: [{ name: "BTC", type: "line", data: closes, smooth: true, showSymbol: false, lineStyle: { width: 2, color: "#ff2882" }, areaStyle: { color: "rgba(255,40,130,0.08)" } }],
  };
  void ema;
  return <ReactECharts option={option} style={{ height: 220 }} notMerge />;
}
