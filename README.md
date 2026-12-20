# 基金数据看板

一个本地运行、零运行时依赖的基金数据看板。用一张 17 列的表格展示自选基金：代码、名称、新浪估值、日涨幅、近 3 天、近 1 周、近 2 周、近 1 月、近 3 月、近 6 月、近 1 年涨幅，以及资产配置、券种分类、净值日期、卖出费/限购和特色数据。

数据抓取逻辑迁自 [TiantianFundApi](../TiantianFundApi-main)。原项目用 Koa + axios 在 3000 端口转发接口；现在看板用到的六个接口已内置到 `lib/tiantian.js`，由本项目直接向数据源取数，**不再需要单独启动 TiantianFundApi，也不再依赖 3000 端口**。本项目负责直连取数、聚合、计算、缓存和页面呈现；其中重仓股票的实时涨跌来自迁入的腾讯行情接口，新浪估值来自迁入的新浪财经基金估值接口。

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

- **17 列数据**：数值列右对齐，列表不再设置内部纵向滚动，所有自选行随页面完整展开；窗口或容器较窄时自动改为卡片式布局，手机上整页滚动，不会出现横向挤压。
- **排序**：点击“代码、名称、新浪估值、日涨幅、近 3 天、近 1 周、近 2 周 … 近 1 年”等表头切换升序/降序；空值始终排在末尾，同时更新 `aria-sort`。
- **涨幅排名**：日涨幅、近 3 天、近 1 周、近 2 周、近 1 月、近 3 月、近 6 月、近 1 年的每个数值后紧跟同分类排名（名次/总数），如 +0.63% 后紧跟“2/8”表示该基金在当前自选列表的股基分类中排第 2、股基共 8 只；排名本身不显示分类字样，悬停排名或读屏说明会给出所属分类。按股基 / 债基 / QDII 分类分别从高到低排名；相同（按页面两位小数）数值并列且后续名次跳号；缺失值不参与比较，也不显示排名；分类总数始终等于该分类的基金只数。排名随自选增删动态重算，不受搜索、分类筛选或表头排序影响。
- **新浪估值**：新增“新浪估值”列，批量请求新浪财经 `mySinaFundValuation`（`https://hq.sinajs.cn/list=fu_...`）显示 `changePct` 估值涨跌（红涨绿跌）和估值时间（`date` 的月日 + `time` 的时:分，如“12-18 16:05”，不显示秒），悬停可看估值日期与偏差；没有估值数据的基金显示“暂无估值”。点击“新浪估值”表头可按估值涨跌排序；点击数值打开弹窗，按 `https://image.sinajs.cn/newchart/v5/fundpre/min_s/{基金代码}.gif`（替换为当前基金代码）显示新浪基金估值分时走势图。
- **日涨幅详情**：点击基金名称打开弹窗，显示最新日涨幅、净值日期、历史样本与上涨/下跌天数，并以表格逐日列出日涨跌幅（按净值日期从新到旧）；底部“加载更多”按每页 30 个交易日拉取更早的历史，并显示已加载/总数；货币基金会提示不适用普通基金日涨跌幅口径。
- **基金持仓**：点击每行“券种分类”单元格（显示“暂无数据”时也可点击）打开弹窗，左右两栏分别列出上游 `fundInverstPosition.fundStocks`（重仓股票）与 `fundInverstPosition.fundboods`（重仓债券，沿用上游拼写）两个数组，并分别显示“合计占净值”（列示证券占净值比之和）。重仓股票显示名称与代码、行业、占净值比、较上期变化和持股数（万股）；重仓债券显示名称与代码、债券类型、占净值比、较上期变化及有值时的评级，债券类型按 `BONDTYPE` 映射为信用债 / 利率债 / 可转债 / 其他 / 同业存单。每次打开弹窗都会按重仓股票代码批量请求腾讯行情，实时显示涨跌（红涨绿跌）、行情时间；请求失败时显示失败提示与“—”。某一数组为空时给出对应提示，窄屏自动改为上下排列；弹窗支持 `Esc`、点击遮罩和关闭按钮关闭，焦点返回触发单元格。
- **卖出费 / 限购**：每行上下排列两枚简短标签：上方显示免赎回费天数（如“30天免”“730天免”；无固定天数的货币基金显示“通常免赎回费”，未提供 0 费率档位时显示“最低 X.XX%”），下方显示申购摘要（开放申购或单日限购金额）。鼠标悬停或键盘聚焦即可在标签左侧预览各持有期限对应的赎回费档位与申购上限，鼠标可移入浮层阅读；按 `Esc`、移出或切换焦点时收起，滚动时随按钮重新定位或收起。直接点击标签打开弹窗，按持有期限列出完整赎回费档位及特殊条款，并显示赎回状态、申购状态、单日累计购买上限及公告提示。数据来自基金概况接口的 `rateInfo` / `riskInfo`，不额外请求网络。
- **搜索自选**：表格上方搜索框按代码、名称、类型或基金公司即时过滤当前自选；支持空格分隔多个关键词（按 AND 匹配），可与表头排序叠加，按 `Esc` 或点 `×` 清除。搜索只过滤已加载的自选列表，不额外请求网络；添加新基金仍使用顶部输入框。
- **分类筛选**：表格上方提供“全部 / QDII / 股基 / 债基”四个按钮及各自数量，点击即可筛选，并与关键词搜索、表头排序叠加。QDII 优先按类型是否包含 `QDII`（不区分大小写）识别；其余基金中资产配置股票占比大于 0 的归为股基，其他（含股票占比为 0 或缺失）归为债基。三个分类互斥且穷尽；分类数量随当前搜索关键词更新。
- **交易规则**：表格下方提供常见场外基金交易规则，包括 T 日 15:00 卖出截止、确认与到账时间、费用及场内 ETF/LOF 差异；通用规则不能替代具体基金合同和销售机构页面。
- **添加基金**：在顶部输入框输入 6 位基金代码（支持一次输入多个，用空格、逗号或顿号分隔），或输入基金名称/拼音缩写后从联想列表中选择。键盘可用 `↑`、`↓`、`Enter`、`Esc`。
- **移除基金**：点击每行（每张卡片）的“移除”按钮，移除立即生效并保存。
- **手动刷新**：点击右上角“刷新数据”，本次请求跳过看板的内存缓存，重新向上游取数。一次性加载多只基金时并发为 4，界面显示加载状态。
- **列表概览**：显示基金数量、可排序提示、最新数据时间等信息。
- **主题与可访问性**：跟随系统浅色/深色主题；有“跳到基金表格”跳转链接、可见焦点环、语义化表格和 `aria-live` 状态提示；对 `prefers-reduced-motion`、`forced-colors` 做了适配。
- **安全渲染**：所有动态文本均通过 DOM 的 `textContent` 写入，不使用 `innerHTML`；响应带 CSP、`X-Content-Type-Options`、`X-Frame-Options`、`Referrer-Policy` 等响应头。

