'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  num,
  classifyFundCategory,
  round,
  parseDateUTC,
  shiftMonthsUTC,
  normalizeHistory,
  extractDailyHistory,
  compoundTradingDays,
  compoundSinceDate,
  dailyReturnStdDev,
  monthlyReturnSeries,
  streakSummary,
  extractAllocation,
  extractBondAllocation,
  extractBondDuration,
  extractHoldings,
  extractTradeInfo,
  extractHighlight,
  extractRelatedThemes,
  extractPrimaryTheme,
  extractAiSummary,
  extractFundInterpretation,
  extractFundSize,
  buildRow,
} = require('../lib/aggregate');

const day = (date, nav, pct) => ({ date, nav, pct });

test('num 把上游的缺失值和字符串数字统一成 number | null', () => {
  assert.equal(num('--'), null);
  assert.equal(num('---'), null);
  assert.equal(num(''), null);
  assert.equal(num('null'), null);
  assert.equal(num(null), null);
  assert.equal(num(undefined), null);
  assert.equal(num(NaN), null);
  assert.equal(num(Infinity), null);
  assert.equal(num('1.23'), 1.23);
  assert.equal(num('  -22.19  '), -22.19);
  assert.equal(num('0'), 0);
  assert.equal(num(0), 0);
  assert.equal(num('1,234'), null);
  assert.equal(num('abc'), null);
});

test('round 处理空值和四舍五入', () => {
  assert.equal(round(1.23456), 1.2346);
  assert.equal(round(-1.23456, 2), -1.23);
  assert.equal(round(null), null);
  assert.equal(round(undefined), null);
});

test('normalizeHistory 过滤无效日期并按日期升序排列', () => {
  const rows = normalizeHistory({
    Datas: [
      { FSRQ: '2024-01-03', DWJZ: '1.5000', JZZZL: '0.10' },
      { FSRQ: '', DWJZ: '9.99', JZZZL: '1.00' },
      { FSRQ: '2024-01-02', DWJZ: '1.4985', JZZZL: '--' },
      { FSRQ: '2024-01-04', DWJZ: '1.5100', JZZZL: '0.67' },
    ],
  });
  assert.deepEqual(rows, [
    day('2024-01-02', 1.4985, null),
    day('2024-01-03', 1.5, 0.1),
    day('2024-01-04', 1.51, 0.67),
  ]);
  assert.deepEqual(normalizeHistory(null), []);
  assert.deepEqual(normalizeHistory({ Datas: 'oops' }), []);
});

test('extractDailyHistory 返回按日期从新到旧的日涨跌幅列表', () => {
  const rows = extractDailyHistory({
    TotalCount: 240,
    Datas: [
      { FSRQ: '2024-01-02', DWJZ: '1.4985', JZZZL: '--' },
      { FSRQ: '2024-01-04', DWJZ: '1.5100', JZZZL: '0.67' },
      { FSRQ: '2024-01-03', DWJZ: '1.5000', JZZZL: '0.10' },
    ],
  });
  assert.deepEqual(rows, [
    { date: '2024-01-04', pct: 0.67 },
    { date: '2024-01-03', pct: 0.1 },
    { date: '2024-01-02', pct: null },
  ]);
  assert.deepEqual(extractDailyHistory(null), []);
});

test('classifyFundCategory 将基金互斥分为 QDII、股基、债基', () => {
  assert.equal(classifyFundCategory('QDII-混合偏股', { stock: 87.63 }), 'qdii');
  assert.equal(classifyFundCategory('qdii指数', { stock: 0 }), 'qdii');
  assert.equal(classifyFundCategory('混合型-偏股', { stock: 94.16 }), 'stock');
  assert.equal(classifyFundCategory('指数型-股票', { stock: 0.66 }), 'bond');
  assert.equal(classifyFundCategory('指数型-股票', { stock: 0.66, fund: 92 }), 'stock');
  assert.equal(classifyFundCategory('商品型', null), 'bond');
  assert.equal(classifyFundCategory('债券型-长债', { stock: 20.01 }), 'stock');
  assert.equal(classifyFundCategory('债券型-长债', { stock: 20 }), 'bond');
  assert.equal(classifyFundCategory('债券型-长债', { stock: 5, fund: 0.1 }), 'stock');
  assert.equal(classifyFundCategory('债券型-长债', null), 'bond');
  assert.equal(classifyFundCategory('股票型', { stock: 0 }), 'bond');
  assert.equal(classifyFundCategory('股票型', { stock: null }), 'bond');
  assert.equal(classifyFundCategory('债券型-长债', { stock: null }), 'bond');
  assert.equal(classifyFundCategory('货币型-普通货币', null), 'bond');
  assert.equal(classifyFundCategory(null, null), 'bond');
});

test('parseDateUTC 与 shiftMonthsUTC 按 UTC 自然月回退', () => {
  assert.equal(parseDateUTC('2024-01-03'), Date.UTC(2024, 0, 3));
  assert.ok(Number.isNaN(parseDateUTC('')));
  assert.equal(shiftMonthsUTC(Date.UTC(2024, 0, 31), 1), Date.UTC(2023, 11, 31));
  assert.equal(shiftMonthsUTC(Date.UTC(2024, 2, 31), 1), Date.UTC(2024, 1, 29));
  assert.equal(shiftMonthsUTC(Date.UTC(2024, 7, 31), 6), Date.UTC(2024, 1, 29));
  assert.equal(shiftMonthsUTC(Date.UTC(2025, 7, 18), 12), Date.UTC(2024, 7, 18));
});

test('compoundTradingDays 对最近 N 个交易日的日涨跌幅做复利', () => {
  const rows = [
    day('2024-01-02', 1.0, 5.0),
    day('2024-01-03', 1.01, 1.0),
    day('2024-01-04', 1.0302, 2.0),
    day('2024-01-05', 1.0199, -1.0),
  ];
  const expected = ((1 + 0.01) * (1 + 0.02) * (1 - 0.01) - 1) * 100;
  assert.ok(Math.abs(compoundTradingDays(rows, 3) - expected) < 1e-10);
  assert.equal(compoundTradingDays(rows, 10), null);
  assert.equal(compoundTradingDays(rows, 4), null, '至少需要 N+1 条净值才能取 N 个日涨跌幅');
  assert.equal(compoundTradingDays([], 3), null);
  assert.equal(compoundTradingDays(null, 3), null);
  assert.equal(compoundTradingDays(rows, 0), null);
});

