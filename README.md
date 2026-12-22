# 基金数据看板

一个本地运行、零运行时依赖的基金数据看板。用一张 19 列的表格展示自选基金：持有状态、代码、名称、新浪估值、日涨幅、近 3 天、近 1 周、近 2 周、近 1 月、近 3 月、近 6 月、近 1 年涨幅、90 日标准差、资产配置 / 特色数据、券种分类、净值日期、卖出费/限购、购买记录/赎回费。勾选“持有”后可记录多笔购买日期与时分秒，并在独立列中逐笔显示进入下一档的时间与免手续费时间。

数据抓取逻辑迁自 [TiantianFundApi](../TiantianFundApi-main)。原项目用 Koa + axios 在 3000 端口转发接口；现在看板用到的六个接口已内置到 `lib/tiantian.js`，并另加一个 AI 基金解读兜底接口，由本项目直接向数据源取数，**不再需要单独启动 TiantianFundApi，也不再依赖 3000 端口**。本项目负责直连取数、聚合、计算、缓存和页面呈现；其中重仓股票的实时涨跌来自迁入的腾讯行情接口，新浪估值来自迁入的新浪财经基金估值接口。

![桌面端浅色主题](screenshots/desktop-light.png)

## 快速开始

环境要求：Node.js **18.17 及以上**（已在 Node 26 验证）。项目没有第三方运行时依赖，**不需要 `npm install`**。

1. 在项目目录启动看板：

   ```powershell
   cd E:\work\fund-dashboard
   node server.js
   # 或 npm start
   ```

2. 浏览器打开 <http://127.0.0.1:5180>。

终端出现“基金数据看板已启动”后即可访问。若只看到启动提示但浏览器打不开，请检查 5180 端口是否被占用。`Ctrl+C` 可停止看板。运行时只需本机能够通过 HTTPS 访问天天基金的数据域名，无需再启动 3000 端口的 TiantianFundApi；若无法联网或上游异常，表格会显示加载失败及“重试”按钮。

如需调整端口或上游超时，可设置环境变量后再启动（所有配置均为可选）：

```powershell
$env:PORT = '5180'
$env:UPSTREAM_TIMEOUT_MS = '20000'
node server.js
```

## 页面功能

- **19 列数据**：最前方“持有”列为复选框，数值列右对齐；“资产配置”与“特色数据”合并在同一列，名称列相应加宽到 180px；购买记录独立成列。列表不设置内部纵向滚动，所有自选行随页面完整展开；窗口或容器较窄时自动改为卡片式布局，手机上整页滚动，不会出现横向挤压。
- **排序**：点击“代码、名称、新浪估值、日涨幅、近 3 天、近 1 周、近 2 周 … 近 1 年、90日标准差”等表头切换升序/降序；券种分类表头另设两个仅显示箭头的独立排序按钮，分别按利率债和信用债占净值比排序，悬停 `title` 可区分，读屏使用各自的 `aria-label`。空值始终排在末尾，同时更新 `aria-sort` 和当前按钮的箭头。新浪估值、日涨幅的排序箭头后还会显示当前筛选范围内“N ↑（上涨，红色）/ M ↓（下跌，绿色）”的数量，悬停和读屏会补充持平/无数据数量。
- **涨幅排名**：日涨幅、近 3 天、近 1 周、近 2 周、近 1 月、近 3 月、近 6 月、近 1 年的每个数值后紧跟同分类排名（名次/总数），如 +0.63% 后紧跟“2/8”表示该基金在当前自选列表的股基分类中排第 2、股基共 8 只；排名本身不显示分类字样，悬停排名或读屏说明会给出所属分类。按股基 / 债基 / QDII 分类分别从高到低排名；相同（按页面两位小数）数值并列且后续名次跳号；缺失值不参与比较，也不显示排名；分类总数始终等于该分类的基金只数。排名随自选增删动态重算，不受搜索、分类筛选或表头排序影响。
- **新浪估值**：新增“新浪估值”列，批量请求新浪财经 `mySinaFundValuation`（`https://hq.sinajs.cn/list=fu_...`）显示 `changePct` 估值涨跌（红涨绿跌）和估值时间（`date` 的月日 + `time` 的时:分，如“12-18 16:05”，不显示秒），悬停可看估值日期与偏差；没有估值数据的基金显示“暂无估值”。点击“新浪估值”表头可按估值涨跌排序；点击数值打开弹窗，按 `https://image.sinajs.cn/newchart/v5/fundpre/min_s/{基金代码}.gif`（替换为当前基金代码）显示新浪基金估值分时走势图。
- **90日标准差**：新增“90日标准差”列，取最近 90 个交易日日涨跌幅（%）的样本标准差（除以 n−1，未年化），用于衡量波动，数值越大表示波动越大。点击表头可按该值升降序排序，缺失值置底；悬停可看 90 个交易日的起止日期。历史不足 90 个交易日或窗口内任一日涨跌幅缺失时显示“—”，货币基金不适用日涨跌幅口径也显示“—”。
- **日涨幅详情**：点击基金名称打开弹窗，显示最新日涨幅、净值日期、历史样本与上涨/下跌天数，并以表格逐日列出日涨跌幅（按净值日期从新到旧）；底部“加载更多”按每页 30 个交易日拉取更早的历史，并显示已加载/总数；货币基金会提示不适用普通基金日涨跌幅口径。
- **相关主题与 AI 秒懂**：名称下方显示上游 `fundRelateTheme` 的相关主题标签（如半导体、电子、TMT、高端制造）。每个主题标签可点击：点击后高亮并筛选当前列表，只保留具有该主题的基金；再次点击取消筛选。支持同时选择多个主题（OR），表格上方显示当前主题筛选条并可一键清除。AI 秒懂优先使用 `fundHoldAiReportInfo.text_summary`，拿不到时再请求 `fundInterpretationV2` 的 `fundInterpret.fundInterpret.summary`，有内容时显示“AI 秒懂”按钮，点击打开弹窗查看 AI 摘要与相关主题。主题标签和两个来源的 AI 摘要都缺失时不显示对应元素。
- **基金多选与涨跌幅对比**：点击基金行的非按钮区域可多选（再次点击取消），表格工具区提供“全选/取消全选当前筛选列表”，选中后显示已选数量与清除按钮；右键菜单提供“对比日涨幅”“对比月涨幅”。日涨幅对比使用最近 30 个交易日，月涨幅对比使用最近 12 个自然月（按日涨跌幅复利）；对比表左侧为日期/月份、上方为基金，基金名可换行，列宽按涨跌幅内容压缩，红涨绿跌；点击左侧日期/月份按该列涨幅排列基金，空值置底。
- **当日净值火苗**：本地时间 15:00 及以后，如果基金最新净值日期 `navDate` 等于当天日期，就在名称文字后内联显示 🔥，悬停提示“净值日期已更新至今天（日期）”，读屏标签为“净值日期已更新至今天”。
- **Emoji 标记与筛选**：右键基金行打开菜单，可切换 ❤️、🛡️、🏋🏿、💸 四个标记；已添加的 emoji 位于名称按钮内部、与名称文字内联，紧跟标题，彼此无空格，不额外占用操作行。标记保存到本机 `data/marks.json`。表格上方的“标记筛选”支持多选：选中多个标记时显示拥有其中任意一个标记的基金，并可一键清除；筛选可与搜索、QDII/股基/债基分类和表头排序叠加。
- **基金备注**：右键基金行选择“添加备注”或“编辑备注”；已有备注时仍在名称下方显示预览，点击预览也可编辑。弹窗内可写最多 1000 字符的纯文本并保存、修改或删除，支持换行，保存后立即刷新行内预览。备注保存在本机 `data/notes.json`，不参与基金数据计算。
- **基金持仓**：点击每行“券种分类”单元格（显示“暂无数据”时也可点击）打开弹窗，左右两栏分别列出上游 `fundInverstPosition.fundStocks`（重仓股票）与 `fundInverstPosition.fundboods`（重仓债券，沿用上游拼写）两个数组，并分别显示“合计占净值”（列示证券占净值比之和）。重仓股票显示名称与代码、行业、占净值比、较上期变化和持股数（万股）；重仓债券显示名称与代码、债券类型、占净值比、较上期变化及有值时的评级，债券类型按 `BONDTYPE` 映射为信用债 / 利率债 / 可转债 / 其他 / 同业存单。每次打开弹窗都会按重仓股票代码批量请求腾讯行情，实时显示涨跌（红涨绿跌）、行情时间；请求失败时显示失败提示与“—”。某一数组为空时给出对应提示，窄屏自动改为上下排列；弹窗支持 `Esc`、点击遮罩和关闭按钮关闭，焦点返回触发单元格。
- **持有与购买记录**：表格最前方“持有”复选框用于标记当前是否持有。勾选后打开购买记录弹窗，可添加多个购买日期与时分秒、逐条移除并保存；再次取消勾选会调用 `DELETE /api/purchases/:code` 清空该基金的全部购买记录，复选框下方的“N 笔”入口也随之消失。15:00 前买入按当日确认，15:00 及以后按次日确认，遇周末顺延；弹窗按确认日计算持有天数、当前赎回费档位、下一档所需天数与费率，以及该笔/全部份额免手续费还需多少天；降档/免手续费提示同时写明具体月日与“15:00 后”，例如“8 天后 0.00% / 12 月 30 日 15:00 后”。同一秒重复添加会去重，每只基金最多 100 笔；记录保存于本机 `data/purchases.json`，不请求上游。
- **购买记录 / 赎回费列**：每笔购买显示完整时间（`YYYY/MM/DD HH:mm:ss`），下面每档一行，格式为“费率，N天后15:00售出”，例如 `0.10%，3天后15:00售出`、`0.00%，26天后15:00售出`；每行悬停的 `title` 给出“几月几日 15:00 后”的具体日期。不同费率档位继续使用不同颜色。整列内容是一个按钮，点击任意位置都会打开购买记录弹窗；没有记录时点击“—”也可以直接添加。取消“持有”后整列会变回“—”。
- **卖出费 / 限购**：每行上下排列两枚简短标签：上方显示免赎回费天数（如“30天免”“730天免”；无固定天数的货币基金显示“通常免赎回费”，未提供 0 费率档位时显示“最低 X.XX%”），下方显示申购摘要（开放申购或单日限购金额）。鼠标悬停或键盘聚焦即可在标签左侧预览各持有期限对应的赎回费档位与申购上限，鼠标可移入浮层阅读；按 `Esc`、移出或切换焦点时收起，滚动时随按钮重新定位或收起。直接点击标签打开弹窗，按持有期限列出完整赎回费档位及特殊条款，并显示赎回状态、申购状态、单日累计购买上限及公告提示。数据来自基金概况接口的 `rateInfo` / `riskInfo`，不额外请求网络。已持有基金在该列下方额外显示当前最高档位、下一档天数和免手续费时间；不同费率档位使用不同颜色，绿色表示 0%。
- **搜索自选**：表格上方搜索框按代码、名称、类型或基金公司即时过滤当前自选；支持空格分隔多个关键词（按 AND 匹配），可与表头排序叠加，按 `Esc` 或点 `×` 清除。搜索只过滤已加载的自选列表，不额外请求网络；添加新基金仍使用顶部输入框。
- **分类筛选**：表格上方提供“全部 / QDII / 股基 / 债基”四个按钮及各自数量，点击即可筛选，并与关键词搜索、表头排序叠加。QDII 优先按类型是否包含 `QDII`（不区分大小写）识别；其余基金中资产配置股票占比大于 0 的归为股基，其他（含股票占比为 0 或缺失）归为债基。三个分类互斥且穷尽；分类数量随当前搜索关键词更新。
- **只看持有**：基金分类旁的“只看持有”按钮只保留已勾选持有且填写了购买记录的基金，按钮上的数字随搜索条件更新；再次点击恢复全部基金，并可与分类、标记、主题、搜索和表头排序叠加。
- **交易规则**：表格下方提供常见场外基金交易规则，包括 T 日 15:00 卖出截止、确认与到账时间、费用及场内 ETF/LOF 差异；通用规则不能替代具体基金合同和销售机构页面。
- **添加基金**：在顶部输入框输入 6 位基金代码（支持一次输入多个，用空格、逗号或顿号分隔），或输入基金名称/拼音缩写后从联想列表中选择。键盘可用 `↑`、`↓`、`Enter`、`Esc`。
- **移除基金**：点击每行（每张卡片）的“移除”按钮先打开确认弹窗，确认后才移除并保存；同时清理该基金的购买记录、emoji 标记和备注。
- **手动刷新**：点击右上角“刷新数据”，本次请求跳过看板的内存缓存，重新向上游取数。一次性加载多只基金时并发为 4，界面显示加载状态。
- **列表概览**：显示基金数量、可排序提示、最新数据时间等信息。
- **主题与可访问性**：跟随系统浅色/深色主题；有“跳到基金表格”跳转链接、可见焦点环、语义化表格和 `aria-live` 状态提示；对 `prefers-reduced-motion`、`forced-colors` 做了适配。
- **安全渲染**：所有动态文本均通过 DOM 的 `textContent` 写入，不使用 `innerHTML`；响应带 CSP、`X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` 等响应头。