默认自选 11 只基金，首次启动（或自选文件不可用时）会自动生成自选列表，上限默认 100 只（由 `MAX_WATCHLIST` 控制）。自选保存于 `data/watchlist.json`，只保存在本机；删除该文件并重启可恢复默认 11 只。

### 表格字段与计算口径

| 列 | 页面展示 | 数据来源与口径 |
| --- | --- | --- |
| 代码 | 6 位基金代码 | 自选代码 / 上游基金代码 |
| 名称 | 基金简称、类型、基金公司、特别标签或“部分数据缺失”提示 | `jjxqy1_2` 的 `data.baseInfo`，以及 `uniqueInfo` 中的榜单标签等 |
| 新浪估值 | 估值涨跌（%）与估值时间（月-日 时:分，无秒）；表头可排序，点击数值打开估值走势图弹窗 | 新浪财经 `mySinaFundValuation`（`hq.sinajs.cn/list=fu_{code}`）的 `changePct` 与 `time`，`date` / `deviation` 用于估值时间与悬停提示；无数据时显示“暂无估值”；图片 `https://image.sinajs.cn/newchart/v5/fundpre/min_s/{code}.gif` |
| 日涨幅 | 最新净值日的涨跌幅（%），涨红跌绿 | `baseInfo.RZDF`；非货币基金缺失时退回历史净值最新一天的 `JZZZL`；货币基金不估算 |
| 近 3 天 | 最近 3 个**交易日**累计涨幅（%） | 历史净值 `fundMNHisNetList` 最近 3 个日涨跌幅复利；某天 `JZZZL` 为 `--` 时退回“最新单位净值 / 3 个交易日前单位净值 − 1”；历史不足以覆盖 3 个交易日或货币基金显示“—” |
| 近 1 周 | 最近 5 个**交易日**累计涨幅（%） | 同上，取最近 5 个交易日日涨跌幅复利（`w1`）；历史不足以覆盖 5 个交易日或货币基金显示“—” |
| 近 2 周 | 最近 10 个**交易日**累计涨幅（%） | 同上，取最近 10 个交易日日涨跌幅复利（`w2`）；历史不足以覆盖 10 个交易日或货币基金显示“—” |
| 近 1 月 | 最近 20 个**交易日**累计涨幅（%） | 历史净值最近 20 个日涨跌幅复利（`m1`，`growthSource = "calc"`）；非货币基金不再使用官方 `title: "Y"` 区间；历史不足以覆盖最近 20 个交易日的日涨跌幅时显示“—”。货币基金没有日涨跌幅口径，沿用官方近 1 月涨幅 |
| 近 3 月 | 阶段涨幅（%） | 对应上游 `title: "3Y"`；缺失时按自然月回退 3 个月估算 |
| 近 6 月 | 阶段涨幅（%） | 对应上游 `title: "6Y"`；缺失时按自然月回退 6 个月估算 |
| 近 1 年 | 阶段涨幅（%） | 对应上游 `title: "1N"`；缺失时按自然月回退 12 个月估算 |
| 资产配置 | 报告期、股票/债券/现金/其他/基金占比（%） | `jjxqy2` 的 `fundAssetAllocationByDate`，取**最新且有数据**的报告期第一条；字段依次为 `GP`、`ZQ`、`HB`、`QT`、`JJ` |
| 券种分类 | 最新报告期利率债、信用债、可转债、其他债券占净值比（%）；单元格可点击打开基金持仓弹窗 | `jjxqy2` 的 `fundBondInvestDistri`：`BONDTYPENEW` 为 2 / 1 / 3 / 4 时分别映射利率债 / 信用债 / 可转债 / 其他，取对应 `PCTNV` |
| 基金持仓（点击券种分类） | 重仓股票与重仓债券左右两栏，各自列示合计占净值比、名称/代码、占净值比、较上期变化；股票另列行业、持股数（万股）和打开弹窗时实时获取的涨跌，债券另列类型（`BONDTYPE` 映射）与有值时的评级 | `jjxqy2` 的 `fundInverstPosition.fundStocks` / `fundInverstPosition.fundboods`；报告期取 `expansion`（缺失时退回 `fundBondInvestDistri` 最新 `REPORTDATE`）；股票涨跌来自 `myQQStock` |
| 净值日期 | 最新净值日期 | `baseInfo.FSRQ`，缺失时退回历史净值最新日期 |
| 卖出费 / 限购 | 上下排列“X天免”或“通常免赎回费”标签与限购摘要；悬停或聚焦在左侧预览各档费率，点击标签打开完整档位与公告 | `jjxqy1_2` 的 `rateInfo.sh`（`time` / `money` + `rate`）、`rateInfo.SHZT`、`rateInfo.SGZT`、`rateInfo.MAXSG` 与 `riskInfo.sgztMark` / `tradeMarkList`；`MAXSG` 仅在该基金为限购状态时作为单日累计上限；免赎回费天数由前端从 `rateInfo.sh` 的 0 费率档位条件解析 |
| 特色数据 | 榜单标签；近 1 年最大回撤、夏普比率、波动率、跟踪误差及同类排名提示 | `jjxqy1_2` 的 `uniqueInfo[0]`（`LABELINFO`、`MAXRETRA1`、`SHARP1`、`STDDEV1`、`TRKERROR1` 及对应排名） |
| 操作 | 移除 | 调用 `DELETE /api/watchlist/:code` |

