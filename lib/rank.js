'use strict';

/**
 * 天天基金公开「基金排行」接口客户端。
 *
 * 上游返回的是 App 内部的大对象，本模块负责：
 *  1. 将前端可选的筛选/排序/分页收敛为白名单参数；
 *  2. 把原始字段转换成本页面使用的数值与安全文本；
 *  3. 合并两个条件接口（列表 + 总数）并提供短时内存缓存。
 * 不向调用方暴露任意上游参数或原始响应。
 */

const RANK_ORIGIN = 'https://condition.tiantianfunds.com';
const SELECT_PATH = '/condition/conditionFund/fundSelect';
const COUNT_PATH = '/condition/conditionFund/fundCount';
const DEFAULT_TIMEOUT_MS = 15000;
const DEFAULT_CACHE_TTL_MS = 60000;
const MAX_CACHE_ENTRIES = 100;
const MAX_PAGE = 1000000;
const PAGE_SIZES = Object.freeze([10, 20, 50]);

const RANK_HEADERS = Object.freeze({
  'User-Agent':
    'Mozilla/5.0 (iPhone; CPU iPhone OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1',
  Referer: 'https://tradeh5.tiantianfunds.cn/',
  'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
  Accept: 'application/json, text/plain, */*',
});

const COMMON_PARAMS = Object.freeze({
  deviceid: 'H5TEST123',
  version: '6.6.6',
  plat: 'Iphone',
  product: 'Fund',
  userid: '',
  ctoken: '',
  utoken: '',
  passportid: '',
  passportctoken: '',
  passportutoken: '',
  serverversion: '6.6.6',
  appVersion: '6.6.6',
});

const CATEGORIES = Object.freeze({
  all: Object.freeze({ label: '全部', rsbType: null }),
  stock: Object.freeze({ label: '股票', rsbType: '001001' }),
  mixed: Object.freeze({ label: '混合', rsbType: '002001,002002,002003,002004,002005' }),
  index: Object.freeze({ label: '指数', rsbType: '000001,000002,000003,000005' }),
  bond: Object.freeze({
    label: '债券',
    rsbType: '003001,003006,003007,003002,003003,003004',
  }),
  money: Object.freeze({ label: '货币', rsbType: '005001,005002' }),
  qdii: Object.freeze({
    label: 'QDII',
    rsbType: '007001,007002,007003,007004,007005,007006,007007,007008,007009',
  }),
  fof: Object.freeze({ label: 'FOF', rsbType: '009001,009002,009003' }),
  commodity: Object.freeze({ label: '商品', rsbType: '010001' }),
  reits: Object.freeze({ label: 'REITs', rsbType: '011001' }),
  // 前端把香港基金、其他属性也当成独立大类；筛选值仍由 hkType / otherType 传递。
  hongkong: Object.freeze({ label: '香港基金', rsbType: null }),
  other: Object.freeze({ label: '其他属性', rsbType: null }),
});

// 收益榜原页面 COLUMNS1 中可排序的列，以及货币榜 COLUMNS2 中的列。
const SY_SORT_FIELDS = Object.freeze({
  nav: '13',
  day: '5_1',
  w1: '5_2',
  m1: '5_3',
  m3: '5_4',
  m6: '5_5',
  ytd: '5_10',
  y1: '5_6',
  y2: '5_7',
  y3: '5_8',
  y5: '5_9',
  all: '5_11',
  scale: '2',
});

const MONEY_SORT_FIELDS = Object.freeze({
  income: 'DWJZ',
  y7: '15',
  y14: '16',
  y28: '17',
  y35: '18',
  m1: '5_3',
  m3: '5_4',
  m6: '5_5',
  ytd: '5_10',
  y1: '5_6',
  scale: '2',
});

const DT_PERIOD_CODES = Object.freeze({ '1y': '6', '2y': '7', '3y': '8', '5y': '9' });
const DT_SORTS = Object.freeze(['ordinary', 'smart']);
const VIEWS = Object.freeze(['sy', 'dt']);
const OTHER_TYPES = Object.freeze({
  '010': 'ETF场内',
  '031': 'ETF联接',
  '020': 'LOF',
});
const OTHER_TYPE_ORDER = Object.freeze(['010', '031', '020']);
const HK_TYPES = Object.freeze({
  hk001: '权益型',
  hk002: '债券型',
});
const HK_TYPE_ORDER = Object.freeze(['hk001', 'hk002']);