默认自选 11 只基金，首次启动（或自选文件不可用时）会自动生成自选列表，上限默认 100 只（由 `MAX_WATCHLIST` 控制）。自选保存于 `data/watchlist.json`，购买记录保存于 `data/purchases.json`，emoji 标记保存于 `data/marks.json`，备注保存于 `data/notes.json`，都只保存在本机且已加入 `.gitignore`；删除自选文件并重启可恢复默认 11 只，删除对应数据文件会清空购买记录、标记或备注。

### 表格字段与计算口径

| 列 | 页面展示 | 数据来源与口径 |
| --- | --- | --- |
| 持有 | 复选框；“N 笔”按钮显示已记录购买次数；已持有时下方显示当前/下一档赎回费 | 本地 `data/purchases.json` 的 `{ active, entries }`；勾选后弹窗记录购买日期与时分秒，前端按 15:00 确认规则和卖出规则计算 |
| 代码 | 6 位基金代码 | 自选代码 / 上游基金代码 |
| 名称 | 基金简称及标题后的 emoji 标记、备注预览（紧跟名称）、可点击的相关主题标签、AI 秒懂入口或“部分数据缺失”提示；备注与标记通过右键菜单编辑 | `jjxqy1_2` 的 `data.baseInfo`、`data.fundRelateTheme`；emoji 标记和备注来自本机文件 |
| AI 秒懂 | 点击名称下方的“AI 秒懂”打开弹窗，显示相关主题、报告期（兜底来源不显示报告期）和 AI 摘要 | 优先 `jjxqy2` 的 `data.fundHoldAiReportInfo.data` 中最新 `date` 且有 `text_summary` 的一条；为空时使用 `fundInterpretationV2` 的 `data.fundInterpret.summary` |
| 新浪估值 | 估值涨跌（%）与估值时间（月-日 时:分，无秒）；表头可排序，点击数值打开估值走势图弹窗 | 新浪财经 `mySinaFundValuation`（`hq.sinajs.cn/list=fu_{code}`）的 `changePct` 与 `time`，`date` / `deviation` 用于估值时间与悬停提示；无数据时显示“暂无估值”；图片 `https://image.sinajs.cn/newchart/v5/fundpre/min_s/{code}.gif` |
| 日涨幅 | 最新净值日的涨跌幅（%），涨红跌绿 | `baseInfo.RZDF`；非货币基金缺失时退回历史净值最新一天的 `JZZZL`；货币基金不估算 |
| 近 3 天 | 最近 3 个**交易日**累计涨幅（%） | 历史净值 `fundMNHisNetList` 最近 3 个日涨跌幅复利；某天 `JZZZL` 为 `--` 时退回“最新单位净值 / 3 个交易日前单位净值 − 1”；历史不足以覆盖 3 个交易日或货币基金显示“—” |
| 近 1 周 | 最近 5 个**交易日**累计涨幅（%） | 同上，取最近 5 个交易日日涨跌幅复利（`w1`）；历史不足以覆盖 5 个交易日或货币基金显示“—” |
| 近 2 周 | 最近 10 个**交易日**累计涨幅（%） | 同上，取最近 10 个交易日日涨跌幅复利（`w2`）；历史不足以覆盖 10 个交易日或货币基金显示“—” |
| 近 1 月 | 最近 20 个**交易日**累计涨幅（%） | 历史净值最近 20 个日涨跌幅复利（`m1`，`growthSource = "calc"`）；非货币基金不再使用官方 `title: "Y"` 区间；历史不足以覆盖最近 20 个交易日的日涨跌幅时显示“—”。货币基金没有日涨跌幅口径，沿用官方近 1 月涨幅 |
| 近 3 月 | 阶段涨幅（%） | 对应上游 `title: "3Y"`；缺失时按自然月回退 3 个月估算 |
| 近 6 月 | 阶段涨幅（%） | 对应上游 `title: "6Y"`；缺失时按自然月回退 6 个月估算 |
| 近 1 年 | 阶段涨幅（%） | 对应上游 `title: "1N"`；缺失时按自然月回退 12 个月估算 |
| 90 日标准差 | 最近 90 个交易日日涨跌幅（%）的样本标准差（未年化）；表头可排序，悬停显示计算窗口起止日期 | 历史净值 `fundMNHisNetList` 的 `JZZZL`，取日期升序最后 90 条计算样本标准差（除以 n−1）；不足 90 条或窗口内任一日缺失/非数字时 API 返回 `null`（显示“—”）；货币基金返回 `null`；API 字段 `stdDev90d` |
| 资产配置 / 特色数据 | 上半部分：股票/债券/现金/其他/基金占比（%）；下半部分：近 1 年最大回撤、夏普比率、波动率、跟踪误差，每行两项；不展示报告期和榜单标签 | 资产配置来自 `jjxqy2` 的 `fundAssetAllocationByDate`（取最新且有数据的一条，字段 `GP`、`ZQ`、`HB`、`QT`、`JJ`）；特色数据来自 `jjxqy1_2` 的 `uniqueInfo[0]`（`MAXRETRA1`、`SHARP1`、`STDDEV1`、`TRKERROR1` 及对应排名，`LABELINFO` 不再展示） |
| 券种分类 | 最新报告期利率债、信用债、可转债、其他债券占净值比（%）；每个有值的券种单独一行、上下排列；表头两个箭头分别按利率债或信用债占比排序（悬停 title 区分）；单元格可点击打开基金持仓弹窗 | `jjxqy2` 的 `fundBondInvestDistri`：`BONDTYPENEW` 为 2 / 1 / 3 / 4 时分别映射利率债 / 信用债 / 可转债 / 其他，取对应 `PCTNV`；排序使用 `bondAllocation.interestRate` / `credit` |
| 基金持仓（点击券种分类） | 重仓股票与重仓债券左右两栏，各自列示合计占净值比、名称/代码、占净值比、较上期变化；股票另列行业、持股数（万股）和打开弹窗时实时获取的涨跌，债券另列类型（`BONDTYPE` 映射）与有值时的评级 | `jjxqy2` 的 `fundInverstPosition.fundStocks` / `fundInverstPosition.fundboods`；报告期取 `expansion`（缺失时退回 `fundBondInvestDistri` 最新 `REPORTDATE`）；股票涨跌来自 `myQQStock` |
| 净值日期 | 最新净值日期；日期下方显示基金类型与基金公司 | `baseInfo.FSRQ`，缺失时退回历史净值最新日期；类型/公司来自 `baseInfo` |
| 卖出费 / 限购 | 上下排列“X天免”或“通常免赎回费”标签与限购摘要 | `jjxqy1_2` 的 `rateInfo.sh`（`time` / `money` + `rate`）、`rateInfo.SHZT`、`rateInfo.SGZT`、`rateInfo.MAXSG` 与 `riskInfo.sgztMark` / `tradeMarkList`；`MAXSG` 仅在该基金为限购状态时作为单日累计上限；免赎回费天数由前端从 `rateInfo.sh` 的 0 费率档位条件解析 |
| 购买记录 / 赎回费 | 逐笔显示完整购买时间；每档一行显示“费率，N天后15:00售出”，悬停显示具体日期；整列可点击打开购买记录弹窗 | 本地 `data/purchases.json` 的 `entries` + 行内 `trade.redemption.fees`；按 15:00 确认规则、周末顺延和自然日计算，详见下方口径 |
| 操作 | 点击“移除”先确认，确认后移除基金并同步清理其购买记录、emoji 标记和备注 | 调用 `DELETE /api/watchlist/:code` |