test('compoundTradingDays 在日涨跌幅缺失时退回净值比值', () => {
  const rows = [
    day('2024-01-02', 1.0, null),
    day('2024-01-03', 1.05, 5.0),
    day('2024-01-04', 1.08, 2.86),
    day('2024-01-05', 1.1, null),
  ];
  assert.ok(Math.abs(compoundTradingDays(rows, 3) - 10) < 1e-9);
  const badNav = rows.map((row) => ({ ...row, nav: row.nav > 0 && row.date === '2024-01-05' ? 0 : row.nav }));
  assert.equal(compoundTradingDays(badNav, 3), null);
});

test('compoundSinceDate 从目标日期前最后一个净值日开始计算', () => {
  const rows = [
    day('2024-01-31', 1.0, 0),
    day('2024-02-29', 1.01, 1.0),
    day('2024-03-29', 1.0302, 2.0),
  ];
  const expected = (1.01 * 1.02 - 1) * 100;
  assert.ok(Math.abs(compoundSinceDate(rows, Date.UTC(2024, 0, 31)) - expected) < 1e-10);
  assert.equal(compoundSinceDate(rows, Date.UTC(2024, 0, 15)), null, '目标日期早于首条净值时无参照点');
  assert.equal(compoundSinceDate(rows, Date.UTC(2023, 11, 31)), null);
  assert.equal(compoundSinceDate(rows, Date.UTC(2024, 2, 29)), null);
  assert.equal(compoundSinceDate([], Date.UTC(2024, 0, 1)), null);
});

test('compoundSinceDate 在日涨跌幅缺失时退回净值比值', () => {
  const rows = [
    day('2024-01-31', 1.0, 0),
    day('2024-02-29', 1.05, null),
    day('2024-03-29', 1.1, 4.0),
  ];
  assert.ok(Math.abs(compoundSinceDate(rows, Date.UTC(2024, 0, 31)) - 10) < 1e-9);
});

test('dailyReturnStdDev 计算最近 N 个交易日日涨跌幅的样本标准差', () => {
  const rows = Array.from({ length: 100 }, (_, i) =>
    day('2024-01-01', 1, i < 10 ? 99 : i % 2 === 0 ? 1 : -1),
  );
  const expected = Math.sqrt(90 / 89);
  assert.ok(Math.abs(dailyReturnStdDev(rows, 90) - expected) < 1e-12);
  const constant = Array.from({ length: 90 }, () => day('2024-01-01', 1, 0.5));
  assert.equal(dailyReturnStdDev(constant, 90), 0);
});

test('dailyReturnStdDev 在样本不足或窗口内有缺失值时返回 null', () => {
  const base = Array.from({ length: 90 }, (_, i) => day('2024-01-01', 1, i % 2 === 0 ? 1 : -1));
  assert.equal(dailyReturnStdDev(base.slice(1), 90), null);
  const missing = base.map((row, i) => (i === 0 ? { ...row, pct: null } : row));
  assert.equal(dailyReturnStdDev(missing, 90), null);
  const invalid = [...base.slice(0, 89), day('2024-01-01', 1, NaN)];
  assert.equal(dailyReturnStdDev(invalid, 90), null);
  assert.equal(dailyReturnStdDev(base, 1), null);
  assert.equal(dailyReturnStdDev(null, 90), null);
});

test('monthlyReturnSeries 按自然月复利并跳过缺失日涨跌幅', () => {
  const monthly = monthlyReturnSeries(
    [
      { date: '2026-10-31', pct: 1 },
      { date: '2026-11-01', pct: 1 },
      { date: '2026-11-02', pct: -0.5 },
      { date: '2026-11-03', pct: null },
      { date: '2026-12-01', pct: 2 },
    ],
    12,
  );
  assert.deepEqual(monthly, [
    { month: '2026-10', pct: 1, days: 1 },
    { month: '2026-11', pct: 0.5, days: 2 },
    { month: '2026-12', pct: 2, days: 1 },
  ]);
  assert.deepEqual(monthlyReturnSeries([{ date: '2026-11-01', pct: 1 }], 0), [
    { month: '2026-11', pct: 1, days: 1 },
  ]);
  assert.deepEqual(monthlyReturnSeries(null), []);
});

test('streakSummary 统计末端连续上涨或下跌的天数与累计涨跌幅', () => {
  const up = [
    { date: '2026-12-01', pct: -1 },
    { date: '2026-12-02', pct: -2 },
    { date: '2026-12-03', pct: 1 },
    { date: '2026-12-04', pct: 2 },
    { date: '2026-12-05', pct: 3 },
  ];
  assert.deepEqual(streakSummary(up), {
    direction: 'up',
    days: 3,
    totalPct: 6.11,
    startDate: '2026-12-03',
    endDate: '2026-12-05',
  });
  assert.deepEqual(streakSummary(up.slice(0, 2)), {
    direction: 'down',
    days: 2,
    totalPct: -2.98,
    startDate: '2026-12-01',
    endDate: '2026-12-02',
  });
  assert.equal(streakSummary([{ date: '2026-12-05', pct: 0 }]), null);
  assert.equal(streakSummary([]), null);
});

test('extractAllocation 选最新且有数据的报告期', () => {
  const allocation = extractAllocation({
    fundAssetAllocationByDate: {
      '2024-03-31': [{ GP: '1', ZQ: '2', HB: '3', QT: '4' }],
      '2024-09-30': [{ GP: '78.21', ZQ: '20.82', HB: '0.45', QT: '0.52', JJ: '--' }],
      '2024-12-31': [],
      '2024-06-30': [{ GP: '--', ZQ: '', HB: null, QT: '--', JJ: '' }],
    },
  });
  assert.deepEqual(allocation, {
    date: '2024-09-30',
    stock: 78.21,
    bond: 20.82,
    cash: 0.45,
    other: 0.52,
    fund: null,
  });
  assert.equal(extractAllocation({ fundAssetAllocationByDate: { '2024-09-30': [{ GP: '--' }] } }), null);
  assert.equal(extractAllocation({}), null);
  assert.equal(extractAllocation(null), null);
});

