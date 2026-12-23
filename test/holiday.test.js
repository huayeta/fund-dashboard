'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  dateKeyInTimeZone,
  timeKeyInTimeZone,
  isTradingDay,
  createHolidayCalendar,
} = require('../lib/holiday');

test('交易日判断排除周末、节假日和周末补班', () => {
  const map = {
    '2026-10-01': { holiday: true, name: '国庆节' },
    '2026-01-04': { holiday: false, name: '元旦后补班' },
  };
  assert.equal(isTradingDay('2026-12-21', map), true);
  assert.equal(isTradingDay('2026-12-26', map), false);
  assert.equal(isTradingDay('2026-10-01', map), false);
  assert.equal(isTradingDay('2026-01-04', map), false);
});

test('日期和时刻按上海时区格式化', () => {
  const date = new Date('2026-12-22T16:05:00Z');
  assert.equal(dateKeyInTimeZone(date), '2026-12-23');
  assert.equal(timeKeyInTimeZone(date), '00:05');
});

test('节假日年度响应转换后生效，接口失败时退回工作日判断', async () => {
  const calendar = createHolidayCalendar({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        code: 0,
        holiday: { '10-01': { holiday: true, name: '国庆节' } },
      }),
    }),
  });
  assert.equal(await calendar.isTradingDay('2026-10-01'), false);
  assert.equal(await calendar.isTradingDay('2026-10-02'), true);

  const fallback = createHolidayCalendar({
    fetchImpl: async () => {
      throw new Error('network down');
    },
  });
  assert.equal(await fallback.isTradingDay('2026-10-01'), true);
  assert.equal(await fallback.isTradingDay('2026-12-26'), false);
});

test('expectedNavDate 按交易日和 19:30 分界计算应到净值日期', async () => {
  const calendar = createHolidayCalendar({
    fetchImpl: async () => ({
      ok: true,
      json: async () => ({
        code: 0,
        holiday: { '10-01': { holiday: true, name: '国庆节' } },
      }),
    }),
  });
  assert.equal(
    await calendar.expectedNavDate(new Date('2026-12-23T14:00:00+08:00')),
    '2026-12-22',
  );
  assert.equal(
    await calendar.expectedNavDate(new Date('2026-12-23T19:29:00+08:00')),
    '2026-12-22',
  );
  assert.equal(
    await calendar.expectedNavDate(new Date('2026-12-23T19:30:00+08:00')),
    '2026-12-23',
  );
  assert.equal(
    await calendar.expectedNavDate(new Date('2026-12-26T16:00:00+08:00')),
    '2026-12-25',
  );
  assert.equal(
    await calendar.expectedNavDate(new Date('2026-10-01T16:00:00+08:00')),
    '2026-09-30',
  );
});