补充说明：

- **涨幅排名口径**：排名由前端 `public/ranking.js` 的 `computeGrowthRanks` 基于当前自选列表的全部行计算，不在服务端缓存；各分类的 `total` 是该分类的基金只数（含该指标缺失的基金），每项 `rank` 为 1 + 严格高于该基金(按两位小数比较)的只数。该排名是“当前自选内同分类排名”，不是全市场同类排名；页面不含涨幅数值的单元格不显示排名。`/api/funds` 的 `growthRank` 仍是上游官方区间排名字段，不参与此自选内排名的显示。
- **新浪估值口径**：`getSinaFundValuations` 迁自 TiantianFundApi 的 `src/module/mySinaFundValuation.js`，一次请求把全部自选基金代码拼成 `fu_025687,fu_110022,…` 批量查询；响应是 GB18030 文本，按原模块字段解析并计算 `deviation`。`changePct` 为百分数（如 `0.7174` 显示为 `+0.72%`）；没有 `fu_` 行情的基金（如货币基金/纯债基金）`sinaValuation` 为 `null`，显示“暂无估值”。估值图片仅按基金代码拼出固定新浪地址，不加代理缓存；弹窗图片加载失败时显示对应提示。
- **90日标准差口径**：取最近 90 个交易日（按历史净值日期升序的最后 90 条）的日涨跌幅 `JZZZL`（百分数），计算样本标准差 `sqrt(Σ(xᵢ − x̄)² / (n − 1))`，结果单位为 %，未年化。窗口不足 90 条或其中任一日涨跌幅缺失/非数字时返回 `null`，页面显示“—”；货币基金返回 `null`，避免把货币基金日涨跌幅为 0 误算成“零波动”。前端按 `stdDev90d.value` 的数值排序（首次点击降序，再点升序），缺失值始终置底。
- **近 1 月改为交易日口径**：非货币基金固定取最近 20 个交易日日涨跌幅复利，即使上游有官方近 1 月值也不采用；近 3 月/6 月/1 年仍优先使用上游官方区间涨幅，官方值缺失时才按历史净值估算。`growthSource` 会标明 `official` 或 `calc`。
- **近 1 周 / 近 2 周分别按 5 / 10 个交易日近似**，不是自然日 7 / 14 天；节假日会导致实际日期跨度大于自然日。两者和近 3 天一样按日涨跌幅复利，即 `(∏(1 + 每日涨跌幅/100) − 1) × 100%`，不是把每日涨幅直接相加。
- **货币基金**没有普通基金的“日涨跌幅”口径，页面不显示近 3 天、近 1 周、近 2 周、日涨幅和 90 日标准差（显示“—”），避免给出误导性的 0%；近 1 月沿用官方区间值，近 3 月/6 月/1 年官方阶段涨幅照常展示。
- **券种分类取最新报告期**：同一报告期只映射四类债券占比，缺失类别返回 `null`；不做二次加总，避免把不同报告期或未知券种混在一起。数值为零表示该类别当期占比为 0。
- **券种分类与特色数据采用单列上下排列**：每个有值的券种、每项有值的特色指标各占一行，名称在左、数值在右；不再使用两列并排网格。因此两列可分别收窄到 112px 与 136px，把宽度让给其余数据列，同时保留表格左右 10px 内边距；特色数据的超长榜单标签会在标签内换行，不挤出一行或覆盖相邻列。
- **基金持仓来自同一持仓接口**：`extractHoldings` 直接读取 `fundInverstPosition.fundStocks`（重仓股票）和 `fundInverstPosition.fundboods`（重仓债券），随该基金的 `jjxqy2` 响应一起加工为行内的 `holdings` 字段，不新增网络请求。保留上游数组顺序并过滤无名称也无代码的空项；`fundStocks` 或 `fundboods` 为空时保留空数组，两者都为空时 `holdings` 为 `null`。合计占净值比为该数组列示证券 `pct` 之和，不代表基金全部持仓；债券类型由 `BONDTYPE` 映射，未知值不展示类型；债券评级仅在至少一只重仓债券有评级时展示。
- **0 占比前台隐藏**：资产配置和券种分类中占比为 0 的类别不展示；某一列所有可展示类别都为 0 时显示“暂无数据”，接口仍保留原始数值。
- **卖出费与限购**：`rateInfo.sh` 是卖出赎回费档位，`time` 为持有期限条件，`rate` 为对应费率；`MAXSG` 为单日累计购买上限，开放申购时上游可能返回 `100000000000` 的占位值，页面不会把它当作真实限购。货币基金的特殊强制赎回费条款会完整保留在弹窗中。
- **持有与赎回费档位口径**：购买时间接受 `YYYY-MM-DDTHH:mm:ss`（兼容旧的纯日期/分钟，秒按 00 处理），不能晚于当前时间；同一秒重复记录会去重，每只基金最多 100 笔。确认日按 15:00 切分：15:00 前按当日、15:00 及以后顺延 1 天，遇周六/周日再顺延到周一；法定节假日未单独处理。持有天数按确认日到今天的自然日差计算，确认当天为第 0 天；购买后尚未到确认日时，下一档/免手续费天数会把这段等待时间计入。前端解析 `trade.redemption.fees` 中长度不超过 60 个字符且能识别持有期限的常规档位（`< N天`、`≤ N天`、`N天 ≤ 持有期限 < M天`、`≥ N天`），冗长的特殊强制赎回费条款不参与档位计算；货币基金的“本基金不收取赎回费用”按 0% 处理。表格“购买记录 / 赎回费”列逐笔显示完整购买时间、下一档和免手续费的相对天数与具体日期；弹窗额外显示确认日和当前档位，并汇总全部份额免手续费还需多少天。下一档/免手续费提示除了相对天数，还会写出“几月几日 15:00 后”的具体日期（跨年份时带年份），避免只看到“8 天后”无法对应实际日期。档位颜色随费率升高由绿/蓝/黄过渡到红色；无卖出规则时显示“费率未知”，仍可保存时间。
- **缺失就是缺失**：上游为 `--`、空字符串或 `null` 时统一转成 `null`，页面显示“—”，不会伪造为 0。
- **估算值可能与官方不同**：估算只用 240 条历史净值（`pageIndex=1&pagesize=240`）；不足所需历史时保持 `null`（显示“—”）。分红、拆分等情形下，按日涨跌幅复利比直接用单位净值更稳妥，但历史不足时仍以单位净值比值作为兜底。
- 上游个别接口失败时，页面保留仍能取得的字段并在名称下方给出“部分数据缺失”提示；可用字段的详细信息可由 `/api/funds` 的 `warnings` 查看。代码不存在时同样会保留一行并提示，而不是整表报错。
- 上游数据属于第三方公开信息，可能存在延迟或变更，仅用于学习与数据展示，不构成投资建议。

