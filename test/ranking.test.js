'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  RANK_METRICS,
  categoryOfRow,
  computeGrowthRanks,
} = require('../public/ranking.js');

const row = (code, category, growth, extra = {}) => ({
  code,
  category,
  growth: { d3: null, w1: null, w2: null, m1: null, m3: null, m6: null, y1: null, ...growth },
  ...extra,
});

test('RANK_METRICS 覆盖日涨幅、近3天至近1年并含近2周', () => {
  assert.deepEqual(
    RANK_METRICS.map(([key]) => key),
    ['dayGrowth', 'd3', 'w1', 'w2', 'm1', 'm3', 'm6', 'y1'],
  );
});

test('computeGrowthRanks 在股基分类内按涨幅降序排名并给出分类总数', () => {
  const rows = [
    row('A', 'stock', { m1: 14.3 }, { dayGrowth: 0.63 }),
    row('B', 'stock', { m1: 2.3 }, { dayGrowth: 0.69 }),
    row('C', 'stock', { m1: 1.0 }, { dayGrowth: 0.59 }),
    row('D', 'stock', { m1: -3.0 }, { dayGrowth: null }),
    row('E', 'bond', { m1: 0.98 }, { dayGrowth: -0.4 }),
    row('F', 'bond', { m1: 0.06 }, { dayGrowth: null }),
    row('G', 'qdii', { m1: 2.27 }, { dayGrowth: 0.38 }),
  ];
  const ranks = computeGrowthRanks(rows);

  assert.deepEqual(
    ['A', 'B', 'C', 'D', 'E', 'F', 'G'].map((code) => ranks.get(code).categoryLabel),
    ['股基', '股基', '股基', '股基', '债基', '债基', 'QDII'],
  );
  assert.equal(ranks.get('A').total, 4);
  assert.equal(ranks.get('E').total, 2);
  assert.equal(ranks.get('G').total, 1);

  // 日涨幅：B 0.69 > A 0.63 > C 0.59 > D 缺失（不参与排名）。
  assert.equal(ranks.get('B').metrics.dayGrowth.rank, 1);
  assert.equal(ranks.get('A').metrics.dayGrowth.rank, 2);
  assert.equal(ranks.get('C').metrics.dayGrowth.rank, 3);
  assert.equal(ranks.get('D').metrics.dayGrowth, null);
  assert.equal(ranks.get('A').metrics.dayGrowth.categoryLabel, '股基');
  assert.equal(ranks.get('A').metrics.dayGrowth.total, 4);

  // 近1月：A 14.3 > B 2.3 > C 1.0 > D -3.0。
  assert.equal(ranks.get('A').metrics.m1.rank, 1);
  assert.equal(ranks.get('D').metrics.m1.rank, 4);

  // 债基日涨幅：000198 式缺失值不计名次，但债基总数仍为 2。
  assert.equal(ranks.get('E').metrics.dayGrowth.rank, 1);
  assert.equal(ranks.get('E').metrics.dayGrowth.total, 2);
  assert.equal(ranks.get('F').metrics.dayGrowth, null);
  assert.equal(ranks.get('F').metrics.m1.rank, 2);
  assert.equal(ranks.get('G').metrics.m1.rank, 1);
});

test('computeGrowthRanks 同值并列且后续名次跳号', () => {
  const rows = [
    row('A', 'stock', { y1: 10 }, { dayGrowth: 0.5 }),
    row('B', 'stock', { y1: 10 }, { dayGrowth: 0.5 }),
    row('C', 'stock', { y1: 4 }, { dayGrowth: 0.5 }),
    row('D', 'stock', { y1: -2 }, { dayGrowth: 0.5 }),
    row('E', 'stock', { y1: 10.001, m1: 10.0118 }, { dayGrowth: 0.5 }),
    row('F', 'stock', { y1: 10.004, m1: 10.0053 }, { dayGrowth: 0.5 }),
  ];
  const ranks = computeGrowthRanks(rows);
  assert.deepEqual(
    ['A', 'B', 'C', 'D', 'E', 'F'].map((code) => ranks.get(code).metrics.y1.rank),
    [1, 1, 5, 6, 1, 1],
  );
  // 按页面两位小数比较：10.0118 与 10.0053 都显示 +10.01%，因此并列且后续跳号。
  assert.deepEqual(
    ['E', 'F'].map((code) => ranks.get(code).metrics.m1.rank),
    [1, 1],
  );
  assert.deepEqual(
    ['A', 'B', 'C', 'D', 'E', 'F'].map((code) => ranks.get(code).metrics.dayGrowth.rank),
    [1, 1, 1, 1, 1, 1],
  );
  assert.equal(ranks.get('F').total, 6);
});

test('computeGrowthRanks 不受输入排序与重复代码影响，缺失值全为 null 时无排名', () => {
  const rows = [
    row('B', 'stock', { d3: -1 }, { dayGrowth: 0.2 }),
    row('A', 'stock', { d3: 2 }, { dayGrowth: 0.1 }),
    row('A', 'stock', { d3: -99 }, { dayGrowth: 99 }),
    row('C', 'stock', {}),
  ];
  const ranks = computeGrowthRanks(rows);
  assert.equal(ranks.get('A').metrics.d3.rank, 1);
  assert.equal(ranks.get('B').metrics.d3.rank, 2);
  assert.equal(ranks.get('C').metrics.d3, null);
  assert.equal(ranks.get('B').metrics.dayGrowth.rank, 1);
  assert.equal(ranks.get('A').metrics.dayGrowth.rank, 2);
  assert.equal(ranks.get('A').total, 3);
  assert.equal(ranks.has('A'), true);
  assert.equal(computeGrowthRanks(null).size, 0);
  assert.equal(computeGrowthRanks([]).size, 0);
  assert.equal(computeGrowthRanks([{}, { code: '', growth: {} }]).size, 0);
});

test('categoryOfRow 与 QDII 优先 / 股票占比判股基口径一致', () => {
  assert.equal(categoryOfRow({ category: 'qdii' }), 'qdii');
  assert.equal(categoryOfRow({ category: 'stock' }), 'stock');
  assert.equal(categoryOfRow({ type: '混合型-QDII', allocation: { stock: 80 } }), 'qdii');
  assert.equal(categoryOfRow({ type: '混合型-偏股', allocation: { stock: 80 } }), 'stock');
  assert.equal(categoryOfRow({ type: '债券型-长债', allocation: { stock: 0 } }), 'bond');
  assert.equal(categoryOfRow({ type: '货币型', allocation: null }), 'bond');
  assert.equal(categoryOfRow(null), 'bond');
});
