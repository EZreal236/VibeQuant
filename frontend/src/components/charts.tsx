import ReactECharts from "echarts-for-react";

const AXIS = "#8a8f98";
const GRID = "rgba(255,255,255,0.06)";

type EqPt = { ts: string; equity: number; price: number };

// Equity curve vs underlying price (both normalized to % from window start).
export function EquityChart({ equity, height = 320 }: { equity: EqPt[]; height?: number }) {
  if (!equity || equity.length < 2)
    return <div className="text-sm text-[var(--fg-subtle)] p-10 text-center">暂无足够数据绘制权益曲线</div>;
  const t = equity.map((p) => new Date(p.ts).toLocaleDateString("en-US", { month: "short", day: "numeric" }));
  const e0 = equity[0].equity, p0 = equity[0].price;
  const equityPct = equity.map((p) => ((p.equity - e0) / e0) * 100);
  const pricePct = equity.map((p) => ((p.price - p0) / p0) * 100);
  const option = {
    backgroundColor: "transparent",
    grid: { left: 50, right: 16, top: 30, bottom: 28 },
    tooltip: { trigger: "axis", valueFormatter: (v: number) => `${v?.toFixed(2)}%` },
    legend: { data: ["Agent 权益", "买入持有 BTC"], textStyle: { color: AXIS }, top: 0, right: 0 },
    xAxis: { type: "category", data: t, axisLine: { lineStyle: { color: GRID } }, axisLabel: { color: AXIS }, boundaryGap: false },
    yAxis: { type: "value", axisLabel: { color: AXIS, formatter: "{value}%" }, splitLine: { lineStyle: { color: GRID } } },
    series: [
      { name: "Agent 权益", type: "line", data: equityPct, smooth: true, showSymbol: false, lineStyle: { width: 2.5, color: "#ff2882" }, areaStyle: { color: "rgba(255,40,130,0.12)" } },
      { name: "买入持有 BTC", type: "line", data: pricePct, smooth: true, showSymbol: false, lineStyle: { width: 1.5, color: "#5b8def", type: "dashed" } },
    ],
  };
  return <ReactECharts option={option} style={{ height }} notMerge />;
}

// Recent price line for the live header.
export function PriceChart({ candles, height = 200 }: { candles: { timestamp: number; close: number }[]; height?: number }) {
  if (!candles?.length) return null;
  const t = candles.map((c) => new Date(c.timestamp * 1000).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit" }));
  const closes = candles.map((c) => c.close);
  const option = {
    backgroundColor: "transparent",
    grid: { left: 56, right: 12, top: 12, bottom: 24 },
    tooltip: { trigger: "axis", valueFormatter: (v: number) => `$${v?.toLocaleString()}` },
    xAxis: { type: "category", data: t, axisLine: { lineStyle: { color: GRID } }, axisLabel: { show: false }, boundaryGap: false },
    yAxis: { type: "value", scale: true, axisLabel: { color: AXIS, formatter: (v: number) => `$${(v / 1000).toFixed(0)}k` }, splitLine: { lineStyle: { color: GRID } } },
    series: [{ name: "Price", type: "line", data: closes, smooth: true, showSymbol: false, lineStyle: { width: 2, color: "#ff2882" }, areaStyle: { color: "rgba(255,40,130,0.08)" } }],
  };
  return <ReactECharts option={option} style={{ height }} notMerge />;
}
