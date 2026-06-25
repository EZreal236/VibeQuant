# Surf Trader Agent

> 多因子「分析师议会」自主交易 Agent —— Bitget AI Base Camp Hackathon S1 · 交易 Agent 赛道

一个能**自主感知市场、融合多源信号、判断状态、下单并控制风险**的加密合约交易 Agent。它不是单一指标的机械策略，而是一个由「分析师议会」驱动的决策系统——同时权衡技术面、情绪面、衍生品资金面、群体仓位结构，给出**带置信度**的决策，并把每一步推理用自然语言记录下来。完全可解释、可复现。

数据全部来自真实交易所（通过 Surf SDK 接入 Binance K线 / Ticker / 资金费率 / 多空比 + 全市场恐惧贪婪指数）。

## 🧠 核心思路

**假设**：单一策略在不同市场状态下会系统性失效；单一信号源容易被噪声欺骗。真正稳健的不是某个策略，而是**「状态识别 + 多因子融合」的元决策能力**。

### 决策流水线（每根 K 线）

1. **指标层** — EMA(12/26/50)、RSI、ATR、布林带
2. **状态识别** — 判定 上升趋势 / 下降趋势 / 震荡区间，决定启用哪套策略
   - 趋势 → 趋势跟随（金叉死叉 + RSI 动量）
   - 震荡 → 均值回归（布林带 + RSI 超买超卖）
3. **分析师议会** — 在基础方向上，融合 4 个正交因子打出**置信度**：

   | 因子 | 模型 | 作用 |
   |---|---|---|
   | 动量 | RSI 偏离 50 | 确认趋势强度 |
   | 情绪 | 恐惧贪婪指数（逆向） | 极度恐惧→偏多，极度贪婪→偏空 |
   | 资金 | 资金费率（逆向） | 多头拥挤→偏空 |
   | 结构 | 多空账户比（逆向） | 散户极度看多→偏空 |

4. **置信度→仓位** — 仓位大小随置信度缩放（0.5x–1.4x）；置信度低于阈值则**否决入场**（观望），这是关键风控
5. **风险管理** — ATR 动态止损（2.5×ATR）、风险平价仓位（单笔风险占权益固定比例）、最大杠杆封顶、计入双边手续费

## ⚡ 两种运行模式

### 实盘前瞻纸上账户（核心交付物）
一个从启动当下开始、随每根新收盘 K 线**向前推进**的实时纸上账户，后台 cron 每 15 分钟自动结算。所有成交都是**真实时间戳的前瞻 out-of-sample 记录**，在评审期内持续累积——直击赛道「实盘/纸上交易 > 回测」的评分偏好。

### 历史回测
对任意交易对 / 周期跑多因子回测，可调风险、杠杆、议会否决阈值、是否启用因子，输出机构级绩效报告。

## 📊 绩效分析

总收益、**对比买入持有的超额收益 α**、夏普、索提诺、最大回撤、盈亏比(PF)、胜率、盈亏赔率、持仓敞口、最大连亏、交易次数。

> 示例回测（BTC 1h, 500 根）：Agent **+1.5%**，同期 BTC **−6.1%**，**超额收益 +7.6%**，索提诺 0.9，盈亏比 1.21 —— 在下跌行情中跑赢买入持有。

## 📜 交易日志（赛道提交格式）

`trades` / `live_trades` 表字段严格对齐赛道规范：`时间戳 · 交易对 · 方向 · 价格 · 数量 · 账户余额变化`，外加 `conviction`(置信度) 与 `reason`(决策依据)。前端「导出 CSV」一键下载，可直接作为提交材料。

## 🛠 技术栈

- **数据**：[Surf SDK](https://github.com/cyberconnecthq/urania) — 交易所行情 + 链上/情绪数据
- **前端**：React + Vite + Tailwind + ECharts
- **后端**：Express + Postgres + cron 调度
- **策略引擎**：纯函数实现，回测与实盘共用同一套议会决策逻辑（faithful out-of-sample）

## 📂 目录结构

```
backend/
  lib/strategy.js    # 指标→状态→分析师议会→仓位（核心决策引擎）
  lib/factors.js     # 多因子数据接入 + 时间对齐 + 逆向投票模型
  lib/analytics.js   # 机构级绩效指标
  lib/live.js        # 实盘前瞻纸上交易引擎（有状态向前推进）
  lib/market.js      # 行情接入 + TTL 缓存（抗限流）
  routes/market.js   # 实时行情 + 议会决策
  routes/agent.js    # 历史回测
  routes/live.js     # 实盘账户（推进/重置）
  cron/tick-live.js  # 每 15 分钟自动结算实盘账户
  db/schema.js       # agent_runs / trades / equity_points / live_*
frontend/src/components/
  Dashboard.tsx · MarketHeader.tsx · LivePanel.tsx · BacktestPanel.tsx · shared.tsx · charts.tsx
```

## 本地运行

```bash
cp .env.example .env      # 填入 SURF_API_KEY
cd frontend && bun install && bun run dev
cd backend  && bun install && bun run start   # 另开终端
```

后端启动后会自动建表并注册 cron。环境变量见 [`.env.example`](.env.example)。

## 📁 提交材料 / 运行记录

- **回测报告**（含复现命令与代码引用）：[`docs/backtest-report.md`](docs/backtest-report.md)
- **交易日志 CSV**（时间戳·交易对·方向·价格·数量·余额·置信度·决策依据）：[`logs/backtest-BTCUSDT-1h-run7.csv`](logs/backtest-BTCUSDT-1h-run7.csv)
- **实盘前瞻记录**：App 内「实盘前瞻」标签页持续累积，可一键导出 CSV

## 免责声明

纯模拟纸上交易，仅用于策略研究与黑客松演示，**不构成任何投资建议**。