## 配置项

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `5180` | 看板 HTTP 服务端口 |
| `HOST` | `127.0.0.1` | 监听地址。默认只允许本机访问，请勿在无防护的情况下改为公网地址 |
| `CACHE_TTL_MS` | `300000`（5 分钟） | 上游响应内存缓存时长 |
| `UPSTREAM_TIMEOUT_MS` | `20000` | 单次直连上游数据的超时时间（毫秒） |
| `FUND_CONCURRENCY` | `4` | 批量取基金时的并发数，限制在 1–8 |
| `MAX_WATCHLIST` | `100` | 自选基金数量上限，限制在 1–300 |

### 缓存与刷新机制

上游缓存只保存在看板 Node 进程的内存里，不写入磁盘；服务重启后清空，启动时也不会预取。API 响应带 `Cache-Control: no-store`，前端请求也使用 `cache: 'no-store'`，因此浏览器不会缓存基金数据。

服务端使用两个 `Map`：

- `cache`：保存成功取得的上游原始 JSON，并记录过期时间。
- `inflight`：保存正在请求中的 Promise，相同请求同时到达时合并为一次上游请求。

缓存按“接口名 + 请求参数”区分，当前缓存六类数据：

| 数据 | 缓存键示例 | 默认 TTL | 缓存内容 |
| --- | --- | --- | --- |
| 基金概况、阶段涨幅、特色数据、卖出费/限购 | `jjxqy1_2?fcode=025687` | 5 分钟 | `jjxqy1_2` 完整原始响应 |
| 资产配置、券种分类、持仓 | `jjxqy2?fcode=025687` | 5 分钟 | `jjxqy2` 完整原始响应 |
| 历史净值（首屏） | `fundMNHisNetList?FCODE=025687&pageIndex=1&pagesize=240` | 5 分钟 | 首屏 240 条历史净值记录 |
| 历史净值（加载更多） | `fundMNHisNetList?FCODE=025687&pageIndex=2&pagesize=30` | 5 分钟 | 对应分页的 30 条历史净值记录 |
| 基金搜索联想 | `fundSearch?key=易方达&m=1` | **60 秒** | 当前关键词的搜索响应 |
| 重仓股票实时行情 | `myQQStock?codes=688361,688200,…` | **不读取缓存**，每次打开持仓弹窗强制刷新 | 腾讯行情批量响应（结果仍写入 5 秒缓存供并发合并） |
| 新浪基金估值 | `mySinaFundValuation?codes=025687,110022,…` | 60 秒（`refresh=1` 时强制刷新） | 新浪 `fu_` 批量估值响应 |

表格行和指标不单独缓存；即使三个上游接口都命中缓存，`/api/funds` 每次仍会重新执行 `buildRow`，计算日涨幅、近 3 天/1 周/2 周/1 月、资产配置和券种分类等字段。

`/api/funds` 首屏对历史净值固定请求 `pageIndex=1&pagesize=240`，用于表格指标计算；弹窗点击“加载更多”时按 `pageIndex=2、3…&pagesize=30` 拉取更早记录。上游返回的 `TotalCount` 决定总条数，老基金和货币基金可达数千条，因此完整历史不限于 240 条，每页响应分别按 5 分钟缓存。首屏 240 条历史中：

- 近 3 天/1 周/2 周/1 月分别使用最近 3/5/10/20 个交易日；
- 90 日标准差使用最近 90 个交易日的日涨跌幅，从首屏 240 条历史内计算，不需要额外请求；
- `/api/funds` 行内的 `dailyGrowth` 只返回最近 30 个交易日，`monthlyGrowth` 返回最近 12 个自然月；更早日数据通过分页接口加载；
- 近 3 月/6 月/1 年优先使用概况接口的官方区间涨幅，官方缺失时才用这 240 条历史净值估算；
- 缓存中存储的是对应请求的完整历史响应；弹窗每加载一页就会多缓存一个 30 条的分页结果。

手动点击“刷新数据”时：

1. 前端调用 `GET /api/funds?refresh=1`；如果已有加载在进行，`state.loading` 会阻止重复刷新。
2. 请求范围是**全部自选基金**，不是当前搜索过滤后可见的基金。
3. 服务端对每只基金分别请求概况、持仓/券种、历史净值三个接口，并设置 `force=true` 跳过缓存读取。
4. 成功后用新响应覆盖原缓存，并将对应条目的 5 分钟 TTL 重新计时。
5. 失败时本次请求返回错误行或部分缺失数据，不写入新缓存。

几个细节：

- 刷新是“绕过缓存读取并覆盖”，不是先清空缓存；某个接口刷新失败时旧缓存条目仍然存在。如果旧条目的 TTL 尚未过期，后续普通请求仍可能读到旧值。
- 如果相同上游请求正在执行，即使 `force=true` 也会复用该 in-flight 请求，不会重复发一次。
- “刷新数据”不会刷新基金搜索缓存；搜索缓存 60 秒后自然过期，或再次搜索时重新请求。重仓股票行情则在每次打开持仓弹窗时强制请求；同一批代码若同时有请求正在进行，仍会复用 in-flight 请求。
- 当前 11 只自选一次完整刷新最多产生约 `11 × 4 + 1 = 45` 个上游请求（`+1` 为一次批量新浪估值；AI 兜底只为缺少持仓摘要的基金请求）；基金并发数为 4，单只基金内部三个主接口并行，因此最多约 12 个主请求同时进行。
- 缓存条目上限约 800 条，超过后先清理过期项，再按插入顺序删除旧条目。

