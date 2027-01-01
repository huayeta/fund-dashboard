'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  ANOMALY_JUMP_PP,
  normalizeFundPerformance,
  startDateForRange,
} = require('../lib/performance');

function payload(data, names = ['测试基金', '同类平均', '沪深300']) {
  return {
    success: true,
    errorCode: 0,
    data,
    expansion: {
      aboutAcc: names.map((name, index) => ({ code: String(index), name })),
    },
  };
}

test('startDateForRange 按上海时区计算有限区间，成立以来返回 null', () => {
  const now = new Date('2027-01-02T01:00:00+08:00');
  assert.equal(startDateForRange('1m', now), '2026-12-02');
  assert.equal(startDateForRange('3m', now), '2026-10-02');
  assert.equal(startDateForRange('6m', now), '2026-07-02');
  assert.equal(startDateForRange('1y', now), '2026-01-02');
  assert.equal(startDateForRange('3y', now), '2024-01-02');
  assert.equal(startDateForRange('all', now), null);
});

test('startDateForRange 月末按目标月份最后一天截断', () => {
  const may31 = new Date('2026-05-31T12:00:00+08:00');
  assert.equal(startDateForRange('1m', may31), '2026-04-30');
  assert.equal(startDateForRange('3m', may31), '2026-02-28');
  const leapDay = new Date('2028-02-29T12:00:00+08:00');
  assert.equal(startDateForRange('1y', leapDay), '2027-02-28');
  assert.throws(() => startDateForRange('2w', may31), /不支持的累计收益区间/);
});

test('normalizeFundPerformance 转换数字、保留空值并生成四条曲线', () => {
  const result = normalizeFundPerformance(
    payload([
      { PDATE: '2025-01-05', YIELD: '20', FUNDTYPEYIELD: '3.5', INDEXYIELD: '-2.5', BENCHQUOTE: '1.25' },
      { PDATE: '2025-01-02', YIELD: '0', FUNDTYPEYIELD: '0', INDEXYIELD: '0', BENCHQUOTE: '0' },
      { PDATE: '2025-01-04', YIELD: null, FUNDTYPEYIELD: null, INDEXYIELD: null, BENCHQUOTE: null },
      { PDATE: '2025-01-03', YIELD: '10', FUNDTYPEYIELD: '1.5', INDEXYIELD: '-1', BENCHQUOTE: '0.5' },
    ]),
    { code: '110022', range: '1y', indexCode: '000300', startDate: '2025-01-01' },
  );

  assert.equal(result.code, '110022');
  assert.equal(result.range, '1y');
  assert.equal(result.indexCode, '000300');
  assert.equal(result.requestedStartDate, '2025-01-01');
  assert.equal(result.fundName, '测试基金');
  assert.equal(result.indexName, '沪深300');
  assert.equal(result.from, '2025-01-02');
  assert.equal(result.to, '2025-01-05');
  assert.equal(result.empty, false);
  assert.deepEqual(result.series.map((series) => series.key), [
    'fund',
    'peer',
    'index',
    'benchmark',
  ]);
  assert.deepEqual(result.series[0], {
    key: 'fund',
    name: '测试基金',
    points: [
      ['2025-01-02', 0],
      ['2025-01-03', 10],
      ['2025-01-04', null],
      ['2025-01-05', 20],
    ],
  });
  assert.deepEqual(result.latest, {
    date: '2025-01-05',
    values: { fund: 20, peer: 3.5, index: -2.5, benchmark: 1.25 },
  });
  assert.deepEqual(result.peaks, {
    fund: { date: '2025-01-05', value: 20 },
    peer: { date: '2025-01-05', value: 3.5 },
    index: { date: '2025-01-02', value: 0 },
    benchmark: { date: '2025-01-05', value: 1.25 },
  });
  assert.deepEqual(result.anomalies, []);
  assert.deepEqual(result.warnings, []);
});

test('normalizeFundPerformance 在缺少基准或同类数据时省略对应曲线', () => {
  const result = normalizeFundPerformance(
    payload(
      [
        { PDATE: '2025-01-02', YIELD: '1', FUNDTYPEYIELD: null, INDEXYIELD: '2', BENCHQUOTE: null },
        { PDATE: '2025-01-03', YIELD: '3', FUNDTYPEYIELD: null, INDEXYIELD: '4', BENCHQUOTE: null },
      ],
      ['测试基金', '', '沪深300'],
    ),
    { code: '000682', range: '1y' },
  );
  assert.deepEqual(result.series.map((series) => series.key), ['fund', 'index']);
  assert.equal(result.series[1].name, '沪深300');
  assert.deepEqual(result.latest.values, { fund: 3, index: 4 });
  assert.deepEqual(result.peaks, {
    fund: { date: '2025-01-03', value: 3 },
    index: { date: '2025-01-03', value: 4 },
  });
  assert.equal(result.empty, false);
});

test('normalizeFundPerformance 标记超过阈值的累计收益跳变并保留原始点', () => {
  const result = normalizeFundPerformance(
    payload([
      { PDATE: '2026-10-08', YIELD: '0.4', FUNDTYPEYIELD: '1', INDEXYIELD: '2', BENCHQUOTE: '0.1' },
      { PDATE: '2026-10-09', YIELD: '222.75', FUNDTYPEYIELD: '1.2', INDEXYIELD: '2.1', BENCHQUOTE: '0.1' },
      { PDATE: '2026-10-14', YIELD: '223.07', FUNDTYPEYIELD: '1.3', INDEXYIELD: '2.2', BENCHQUOTE: '0.1' },
    ]),
    { code: '013835', range: '6m' },
  );
  assert.equal(result.series[0].points[1][1], 222.75);
  assert.equal(result.anomalies.length, 1);
  assert.equal(result.anomalies[0].date, '2026-10-09');
  assert.equal(result.anomalies[0].previousDate, '2026-10-08');
  assert.equal(result.anomalies[0].from, 0.4);
  assert.equal(result.anomalies[0].to, 222.75);
  assert.ok(Math.abs(result.anomalies[0].change - 222.35) < 1e-9);
  assert.ok(result.anomalies[0].change > ANOMALY_JUMP_PP);
  assert.match(result.warnings[0], /2026-10-09/);
  assert.deepEqual(result.peaks.fund, { date: '2026-10-14', value: 223.07 });
});

test('normalizeFundPerformance 将空数据归一为空状态', () => {
  const result = normalizeFundPerformance(
    { success: true, errorCode: 0, data: null, expansion: null },
    { code: '968061', range: '1y' },
  );
  assert.equal(result.empty, true);
  assert.deepEqual(result.series, []);
  assert.equal(result.from, null);
  assert.equal(result.to, null);
  assert.deepEqual(result.peaks, {});
  assert.deepEqual(result.warnings, []);
});

test('normalizeFundPerformance 拒绝上游业务错误和无效返回', () => {
  assert.throws(
    () => normalizeFundPerformance({ success: true, errorCode: 61136, data: null }),
    /累计收益接口返回错误（61136）/,
  );
  assert.throws(
    () => normalizeFundPerformance({ success: false, errorCode: 0 }),
    /累计收益接口返回错误/,
  );
  assert.throws(() => normalizeFundPerformance(null), /累计收益接口返回格式异常/);
});