test('extractBondAllocation 取最新报告期并映射券种分类', () => {
  const bond = extractBondAllocation({
    fundBondInvestDistri: [
      { REPORTDATE: '2024-06-30', BONDTYPENEW: '2', PCTNV: '99.00' },
      { REPORTDATE: '2024-09-30', BONDTYPENEW: '2', PCTNV: '4.32' },
      { REPORTDATE: '2024-09-30', BONDTYPENEW: '1', PCTNV: '0.0' },
      { REPORTDATE: '2024-09-30', BONDTYPENEW: '4', PCTNV: '1.00' },
      { REPORTDATE: '2024-09-30', BONDTYPENEW: '3', PCTNV: '2.04' },
      { REPORTDATE: '2024-09-30', BONDTYPENEW: '9', PCTNV: '999.00' },
      { REPORTDATE: 'bad-date', BONDTYPENEW: '2', PCTNV: '888.00' },
    ],
  });
  assert.deepEqual(bond, {
    date: '2024-09-30',
    interestRate: 4.32,
    credit: 0,
    convertible: 2.04,
    other: 1,
  });
  assert.deepEqual(
    extractBondAllocation({ fundBondInvestDistri: [{ REPORTDATE: '2024-09-30', BONDTYPENEW: '2', PCTNV: '5' }] }),
    { date: '2024-09-30', interestRate: 5, credit: null, convertible: null, other: null },
  );
  assert.equal(extractBondAllocation({ fundBondInvestDistri: [] }), null);
  assert.equal(extractBondAllocation({}), null);
  assert.equal(extractBondAllocation(undefined), null);
});

test('extractBondDuration 取最新真实久期与测算久期并按报告期去重', () => {
  const duration = extractBondDuration({
    data: {
      bondDuration: {
        duration: 10.8255462585,
        rankingPercentile: '98%',
        calDate: '2026-12-25',
      },
      choiceDuration: [
        {
          REPOAT_DATE: '2026-06-30 00:00:00',
          DURATION: 9.317947053553,
          SIMILAR_RANK: 61,
          SIMILAR_NUM: 2313,
        },
        {
          REPOAT_DATE: '2026-06-30 00:00:00',
          DURATION: 9.317947053553,
          SIMILAR_RANK: 62,
          SIMILAR_NUM: 2313,
        },
        {
          REPOAT_DATE: '2025-12-31 00:00:00',
          DURATION: 3.327404261316,
          SIMILAR_RANK: 703,
          SIMILAR_NUM: 2351,
        },
        { REPOAT_DATE: 'bad-date', DURATION: 9.9 },
      ],
    },
  });
  assert.deepEqual(duration.estimated, {
    value: 10.8255462585,
    date: '2026-12-25',
    percentile: '98%',
  });
  assert.deepEqual(duration.real, {
    date: '2026-06-30',
    value: 9.317947053553,
    rank: 61,
    total: 2313,
  });
  assert.deepEqual(
    duration.history.map((item) => item.date),
    ['2026-06-30', '2025-12-31'],
  );

  assert.deepEqual(
    extractBondDuration({
      data: {
        bondDuration: { duration: null, calDate: '', rankingPercentile: '' },
        choiceDuration: [],
      },
    }),
    null,
  );
});

test('extractHoldings 提取重仓股票和重仓债券并清洗字段', () => {
  const holdings = extractHoldings({
    expansion: '2026-09-30',
    fundInverstPosition: {
      fundStocks: [
        {
          GPDM: '688361',
          GPJC: '中科飞测',
          INDEXNAME: '电子',
          JZBL: '9.66',
          PCTNVCHG: '-0.06',
          PCTNVCHGTYPE: '减持',
          HOLDCOUNT: '4.0',
        },
        { GPDM: '--', GPJC: '', JZBL: '--' },
      ],
      fundboods: [
        {
          ZQDM: '019846',
          ZQMC: '26国债14',
          BONDTYPE: '2',
          ZJZBL: '4.32',
          PCTNVCHG: '4.32',
          PCTNVCHGTYPE: '新增',
          BOND_RATING: '--',
        },
        { ZQDM: '', ZQMC: null },
      ],
    },
  });
  assert.deepEqual(holdings, {
    reportDate: '2026-09-30',
    stockTotalPct: 9.66,
    bondTotalPct: 4.32,
    stocks: [
      {
        code: '688361',
        name: '中科飞测',
        industry: '电子',
        pct: 9.66,
        change: -0.06,
        changeType: '减持',
        shares: 4,
      },
    ],
    bonds: [
      {
        code: '019846',
        name: '26国债14',
        type: '利率债',
        pct: 4.32,
        change: 4.32,
        changeType: '新增',
        rating: null,
      },
    ],
  });
  assert.equal(
    extractHoldings({
      expansion: 'bad-date',
      fundBondInvestDistri: [
        { REPORTDATE: '2026-06-30' },
        { REPORTDATE: '2026-09-30' },
      ],
      fundInverstPosition: { fundStocks: [{ GPJC: '测试股票' }], fundboods: [] },
    })?.reportDate,
    '2026-09-30',
  );
});

test('extractHoldings 在持仓缺失或两个数组均为空时返回 null', () => {
  assert.equal(extractHoldings(null), null);
  assert.equal(extractHoldings(undefined), null);
  assert.equal(extractHoldings({}), null);
  assert.equal(extractHoldings({ fundInverstPosition: null }), null);
  assert.equal(
    extractHoldings({ fundInverstPosition: { fundStocks: [], fundboods: [{ ZQDM: '', ZQMC: '--' }] } }),
    null,
  );
  assert.deepEqual(
    extractHoldings({ fundInverstPosition: { fundStocks: null, fundboods: [{ ZQMC: '测试债券' }] } }),
    {
      reportDate: null,
      stockTotalPct: null,
      bondTotalPct: null,
      stocks: [],
      bonds: [
        {
          code: null,
          name: '测试债券',
          type: null,
          pct: null,
          change: null,
          changeType: null,
          rating: null,
        },
      ],
    },
  );
});

