'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const { aggregateTopStocks } = require('../public/top-stocks');

test('aggregateTopStocks 按代码合并重仓股、同一基金去重并按合计权重排序', () => {
  const result = aggregateTopStocks([
    {
      holdings: {
        reportDate: '2026-09-30',
        stocks: [
          { code: '300394', name: '天孚通信', industry: '通信', pct: 9.5 },
          { code: '300308', name: '中际旭创', industry: '通信', pct: 9.03 },
          { code: '300394', name: '天孚通信', industry: '通信', pct: 9.5 },
        ],
      },
    },
    {
      holdings: {
        reportDate: '2026-09-30',
        stocks: [
          { code: '300394', name: '天孚通信', industry: '通信', pct: 4.5 },
          { code: '300502', name: '新易盛', industry: '通信', pct: 8 },
        ],
      },
    },
    { holdings: null },
  ]);

  assert.equal(result.fundCount, 3);
  assert.equal(result.fundsWithHoldings, 2);
  assert.equal(result.uniqueCount, 3);
  assert.deepEqual(result.reportDates, ['2026-09-30']);
  assert.deepEqual(result.items, [
    { code: '300394', name: '天孚通信', industry: '通信', weight: 14, funds: 2 },
    { code: '300308', name: '中际旭创', industry: '通信', weight: 9.03, funds: 1 },
    { code: '300502', name: '新易盛', industry: '通信', weight: 8, funds: 1 },
  ]);
});

test('aggregateTopStocks 忽略无效持仓、按持有基金数破平并限制条数', () => {
  const result = aggregateTopStocks(
    [
      {
        holdings: {
          reportDate: '2026-06-30',
          stocks: [
            { code: 'A', name: '甲', industry: '电子', pct: 5 },
            { code: 'B', name: '乙', industry: '通信', pct: 5 },
            { code: 'C', name: '丙', industry: '医药', pct: 4 },
            { code: '', pct: 9 },
            { code: 'D', pct: '3' },
            { code: 'E', pct: 0 },
            null,
          ],
        },
      },
      {
        holdings: {
          reportDate: '2026-09-30',
          stocks: [
            { code: 'B', name: '乙', industry: '通信', pct: 2 },
            { code: 'C', name: '丙', industry: '医药', pct: 4 },
          ],
        },
      },
    ],
    2,
  );

  assert.equal(result.fundCount, 2);
  assert.equal(result.fundsWithHoldings, 2);
  assert.equal(result.uniqueCount, 3);
  assert.deepEqual(result.reportDates, ['2026-06-30', '2026-09-30']);
  assert.deepEqual(result.items, [
    { code: 'C', name: '丙', industry: '医药', weight: 8, funds: 2 },
    { code: 'B', name: '乙', industry: '通信', weight: 7, funds: 2 },
  ]);

  const tie = aggregateTopStocks(
    [
      {
        holdings: {
          reportDate: '2026-09-30',
          stocks: [
            { code: 'Z', name: 'Z', pct: 5 },
            { code: 'A', name: 'A', pct: 5 },
          ],
        },
      },
      {
        holdings: {
          reportDate: '2026-09-30',
          stocks: [{ code: 'A', name: 'A', pct: 0 }],
        },
      },
    ],
    10,
  );
  assert.deepEqual(tie.items.map((item) => item.code), ['A', 'Z']);
});
