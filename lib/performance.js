'use strict';

/**
 * 天天基金 FundVPageAccV2 累计收益接口的归一化层。
 *
 * 上游返回的是字符串百分比，并会在基金分红/折算等日期插入空行；
 * 这里统一转成数字、按日期排序、处理空值，并标记单日异常跳变。
 */

const PERFORMANCE_RANGES = Object.freeze(['1m', '3m', '6m', '1y', '3y', 'all']);
const DEFAULT_PERFORMANCE_RANGE = '1y';
const DEFAULT_PERFORMANCE_INDEX = '000300';
const PERFORMANCE_POINT_COUNT = 500;
const ANOMALY_JUMP_PP = 80;
const SHANGHAI_TIME_ZONE = 'Asia/Shanghai';

const RANGE_MONTHS = Object.freeze({
  '1m': 1,
  '3m': 3,
  '6m': 6,
  '1y': 12,
  '3y': 36,
});

const SERIES_DEFINITIONS = Object.freeze([
  { key: 'fund' },
  { key: 'peer' },
  { key: 'index' },
  { key: 'benchmark' },
]);

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function finiteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !value.trim()) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function cleanDate(value) {
  const text = cleanText(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
}

function formatDate(year, month, day) {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function shanghaiDateParts(now = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: SHANGHAI_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  const parts = Object.fromEntries(
    formatter
      .formatToParts(now)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value]),
  );
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
  };
}

/**
 * 计算请求的 startDate。区间接口的 RANGE 单位不直观（y=月、n=年），
 * 因此有限区间统一用 startDate 表达，避免 1n/4n 等值回退成近 1 月。
 */
function startDateForRange(range, now = new Date()) {
  if (range === 'all') return null;
  const months = RANGE_MONTHS[range];
  if (!months) throw new Error(`不支持的累计收益区间：${range}`);
  const { year, month, day } = shanghaiDateParts(now);
  const target = new Date(Date.UTC(year, month - 1 - months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return formatDate(target.getUTCFullYear(), target.getUTCMonth() + 1, target.getUTCDate());
}

function seriesPoints(dates, rows, key) {
  return dates.map((date) => [date, rows.get(date)?.[key] ?? null]);
}

function nonNullPoints(points) {
  return points.filter(([, value]) => typeof value === 'number' && Number.isFinite(value));
}

function detectAnomalies(points) {
  const anomalies = [];
  let previous = null;
  for (const [date, value] of points) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    if (previous) {
      const change = value - previous.value;
      if (Math.abs(change) > ANOMALY_JUMP_PP) {
        anomalies.push({
          date,
          previousDate: previous.date,
          from: previous.value,
          to: value,
          change,
        });
      }
    }
    previous = { date, value };
  }
  return anomalies;
}

function normalizeFundPerformance(payload, options = {}) {
  const code = cleanText(options.code);
  const range = PERFORMANCE_RANGES.includes(options.range)
    ? options.range
    : DEFAULT_PERFORMANCE_RANGE;
  const indexCode = cleanText(options.indexCode) || DEFAULT_PERFORMANCE_INDEX;
  const requestedStartDate = cleanText(options.startDate) || null;

  if (!payload || typeof payload !== 'object') {
    throw new Error('累计收益接口返回格式异常');
  }
  if (payload.success !== true || Number(payload.errorCode) !== 0) {
    throw new Error(`累计收益接口返回错误（${payload.errorCode ?? '未知'}）`);
  }

  const rawRows = Array.isArray(payload.data) ? payload.data : [];
  const rows = new Map();
  for (const item of rawRows) {
    if (!item || typeof item !== 'object') continue;
    const date = cleanDate(item.PDATE);
    if (!date) continue;
    rows.set(date, {
      fund: finiteNumber(item.YIELD),
      peer: finiteNumber(item.FUNDTYPEYIELD),
      index: finiteNumber(item.INDEXYIELD),
      benchmark: finiteNumber(item.BENCHQUOTE),
    });
  }
  const dates = [...rows.keys()].sort();

  const about = Array.isArray(payload.expansion?.aboutAcc)
    ? payload.expansion.aboutAcc
    : [];
  const fundName = cleanText(about[0]?.name) || null;
  const peerName = cleanText(about[1]?.name) || '同类平均';
  const indexName = cleanText(about[2]?.name) || '沪深300';
  const names = {
    fund: fundName || code || '本基金',
    peer: peerName,
    index: indexName,
    benchmark: '业绩基准',
  };

  const series = [];
  const latestValues = {};
  const peaks = {};
  for (const definition of SERIES_DEFINITIONS) {
    const points = seriesPoints(dates, rows, definition.key);
    const valid = nonNullPoints(points);
    if (valid.length < 2) continue;
    series.push({
      key: definition.key,
      name: names[definition.key],
      points,
    });
    latestValues[definition.key] = valid[valid.length - 1][1];
    const peak = valid.reduce(
      (best, point) => (!best || point[1] > best[1] ? point : best),
      null,
    );
    if (peak) peaks[definition.key] = { date: peak[0], value: peak[1] };
  }

  const fundSeries = series.find((entry) => entry.key === 'fund');
  const anomalies = fundSeries ? detectAnomalies(fundSeries.points) : [];
  const warnings = [];
  if (anomalies.length) {
    const datesText = anomalies.map((item) => item.date).join('、');
    warnings.push(
      `检测到 ${anomalies.length} 处累计收益异常跳变（${datesText}），曲线已断开；可能是份额折算或上游净值异常。`,
    );
  }

  return {
    code,
    range,
    indexCode,
    fundName,
    indexName,
    requestedStartDate,
    from: dates[0] || null,
    to: dates[dates.length - 1] || null,
    series,
    peaks,
    latest: {
      date: dates[dates.length - 1] || null,
      values: latestValues,
    },
    anomalies,
    warnings,
    empty: series.length === 0,
    source: '天天基金',
  };
}

module.exports = {
  PERFORMANCE_RANGES,
  DEFAULT_PERFORMANCE_RANGE,
  DEFAULT_PERFORMANCE_INDEX,
  PERFORMANCE_POINT_COUNT,
  ANOMALY_JUMP_PP,
  RANGE_MONTHS,
  startDateForRange,
  normalizeFundPerformance,
};