## 迁入的数据抓取层

`lib/tiantian.js` 包含迁入的六个数据接口和一个 AI 基金解读兜底接口，均为固定 HTTPS 地址，不作为通用代理开放：

| 原 TiantianFundApi 接口 | 本项目方法 | 请求 | 用途 |
| --- | --- | --- | --- |
| `jjxqy1_2` | `getFundOverview(params)` | `POST https://dgs.tiantianfunds.com/merge/m/api/jjxqy1_2` | 基金概况、阶段涨幅、特色数据 |
| `jjxqy2` | `getFundPosition(params)` | `POST https://dgs.tiantianfunds.com/merge/m/api/jjxqy2` | 持仓、资产配置与券种分类 |
| `fundMNHisNetList` | `getFundHistory(params)` | `POST https://fundmobapi.eastmoney.com/FundMNewApi/FundMNHisNetList` | 历史净值（首屏 `pageIndex=1`、`pagesize=240`）；弹窗加载更多按页请求，用于计算指标和逐日涨跌幅表格 |
| `fundSearch` | `searchFunds(params)` | `GET https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx` | 基金搜索联想 |
| `myQQStock` | `getStockQuotes(params)` | `GET https://qt.gtimg.cn/q=sh688361,sz300604,…` | 腾讯股票行情：批量获取最新价、涨跌额与 `changePct`，用于重仓股票实时涨跌 |
| `mySinaFundValuation` | `getSinaFundValuations(params)` | `GET https://hq.sinajs.cn/list=fu_025687,fu_110022,…` | 新浪基金估值：批量获取估值涨跌 `changePct`、估值时间 `time`，用于“新浪估值”列 |
| `fundInterpretationV2`（额外兜底） | `getFundInterpretation({ fundCode })` | `GET https://aicdn.tiantianfunds.com/ai-market/cdn/fundInterpretationV2?fundCode=110011` | AI 基金解读：仅当 `jjxqy2` 没有 AI 摘要时请求，取 `fundInterpret.summary` 作为“AI 秒懂”正文 |

实现要点：

- 原项目的 `src/module/{jjxqy1_2,jjxqy2,fundMNHisNetList,fundSearch,myQQStock,mySinaFundValuation}.js` 及 `src/utils/index.js` 中 `baseData`、设备参数、`validmark` 固定请求头和 `jjxqy1_2` 的 `fields` 字段列表均按原值迁入；公共参数在前、业务参数在后的合并顺序保持一致。
- 原实现使用 `axios.post(url, URLSearchParams)` 和 `axios(url, { params })`；本项目改用 Node 内置 `fetch` + `URLSearchParams` + `AbortSignal.timeout`，没有新增依赖，仍由 `server.js` 统一做 5 分钟内存缓存、in-flight 合并、并发限制和部分失败降级。
- `myQQStock` 返回 GBK 编码的腾讯行情文本，迁入后用 `TextDecoder('gbk')` 解码并解析 `changePct` 等字段；股票代码按原模块规则转为 `sh` / `sz` / `bj` / `hk` 前缀，支持一次批量查询。
- `mySinaFundValuation` 一次请求把多个基金代码拼成 `fu_{code}` 列表批量查询；响应为 GB18030 文本，用 `TextDecoder('gbk')` 解码后按原模块的 `var hq_str_fu_{code}="..."` 字段格式解析，空行情行（如 `fu_021917=""`）会被跳过。
- `createTiantianClient({ fetchImpl, timeoutMs })` 支持注入传输函数，便于离线单元测试；各公开方法只发送对应接口所需的请求，普通基金接口返回上游原始 JSON，股票行情与新浪估值返回解析后的数组，由 `lib/aggregate.js` 继续负责统计口径与缺失值处理。
- 迁入依据原项目 MIT 许可，版权与许可文本见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 接口