class RankQueryError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RankQueryError';
  }
}

class RankUpstreamError extends Error {
  constructor(message) {
    super(message);
    this.name = 'RankUpstreamError';
  }
}

function readParam(input, name) {
  if (input instanceof URLSearchParams) return input.get(name);
  if (!input || typeof input !== 'object') return null;
  const value = input[name];
  if (value === undefined || value === null) return null;
  if (Array.isArray(value)) throw new RankQueryError(`参数 ${name} 只能提供一个值`);
  return String(value);
}

function trimmedOrNull(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text === '' ? null : text;
}

function parseIntegerParam(value, fallback, label, { min = 1, max } = {}) {
  const text = trimmedOrNull(value);
  if (text === null) return fallback;
  if (!/^\d+$/.test(text)) throw new RankQueryError(`${label}必须是正整数`);
  const number = Number(text);
  if (!Number.isSafeInteger(number) || number < min || (max !== undefined && number > max)) {
    throw new RankQueryError(`${label}超出允许范围`);
  }
  return number;
}

/**
 * 校验并解析 `/api/fund-rank` 的查询参数。未知参数会被忽略，值不支持时抛出 RankQueryError。
 * @param {URLSearchParams|Record<string, string|number|null|undefined>} input
 */
function parseRankQuery(input) {
  const viewText = trimmedOrNull(readParam(input, 'view'));
  const view = viewText === null ? 'sy' : viewText.toLowerCase();
  if (!VIEWS.includes(view)) throw new RankQueryError('排行类型只支持 sy（收益）或 dt（定投）');

  const categoryText = trimmedOrNull(readParam(input, 'category'));
  const category = categoryText === null ? 'all' : categoryText.toLowerCase();
  if (!Object.hasOwn(CATEGORIES, category)) throw new RankQueryError('不支持的基金类型');

  const subtypeText = trimmedOrNull(readParam(input, 'subtype'));
  let subtype = null;
  if (subtypeText !== null) {
    if (!/^\d{6}$/.test(subtypeText)) {
      throw new RankQueryError('细分类型格式不正确（应为 6 位数字）');
    }
    subtype = subtypeText;
  }

  const otherTypeText = trimmedOrNull(readParam(input, 'otherType'));
  const requestedOthers = new Set();
  if (otherTypeText !== null) {
    const requested = new Set(
      otherTypeText
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    );
    for (const code of requested) {
      if (!Object.hasOwn(OTHER_TYPES, code)) {
        throw new RankQueryError('其他属性只支持 ETF场内、ETF联接 或 LOF');
      }
    }
    for (const code of requested) requestedOthers.add(code);
  }

  const hkTypeText = trimmedOrNull(readParam(input, 'hkType'));
  const requestedHks = new Set();
  if (hkTypeText !== null) {
    const requested = new Set(
      hkTypeText
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean),
    );
    for (const code of requested) {
      if (!Object.hasOwn(HK_TYPES, code)) {
        throw new RankQueryError('香港基金只支持权益型（hk001）或债券型（hk002）');
      }
    }
    for (const code of requested) requestedHks.add(code);
  }

  // “香港基金”“其他属性”作为两位普通分类时，未选细项默认取该分类的全部子项。
  if (category === 'hongkong' && requestedHks.size === 0) {
    for (const code of HK_TYPE_ORDER) requestedHks.add(code);
  }
  if (category === 'other' && requestedOthers.size === 0) {
    for (const code of OTHER_TYPE_ORDER) requestedOthers.add(code);
  }
  const otherTypes = OTHER_TYPE_ORDER.filter((code) => requestedOthers.has(code));
  const hkTypes = HK_TYPE_ORDER.filter((code) => requestedHks.has(code));

  const page = parseIntegerParam(readParam(input, 'page'), 1, '页码', { min: 1, max: MAX_PAGE });
  const pageSize = parseIntegerParam(readParam(input, 'pageSize'), 20, '每页条数', {
    min: 1,
    max: 50,
  });
  if (!PAGE_SIZES.includes(pageSize)) throw new RankQueryError('每页条数只支持 10、20 或 50');

  const orderText = trimmedOrNull(readParam(input, 'order'));
  const order = orderText === null ? 'desc' : orderText.toLowerCase();
  if (order !== 'asc' && order !== 'desc') {
    throw new RankQueryError('排序方向只支持 asc 或 desc');
  }

  const refreshText = trimmedOrNull(readParam(input, 'refresh'));
  const refresh =
    refreshText !== null && ['1', 'true', 'yes', 'on'].includes(refreshText.toLowerCase());

  let sort;
  let period = null;
  if (view === 'sy') {
    const moneyQuery = category === 'money' || subtype === '005002';
    const allowed = moneyQuery ? MONEY_SORT_FIELDS : SY_SORT_FIELDS;
    const sortText = trimmedOrNull(readParam(input, 'sort'));
    sort = sortText === null ? 'y1' : sortText.toLowerCase();
    if (!Object.hasOwn(allowed, sort)) {
      throw new RankQueryError(
        moneyQuery ? '货币基金排行不支持该排序字段' : '收益排行不支持该排序字段',
      );
    }
  } else {
    const sortText = trimmedOrNull(readParam(input, 'sort'));
    sort = sortText === null ? 'smart' : sortText.toLowerCase();
    if (!DT_SORTS.includes(sort)) {
      throw new RankQueryError('定投排行只支持按普通定投（ordinary）或智能定投（smart）排序');
    }
    const periodText = trimmedOrNull(readParam(input, 'period'));
    period = periodText === null ? '1y' : periodText.toLowerCase();
    if (!Object.hasOwn(DT_PERIOD_CODES, period)) {
      throw new RankQueryError('定投周期只支持 1y、2y、3y 或 5y');
    }
  }

  return {
    view,
    category,
    subtype,
    otherTypes,
    hkTypes,
    period,
    sort,
    order,
    page,
    pageSize,
    refresh,
  };
}

