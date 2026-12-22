'use strict';

const HOLIDAY_YEAR_URL = 'https://timor.tech/api/holiday/year';
const DEFAULT_TIME_ZONE = 'Asia/Shanghai';

function zonedParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.map((part) => [part.type, part.value]));
}

function dateKeyInTimeZone(date = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const parts = zonedParts(date, timeZone);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function timeKeyInTimeZone(date = new Date(), timeZone = DEFAULT_TIME_ZONE) {
  const parts = zonedParts(date, timeZone);
  return `${parts.hour}:${parts.minute}`;
}

/**
 * A 股交易所口径：周末补班日也不开市。
 * holidayMap 来自 timor 年度接口，key 为 YYYY-MM-DD。
 */
function isTradingDay(dateKey, holidayMap) {
  const weekday = new Date(`${dateKey}T12:00:00+08:00`).getUTCDay();
  if (weekday < 1 || weekday > 5) return false;
  const entry = holidayMap?.[dateKey];
  if (entry?.holiday === true) return false;
  if (entry?.holiday === false) return false;
  return true;
}

function shiftDateKey(dateKey, days) {
  const date = new Date(`${dateKey}T12:00:00+08:00`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function createHolidayCalendar({
  fetchImpl = globalThis.fetch,
  timeZone = DEFAULT_TIME_ZONE,
  ttlMs = 30 * 24 * 60 * 60 * 1000,
  failureTtlMs = 5 * 60 * 1000,
  timeoutMs = 5000,
} = {}) {
  const years = new Map();

  async function loadYear(year) {
    const cached = years.get(year);
    if (cached) {
      const ttl = cached.error ? failureTtlMs : ttlMs;
      if (Date.now() - cached.fetchedAt < ttl) {
        if (cached.error) throw cached.error;
        return cached.map;
      }
    }

    try {
      const response = await fetchImpl(`${HOLIDAY_YEAR_URL}/${year}`, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) throw new Error(`节假日接口 HTTP ${response.status}`);
      const data = await response.json();
      if (data?.code !== 0) throw new Error(data?.msg || '节假日接口返回异常');
      const map = {};
      for (const [monthDay, entry] of Object.entries(data.holiday || {})) {
        map[`${year}-${monthDay}`] = entry;
      }
      years.set(year, { map, fetchedAt: Date.now() });
      return map;
    } catch (error) {
      years.set(year, { error, fetchedAt: Date.now() });
      throw error;
    }
  }

  async function isMarketTradingDay(dateKey) {
    const weekday = new Date(`${dateKey}T12:00:00+08:00`).getUTCDay();
    if (weekday < 1 || weekday > 5) return false;
    try {
      const map = await loadYear(dateKey.slice(0, 4));
      return isTradingDay(dateKey, map);
    } catch {
      // 外部节假日接口不可用时退回周一至周五，避免停止更新。
      return isTradingDay(dateKey, null);
    }
  }

  async function previousTradingDay(dateKey) {
    let cursor = shiftDateKey(dateKey, -1);
    for (let i = 0; i < 15; i += 1) {
      if (await isMarketTradingDay(cursor)) return cursor;
      cursor = shiftDateKey(cursor, -1);
    }
    return null;
  }

  async function expectedNavDate(now = new Date()) {
    const today = dateKeyInTimeZone(now, timeZone);
    const time = timeKeyInTimeZone(now, timeZone);
    if ((await isMarketTradingDay(today)) && time >= '15:10') return today;
    return previousTradingDay(today);
  }

  return {
    dateKeyInTimeZone: (date) => dateKeyInTimeZone(date, timeZone),
    timeKeyInTimeZone: (date) => timeKeyInTimeZone(date, timeZone),
    isTradingDay: isMarketTradingDay,
    expectedNavDate,
  };
}

module.exports = {
  HOLIDAY_YEAR_URL,
  dateKeyInTimeZone,
  timeKeyInTimeZone,
  isTradingDay,
  shiftDateKey,
  createHolidayCalendar,
};
