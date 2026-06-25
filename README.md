# Surf Trader Agent

> 自适应「趋势跟随 / 均值回归」自主交易 Agent —— Bitget AI Base Camp Hackathon S1 · 交易 Agent 赛道

一个能**自主感知行情、识别市场状态、下单并控制风险**的加密合约纸上交易 Agent，支持 BTC / ETH / SOL。所有行情数据来自真实交易所（通过 Surf SDK 接入 Binance K线 / Ticker / 资金费率），每笔交易都附带自然语言决策理由，完全可解释、可复现。

## 核心思路

单一策略在不同市场状态下会系统性失效：趋势策略在震荡市被反复止损，均值回归策略在单边行情被趋势碾压。本 Agent 的核心不是某个策略，而是 **「先判断市场状态，再切换对应策略」的元决策能力**。

| 市场状态 | 识别方式 | 采用策略 |
|---|---|---|
| 上升 / 下降趋势 | EMA(12/26/50) 排列 + 价格相对趋势线 + EMA 离散度 | 趋势跟随（金叉/死叉 + RSI 动量确认） |
| 震荡区间 | 同上判定为非趋势 | 均值回归（布林带 + RSI 超买超卖，回归中轨止盈） |

**感知信号**：EMA、RSI(14)、ATR(14)、布林带(20,2)、恐惧贪婪指数、资金费率。

**风控**：① ATR 动态止损（2.5×ATR）；② 单笔风险占总权益固定比例反推仓位（默认 2%）；③ 最大杠杆封顶（默认 3x）；④ 计入双边手续费。

## 功能

- 📊 实时行情面板 + Agent 当前信号与决策理由
- 🎛️ 可调参数（单笔风险 / 杠杆 / 回看周期 / 是否做空）一键运行
- 📈 权益曲线（对比单纯持有 BTC）+ 收益率 / 胜率 / 最大回撤 / 夏普比率
- 📜 完整模拟交易日志（时间戳·交易对·方向·价格·数量·账户余额变化），**支持导出 CSV**
- 💾 所有运行记录持久化入库，可复现

## 技术栈

- **数据**：[Surf SDK](https://github.com/cyberconnecthq/urania) — 交易所行情
- **前端**：React + Vite + Tailwind + ECharts
- **后端**：Express + Postgres
- **策略引擎**：纯函数实现（`backend/lib/strategy.js`），回测与实时信号共用同一套逻辑

## 本地运行

```bash
# 前端
cd frontend && bun install && bun run dev
# 后端（另开一个终端）
cd backend && bun install && bun run start
```

需要在环境变量中配置 `SURF_API_KEY`（Surf 数据接口鉴权）。

## 目录结构

```
backend/
  lib/strategy.js     # 指标 → 市场状态识别 → 信号 → 纸上交易撮合（核心策略引擎）
  lib/market.js       # Surf SDK 行情接入
  routes/market.js    # 实时行情 + Agent 当前决策
  routes/agent.js     # 运行 Agent（模拟交易）/ 历史运行 / 运行详情
  db/schema.js        # agent_runs / trades / equity_points 三张表
frontend/
  src/components/Dashboard.tsx  # 主面板
  src/components/charts.tsx      # 权益曲线 / 价格图
  src/lib/agent.ts              # API 调用 + CSV 导出
```

## 模拟交易日志

`trades` 表字段严格对齐赛道提交规范：`ts`(时间戳)、`pair`(交易对)、`side`(方向)、`price`(价格)、`qty`(数量)、`balance_after`(账户余额变化)，外加 `reason`(决策依据)。在前端点击「导出 CSV」即可下载，可直接作为提交材料上传。

## 免责声明

纯模拟纸上交易，仅用于策略研究与黑客松演示，**不构成任何投资建议**。