function categoryParams(query) {
  const base = query.subtype || CATEGORIES[query.category].rsbType;
  const codes = base ? base.split(',') : [];
  for (const code of query.hkTypes || []) {
    if (!codes.includes(code)) codes.push(code);
  }
  return codes.length ? { rsbType: codes.join(',') } : {};
}

function otherTypeParams(query) {
  return query.otherTypes && query.otherTypes.length
    ? { otherType: query.otherTypes.join(',') }
    : {};
}

function saleParams(query) {
  // 场内 ETF 不在开放式销售状态里，带 isSale=1 会把它们全部过滤掉。
  return query.view === 'sy' && !(query.otherTypes || []).includes('010')
    ? { isSale: '1' }
    : {};
}

function buildSelectParams(query) {
  const base = {
    ...COMMON_PARAMS,
    pageType: '2',
    fields: 'MAXSG,ISBUY',
    showHK: '1',
  };
  const direction = query.order === 'asc' ? '__1' : '_-1';
  let orderField;
  if (query.view === 'sy') {
    const fields =
      query.category === 'money' || query.subtype === '005002'
        ? MONEY_SORT_FIELDS
        : SY_SORT_FIELDS;
    orderField = `${fields[query.sort]}${direction}`;
  } else {
    const prefix = query.sort === 'ordinary' ? '9' : '19';
    orderField = `${prefix}_${DT_PERIOD_CODES[query.period]}${direction}`;
  }
  const rankParams =
    query.view === 'sy'
      ? { rankSy: '1', abnormal: '3', ...saleParams(query) }
      : { rankDt: '1', abnormal: '3', isDt: '1' };
  return {
    ...base,
    ...rankParams,
    orderField,
    ...categoryParams(query),
    ...otherTypeParams(query),
    pageIndex: String(query.page),
    pageNum: String(query.pageSize),
  };
}

function buildCountParams(query) {
  const base = {
    ...COMMON_PARAMS,
    pageType: '2',
    showHK: '1',
    abnormal: '3',
  };
  return {
    ...base,
    ...(query.view === 'sy' ? saleParams(query) : { isDt: '1' }),
    ...categoryParams(query),
    ...otherTypeParams(query),
  };
}

/**
 * 生成两个上游调用的白名单参数，便于单测和核对请求。
 * @returns {{select: Record<string,string>, count: Record<string,string>}}
 */