补充说明：

- **涨幅排名口径**：排名由前端 `public/ranking.js` 的 `computeGrowthRanks` 基于当前自选列表的全部行计算，不在服务端缓存；各分类的 `total` 是该分类的基金只数（含该指标缺失的基金），每项 `rank` 为 1 + 严格高于该基金(按两位小数比较)的只数。该排名是“当前自选内同分类排名”，不是全市场同类排名；页面不含涨幅数值的单元格不显示排名。`/api/funds` 的 `growthRank` 仍是上游官方区间排名字段，不参与此自选内排名的显示。
- **新浪估值口径**：`getSinaFundValuations` 迁自 TiantianFundApi 的 `src/module/mySinaFundValuation.js`，一次请求把全部自选基金代码拼成 `fu_025687,fu_110022,…` 批量查询；响应是 GB18030 文本，按原模块字段解析并计算 `deviation`。`changePct` 为百分数（如 `0.7174` 显示为 `+0.72%`）；没有 `fu_` 行情的基金（如货币基金/纯债基金）`sinaValuation` 为 `null`，显示“暂无估值”。估值图片仅按基金代码拼出固定新浪地址，不加代理缓存；弹窗图片加载失败时显示对应提示。
- **近 1 月改为交易日口径**：非货币基金固定取最近 20 个交易日日涨跌幅复利，即使上游有官方近 1 月值也不采用；近 3 月/6 月/1 年仍优先使用上游官方区间涨幅，官方值缺失时才按历史净值估算。`growthSource` 会标明 `official` 或 `calc`。
- **近 1 周 / 近 2 周分别按 5 / 10 个交易日近似**，不是自然日 7 / 14 天；节假日会导致实际日期跨度大于自然日。两者和近 3 天一样按日涨跌幅复利，即 `(∏(1 + 每日涨跌幅/100) − 1) × 100%`，不是把每日涨幅直接相加。
- **货币基金**没有普通基金的“日涨跌幅”口径，页面不显示近 3 天、近 1 周、近 2 周和日涨幅（显示“—”），避免给出误导性的 0%；近 1 月沿用官方区间值，近 3 月/6 月/1 年官方阶段涨幅照常展示。
- **券种分类取最新报告期**：同一报告期只映射四类债券占比，缺失类别返回 `null`；不做二次加总，避免把不同报告期或未知券种混在一起。数值为零表示该类别当期占比为 0。
- **基金持仓来自同一持仓接口**：`extractHoldings` 直接读取 `fundInverstPosition.fundStocks`（重仓股票）和 `fundInverstPosition.fundboods`（重仓债券），随该基金的 `jjxqy2` 响应一起加工为行内的 `holdings` 字段，不新增网络请求。保留上游数组顺序并过滤无名称也无代码的空项；`fundStocks` 或 `fundboods` 为空时保留空数组，两者都为空时 `holdings` 为 `null`。合计占净值比为该数组列示证券 `pct` 之和，不代表基金全部持仓；债券类型由 `BONDTYPE` 映射，未知值不展示类型；债券评级仅在至少一只重仓债券有评级时展示。
- **0 占比前台隐藏**：资产配置和券种分类中占比为 0 的类别不展示；某一列所有可展示类别都为 0 时显示“暂无数据”，接口仍保留原始数值。
- **卖出费与限购**：`rateInfo.sh` 是卖出赎回费档位，`time` 为持有期限条件，`rate` 为对应费率；`MAXSG` 为单日累计购买上限，开放申购时上游可能返回 `100000000000` 的占位值，页面不会把它当作真实限购。货币基金的特殊强制赎回费条款会完整保留在弹窗中。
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
- `/api/funds` 行内的 `dailyGrowth` 只返回最近 30 个交易日，更早数据通过分页接口加载；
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
- 当前 11 只自选一次完整刷新最多产生约 `11 × 3 + 1 = 34` 个上游请求（`+1` 为一次批量新浪估值）；基金并发数为 4，单只基金内部三个接口并行，因此最多约 12 个上游请求同时进行。
- 缓存条目上限约 800 条，超过后先清理过期项，再按插入顺序删除旧条目。