test('extractHoldings 按 BONDTYPE 映射债券类型并合计占净值比', () => {
  const holdings = extractHoldings({
    fundInverstPosition: {
      fundStocks: [
        { GPJC: '股票甲', JZBL: '2.5' },
        { GPJC: '股票乙', JZBL: '3.5' },
      ],
      fundboods: [
        { ZQMC: '信用债甲', ZJZBL: '1', BONDTYPE: '1' },
        { ZQMC: '利率债甲', ZJZBL: '2', BONDTYPE: '2' },
        { ZQMC: '可转债甲', ZJZBL: '3', BONDTYPE: '3' },
        { ZQMC: '其他债甲', ZJZBL: '4', BONDTYPE: '4' },
        { ZQMC: '同业存单甲', ZJZBL: '5', BONDTYPE: '5' },
        { ZQMC: '未知类型', ZJZBL: '6', BONDTYPE: '9' },
      ],
    },
  });
  assert.equal(holdings.stockTotalPct, 6);
  assert.equal(holdings.bondTotalPct, 21);
  assert.deepEqual(
    holdings.bonds.map((bond) => bond.type),
    ['信用债', '利率债', '可转债', '其他', '同业存单', null],
  );
});

test('extractTradeInfo 提取卖出赎回费档位和限购金额', () => {
  const trade = extractTradeInfo({
    rateInfo: {
      SGZT: '限大额',
      SHZT: '开放赎回',
      MAXSG: '50000.0',
      sh: [
        { time: '持有期限 < 7天', rate: '1.50%', money: '' },
        { time: '7天 ≤ 持有期限 < 30天', rate: '0.50%', money: '' },
        { time: '持有期限 ≥ 30天', rate: '0.00%', money: '' },
      ],
    },
    riskInfo: {
      sgztMark: '限大额(单日累计购买上限50,000元。)',
      tradeMarkList: [
        { text: '单日累计购买上限50,000元。' },
        { text: '收益结转周期为日结' },
      ],
    },
  });

  assert.deepEqual(trade, {
    redemption: {
      status: '开放赎回',
      fees: [
        { condition: '持有期限 < 7天', rate: '1.50%' },
        { condition: '7天 ≤ 持有期限 < 30天', rate: '0.50%' },
        { condition: '持有期限 ≥ 30天', rate: '0.00%' },
      ],
    },
    purchase: {
      status: '限大额',
      maxDailyAmount: 50000,
      notice: '单日累计购买上限50,000元。',
      fees: [],
    },
  });
});

test('extractTradeInfo 提取申购买入费档位并保留原费率', () => {
  const trade = extractTradeInfo({
    rateInfo: {
      SGZT: '开放申购',
      SHZT: '开放赎回',
      sg: [
        { money: '购买金额 < 100万', rate: '0.08%', source: '0.80%', time: '' },
        { money: '100万 ≤ 购买金额 < 500万', rate: '0.04%', source: '0.40%', time: '' },
        { money: '购买金额 ≥ 500万', rate: '1000元/笔', source: '1000元/笔', time: '' },
      ],
      sh: [
        { time: '持有期限 < 7天', rate: '1.50%', money: '' },
        { time: '持有期限 ≥ 7天', rate: '0.00%', money: '' },
      ],
    },
  });

  assert.deepEqual(trade.purchase.fees, [
    { condition: '购买金额 < 100万', rate: '0.08%', source: '0.80%' },
    { condition: '100万 ≤ 购买金额 < 500万', rate: '0.04%', source: '0.40%' },
    // 按笔固定收费时原价与折后价相同，不重复展示。
    { condition: '购买金额 ≥ 500万', rate: '1000元/笔', source: null },
  ]);
  assert.equal(trade.redemption.fees.length, 2);

  // 只有申购费、没有赎回与限购字段时仍应返回交易信息。
  const onlyPurchaseFee = extractTradeInfo({
    rateInfo: { sg: [{ money: '购买金额 < 100万', rate: '0.08%' }] },
  });
  assert.deepEqual(onlyPurchaseFee.purchase.fees, [
    { condition: '购买金额 < 100万', rate: '0.08%', source: null },
  ]);
  assert.deepEqual(onlyPurchaseFee.redemption.fees, []);
});

test('extractTradeInfo 不把开放申购的占位上限当作限购，并保留特殊赎回费说明', () => {
  const special =
    '出现以下情形之一时，对当日单个基金份额持有人申请赎回基金份额超过基金总份额1%以上的赎回申请征收1%的强制赎回费用。';
  const trade = extractTradeInfo({
    rateInfo: {
      SGZT: '开放申购',
      SHZT: '开放赎回',
      MAXSG: '100000000000',
      sh: [
        { time: '本基金不收取赎回费用。', rate: '0.00%' },
        { time: special, rate: '1.00%' },
      ],
    },
    riskInfo: {
      tradeMarkList: [{ text: '收益结转周期为日结' }],
    },
  });

  assert.equal(trade.purchase.status, '开放申购');
  assert.equal(trade.purchase.maxDailyAmount, null);
  assert.equal(trade.purchase.notice, null);
  assert.deepEqual(trade.purchase.fees, []);
  assert.equal(trade.redemption.fees.length, 2);
  assert.equal(trade.redemption.fees[1].condition, special);

  assert.equal(extractTradeInfo(null), null);
  assert.equal(extractTradeInfo({}), null);
  assert.equal(extractTradeInfo({ rateInfo: { sh: [] } }), null);
});

