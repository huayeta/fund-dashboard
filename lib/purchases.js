'use strict';

const MAX_PURCHASE_LOTS = 100;

class PurchaseInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PurchaseInputError';
  }
}

function two(value) {
  return String(value).padStart(2, '0');
}

function formatLocalDateTime(date = new Date()) {
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(
    date.getHours(),
  )}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

function parsePurchaseTime(value) {
  const text = String(value ?? '').trim();
  // 兼容旧版只记录日期的数据：按当天 00:00 处理。
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  const match =
    /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text) ||
    (dateOnly ? [...dateOnly, '00', '00', '00'] : null);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] || 0);
  if (
    year < 1900 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return null;
  }
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return `${year}-${two(month)}-${two(day)}T${two(hour)}:${two(minute)}:${two(second)}`;
}

function normalizePurchaseTimes(
  values,
  { now = formatLocalDateTime(), max = MAX_PURCHASE_LOTS } = {},
) {
  if (!Array.isArray(values)) {
    throw new PurchaseInputError('购买时间必须是数组');
  }
  if (values.length > max) {
    throw new PurchaseInputError(`每只基金最多记录 ${max} 笔购买时间`);
  }
  const nowText = parsePurchaseTime(now);
  if (!nowText) throw new PurchaseInputError('当前时间格式不正确');

  const entries = [];
  for (const value of values) {
    const entry = parsePurchaseTime(value);
    if (!entry) {
      throw new PurchaseInputError(
        `购买时间格式不正确：${String(value ?? '')}（应为 YYYY-MM-DDTHH:mm:ss）`,
      );
    }
    if (entry > nowText) {
      throw new PurchaseInputError(`购买时间不能晚于当前时间：${entry.replace('T', ' ')}`);
    }
    if (!entries.includes(entry)) entries.push(entry);
  }
  entries.sort();
  return entries;
}

function normalizePurchaseInput(body, options = {}) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new PurchaseInputError('请求体格式不正确');
  }
  const rawEntries = Array.isArray(body.entries)
    ? body.entries
    : Array.isArray(body.dates)
      ? body.dates
      : Array.isArray(body.times)
        ? body.times
        : [];
  const entries = normalizePurchaseTimes(rawEntries, options);
  const requestedActive = body.active === undefined ? true : Boolean(body.active);
  const active = requestedActive && entries.length > 0;
  if (requestedActive && !entries.length) {
    throw new PurchaseInputError('标记为持有时至少需要一条购买时间');
  }
  return { active, entries };
}

function normalizePurchases(raw, options = {}) {
  const purchases = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return purchases;
  for (const code of Object.keys(raw)) {
    if (!/^\d{6}$/.test(code)) continue;
    try {
      const entry = normalizePurchaseInput(raw[code], options);
      if (entry.entries.length) purchases[code] = entry;
    } catch {
      /* 忽略损坏或不完整的本地记录，避免整个文件不可用 */
    }
  }
  return purchases;
}

function serializePurchases(purchases) {
  return `${JSON.stringify({ purchases }, null, 2)}\n`;
}

module.exports = {
  MAX_PURCHASE_LOTS,
  PurchaseInputError,
  formatLocalDateTime,
  parsePurchaseTime,
  normalizePurchaseTimes,
  normalizePurchaseInput,
  normalizePurchases,
  serializePurchases,
};
