'use strict';

/**
 * 天天基金「基金类型字典」客户端。
 *
 * 上游返回两层结构：PARENT_ID=1 的 3 位一级类型，以及以一级 C_ID 为父节点的
 * 6 位二级类型。排行接口的 rsbType 只认二级代码，因此这里统一输出
 * { code, label, shortLabel, children:[{ code, label, shortLabel }] }。
 */

const FUND_TYPES_ORIGIN = 'https://fundcomapi.tiantianfunds.com';
const FUND_TYPES_PATH = '/mm/FundMBase/fundRsDimDict';
const FUND_TYPES_FIELDS =
  'C_ID,PARAM_CODE,PARAM_VAL,PARAM_DES,PARENT_ID,VALID_FLAG,PARAM_ORDER,C_ISDEL';
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const FUND_TYPES_URL = `${FUND_TYPES_ORIGIN}${FUND_TYPES_PATH}?deviceid=&version=&product=EFund&plat=Iphone&uid=&ctoken=&utoken=&userid=&passportid=&passportctoken=&passportutoken=&C_ID=1&all=true&FIELDS=${FUND_TYPES_FIELDS}`;

const FUND_TYPES_HEADERS = Object.freeze({
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
  Accept: 'application/json, text/plain, */*',
  Referer: 'https://fund.eastmoney.com/',
});

class FundTypeUpstreamError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'FundTypeUpstreamError';
  }
}

function normalizeCode(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  return /^\d+$/.test(text) ? text : null;
}

function normalizeLabel(value) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  if (!text) return null;
  return text.length > 120 ? text.slice(0, 120) : text;
}

function rootShortLabel(label) {
  return label.endsWith('型') ? label.slice(0, -1) : label;
}

function childShortLabel(label) {
  const separator = label.indexOf('-');
  if (separator < 0) return label;
  const suffix = label.slice(separator + 1).trim();
  return suffix || label;
}

function isActiveRow(row) {
  const flag = row.VALID_FLAG;
  if (flag === undefined || flag === null || flag === '') return true;
  return Number(flag) !== 0;
}

/**
 * 将原始字典转换为安全的两级结构。
 * @param {{data?: unknown}} payload
 * @returns {{code:string,label:string,shortLabel:string,children:{code:string,label:string,shortLabel:string}[]}[]}
 */
function normalizeFundTypes(payload) {
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.data)) {
    throw new FundTypeUpstreamError('基金类型字典返回格式异常');
  }

  const records = [];
  payload.data.forEach((row, index) => {
    if (!row || typeof row !== 'object' || Array.isArray(row) || !isActiveRow(row)) return;
    const cid = normalizeCode(row.C_ID);
    const parentId = normalizeCode(row.PARENT_ID);
    const code = normalizeCode(row.PARAM_CODE);
    const label = normalizeLabel(row.PARAM_VAL);
    if (!cid || !parentId || !code || !label) return;
    records.push({ cid, parentId, code, label, index });
  });

  const categories = [];
  const seenCategoryCodes = new Set();
  for (const root of records) {
    if (
      root.parentId !== '1' ||
      !/^\d{3}$/.test(root.code) ||
      seenCategoryCodes.has(root.code)
    ) {
      continue;
    }
    const children = records
      .filter((row) => row.parentId === root.cid && row.cid !== root.cid)
      .sort((a, b) => a.index - b.index);
    if (!children.length) continue;

    const seenChildCodes = new Set();
    const normalizedChildren = [];
    for (const child of children) {
      if (!/^\d{6}$/.test(child.code) || seenChildCodes.has(child.code)) continue;
      seenChildCodes.add(child.code);
      normalizedChildren.push({
        code: child.code,
        label: child.label,
        shortLabel: childShortLabel(child.label),
      });
    }
    if (!normalizedChildren.length) continue;
    seenCategoryCodes.add(root.code);
    categories.push({
      code: root.code,
      label: root.label,
      shortLabel: rootShortLabel(root.label),
      children: normalizedChildren,
    });
  }

  if (!categories.length) {
    throw new FundTypeUpstreamError('基金类型字典没有可用的类型');
  }
  return categories;
}

function createFundTypeClient({
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  now = Date.now,
} = {}) {
  if (typeof fetchImpl !== 'function') throw new TypeError('fetchImpl 必须是函数');
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new TypeError('timeoutMs 必须是正数');
  if (!Number.isFinite(cacheTtlMs) || cacheTtlMs < 0) {
    throw new TypeError('cacheTtlMs 必须是非负数');
  }
  if (typeof now !== 'function') throw new TypeError('now 必须是函数');

  let cache = null;
  let inFlight = null;

  async function fetchFundTypes() {
    let response;
    try {
      response = await fetchImpl(FUND_TYPES_URL, {
        method: 'GET',
        headers: FUND_TYPES_HEADERS,
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const name = error && error.name;
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new FundTypeUpstreamError('基金类型服务响应超时，请稍后重试');
      }
      throw new FundTypeUpstreamError('基金类型服务暂时不可用，请稍后重试', { cause: error });
    }
    if (!response.ok) {
      throw new FundTypeUpstreamError(`基金类型接口返回 HTTP ${response.status}`);
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new FundTypeUpstreamError('基金类型服务返回格式异常');
    }

    return {
      source: 'fundRsDimDict',
      updatedAt: new Date(now()).toISOString(),
      fromCache: false,
      categories: normalizeFundTypes(payload),
    };
  }

  async function getTypes({ refresh = false } = {}) {
    const currentTime = now();
    if (!refresh && cache && cache.expiresAt > currentTime) {
      return { ...cache.value, fromCache: true };
    }
    if (inFlight) {
      const shared = await inFlight;
      return { ...shared, fromCache: true };
    }

    const promise = fetchFundTypes();
    inFlight = promise;
    try {
      const result = await promise;
      if (cacheTtlMs > 0) {
        cache = { expiresAt: now() + cacheTtlMs, value: result };
      }
      return result;
    } finally {
      if (inFlight === promise) inFlight = null;
    }
  }

  return { getTypes };
}

module.exports = {
  FUND_TYPES_ORIGIN,
  FUND_TYPES_PATH,
  FUND_TYPES_URL,
  FundTypeUpstreamError,
  normalizeFundTypes,
  createFundTypeClient,
};