test('extractHighlight 收集榜单标签、风险指标与排名', () => {
  const highlight = extractHighlight({
    uniqueInfo: [
      {
        LABELINFO: [
          { BUSINESSTEXT: '入选·热基定投榜' },
          { BUSINESSTEXT: ' 入选·热基定投榜 ' },
          { BUSINESSTEXT: '' },
          { BUSINESSTEXT: null },
        ],
        MAXRETRA1: '25.5337',
        MAXRETRA_1NRANK: '212',
        SHARP1: '-0.8196',
        SHARP_1NRANK: '243',
        STDDEV1: '16.1862',
        STDDEV_1NRANK: '82',
        TRKERROR1: '--',
        TRKERROR_1NRANK: '--',
      },
    ],
  });
  assert.deepEqual(highlight, {
    labels: ['入选·热基定投榜'],
    maxDrawdown1y: 25.5337,
    maxDrawdownRank: 212,
    sharpe1y: -0.8196,
    sharpeRank: 243,
    volatility1y: 16.1862,
    volatilityRank: 82,
    trackingError1y: null,
    trackingErrorRank: null,
  });
  assert.equal(extractHighlight({ uniqueInfo: [{ LABELINFO: [], SHARP1: '--' }] }), null);
  assert.equal(extractHighlight({}), null);
});

test('extractRelatedThemes 提取去重后的相关主题名称与代码', () => {
  const themes = extractRelatedThemes({
    fundRelateTheme: [
      { SEC_CODE: 'BK000054', SEC_NAME: '半导体' },
      { SEC_CODE: 'BK000053', SEC_NAME: '电子' },
      { SEC_CODE: 'BK000054', SEC_NAME: '半导体' },
      { SEC_CODE: 'BK000999', SEC_NAME: '--' },
      { SEC_CODE: '', SEC_NAME: '' },
    ],
  });
  assert.deepEqual(themes, [
    { code: 'BK000054', name: '半导体' },
    { code: 'BK000053', name: '电子' },
  ]);
  const sorted = extractRelatedThemes({
    fundRelateTheme: [
      { SEC_CODE: 'A', SEC_NAME: '智能穿戴', CORR_1Y: 88.7 },
      { SEC_CODE: 'B', SEC_NAME: '通信', CORR_1Y: 90.8 },
      { SEC_CODE: 'C', SEC_NAME: '光模块', CORR_1Y: 94.7 },
    ],
  });
  assert.deepEqual(sorted.map((theme) => theme.name), ['光模块', '通信', '智能穿戴']);
  const byOverlap = extractRelatedThemes({
    fundRelateTheme: [
      { SEC_CODE: 'A', SEC_NAME: '半导体', CORR_1Y: '', OL2TOP: 100 },
      { SEC_CODE: 'B', SEC_NAME: '电子', CORR_1Y: '', OL2TOP: 42 },
      { SEC_CODE: 'C', SEC_NAME: 'TMT', CORR_1Y: '', OL2TOP: 89.8 },
    ],
  });
  assert.deepEqual(
    byOverlap.map((theme) => theme.name),
    ['半导体', 'TMT', '电子'],
  );
  assert.deepEqual(extractRelatedThemes({}), []);
  assert.deepEqual(extractRelatedThemes(null), []);
});

test('extractPrimaryTheme 只取 fundRelateThemeInfo 第一项，缺失时为空', () => {
  assert.equal(
    extractPrimaryTheme(
      {
        fundRelateThemeInfo: [{ SEC_NAME: '半导体' }],
      },
    ),
    '半导体',
  );
  assert.equal(
    extractPrimaryTheme({ fundRelateThemeInfo: { SEC_NAME: '光模块' } }),
    '光模块',
  );
  assert.equal(
    extractPrimaryTheme(
      {
        fundRelateTheme: [
          { SEC_NAME: '智能穿戴', CORR_1Y: 88.7 },
          { SEC_NAME: '光模块', CORR_1Y: 94.7 },
        ],
      },
    ),
    null,
  );
  assert.equal(extractPrimaryTheme({ fundRelateThemeInfo: [] }), null);
  assert.equal(
    extractPrimaryTheme({ fundRelateTheme: [{ SEC_NAME: '电子', CORR_1Y: '' }] }),
    null,
  );
  assert.equal(extractPrimaryTheme({}), null);
});

test('extractAiSummary 取最新报告期且有正文的 AI 摘要', () => {
  const summary = extractAiSummary({
    fundHoldAiReportInfo: {
      data: [
        { date: '2026-06-30', text_summary: '旧报告' },
        { date: '2026-09-30', text_summary: '最新报告' },
        { date: '2026-12-31', text_summary: '--' },
      ],
    },
  });
  assert.deepEqual(summary, { reportDate: '2026-09-30', text: '最新报告' });
  assert.equal(extractAiSummary({ fundHoldAiReportInfo: { data: [] } }), null);
  assert.equal(extractAiSummary({}), null);
});

test('extractFundInterpretation 提取 AI 基金解读 summary', () => {
  assert.deepEqual(
    extractFundInterpretation({
      data: { fundInterpret: { summary: 'QDII偏股基金，阶段业绩承压。' } },
      success: true,
    }),
    { reportDate: null, text: 'QDII偏股基金，阶段业绩承压。' },
  );
  assert.equal(
    extractFundInterpretation({ data: { fundInterpret: { summary: '--' } } }),
    null,
  );
  assert.equal(extractFundInterpretation({}), null);
});

test('extractFundSize 读取资产净值（元）并保留报告期', () => {
  assert.deepEqual(
    extractFundSize({ ENDNAV: '2918669087.76', FEGMRQ: '2026-09-30' }),
    { value: 2918669087.76, reportDate: '2026-09-30' },
  );
  // 数值型也能解析；缺少报告期时只保留数值。
  assert.deepEqual(extractFundSize({ ENDNAV: 8364334.81 }), {
    value: 8364334.81,
    reportDate: null,
  });
  // 缺失、占位符与零/负值都不展示规模。
  assert.equal(extractFundSize(null), null);
  assert.equal(extractFundSize({}), null);
  assert.equal(extractFundSize({ ENDNAV: '--' }), null);
  assert.equal(extractFundSize({ ENDNAV: 0 }), null);
  assert.equal(extractFundSize({ ENDNAV: -100 }), null);
});

test('buildRow 将基金规模写入 fundSize', () => {
  const row = buildRow('003983', {
    overview: {
      data: {
        baseInfo: [
          {
            FCODE: '003983',
            SHORTNAME: '鹏华丰惠债券',
            FTYPE: '债券型-长债',
            JJGS: '鹏华基金',
            ENDNAV: 8364334.81,
            FEGMRQ: '2026-09-30',
          },
        ],
        FundPeriodIncrease: [],
      },
    },
  });
  assert.deepEqual(row.fundSize, { value: 8364334.81, reportDate: '2026-09-30' });
});

