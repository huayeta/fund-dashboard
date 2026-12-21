'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  calculateLot,
  calculateLots,
  confirmationFor,
  feeTone,
  parseDayBounds,
  parseRedemptionTiers,
  summarizeLots,
  tierAt,
} = require('../public/purchase-calc');
const {
  normalizePurchaseInput,
  normalizePurchaseTimes,
  normalizePurchases,
  serializePurchases,
} = require('../lib/purchases');

const standardTrade = {
  redemption: {
    fees: [
      { condition: '持有期限 < 7天', rate: '1.50%' },
      { condition: '7天 ≤ 持有期限 < 30天', rate: '0.50%' },
      { condition: '持有期限 ≥ 30天', rate: '0.00%' },
    ],
  },
};

const moneyTrade = {
  redemption: {
    fees: [
      { condition: '本基金不收取赎回费用。', rate: '0.00%' },
      {
        condition:
          '出现以下情形之一：当基金持有的现金、国债等占基金资产净值的比例合计低于5%且偏离度为负时，对超过总份额1%以上的赎回申请征收1%的强制赎回费用。',
        rate: '1.00%',
      },
    ],
  },
};

test('parseDayBounds 解析小于、区间和大于等于的持有期限', () => {
  assert.deepEqual(parseDayBounds('持有期限 < 7天'), { minDays: null, maxDays: 6 });
  assert.deepEqual(parseDayBounds('持有期限 ≤ 6天'), { minDays: null, maxDays: 6 });
  assert.deepEqual(parseDayBounds('7天 ≤ 持有期限 < 30天'), { minDays: 7, maxDays: 29 });
  assert.deepEqual(parseDayBounds('30天 ≤ 持有期限 ≤ 364天'), { minDays: 30, maxDays: 364 });
  assert.deepEqual(parseDayBounds('持有期限 ≥ 730天'), { minDays: 730, maxDays: null });
  assert.equal(parseDayBounds('本基金不收取赎回费用。'), null);
});

test('parseRedemptionTiers 解析常规档位并跳过冗长特殊条款', () => {
  const tiers = parseRedemptionTiers(standardTrade);
  assert.equal(tiers.length, 3);
  assert.deepEqual(
    tiers.map((tier) => [tier.rate, tier.minDays, tier.maxDays]),
    [
      [1.5, null, 6],
      [0.5, 7, 29],
      [0, 30, null],
    ],
  );

  const moneyTiers = parseRedemptionTiers(moneyTrade);
  assert.equal(moneyTiers.length, 1);
  assert.equal(moneyTiers[0].rate, 0);
  assert.equal(moneyTiers[0].minDays, 0);
  assert.equal(moneyTiers[0].maxDays, null);
});

test('confirmationFor 按 15:00 切分确认日并顺延周末', () => {
  const before = confirmationFor('2026-12-01T14:30');
  assert.equal(before.confirmationDate, '2026-12-01');
  assert.equal(before.cutoffApplied, false);
  assert.equal(before.weekendShifted, false);

  const after = confirmationFor('2026-12-01T15:00');
  assert.equal(after.confirmationDate, '2026-12-02');
  assert.equal(after.cutoffApplied, true);

  const fridayAfter = confirmationFor('2026-12-04T16:00');
  assert.equal(fridayAfter.confirmationDate, '2026-12-07');
  assert.equal(fridayAfter.cutoffApplied, true);
  assert.equal(fridayAfter.weekendShifted, true);

  const saturday = confirmationFor('2026-12-05T10:00');
  assert.equal(saturday.confirmationDate, '2026-12-07');
  assert.equal(saturday.cutoffApplied, false);
  assert.equal(saturday.weekendShifted, true);
});

test('tierAt 与 calculateLot 按确认日和持有天数计算档位', () => {
  const tiers = parseRedemptionTiers(standardTrade);
  assert.equal(tierAt(tiers, 0).rate, 1.5);
  assert.equal(tierAt(tiers, 6).rate, 1.5);
  assert.equal(tierAt(tiers, 7).rate, 0.5);
  assert.equal(tierAt(tiers, 29).rate, 0.5);
  assert.equal(tierAt(tiers, 30).rate, 0);

  const before = calculateLot('2026-12-01T14:30', standardTrade, new Date(2026, 11, 1));
  assert.equal(before.confirmationDate, '2026-12-01');
  assert.equal(before.holdingDays, 0);
  assert.equal(before.current.rate, 1.5);
  assert.equal(before.next.rate, 0.5);
  assert.equal(before.next.daysUntil, 7);
  assert.equal(before.next.applyDate, '2026-12-08');
  assert.equal(before.free.rate, 0);
  assert.equal(before.free.daysUntil, 30);
  assert.equal(before.free.applyDate, '2026-12-31');

  const after = calculateLot('2026-12-01T15:00', standardTrade, new Date(2026, 11, 1));
  assert.equal(after.confirmationDate, '2026-12-02');
  assert.equal(after.holdingDays, 0);
  assert.equal(after.current.rate, 1.5);
  assert.equal(after.next.daysUntil, 8);
  assert.equal(after.next.applyDate, '2026-12-09');
  assert.equal(after.free.daysUntil, 31);
  assert.equal(after.free.applyDate, '2027-01-01');

  const weekLater = calculateLot('2026-12-01T14:30', standardTrade, new Date(2026, 11, 8));
  assert.equal(weekLater.holdingDays, 7);
  assert.equal(weekLater.current.rate, 0.5);
  assert.equal(weekLater.next.rate, 0);
  assert.equal(weekLater.next.daysUntil, 23);
  assert.equal(weekLater.free.daysUntil, 23);

  const free = calculateLot('2026-12-01T14:30', standardTrade, new Date(2027, 0, 1));
  assert.equal(free.holdingDays, 31);
  assert.equal(free.current.rate, 0);
  assert.equal(free.next, null);
  assert.equal(free.free.daysUntil, 0);
});