## 迁入的数据抓取层

`lib/tiantian.js` 只包含看板实际用到的六个数据接口，均为固定 HTTPS 地址，不作为通用代理开放：

| 原 TiantianFundApi 接口 | 本项目方法 | 请求 | 用途 |
| --- | --- | --- | --- |
| `jjxqy1_2` | `getFundOverview(params)` | `POST https://dgs.tiantianfunds.com/merge/m/api/jjxqy1_2` | 基金概况、阶段涨幅、特色数据 |
| `jjxqy2` | `getFundPosition(params)` | `POST https://dgs.tiantianfunds.com/merge/m/api/jjxqy2` | 持仓、资产配置与券种分类 |
| `fundMNHisNetList` | `getFundHistory(params)` | `POST https://fundmobapi.eastmoney.com/FundMNewApi/FundMNHisNetList` | 历史净值（首屏 `pageIndex=1`、`pagesize=240`）；弹窗加载更多按页请求，用于计算指标和逐日涨跌幅表格 |
| `fundSearch` | `searchFunds(params)` | `GET https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx` | 基金搜索联想 |
| `myQQStock` | `getStockQuotes(params)` | `GET https://qt.gtimg.cn/q=sh688361,sz300604,…` | 腾讯股票行情：批量获取最新价、涨跌额与 `changePct`，用于重仓股票实时涨跌 |
| `mySinaFundValuation` | `getSinaFundValuations(params)` | `GET https://hq.sinajs.cn/list=fu_025687,fu_110022,…` | 新浪基金估值：批量获取估值涨跌 `changePct`、估值时间 `time`，用于“新浪估值”列 |