test('buildRow 写入相关主题与 AI 秒懂摘要字段', () => {
  const row = buildRow('123456', {
    overview: {
      data: {
        baseInfo: [{ SHORTNAME: '主题测试基金', FTYPE: '混合型-偏股', JJGS: '测试基金' }],
        fundRelateTheme: [
          { SEC_CODE: 'BK000054', SEC_NAME: '半导体' },
          { SEC_CODE: 'BK000053', SEC_NAME: '电子' },
        ],
      },
    },
    position: {
      data: {
        fundHoldAiReportInfo: {
          data: [{ date: '2026-09-30', text_summary: '聚焦半导体产业链。' }],
        },
      },
    },
  });
  assert.deepEqual(row.relatedThemes, [
    { code: 'BK000054', name: '半导体' },
    { code: 'BK000053', name: '电子' },
  ]);
  assert.deepEqual(row.aiSummary, {
    reportDate: '2026-09-30',
    text: '聚焦半导体产业链。',
  });
  assert.equal(row.available, true);
});

function sampleOverview() {
  return {
    data: {
      baseInfo: [
        {
          FCODE: '025687',
          SHORTNAME: '国泰半导体制造精选混合发起C',
          FTYPE: '混合型-偏股',
          JJGS: '国泰基金',
          RZDF: '0.63',
          FSRQ: '2024-01-06',
        },
      ],
      FundPeriodIncrease: [
        { title: 'Y', syl: '13.03', rank: '123' },
        {
          title: '3Y',
          syl: '-22.19',
          rank: '456',
          sc: '1117',
          avg: '-14.40',
          hs300: '-8.53',
          benchmark: '8.5',
          index: null,
        },
        { title: '6Y', syl: '--', rank: '--' },
        { title: '1N', syl: '62.45', rank: '789' },
        { title: '2N', syl: '999.00', rank: '1' },
      ],
      uniqueInfo: [
        {
          LABELINFO: [{ BUSINESSTEXT: '入选·热基收益榜' }],
          MAXRETRA1: '54.6894',
          MAXRETRA_1NRANK: '1507',
          SHARP1: '--',
        },
      ],
    },
  };
}

function sampleHistory() {
  return {
    TotalCount: 240,
    Datas: [
      { FSRQ: '2024-01-06', DWJZ: '1.12', JZZZL: '0.63' },
      { FSRQ: '2024-01-05', DWJZ: '1.1130', JZZZL: '-2.02' },
      { FSRQ: '2024-01-04', DWJZ: '1.1360', JZZZL: '-0.35' },
      { FSRQ: '2024-01-03', DWJZ: '1.1400', JZZZL: '3.69' },
      { FSRQ: '2024-01-02', DWJZ: '1.0994', JZZZL: '-2.21' },
    ],
  };
}

function samplePosition() {
  return {
    data: {
      fundAssetAllocationByDate: {
        '2024-09-30': [{ GP: '94.16', ZQ: '4.32', HB: '3.1', QT: '0', JJ: '--' }],
      },
      fundBondInvestDistri: [
        { REPORTDATE: '2024-06-30', BONDTYPENEW: '2', PCTNV: '99.0' },
        { REPORTDATE: '2024-09-30', BONDTYPENEW: '2', PCTNV: '4.32' },
        { REPORTDATE: '2024-09-30', BONDTYPENEW: '1', PCTNV: '0.0' },
        { REPORTDATE: '2024-09-30', BONDTYPENEW: '3', PCTNV: '2.04' },
        { REPORTDATE: '2024-09-30', BONDTYPENEW: '4', PCTNV: '1.0' },
      ],
    },
  };
}

test('buildRow 组装表格一行，映射官方区间并计算近 3 天/1 周/2 周', () => {
  const row = buildRow('025687', {
    overview: sampleOverview(),
    position: samplePosition(),
    history: sampleHistory(),
    warnings: ['示例提示'],
  });
  assert.equal(row.code, '025687');
  assert.equal(row.name, '国泰半导体制造精选混合发起C');
  assert.equal(row.type, '混合型-偏股');
  assert.equal(row.category, 'stock');
  assert.equal(row.company, '国泰基金');
  assert.equal(row.navDate, '2024-01-06');
  assert.equal(row.dayGrowth, 0.63);
  assert.equal(row.isMoneyFund, false);
  assert.equal(row.historyTotal, 240);
  assert.deepEqual(row.dailyGrowth, [
    { date: '2024-01-02', pct: -2.21 },
    { date: '2024-01-03', pct: 3.69 },
    { date: '2024-01-04', pct: -0.35 },
    { date: '2024-01-05', pct: -2.02 },
    { date: '2024-01-06', pct: 0.63 },
  ]);
  assert.equal(row.stdDev90d, null, '只有 5 条净值不足以计算 90 日标准差');
  assert.equal(row.available, true);
  assert.deepEqual(row.warnings, ['示例提示']);

  const d3Expected = ((1 - 0.0202) * (1 - 0.0035) * (1 + 0.0063) - 1) * 100;
  assert.ok(Math.abs(row.growth.d3 - round(d3Expected)) < 0.0001);
  assert.equal(row.growthSource.d3, 'calc');
  // 只有 5 条净值（4 个完整日涨跌幅），近 1 周（5 个交易日）和近 2 周（10 个交易日）无法计算
  assert.equal(row.growth.w1, null);
  assert.equal(row.growthSource.w1, null);
  assert.equal(row.growth.w2, null);
  assert.equal(row.growthSource.w2, null);
  assert.equal(row.growth.m1, null, '非货币基金近 1 月只按最近 20 个交易日计算，历史不足时不回填官方值');
  assert.equal(row.growthSource.m1, null);
  assert.equal(row.growthRank.m1, null);
  assert.equal(row.growth.m3, -22.19);
  assert.equal(row.growthRank.m3, 456);
  assert.equal(row.growth.m6, null, '官方 -- 且历史不足 6 个月时不输出伪数据');
  assert.equal(row.growth.y1, 62.45);
  assert.equal(row.growthRank.y1, 789);
  assert.deepEqual(row.periodComparison['3Y'], {
    growth: -22.19,
    rank: 456,
    total: 1117,
    avg: -14.4,
    hs300: -8.53,
    benchmark: 8.5,
    index: null,
  });
  assert.equal(row.periodComparison['6Y'], undefined, '所有字段均缺失的条目不会输出空对象');
  assert.equal(row.periodComparison['Y'].growth, 13.03, '未提供的对比字段统一为 null');
  assert.equal(row.periodComparison['Y'].avg, null);

  assert.deepEqual(row.allocation, {
    date: '2024-09-30',
    stock: 94.16,
    bond: 4.32,
    cash: 3.1,
    other: 0,
    fund: null,
  });
  assert.deepEqual(row.bondAllocation, {
    date: '2024-09-30',
    interestRate: 4.32,
    credit: 0,
    convertible: 2.04,
    other: 1,
  });
  assert.deepEqual(row.highlight.labels, ['入选·热基收益榜']);
  assert.equal(row.highlight.maxDrawdown1y, 54.6894);
  assert.equal(row.highlight.sharpe1y, null);
  assert.equal(row.highlight.volatility1y, null);
});