function buildRankRequest(query) {
  return {
    select: buildSelectParams(query),
    count: buildCountParams(query),
  };
}

function normalizeText(value, maxLength = 200) {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const text = String(value).trim();
  if (!text) return null;
  return text.length > maxLength ? text.slice(0, maxLength) : text;
}

function toFiniteNumber(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  let text = value.trim();
  if (!text) return null;
  if (text.endsWith('%')) text = text.slice(0, -1).trim();
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(text)) return null;
  const number = Number(text);
  if (!Number.isFinite(number)) return null;
  return Object.is(number, -0) ? 0 : number;
}

function toDateString(value) {
  if (typeof value === 'number' || (typeof value === 'string' && /^\d{10,}$/.test(value.trim()))) {
    const numeric = Number(value);
    if (Number.isFinite(numeric) && numeric > 0) {
      const milliseconds = numeric < 1e12 ? numeric * 1000 : numeric;
      // 上游用北京时间自然日零点的毫秒值表示日期（UTC 前一天 16:00）；
      // 加 8 小时取 UTC 日期即北京时间自然日，不依赖运行环境时区。
      const date = new Date(milliseconds + 8 * 60 * 60 * 1000);
      if (Number.isFinite(date.getTime())) return date.toISOString().slice(0, 10);
    }
  }
  if (typeof value === 'string') {
    const text = value.trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  }
  return null;
}

/**
 * 只保留排行页面需要的字段，并统一转换为 number/null。
 * @param {unknown} raw
 * @param {{view?: string, category?: string}} [query]
 */
function normalizeRankItem(raw, query = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const code = normalizeText(raw.fundCode, 12);
  if (!code || !/^\d{6}$/.test(code)) return null;

  const fundtype = normalizeText(raw.fundtype, 32) || '';
  // 与上游原页面 isHuoBi 的判定一致：普通货币基金（005/004）才使用万份收益/年化口径。
  // 205 等浮动净值型、交易型货币基金在上游同样把净值放在 perNav/accPerNav，不能当作年化收益。
  const standardMoney = ['005', '004'].includes(fundtype);
  const values = {
    nav: toFiniteNumber(raw.perNav),
    day: toFiniteNumber(raw.daySyl),
    w1: toFiniteNumber(raw.weekSyl),
    m1: toFiniteNumber(raw.monthSyl),
    m3: toFiniteNumber(raw.qsyl),
    m6: toFiniteNumber(raw.hySyl),
    ytd: toFiniteNumber(raw.sySyl),
    y1: toFiniteNumber(raw.yearSyl),
    y2: toFiniteNumber(raw.twySyl),
    y3: toFiniteNumber(raw.trySyl),
    y5: toFiniteNumber(raw.fySyl),
    all: toFiniteNumber(raw.lnSyl),
    scale: toFiniteNumber(raw.fundSize),
    income: standardMoney ? toFiniteNumber(raw.perNav) : null,
    y7: standardMoney ? toFiniteNumber(raw.accPerNav) : null,
    y14: standardMoney ? toFiniteNumber(raw.ftyi) : null,
    y28: standardMoney ? toFiniteNumber(raw.teyi) : null,
    y35: standardMoney ? toFiniteNumber(raw.tfyi) : null,
    ordinary: {
      '1y': toFiniteNumber(raw.ptdtY),
      '2y': toFiniteNumber(raw.ptdtTWY),
      '3y': toFiniteNumber(raw.ptdtTRY),
      '5y': toFiniteNumber(raw.ptdtFY),
    },
    smart: {
      '1y': toFiniteNumber(raw.bestDtY),
      '2y': toFiniteNumber(raw.bestDtTWY),
      '3y': toFiniteNumber(raw.bestDtTRY),
      '5y': toFiniteNumber(raw.bestDtFY),
    },
  };
  return {
    code,
    name: normalizeText(raw.fundName, 200) || code,
    type: normalizeText(raw.ftype, 120) || normalizeText(raw.ptype, 120),
    company: normalizeText(raw.company, 120),
    fundSize: toFiniteNumber(raw.fundSize),
    navDate: toDateString(raw.jzrq),
    establishDate: toDateString(raw.establishDate),
    moneyStandard: standardMoney,
    values,
  };
}