实现要点：

- 原项目的 `src/module/{jjxqy1_2,jjxqy2,fundMNHisNetList,fundSearch,myQQStock,mySinaFundValuation}.js` 及 `src/utils/index.js` 中 `baseData`、设备参数、`validmark` 固定请求头和 `jjxqy1_2` 的 `fields` 字段列表均按原值迁入；公共参数在前、业务参数在后的合并顺序保持一致。
- 原实现使用 `axios.post(url, URLSearchParams)` 和 `axios(url, { params })`；本项目改用 Node 内置 `fetch` + `URLSearchParams` + `AbortSignal.timeout`，没有新增依赖，仍由 `server.js` 统一做 5 分钟内存缓存、in-flight 合并、并发限制和部分失败降级。
- `myQQStock` 返回 GBK 编码的腾讯行情文本，迁入后用 `TextDecoder('gbk')` 解码并解析 `changePct` 等字段；股票代码按原模块规则转为 `sh` / `sz` / `bj` / `hk` 前缀，支持一次批量查询。
- `mySinaFundValuation` 一次请求把多个基金代码拼成 `fu_{code}` 列表批量查询；响应为 GB18030 文本，用 `TextDecoder('gbk')` 解码后按原模块的 `var hq_str_fu_{code}="..."` 字段格式解析，空行情行（如 `fu_021917=""`）会被跳过。
- `createTiantianClient({ fetchImpl, timeoutMs })` 支持注入传输函数，便于离线单元测试；六个公开方法只发送对应接口所需的请求，普通基金接口返回上游原始 JSON，股票行情与新浪估值返回解析后的数组，由 `lib/aggregate.js` 继续负责统计口径与缺失值处理。
- 迁入依据原项目 MIT 许可，版权与许可文本见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

## 接口

所有接口返回 UTF-8 JSON，带 `Cache-Control: no-store`。