所有接口返回 UTF-8 JSON，带 `Cache-Control: no-store`。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/health` | 健康检查：`{ ok, dataSource: "tiantian-direct", upstream: ["jjxqy1_2", "jjxqy2", "fundMNHisNetList", "fundSearch", "myQQStock", "mySinaFundValuation", "fundInterpretationV2"], time }`，`upstream` 表示已内置的数据接口 |
| `GET /api/funds?codes=025687,110022&refresh=1` | 获取并加工多只基金。`codes` 省略时使用当前自选；`refresh=1` 跳过本服务缓存。返回 `{ generatedAt, elapsedMs, codes, rows, sinaValuationError }`，每行字段见下；新浪估值会为全部 codes 批量请求并写入每行 `sinaValuation`（无数据为 `null`） |
| `GET /api/funds/:code/growth?page=2&pageSize=30` | 获取单只基金历史日涨跌幅分页，按日期从新到旧返回 `{ code, page, pageSize, totalCount, hasMore, rows }`，`rows` 为 `{ date, pct }`；`page` 默认 1，`pageSize` 默认 30、范围 1–100 |
| `GET /api/search?q=易方达蓝筹` | 基金搜索联想，调用迁入的 `fundSearch`，最多返回 8 条 `{ code, name, type, company, inWatchlist }`；`q` 为空返回空数组 |
| `GET /api/stocks?codes=688361,688200` | 批量获取腾讯股票行情，`codes` 为 5–6 位数字、逗号分隔，最多 50 只；每次请求强制刷新，返回 `{ generatedAt, codes, quotes }`，`quotes` 为 `{ code, name, current, changeAmt, changePct, time }` |
| `GET /api/valuation?codes=025687,110022` | 批量获取新浪基金估值，`codes` 最多 100 只 6 位基金代码；返回 `{ generatedAt, codes, valuations, missing }`，`valuations` 每项为 `{ code, name, time, date, estVal, nav, accNav, changeAmt, changePct, deviation, direction }`，`missing` 为无 `fu_` 行情（不发估值）的代码 |
| `GET /api/watchlist` | `{ codes, max }` |
| `POST /api/watchlist` | 请求体 `{"code":"025687"}` 或 `{"codes":["025687","110022"]}`；返回 `{ codes, added, existing }`，已有代码不会重复，超上限或格式错误返回 400 |
| `DELETE /api/watchlist/:code` | 移除自选，并同步删除该基金的购买记录、emoji 标记和备注；返回 `{ codes, removed, cleared }`，`cleared` 为三个布尔值。移除不存在的代码也返回 200，`removed` 为空数组，但会清理可能残留的关联数据 |
| `GET /api/purchases` | 返回本机全部购买记录 `{ purchases: { "025687": { active, entries } } }` |
| `GET /api/purchases/:code` | 返回单只基金购买记录 `{ code, purchase }`；无记录时 `purchase` 为 `null` |
| `PUT /api/purchases/:code` | 请求体 `{"active":true,"entries":["2026-12-01T14:30:18","2026-11-15T09:30:00"]}`；时间会去重、升序保存，未来时间、空记录标记持有或超过 100 笔返回 400；兼容旧的 `dates` 字段和缺少秒的时间（秒按 00 处理）；返回 `{ code, purchase }`，`entries` 为空时删除该基金记录 |
| `DELETE /api/purchases/:code` | 清空该基金购买记录；返回 `{ code, purchase: null, removed }` |
| `GET /api/marks` | 返回本机全部 emoji 标记 `{ marks: { "025687": ["heart", "money"] } }` |
| `GET /api/marks/:code` | 返回单只基金标记 `{ code, marks }` |
| `PUT /api/marks/:code` | 请求体 `{"marks":["heart","money"]}`；只接受 `heart` / `shield` / `lift` / `money`，去重并按固定顺序保存；返回 `{ code, marks }`，空数组合法并会删除该基金记录 |
| `DELETE /api/marks/:code` | 清空该基金 emoji 标记；返回 `{ code, marks: [], removed }` |
| `GET /api/notes` | 返回本机全部备注 `{ notes: { "025687": "..." } }` |
| `GET /api/notes/:code` | 返回单只基金备注 `{ code, note }`；无备注时 `note` 为 `null` |
| `PUT /api/notes/:code` | 请求体 `{"note":"..."}`；最多 1000 字符，空字符串会删除该基金备注；返回 `{ code, note }` |
| `DELETE /api/notes/:code` | 删除该基金备注；返回 `{ code, note: null, removed }` |

`/api/stocks` 的 `changePct` 为百分比数值（例如 `-0.30` 表示 `-0.30%`），由腾讯行情的 GBK 文本解析后转为数字；上游未返回某只股票时，`quotes` 中不会出现该项，前端显示“—”。

`/api/valuation` 的 `changePct` 为百分比数值（例如 `0.7174` 表示 `+0.72%`），`time` 为估值时间（`HH:mm:ss`），`date` 为估值日期；`missing` 为新浪未返回 `fu_` 行情的基金代码。

`/api/funds` 每行关键字段：

```json
{
  "code": "025687",
  "name": "国泰半导体制造精选混合发起C",
  "type": "混合型-偏股",
  "category": "stock",
  "company": "国泰基金",
  "relatedThemes": [
    { "code": "BK000054", "name": "半导体" },
    { "code": "BK000053", "name": "电子" },
    { "code": "BK000388", "name": "TMT" },
    { "code": "BK000481", "name": "高端制造" }
  ],
  "marks": ["heart", "money"],
  "note": "半导体主题，波动较大，长期观察。",
  "aiSummary": {
    "reportDate": "2026-09-30",
    "text": "该基金聚焦半导体产业链。主要仓位配置在半导体设备领域，如中微公司和北方华创。同时布局核心零部件和晶圆代工领域，包括富创精密和华虹宏力。"
  },
  "navDate": "2026-12-21",
  "dayGrowth": -1.27,
  "isMoneyFund": false,
  "historyTotal": 241,
  "dailyGrowth": [
    { "date": "2026-11-10", "pct": 0.71 },
    { "date": "2026-12-21", "pct": -1.27 }
  ],
  "monthlyGrowth": [
    { "month": "2026-11", "pct": 39.47, "days": 21 },
    { "month": "2026-12", "pct": -4.4, "days": 15 }
  ],
  "growth": { "d3": -2.6549, "w1": 0.5838, "w2": -0.6839, "m1": 14.4337, "m3": -22.19, "m6": -15.29, "y1": 62.45 },
  "growthSource": { "d3": "calc", "w1": "calc", "w2": "calc", "m1": "calc", "m3": "official", "m6": "official", "y1": "official" },
  "growthRank": { "m1": null, "m3": 3768, "m6": 1962, "y1": 10 },
  "stdDev90d": { "value": 4.2784, "days": 90, "startDate": "2026-08-10", "endDate": "2026-12-21" },
  "purchase": { "active": true, "entries": ["2026-11-15T09:30:00", "2026-12-01T15:10:18"] },
  "sinaValuation": {
    "code": "025687",
    "name": "国泰半导体制造精选混合发起C",
    "time": "16:05:00",
    "date": "2026-12-21",
    "estVal": 1.6389,
    "nav": 1.6643,
    "accNav": 1.6643,
    "changeAmt": -0.3526,
    "changePct": -1.5279,
    "deviation": "-1.53%",
    "direction": "📉"
  },
  "allocation": { "date": "2026-09-30", "stock": 94.16, "bond": 4.32, "cash": 3.1, "other": 0, "fund": null },
  "bondAllocation": { "date": "2026-09-30", "interestRate": 4.32, "credit": 0, "convertible": 0, "other": 0 },
  "holdings": {
    "reportDate": "2026-09-30",
    "stockTotalPct": 87.35,
    "bondTotalPct": 4.32,
    "stocks": [
      { "code": "688361", "name": "中科飞测", "industry": "电子", "pct": 9.66, "change": -0.06, "changeType": "减持", "shares": 4 }
    ],
    "bonds": [
      { "code": "019846", "name": "26国债14", "type": "利率债", "pct": 4.32, "change": 4.32, "changeType": "新增", "rating": null }
    ]
  },
  "trade": {
    "redemption": {
      "status": "开放赎回",
      "fees": [
        { "condition": "持有期限 < 7天", "rate": "1.50%" },
        { "condition": "7天 ≤ 持有期限 < 30天", "rate": "0.50%" },
        { "condition": "持有期限 ≥ 30天", "rate": "0.00%" }
      ]
    },
    "purchase": {
      "status": "开放申购",
      "maxDailyAmount": null,
      "notice": null
    }
  },
  "highlight": {
    "labels": ["入选·热基收益榜"],
    "maxDrawdown1y": 54.6894,
    "maxDrawdownRank": 1507,
    "sharpe1y": null,
    "sharpeRank": null,
    "volatility1y": null,
    "volatilityRank": null,
    "trackingError1y": null,
    "trackingErrorRank": null
  },
  "warnings": [],
  "available": true
}
```

（以上为实测快照，净值日期 2026-12-21，实际数据以实时上游为准。）字段不存在时返回 `null` 或空数组，不抛错。

每行还包含 `historyTotal`（历史净值总条数）、`dailyGrowth`（最近 30 个交易日的 `{ date, pct }`，按日期升序；完整数组中仅节选两行作示例）和 `monthlyGrowth`（最近 12 个自然月的 `{ month, pct, days }`，按 `pct` 复利计算，`days` 为该月参与计算的交易日数）。日涨幅弹窗初始展示这最近 30 个交易日并按日期从新到旧排列，点击“加载更多”后调用 `/api/funds/:code/growth` 获取更早分页并去重追加；`pct` 缺失时为 `null`。

`stdDev90d` 为近 90 个交易日日涨跌幅（%）的样本标准差（未年化），无数据时为 `null`：`value` 为数值（如 `4.2784` 表示 4.28%），`days` 为样本交易日数（固定 90），`startDate` / `endDate` 为参与计算的首尾净值日期。只使用日期升序最后 90 条记录；不足 90 条、窗口内有缺失值或货币基金均为 `null`。前端按 `value` 排序并显示两位小数。

`relatedThemes` 为上游 `data.fundRelateTheme` 的相关主题，按上游顺序去重后输出 `{ code, name }`；无主题时为空数组。`aiSummary` 优先取 `data.fundHoldAiReportInfo.data` 中最新的、有 `text_summary` 的一条，输出 `{ reportDate, text }`；持仓摘要为空时再请求 `fundInterpretationV2`，取 `data.fundInterpret.summary`，输出 `{ reportDate: null, text }`；两个来源都为空时是 `null`。两者都不参与排序或筛选，仅用于名称下方标签和 AI 秒懂弹窗。

`marks` 为本地 emoji 标记，来自 `data/marks.json`，不参与上游请求；取值为 `heart`、`shield`、`lift`、`money`，分别对应 ❤️、🛡️、🏋🏿、💸。`/api/funds` 按基金代码合并到每行；前端多选标记时使用 OR 逻辑（拥有任一选中标记即显示），并与搜索、分类和排序叠加。

`note` 为本地基金备注，来自 `data/notes.json`，不参与上游请求；无备注时为 `null`。备注是纯文本，最多 1000 字符，保留内部换行，首尾空白会被去掉；页面用 `textContent` 渲染，不解析 HTML。

`purchase` 为本地购买记录，来自 `data/purchases.json`，不参与上游请求：`active` 表示当前是否持有，`entries` 为升序、去重后的本地购买时间（`YYYY-MM-DDTHH:mm:ss`，无时区偏移，按看板所在机器的本地时区解释）。`/api/funds` 按基金代码把记录合并到每行；该字段不包含计算后的确认日与费率档位，前端用 `public/purchase-calc.js` 结合行内 `trade.redemption.fees` 和当前时间逐笔计算，避免把“今天”固化在 API 响应里。页面取消“持有”勾选会直接删除该基金记录；API 仍兼容读取旧版 `active: false` 记录，但新页面不会再产生这类记录。旧版 `dates` 字段、纯日期或只有分钟的时间仍会被读取，缺失的秒按 00 处理。

`category` 为前端分类筛选使用的字段：`qdii` 表示类型包含 QDII（优先于股票占比判断）；否则资产配置 `allocation.stock` 大于 0 时为 `stock`（股基）；其余（含股票占比为 0、`null` 或整行数据缺失）为 `bond`（债基）。该分类是展示用口径，不等同于基金合同或监管分类。

`trade` 为单只基金的交易规则：`redemption.fees` 按上游顺序列出卖出赎回费档位，`condition` 为持有期限条件，`rate` 为费率；`purchase.status` 为申购状态，`purchase.maxDailyAmount` 为限购状态下的单日累计购买上限（单位：元），`purchase.notice` 为公告摘要。开放申购或上游未提供限购金额时，`maxDailyAmount` 为 `null`。

`holdings` 为基金重仓持仓：`reportDate` 为报告期，`stockTotalPct` / `bondTotalPct` 分别为重仓股票、重仓债券列示项的占净值比合计，`stocks` 对应 `fundInverstPosition.fundStocks`，每项含股票代码 `code`、名称 `name`、行业 `industry`、占净值比 `pct`（%）、较上期变化 `change` 及类型 `changeType`（增持/减持/新增等）、持股数 `shares`（万股）；`bonds` 对应 `fundInverstPosition.fundboods`，每项含债券代码 `code`、名称 `name`、债券类型 `type`（`BONDTYPE` 映射：1 信用债、2 利率债、3 可转债、4 其他、5 同业存单）、占净值比 `pct`（%）、较上期变化 `change` 及类型 `changeType`、评级 `rating`。上游没有持仓或两个数组均为空时 `holdings` 为 `null`；单个数组为空时保留 `[]`。示例仅节选首项。

`sinaValuation` 为新浪基金估值：`changePct` 为估值涨跌（百分比数值），`time` / `date` 为估值时间与日期，`estVal` 为估算净值，`nav` / `accNav` 为最新单位/累计净值，`deviation` 为估算偏差字符串，`direction` 为方向符号；新浪未返回该基金 `fu_` 行情时该字段为 `null`。`sinaValuationError` 是 `/api/funds` 顶层字段：批量获取估值失败时为错误消息，否则 `null`。

## 项目结构

```text
fund-dashboard/
├─ server.js                 # HTTP 服务、静态资源、API、缓存/并发去重/超时、自选/购买记录/标记持久化（零依赖）
├─ lib/
│  ├─ tiantian.js            # 迁入的六个数据接口 + AI 基金解读兜底（含腾讯股票行情、新浪估值）
│  ├─ aggregate.js           # 纯函数：缺失值清洗、区间计算、资产/交易字段提取、行组装
│  ├─ purchases.js           # 购买时间校验、去重、排序与持久化快照
│  ├─ marks.js               # emoji 标记白名单、去重、排序与持久化快照
│  └─ notes.js               # 基金备注长度校验与持久化快照
├─ public/
│  ├─ index.html             # 语义化页面结构
│  ├─ styles.css             # 主题、表格/卡片响应式布局、状态与无障碍样式
│  ├─ app.js                 # 前端状态、渲染、排序、搜索联想、添加/移除、刷新
│  ├─ ranking.js             # 当前自选内同分类涨幅排名（纯函数，可单元测试）
│  └─ purchase-calc.js       # 赎回费档位、持有天数与免手续费计算（浏览器/Node 共用）
├─ test/
│  ├─ aggregate.test.js      # 数据加工单元测试
│  ├─ ranking.test.js        # 涨幅排名单元测试
│  ├─ purchases.test.js      # 购买时间、15:00 确认日与赎回费档位计算单元测试
│  ├─ marks.test.js          # emoji 标记白名单与持久化结构单元测试
│  ├─ notes.test.js          # 基金备注校验与持久化结构单元测试
│  └─ tiantian.test.js       # 数据抓取层单元测试（注入 fetch，完全离线）
├─ data/
│  ├─ watchlist.json         # 运行时生成的自选列表（最多 100 只）
│  ├─ purchases.json         # 运行时生成的购买记录（每个基金最多 100 笔）
│  ├─ marks.json             # 运行时生成的 emoji 标记
│  └─ notes.json             # 运行时生成的基金备注
├─ screenshots/              # 桌面、移动端与各弹窗截图
├─ THIRD_PARTY_NOTICES.md    # TiantianFundApi 的 MIT 许可与迁入说明
├─ package.json
└─ README.md
```

## 测试与验证

```powershell
npm test
```

使用 Node 内置测试运行器，共 **66 个用例**：

- `test/aggregate.test.js`（34 个）：数字/缺失值清洗、基金三类划分、日期与自然月回退、历史日涨跌幅提取、3 日/5 日/10 日/20 日复利与净值兜底、近 90 个交易日样本标准差（窗口、样本不足、缺失值、货币基金）、自然月复利月涨跌幅、资产配置与券种分类提取、重仓股票与重仓债券提取及空值处理、持仓合计占净值比与 `BONDTYPE` 类型映射、卖出费档位与限购提取、特色数据与相关主题提取、AI 秒懂摘要取最新报告期、AI 基金解读兜底提取、`buildRow` 正常/货币基金/部分缺失/完全缺失等分支，以及近 1 周/近 1 月的交易日口径和历史不足处理。
- `test/ranking.test.js`（5 个）：涨幅排名指标清单、按分类排名与总数、并列名次跳号、按两位小数比较、重复代码与缺失值处理、分类判定。
- `test/purchases.test.js`（10 个）：购买时间格式/未来时间/去重排序校验、旧日期字段兼容、持有记录必须至少一条时间、损坏记录忽略、15:00 前后与周末确认日、赎回费档位边界解析、当前档位与下一档、逐笔与多笔汇总、免手续费天数、货币基金 0% 处理与费率颜色分档。
- `test/marks.test.js`（2 个）：四个 emoji 标记的白名单、去重与固定顺序，损坏代码忽略、空标记清理和 `marks` 序列化结构。
- `test/notes.test.js`（2 个）：备注首尾空白清理、内部换行保留、1000 字符上限、损坏代码/空备注忽略与 `notes` 序列化结构。
- `test/tiantian.test.js`（13 个）：注入 fetch 的离线单测，校验六个迁入接口和 AI 基金解读兜底的 URL、方法、POST 表单/GET 查询串、公共 App 参数、`validmark` 请求头、业务参数透传、`jjxqy1_2` 固定字段、腾讯行情批量代码与 `changePct` 解析、新浪估值 `fu_` 批量解析，以及 HTTP 错误、非 JSON、读取失败、网络异常、超时和配置校验；不访问外网。

本次迁移还做了真实上游对账：分别调用 TiantianFundApi 原模块和 `lib/tiantian.js`，抓包比对六个接口的 URL、方法、业务参数与关键请求头（`validmark`、`Content-Type`、腾讯行情 `Referer`），并将直连响应与本地 3000 端口响应逐字段比对，结果一致。新服务启动后 `/api/funds` 返回全部自选数据且各字段与迁移前一致，搜索联想可用；`/api/stocks` 批量返回 10 只重仓股票的最新价与 `changePct`；`/api/valuation` 批量返回 9 只自选基金的新浪估值，`025687` 的 `changePct` 为 `0.7174`、估值时间 `16:05:00`。

页面与本机 API 已用真实浏览器（Chromium/Edge）验证：首屏加载、添加基金的搜索联想与键盘选择、自选列表的搜索过滤与清除、过滤后排序、添加/移除并持久化、移除基金先确认且取消不会删除、确认后同步清理购买记录/标记/备注、表头升降序、空值置底、刷新状态、错误态与重试、加载骨架；19 列布局、名称列 180px、资产配置与特色数据合并为一列上下排列；八个涨幅列的当前自选内同分类排名标签（84 个标签逐一与显示值核对）、名称/筛选/排序不改变排名、缺失值无排名、窄屏与桌面无溢出；新浪估值列（9 只有估值、2 只暂无估值）、估值时间为月-日 时:分（无秒）、点击表头按估值涨跌升降序且空值置底、点击估值打开 335×191 新浪走势图弹窗、图片按基金代码替换、估值时间与涨跌显示、Esc 关闭焦点返回、无估值基金不可点；90 日标准差列（10 只非货币基金有值、1 只货币基金显示“—”）、悬停显示计算窗口起止日期、点击表头升降序且缺失值置底、移动端卡片显示正常；券种分类文字后的两个内联箭头独立排序（title/aria-label 区分利率债/信用债、降序/升序、空值置底、当前按钮箭头与 `aria-sort`、24px 目标尺寸）；持有复选框（勾选打开记录弹窗、取消勾选清空全部购买记录、取消弹窗恢复原勾选状态）、购买记录弹窗（添加/移除多个日期与时分秒、重复与未来时间提示、15:00 前后与周末确认日差异、“几月几日 15:00 后”降档日期、保存后刷新表格、逐笔当前/下一档/免手续费天数、多笔取最高当前档位与最早降档、费率颜色分档、`Esc`/遮罩/关闭按钮与移动端单列布局）；新增“购买记录 / 赎回费”列逐笔显示完整购买时间、下一档天数与免手续费日期，费率按档位着色，整列（含空状态“—”）可点击打开购买记录弹窗；名称下方相关主题标签可点击筛选/再次取消、多选 OR、选中高亮、顶部主题筛选条与清除入口；右键基金行菜单（添加/编辑备注、四个标记、已选勾选、Shift+F10/菜单键、Esc 关闭并返回焦点），已添加 emoji 直接显示在标题后；AI 秒懂入口，主接口没有 AI 摘要时自动请求 `fundInterpretationV2` 并显示兜底解读，AI 弹窗显示报告期/兜底标识、相关主题和摘要并支持 `Esc`、遮罩、关闭按钮和移动端布局；emoji 标记可多选筛选（OR）、计数随搜索/分类更新、与搜索/分类/排序叠加并持久化，空结果提供清除标记筛选入口；基金备注通过右键菜单新增/编辑，支持删除、换行和 1000 字符计数，保存后刷新行内预览，服务重启后备注仍在；券种分类与合并后的特色数据均逐项上下排列（单列、无内部溢出，超长榜单标签在标签内换行）；每只基金的券种分类按钮及持仓弹窗（左右分栏、两个分区合计占净值、`BONDTYPE` 类型、重仓股票打开时批量请求实时涨跌、重复打开重新请求、无股票时不发请求、请求失败显示“—”与失败提示、空数组提示、窄屏上下排列、`Esc`/关闭按钮/遮罩关闭、焦点返回、Enter 与触摸操作）；每只基金上下排列的“X天免”/最低费率与限购标签、左侧浮层定位与窄屏回退、悬停/移入浮层/移出/滚动/Esc 收起、键盘聚焦预览与 Enter 打开弹窗，以及直接点击标签打开弹窗的鼠标、Enter/Space、Esc 和移动端触摸；并实测了 1920/1600/1440/1366/1280/1024/768/390 宽度下的布局、横向滚动与移动端无横向溢出。基金持仓弹窗、购买记录弹窗、备注弹窗、AI 秒懂弹窗、新浪估值走势弹窗及基金表格另用 axe-core 4.14.1 分别扫描桌面浅色、桌面深色与移动端浅色，按 WCAG 2.0–2.2 A/AA 及 best-practice 规则均无违规项（购买记录弹窗另有 2 项 axe 无法自动判定的 contrast/label 提示，均为渐变按钮背景与非文字关闭图标，不影响可访问名称）。

## 截图

| 桌面端浅色 | 桌面端深色 |
| --- | --- |
| ![桌面端浅色主题](screenshots/desktop-light.png) | ![桌面端深色主题](screenshots/desktop-dark.png) |

| 卖出赎回费悬停预览（国金惠盈纯债C） |
| --- |
| ![卖出赎回费悬停预览](screenshots/trade-preview.png) |

| 购买记录弹窗：同一日 14:30 / 15:30 两笔的确认日差异，以及“几月几日 15:00 后”的降档与免手续费日期 |
| --- |
| ![购买记录弹窗](screenshots/purchase-dialog.png) |

| 移动端购买记录弹窗（390 × 844 视口） |
| --- |
| ![移动端购买记录弹窗](screenshots/purchase-dialog-mobile.png) |

| 基金备注弹窗（国泰半导体制造精选混合发起C） |
| --- |
| ![基金备注弹窗](screenshots/note-dialog.png) |

| 移动端基金备注弹窗（390 × 844 视口） |
| --- |
| ![移动端基金备注弹窗](screenshots/note-dialog-mobile.png) |

| AI 秒懂弹窗：主接口无摘要时的兜底 AI 基金解读（易方达优质精选混合(QDII)A） |
| --- |
| ![AI 秒懂弹窗](screenshots/ai-dialog.png) |

| 移动端 AI 秒懂弹窗（390 × 844 视口） |
| --- |
| ![移动端 AI 秒懂弹窗](screenshots/ai-dialog-mobile.png) |

| 基金持仓弹窗：重仓股票（含实时涨跌）与重仓债券（国泰半导体制造精选混合发起C） |
| --- |
| ![基金持仓弹窗](screenshots/holdings-dialog.png) |

| 移动端基金持仓弹窗（390 × 844 视口） |
| --- |
| ![移动端基金持仓弹窗](screenshots/holdings-dialog-mobile.png) |

| 新浪估值走势弹窗（国泰半导体制造精选混合发起C） |
| --- |
| ![新浪估值走势弹窗](screenshots/valuation-dialog.png) |

| 移动端新浪估值走势弹窗（390 × 844 视口） |
| --- |
| ![移动端新浪估值走势弹窗](screenshots/valuation-dialog-mobile.png) |

| 移动端浅色（390 × 844 视口） |
| --- |
| ![移动端浅色主题](screenshots/mobile-light.png) |

| 日涨幅详情弹窗 |
| --- |
| ![日涨幅详情弹窗](screenshots/daily-growth-dialog.png) |

| 移动端日涨幅详情弹窗（390 × 844 视口） |
| --- |
| ![移动端日涨幅详情弹窗](screenshots/daily-growth-dialog-mobile.png) |

## 设计取舍与已知限制

- **零运行时依赖**：服务端只用 Node 内置 `node:http`、`node:fs`、`fetch`、`AbortSignal.timeout`，无需构建步骤；`npm test` 使用内置 `node:test`。开发期间使用过的浏览器自动化与静态检查工具没有写入 `package.json`。
- **官方区间与交易日口径分开**：近 3 月/6 月/1 年官方有值时直接展示；近 1 月按最近 20 个交易日独立计算，并通过 `growthSource` 暴露来源，便于核对。
- **表格宽度与滚轮**：列较多，桌面窗口较窄（约 1280–1600 宽度）时表格在容器内横向滚动，并提示可用 `Shift+滚轮`、触控板横向滚动或拖动底部滚动条查看全部列；普通滚轮在表格上仍滚动页面，不会被表格吞掉。较窄容器（≤1000px 内容区）自动切换为卡片布局。移动端卡片较多时页面较长，但整页单一滚动，无嵌套滚动。
- **自选、购买记录、标记与备注持久化**：`data/watchlist.json`、`data/purchases.json`、`data/marks.json` 与 `data/notes.json` 写入各自串行；页面写操作与文件写入之间没有跨进程锁。默认单用户、本机使用；若要多用户共享部署，需要自行增加账号、鉴权与数据库。购买记录只存购买时间、不存金额，因此费率计算按“每笔份额分别适用对应档位”展示，不能直接算出卖出总额或加权手续费；备注是纯文本，最多 1000 字符。
- **赎回费计算是估算**：确认日按 15:00 切分并顺延周末，持有天数按确认日到今天的自然日差、确认当天为第 0 天；未考虑法定节假日、不同销售渠道折扣、惩罚性赎回费、最低收费以及卖出时点（15:00 后卖出可能再顺延）。表格多笔记录显示当前最高档位与最早降档，弹窗逐笔显示，实际费用以销售平台为准。
- **上游可用性与直连边界**：看板不再依赖本地 3000 端口，但运行时仍需能访问天天基金相关 HTTPS 域名和接口。若网络不可用、上游改版或限流，页面会进入错误态并提供“重试”；单只基金部分接口失败时只保留可用字段并给出缺失提示。请求头（含 `validmark`）、App 版本参数和字段列表按 TiantianFundApi 当前代码迁入，若上游日后调整签名或字段校验，需要同步修改 `lib/tiantian.js`。

## 致谢与许可

数据抓取层迁自 [kouchao/TiantianFundApi](https://github.com/kouchao/TiantianFundApi)（MIT License，Copyright (c) 2021 kouchao）；原始版权与许可全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

本项目为本地数据看板示例。基金数据归原数据提供方所有；展示结果仅供参考，不构成任何投资建议。投资有风险，决策请以基金合同、招募说明书和官方公告为准。