function normalizeCount(value) {
  const number = toFiniteNumber(value);
  if (number === null || number < 0 || !Number.isInteger(number)) return null;
  return number;
}

function createRankClient({
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
  cacheTtlMs = DEFAULT_CACHE_TTL_MS,
  now = Date.now,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('fetchImpl 必须是函数（需要 Node.js 18.17+ 内置 fetch）');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError('timeoutMs 必须是正数');
  }
  if (!Number.isFinite(cacheTtlMs) || cacheTtlMs < 0) {
    throw new TypeError('cacheTtlMs 必须是非负数');
  }
  if (typeof now !== 'function') throw new TypeError('now 必须是函数');
  const timeout = Math.max(1, Math.floor(timeoutMs));
  const cache = new Map();
  const inFlight = new Map();

  async function requestJson(label, path, params) {
    let response;
    try {
      response = await fetchImpl(`${RANK_ORIGIN}${path}`, {
        method: 'POST',
        headers: { ...RANK_HEADERS },
        body: new URLSearchParams(params).toString(),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new RankUpstreamError(`${label}请求超时，请稍后重试`);
      }
      throw new RankUpstreamError(`${label}网络请求失败，请稍后重试`);
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new RankUpstreamError(`${label}返回格式异常，请稍后重试`);
    }
    if (!response.ok) {
      throw new RankUpstreamError(`${label}请求失败（HTTP ${response.status}）`);
    }
    if (!payload || payload.Succeed !== true || Number(payload.ErrCode) !== 0) {
      throw new RankUpstreamError(`${label}返回异常，请稍后重试`);
    }
    return payload;
  }

  async function fetchRank(query) {
    const request = buildRankRequest(query);
    const [selectPayload, countPayload] = await Promise.all([
      requestJson('基金排行列表', SELECT_PATH, request.select),
      requestJson('基金排行总数', COUNT_PATH, request.count),
    ]);
    if (!Array.isArray(selectPayload.Data)) {
      throw new RankUpstreamError('基金排行列表格式异常，请稍后重试');
    }
    const total = normalizeCount(countPayload.Data);
    if (total === null) {
      throw new RankUpstreamError('基金排行总数格式异常，请稍后重试');
    }
    const items = [];
    for (const raw of selectPayload.Data) {
      const item = normalizeRankItem(raw, query);
      if (item) items.push(item);
    }
    return {
      ok: true,
      view: query.view,
      category: query.category,
      subtype: query.subtype,
      otherTypes: query.otherTypes,
      hkTypes: query.hkTypes,
      period: query.period,
      sort: query.sort,
      order: query.order,
      page: query.page,
      pageSize: query.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
      items,
      updatedAt: new Date(now()).toISOString(),
      fromCache: false,
    };
  }

  function pruneCache(currentTime) {
    for (const [key, entry] of cache) {
      if (entry.expiresAt <= currentTime) cache.delete(key);
    }
    while (cache.size > MAX_CACHE_ENTRIES) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }
  }

  async function getRank(query) {
    const request = buildRankRequest(query);
    const key = JSON.stringify([request.select, request.count]);
    const currentTime = now();
    if (!query.refresh) {
      const cached = cache.get(key);
      if (cached) {
        if (cached.expiresAt > currentTime) return { ...cached.value, fromCache: true };
        cache.delete(key);
      }
      if (inFlight.has(key)) {
        const shared = await inFlight.get(key);
        return { ...shared, fromCache: true };
      }
    }

    const promise = fetchRank(query);
    inFlight.set(key, promise);
    try {
      const result = await promise;
      if (cacheTtlMs > 0) {
        cache.set(key, { expiresAt: now() + cacheTtlMs, value: result });
        pruneCache(now());
      }
      return result;
    } finally {
      if (inFlight.get(key) === promise) inFlight.delete(key);
    }
  }

  return { getRank };
}

module.exports = {
  RANK_ORIGIN,
  SELECT_PATH,
  COUNT_PATH,
  CATEGORIES,
  SY_SORT_FIELDS,
  MONEY_SORT_FIELDS,
  DT_PERIOD_CODES,
  PAGE_SIZES,
  RankQueryError,
  RankUpstreamError,
  parseRankQuery,
  buildRankRequest,
  normalizeRankItem,
  normalizeCount,
  createRankClient,
};