test('buildRow 用最新历史净值校正同一净值日滞后的 RZDF', () => {
  const overview = sampleOverview();
  overview.data.baseInfo[0].RZDF = '-4.85';
  const history = sampleHistory();
  history.Datas[0] = { ...history.Datas[0], JZZZL: '0.04' };

  const row = buildRow('025687', { overview, history });
  assert.equal(row.navDate, '2024-01-06');
  assert.equal(row.dayGrowth, 0.04);
  assert.equal(row.dailyGrowth.at(-1).pct, 0.04);

  const newerBase = sampleOverview();
  newerBase.data.baseInfo[0].FSRQ = '2024-01-08';
  newerBase.data.baseInfo[0].RZDF = '1.23';
  const newerBaseRow = buildRow('025687', { overview: newerBase, history: sampleHistory() });
  assert.equal(newerBaseRow.navDate, '2024-01-06');
  assert.equal(newerBaseRow.dayGrowth, 1.23, '概况日期更新时保留官方 RZDF');
});

test('buildRow 用最近 5 个交易日复利计算近 1 周，历史不足 6 条净值时为空', () => {
  const history = {
    // 上游默认最新在前；近 1 周取最后 5 个日涨跌幅（2024-01-03 至 2024-01-09），2024-01-02 只作为净值参照。
    Datas: [
      { FSRQ: '2024-01-09', DWJZ: '1.0304', JZZZL: '0.30' },
      { FSRQ: '2024-01-08', DWJZ: '1.0273', JZZZL: '2.00' },
      { FSRQ: '2024-01-05', DWJZ: '1.0072', JZZZL: '-0.50' },
      { FSRQ: '2024-01-04', DWJZ: '1.0122', JZZZL: '1.00' },
      { FSRQ: '2024-01-03', DWJZ: '1.0022', JZZZL: '0.50' },
      { FSRQ: '2024-01-02', DWJZ: '0.9972', JZZZL: '--' },
    ],
  };
  const row = buildRow('123456', { history });
  const expected = ((1 + 0.005) * (1 + 0.01) * (1 - 0.005) * (1 + 0.02) * (1 + 0.003) - 1) * 100;
  assert.ok(Math.abs(row.growth.w1 - round(expected)) < 0.0001);
  assert.equal(row.growthSource.w1, 'calc');
  // 近 1 周与近 2 周互不替代：只有 6 条净值时近 2 周仍为空。
  assert.equal(row.growth.w2, null);
  assert.equal(row.growthSource.w2, null);
  assert.equal(row.growth.d3, round(((1 - 0.005) * (1 + 0.02) * (1 + 0.003) - 1) * 100));

  const fiveRowsOnly = buildRow('123456', { history: { Datas: history.Datas.slice(0, 5) } });
  assert.equal(fiveRowsOnly.growth.w1, null, '5 条净值只能得到 4 个日涨跌幅，不足以计算 5 个交易日');
  assert.equal(fiveRowsOnly.growthSource.w1, null);
});

test('buildRow 对货币基金不计算日涨跌幅外的近 3 天/1 周/2 周', () => {
  const overview = sampleOverview();
  overview.data.baseInfo[0] = {
    ...overview.data.baseInfo[0],
    SHORTNAME: '天弘余额宝货币',
    FTYPE: '货币型-普通货币',
    RZDF: '--',
  };
  const row = buildRow('000198', { overview, history: sampleHistory() });
  assert.equal(row.isMoneyFund, true);
  assert.equal(row.category, 'bond');
  assert.equal(row.dayGrowth, null);
  assert.equal(row.growth.d3, null);
  assert.equal(row.growth.w1, null);
  assert.equal(row.growth.w2, null);
  assert.equal(row.growthSource.d3, null);
  assert.equal(row.growthSource.w1, null);
  assert.equal(row.growthSource.w2, null);
  assert.equal(row.growth.m1, 13.03, '官方区间数据仍保留');
  assert.equal(row.growthSource.m1, 'official', '货币基金无日涨跌幅口径，近 1 月沿用官方值');
  assert.equal(row.growthRank.m1, 123);
  assert.equal(row.stdDev90d, null, '货币基金不适用日涨跌幅口径，不输出 0 波动');
  assert.equal(row.available, true);
});

test('buildRow 写入近 90 个交易日标准差及日期窗口，货币基金为空', () => {
  const datas = Array.from({ length: 90 }, (_, i) => ({
    FSRQ: new Date(Date.UTC(2024, 0, 1 + i)).toISOString().slice(0, 10),
    DWJZ: '1.0000',
    JZZZL: i % 2 === 0 ? '1.00' : '-1.00',
  })).reverse();
  const row = buildRow('123456', {
    overview: sampleOverview(),
    history: { TotalCount: 90, Datas: datas },
  });
  assert.deepEqual(row.stdDev90d, {
    value: round(Math.sqrt(90 / 89), 4),
    days: 90,
    startDate: '2024-01-01',
    endDate: '2024-03-30',
  });

  const overview = sampleOverview();
  overview.data.baseInfo[0] = {
    ...overview.data.baseInfo[0],
    FTYPE: '货币型-普通货币',
    RZDF: '--',
  };
  const moneyRow = buildRow('000198', {
    overview,
    history: { TotalCount: 90, Datas: datas },
  });
  assert.equal(moneyRow.isMoneyFund, true);
  assert.equal(moneyRow.stdDev90d, null);
});