| 方法与路径 | 说明 |
| --- | --- |
| `GET /api/health` | 健康检查：`{ ok, dataSource: "tiantian-direct", upstream: ["jjxqy1_2", "jjxqy2", "fundMNHisNetList", "fundSearch", "myQQStock", "mySinaFundValuation"], time }`，`upstream` 表示已内置的六个数据接口 |
| `GET /api/funds?codes=025687,110022&refresh=1` | 获取并加工多只基金。`codes` 省略时使用当前自选；`refresh=1` 跳过本服务缓存。返回 `{ generatedAt, elapsedMs, codes, rows, sinaValuationError }`，每行字段见下；新浪估值会为全部 codes 批量请求并写入每行 `sinaValuation`（无数据为 `null`） |
| `GET /api/funds/:code/growth?page=2&pageSize=30` | 获取单只基金历史日涨跌幅分页，按日期从新到旧返回 `{ code, page, pageSize, totalCount, hasMore, rows }`，`rows` 为 `{ date, pct }`；`page` 默认 1，`pageSize` 默认 30、范围 1–100 |
| `GET /api/search?q=易方达蓝筹` | 基金搜索联想，调用迁入的 `fundSearch`，最多返回 8 条 `{ code, name, type, company, inWatchlist }`；`q` 为空返回空数组 |
| `GET /api/stocks?codes=688361,688200` | 批量获取腾讯股票行情，`codes` 为 5–6 位数字、逗号分隔，最多 50 只；每次请求强制刷新，返回 `{ generatedAt, codes, quotes }`，`quotes` 为 `{ code, name, current, changeAmt, changePct, time }` |
| `GET /api/valuation?codes=025687,110022` | 批量获取新浪基金估值，`codes` 最多 100 只 6 位基金代码；返回 `{ generatedAt, codes, valuations, missing }`，`valuations` 每项为 `{ code, name, time, date, estVal, nav, accNav, changeAmt, changePct, deviation, direction }`，`missing` 为无 `fu_` 行情（不发估值）的代码 |
| `GET /api/watchlist` | `{ codes, max }` |
| `POST /api/watchlist` | 请求体 `{"code":"025687"}` 或 `{"codes":["025687","110022"]}`；返回 `{ codes, added, existing }`，已有代码不会重复，超上限或格式错误返回 400 |
| `DELETE /api/watchlist/:code` | 移除自选；返回 `{ codes, removed }`。移除不存在的代码也返回 200，`removed` 为空数组 |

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
  "navDate": "2026-12-18",
  "dayGrowth": 0.63,
  "isMoneyFund": false,
  "historyTotal": 240,
  "dailyGrowth": [
    { "date": "2026-11-09", "pct": -1.17 },
    { "date": "2026-12-18", "pct": 0.63 }
  ],
  "growth": { "d3": -1.7478, "w1": -0.3738, "w2": -0.3319, "m1": 14.3178, "m3": -22.19, "m6": -15.29, "y1": 62.45 },
  "growthSource": { "d3": "calc", "w1": "calc", "w2": "calc", "m1": "calc", "m3": "official", "m6": "official", "y1": "official" },
  "growthRank": { "m1": null, "m3": 3768, "m6": 1962, "y1": 10 },
  "sinaValuation": {
    "code": "025687",
    "name": "国泰半导体制造精选混合发起C",
    "time": "16:05:00",
    "date": "2026-12-18",
    "estVal": 1.6657,
    "nav": 1.6538,
    "accNav": 1.6538,
    "changeAmt": 0,
    "changePct": 0.7174,
    "deviation": "+0.72%",
    "direction": "📈"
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

（以上为实测快照，净值日期 2026-12-18，实际数据以实时上游为准。）字段不存在时返回 `null` 或空数组，不抛错。

每行还包含 `historyTotal`（历史净值总条数）和 `dailyGrowth`（最近 30 个交易日的 `{ date, pct }`，按日期升序；完整数组中仅节选两行作示例）。弹窗初始展示这最近 30 个交易日并按日期从新到旧排列，点击“加载更多”后调用 `/api/funds/:code/growth` 获取更早分页并去重追加；`pct` 缺失时为 `null`。

`category` 为前端分类筛选使用的字段：`qdii` 表示类型包含 QDII（优先于股票占比判断）；否则资产配置 `allocation.stock` 大于 0 时为 `stock`（股基）；其余（含股票占比为 0、`null` 或整行数据缺失）为 `bond`（债基）。该分类是展示用口径，不等同于基金合同或监管分类。

`trade` 为单只基金的交易规则：`redemption.fees` 按上游顺序列出卖出赎回费档位，`condition` 为持有期限条件，`rate` 为费率；`purchase.status` 为申购状态，`purchase.maxDailyAmount` 为限购状态下的单日累计购买上限（单位：元），`purchase.notice` 为公告摘要。开放申购或上游未提供限购金额时，`maxDailyAmount` 为 `null`。

`holdings` 为基金重仓持仓：`reportDate` 为报告期，`stockTotalPct` / `bondTotalPct` 分别为重仓股票、重仓债券列示项的占净值比合计，`stocks` 对应 `fundInverstPosition.fundStocks`，每项含股票代码 `code`、名称 `name`、行业 `industry`、占净值比 `pct`（%）、较上期变化 `change` 及类型 `changeType`（增持/减持/新增等）、持股数 `shares`（万股）；`bonds` 对应 `fundInverstPosition.fundboods`，每项含债券代码 `code`、名称 `name`、债券类型 `type`（`BONDTYPE` 映射：1 信用债、2 利率债、3 可转债、4 其他、5 同业存单）、占净值比 `pct`（%）、较上期变化 `change` 及类型 `changeType`、评级 `rating`。上游没有持仓或两个数组均为空时 `holdings` 为 `null`；单个数组为空时保留 `[]`。示例仅节选首项。

`sinaValuation` 为新浪基金估值：`changePct` 为估值涨跌（百分比数值），`time` / `date` 为估值时间与日期，`estVal` 为估算净值，`nav` / `accNav` 为最新单位/累计净值，`deviation` 为估算偏差字符串，`direction` 为方向符号；新浪未返回该基金 `fu_` 行情时该字段为 `null`。`sinaValuationError` 是 `/api/funds` 顶层字段：批量获取估值失败时为错误消息，否则 `null`。

## 项目结构

```text
fund-dashboard/
├─ server.js                 # HTTP 服务、静态资源、API、缓存/并发去重/超时、自选持久化（零依赖）
├─ lib/
│  ├─ tiantian.js            # 从 TiantianFundApi 迁入的六个数据接口（含腾讯股票行情、新浪估值）
│  └─ aggregate.js           # 纯函数：缺失值清洗、区间计算、资产/交易字段提取、行组装
├─ public/
│  ├─ index.html             # 语义化页面结构
│  ├─ styles.css             # 主题、表格/卡片响应式布局、状态与无障碍样式
│  ├─ app.js                 # 前端状态、渲染、排序、搜索联想、添加/移除、刷新
│  └─ ranking.js             # 当前自选内同分类涨幅排名（纯函数，可单元测试）
├─ test/
│  ├─ aggregate.test.js      # 数据加工单元测试
│  ├─ ranking.test.js        # 涨幅排名单元测试
│  └─ tiantian.test.js       # 数据抓取层单元测试（注入 fetch，完全离线）
├─ data/
│  └─ watchlist.json         # 运行时生成的自选列表（最多 100 只）
├─ screenshots/              # 桌面浅色、桌面深色、移动端浅色截图
├─ THIRD_PARTY_NOTICES.md    # TiantianFundApi 的 MIT 许可与迁入说明
├─ package.json
└─ README.md
```

## 测试与验证

```powershell
npm test
```

使用 Node 内置测试运行器，共 **43 个用例**：

- `test/aggregate.test.js`（26 个）：数字/缺失值清洗、基金三类划分、日期与自然月回退、历史日涨跌幅提取、3 日/5 日/10 日/20 日复利与净值兜底、资产配置与券种分类提取、重仓股票与重仓债券提取及空值处理、持仓合计占净值比与 `BONDTYPE` 类型映射、卖出费档位与限购提取、特色数据提取、`buildRow` 正常/货币基金/部分缺失/完全缺失等分支，以及近 1 周/近 1 月的交易日口径和历史不足处理。
- `test/ranking.test.js`（5 个）：涨幅排名指标清单、按分类排名与总数、并列名次跳号、按两位小数比较、重复代码与缺失值处理、分类判定。
- `test/tiantian.test.js`（12 个）：注入 fetch 的离线单测，校验六个迁入接口的 URL、方法、POST 表单/GET 查询串、公共 App 参数、`validmark` 请求头、业务参数透传、`jjxqy1_2` 固定字段、腾讯行情批量代码与 `changePct` 解析、新浪估值 `fu_` 批量解析，以及 HTTP 错误、非 JSON、读取失败、网络异常、超时和配置校验；不访问外网。

本次迁移还做了真实上游对账：分别调用 TiantianFundApi 原模块和 `lib/tiantian.js`，抓包比对六个接口的 URL、方法、业务参数与关键请求头（`validmark`、`Content-Type`、腾讯行情 `Referer`），并将直连响应与本地 3000 端口响应逐字段比对，结果一致。新服务启动后 `/api/funds` 返回全部自选数据且各字段与迁移前一致，搜索联想可用；`/api/stocks` 批量返回 10 只重仓股票的最新价与 `changePct`；`/api/valuation` 批量返回 9 只自选基金的新浪估值，`025687` 的 `changePct` 为 `0.7174`、估值时间 `16:05:00`。

页面与本机 API 已用真实浏览器（Chromium/Edge）验证：首屏加载、添加基金的搜索联想与键盘选择、自选列表的搜索过滤与清除、过滤后排序、添加/移除并持久化、表头升降序、空值置底、刷新状态、错误态与重试、加载骨架；八个涨幅列的当前自选内同分类排名标签（84 个标签逐一与显示值核对）、名称/筛选/排序不改变排名、缺失值无排名、窄屏与桌面无溢出；新浪估值列（9 只有估值、2 只暂无估值）、估值时间为月-日 时:分（无秒）、点击表头按估值涨跌升降序且空值置底、点击估值打开 335×191 新浪走势图弹窗、图片按基金代码替换、估值时间与涨跌显示、Esc 关闭焦点返回、无估值基金不可点；每只基金的券种分类按钮及持仓弹窗（左右分栏、两个分区合计占净值、`BONDTYPE` 类型、重仓股票打开时批量请求实时涨跌、重复打开重新请求、无股票时不发请求、请求失败显示“—”与失败提示、空数组提示、窄屏上下排列、`Esc`/关闭按钮/遮罩关闭、焦点返回、Enter 与触摸操作）；每只基金上下排列的“X天免”/最低费率与限购标签、左侧浮层定位与窄屏回退、悬停/移入浮层/移出/滚动/Esc 收起、键盘聚焦预览与 Enter 打开弹窗，以及直接点击标签打开弹窗的鼠标、Enter/Space、Esc 和移动端触摸；并实测了 1920/1600/1440/1366/1280/1024/768/390 宽度下的布局、横向滚动与移动端无横向溢出。基金持仓弹窗、新浪估值走势弹窗及基金表格另用 axe-core 4.14.1 分别扫描桌面浅色、桌面深色与移动端浅色，按 WCAG 2.0–2.2 A/AA 及 best-practice 规则均无违规项。

## 截图

| 桌面端浅色 | 桌面端深色 |
| --- | --- |
| ![桌面端浅色主题](screenshots/desktop-light.png) | ![桌面端深色主题](screenshots/desktop-dark.png) |

| 卖出赎回费悬停预览（国金惠盈纯债C） |
| --- |
| ![卖出赎回费悬停预览](screenshots/trade-preview.png) |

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
- **表格宽度**：列较多，桌面窗口较窄（约 1280–1600 宽度）时表格在容器内横向滚动并给出“可左右滑动查看全部列”的提示，不压缩到文字相互遮挡；较窄容器（≤1000px 内容区）自动切换为卡片布局。移动端卡片较多时页面较长，但整页单一滚动，无嵌套滚动。
- **自选持久化**：`data/watchlist.json` 写入是串行的；页面写操作与文件写入之间没有跨进程锁。默认单用户、本机使用；若要多用户共享部署，需要自行增加账号、鉴权与数据库。
- **上游可用性与直连边界**：看板不再依赖本地 3000 端口，但运行时仍需能访问天天基金相关 HTTPS 域名和接口。若网络不可用、上游改版或限流，页面会进入错误态并提供“重试”；单只基金部分接口失败时只保留可用字段并给出缺失提示。请求头（含 `validmark`）、App 版本参数和字段列表按 TiantianFundApi 当前代码迁入，若上游日后调整签名或字段校验，需要同步修改 `lib/tiantian.js`。

## 致谢与许可

数据抓取层迁自 [kouchao/TiantianFundApi](https://github.com/kouchao/TiantianFundApi)（MIT License，Copyright (c) 2021 kouchao）；原始版权与许可全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。

本项目为本地数据看板示例。基金数据归原数据提供方所有；展示结果仅供参考，不构成任何投资建议。投资有风险，决策请以基金合同、招募说明书和官方公告为准。