test('calculateLots 与 summarizeLots 汇总多笔购买的最高当前档位和最早降档', () => {
  const today = new Date(2026, 11, 21);
  const lots = calculateLots(
    ['2026-12-18T14:30', '2026-11-15T10:00'],
    standardTrade,
    today,
  );
  assert.deepEqual(
    lots.map((lot) => lot.at),
    ['2026-11-15T10:00:00', '2026-12-18T14:30:00'],
  );

  const summary = summarizeLots(lots);
  assert.equal(summary.currentRate, 1.5);
  assert.equal(summary.multipleRates, true);
  assert.equal(summary.nextRate, 0.5);
  assert.equal(summary.nextDays, 4);
  assert.equal(summary.nextLotDate, '2026-12-18T14:30:00');
  assert.equal(summary.freeDays, 27);
  assert.equal(summary.firstFreeDays, 0);
});

test('货币基金按免赎回费处理，不把特殊强制赎回费当作常规档位', () => {
  const lot = calculateLot('2026-11-01T10:00', moneyTrade, new Date(2026, 11, 21));
  assert.equal(lot.current.rate, 0);
  assert.equal(lot.next, null);
  assert.equal(lot.free.daysUntil, 0);
});

test('feeTone 按费率区间返回颜色档位', () => {
  assert.equal(feeTone(0), 'free');
  assert.equal(feeTone(0.1), 'r010');
  assert.equal(feeTone(0.25), 'r025');
  assert.equal(feeTone(0.5), 'r050');
  assert.equal(feeTone(0.75), 'r075');
  assert.equal(feeTone(1), 'r100');
  assert.equal(feeTone(1.5), 'r150');
  assert.equal(feeTone(null), 'unknown');
});

test('normalizePurchaseTimes 去重、排序、兼容日期并拒绝未来时间', () => {
  assert.deepEqual(
    normalizePurchaseTimes(
      ['2026-12-01T15:00', '2026-11-15T09:30', '2026-12-01T15:00', '2026-12-01'],
      { now: '2026-12-21T12:00' },
    ),
    ['2026-11-15T09:30:00', '2026-12-01T00:00:00', '2026-12-01T15:00:00'],
  );
  assert.throws(
    () => normalizePurchaseTimes(['2026-12-21T12:01'], { now: '2026-12-21T12:00' }),
    /不能晚于当前时间/,
  );
  assert.throws(
    () => normalizePurchaseTimes(['2026-12-21T24:00'], { now: '2026-12-21T12:00' }),
    /格式不正确/,
  );
  assert.throws(() => normalizePurchaseTimes('2026-12-01T10:00'), /必须是数组/);
});

test('normalizePurchaseInput 标记持有必须有购买时间，并兼容旧 dates 字段', () => {
  assert.deepEqual(
    normalizePurchaseInput(
      { active: true, entries: ['2026-12-01T14:30'] },
      { now: '2026-12-21T12:00' },
    ),
    { active: true, entries: ['2026-12-01T14:30:00'] },
  );
  assert.deepEqual(
    normalizePurchaseInput(
      { active: true, dates: ['2026-12-01'] },
      { now: '2026-12-21T12:00' },
    ),
    { active: true, entries: ['2026-12-01T00:00:00'] },
  );
  assert.deepEqual(
    normalizePurchaseInput(
      { active: false, entries: ['2026-12-01T14:30'] },
      { now: '2026-12-21T12:00' },
    ),
    { active: false, entries: ['2026-12-01T14:30:00'] },
  );
  assert.throws(
    () => normalizePurchaseInput({ active: true, entries: [] }, { now: '2026-12-21T12:00' }),
    /至少需要一条购买时间/,
  );
});

test('normalizePurchases 忽略损坏记录并保留未持有但历史时间', () => {
  const purchases = normalizePurchases(
    {
      '025687': { active: true, entries: ['2026-12-01T14:30'] },
      '110022': { active: false, dates: ['2026-11-01'] },
      'bad': { active: true, entries: ['2026-12-01T14:30'] },
      '000001': { active: true, entries: ['2099-01-01T00:00'] },
    },
    { now: '2026-12-21T12:00' },
  );
  assert.deepEqual(Object.keys(purchases).sort(), ['025687', '110022']);
  assert.equal(purchases['110022'].active, false);
  const serialized = JSON.parse(serializePurchases(purchases));
  assert.deepEqual(serialized, {
    purchases: {
      '025687': { active: true, entries: ['2026-12-01T14:30:00'] },
      '110022': { active: false, entries: ['2026-11-01T00:00:00'] },
    },
  });
});