test('buildRow 非货币基金近 1 月取最近 20 个交易日复利', () => {
  const history = { Datas: [] };
  for (let i = 0; i < 21; i++) {
    history.Datas.push({
      FSRQ: `2024-03-${String(i + 1).padStart(2, '0')}`,
      DWJZ: String(1 + i * 0.01),
      JZZZL: i === 0 ? '--' : '1.00',
    });
  }
  const row = buildRow('123456', { overview: sampleOverview(), history });
  const expected = (1.01 ** 20 - 1) * 100;
  assert.ok(Math.abs(row.growth.m1 - round(expected)) < 0.0001);
  assert.equal(row.growthSource.m1, 'calc');
  assert.equal(row.growthRank.m1, null, '不再展示官方近 1 月排名');
});

test('buildRow 将卖出赎回费与申购限购写入 trade 字段', () => {
  const overview = sampleOverview();
  overview.data.rateInfo = {
    SGZT: '限大额',
    SHZT: '开放赎回',
    MAXSG: '50000.0',
    sg: [{ money: '购买金额 < 100万', rate: '0.08%', source: '0.80%' }],
    sh: [
      { time: '持有期限 < 7天', rate: '1.50%' },
      { time: '持有期限 ≥ 30天', rate: '0.00%' },
    ],
  };
  overview.data.riskInfo = {
    tradeMarkList: [{ text: '单日累计购买上限50,000元。' }],
  };

  const row = buildRow('025687', { overview });
  assert.deepEqual(row.trade, {
    redemption: {
      status: '开放赎回',
      fees: [
        { condition: '持有期限 < 7天', rate: '1.50%' },
        { condition: '持有期限 ≥ 30天', rate: '0.00%' },
      ],
    },
    purchase: {
      status: '限大额',
      maxDailyAmount: 50000,
      notice: '单日累计购买上限50,000元。',
      fees: [{ condition: '购买金额 < 100万', rate: '0.08%', source: '0.80%' }],
    },
  });
  assert.equal(row.available, true);
});

test('buildRow 在日涨跌幅缺失时用最新净值日涨跌幅；不足 20 个交易日时近 1 月为空', () => {
  const overview = {
    data: {
      baseInfo: [{ FCODE: '123456', SHORTNAME: '测试基金', FTYPE: '股票型', RZDF: '--', FSRQ: '2024-05-31' }],
      FundPeriodIncrease: [],
    },
  };
  const history = {
    Datas: [
      { FSRQ: '2024-05-31', DWJZ: '1.10', JZZZL: '10.00' },
      { FSRQ: '2024-04-30', DWJZ: '1.00', JZZZL: '--' },
    ],
  };
  const row = buildRow('123456', { overview, history });
  assert.equal(row.dayGrowth, 10);
  assert.equal(row.growth.m1, null);
  assert.equal(row.growthSource.m1, null);
  assert.equal(row.growth.d3, null);
  assert.equal(row.growth.m3, null);
  assert.equal(row.highlight, null);
  assert.equal(row.allocation, null);
  assert.equal(row.bondAllocation, null);
});

test('navDate 只取历史净值最新日期，不回退到 baseInfo', () => {
  const overview = {
    data: {
      baseInfo: [{ FCODE: '123456', SHORTNAME: '测试基金', FTYPE: '股票型', FSRQ: '2024-05-31' }],
    },
  };
  const history = {
    Datas: [
      { FSRQ: '2024-05-30', DWJZ: '1.10', JZZZL: '0.50' },
      { FSRQ: '2024-05-29', DWJZ: '1.09', JZZZL: '0.20' },
    ],
  };
  assert.equal(buildRow('123456', { overview, history }).navDate, '2024-05-30');
  assert.equal(buildRow('123456', { overview }).navDate, null);
});

test('buildRow 在上游完全缺失时安全返回不可用行', () => {
  const row = buildRow('999999', {});
  assert.equal(row.code, '999999');
  assert.equal(row.name, null);
  assert.equal(row.type, null);
  assert.equal(row.navDate, null);
  assert.equal(row.dayGrowth, null);
  assert.equal(row.available, false);
  assert.equal(row.isMoneyFund, false);
  assert.equal(row.category, 'bond');
  assert.deepEqual(row.dailyGrowth, []);
  assert.deepEqual(row.growth, { d3: null, w1: null, w2: null, m1: null, m3: null, m6: null, y1: null });
  assert.deepEqual(row.growthSource, { d3: null, w1: null, w2: null, m1: null, m3: null, m6: null, y1: null });
  assert.equal(row.allocation, null);
  assert.equal(row.bondAllocation, null);
  assert.equal(row.highlight, null);
  assert.equal(row.trade, null);
  assert.deepEqual(row.warnings, []);
  assert.doesNotThrow(() => buildRow('000000', { overview: {}, position: {}, history: {} }));
});

test('buildRow 只凭历史净值也能生成可用行（上游概况接口失败时）', () => {
  const history = {
    Datas: [
      { FSRQ: '2024-01-05', DWJZ: '1.03027575', JZZZL: '1.5' },
      { FSRQ: '2024-01-04', DWJZ: '1.01505', JZZZL: '1.0' },
      { FSRQ: '2024-01-03', DWJZ: '1.005', JZZZL: '0.5' },
      { FSRQ: '2024-01-02', DWJZ: '1.0', JZZZL: '--' },
    ],
  };
  const row = buildRow('888888', { history });
  assert.equal(row.available, true);
  assert.equal(row.name, null);
  assert.equal(row.navDate, '2024-01-05');
  assert.equal(row.dayGrowth, 1.5);
  const expected = (1.005 * 1.01 * 1.015 - 1) * 100;
  assert.ok(Math.abs(row.growth.d3 - expected) < 0.0001);
  assert.equal(row.growthSource.d3, 'calc');
});
