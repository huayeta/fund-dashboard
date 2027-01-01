'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const {
  buildRow,
  extractBondDuration,
  extractDailyHistory,
  extractAllocation,
  extractBondAllocation,
  extractFundInterpretation,
  extractHoldings,
  extractAiSummary,
  normalizeHistory,
  num,
} = require('./lib/aggregate');
const {
  normalizeMarks,
  normalizeMarkMap,
  serializeMarks,
} = require('./lib/marks');
const {
  NoteInputError,
  normalizeNote,
  normalizeNotes,
  serializeNotes,
} = require('./lib/notes');
const {
  SectorInputError,
  normalizeSector,
  normalizeSectors,
  serializeSectors,
} = require('./lib/sectors');
const {
  PurchaseInputError,
  formatLocalDateTime,
  normalizePurchaseInput,
  normalizePurchases,
  serializePurchases,
} = require('./lib/purchases');
const { createTiantianClient } = require('./lib/tiantian');
const { createHolidayCalendar } = require('./lib/holiday');
const {
  DEFAULT_PERFORMANCE_RANGE,
  PERFORMANCE_POINT_COUNT,
  PERFORMANCE_RANGES,
  normalizeFundPerformance,
  startDateForRange,
} = require('./lib/performance');
const {
  RankQueryError,
  RankUpstreamError,
  parseRankQuery,
  createRankClient,
} = require('./lib/rank');
const {
  FundTypeUpstreamError,
  createFundTypeClient,
} = require('./lib/fund-types');
const {
  CorruptDataError,
  SAVE_ERROR_MESSAGE,
  StorageError,
  createJsonStore,
} = require('./lib/json-store');

const PORT = Number(process.env.PORT || 5180);
const HOST = process.env.HOST || '127.0.0.1';
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS || 5 * 60 * 1000);
const OVERVIEW_TTL_MS = Number(process.env.OVERVIEW_TTL_MS || 6 * 60 * 60 * 1000);
const POSITION_TTL_MS = Number(process.env.POSITION_TTL_MS || 24 * 60 * 60 * 1000);
const AI_TTL_MS = Number(process.env.AI_TTL_MS || 6 * 60 * 60 * 1000);
const DURATION_TTL_MS = Number(process.env.DURATION_TTL_MS || 30 * 60 * 1000);
const RANK_CACHE_TTL_MS = Number(process.env.RANK_CACHE_TTL_MS || 60 * 1000);
const FUND_TYPES_CACHE_TTL_MS = Number(
  process.env.FUND_TYPES_CACHE_TTL_MS || 6 * 60 * 60 * 1000,
);
const PERFORMANCE_TTL_MS = Number(
  process.env.PERFORMANCE_TTL_MS || 15 * 60 * 1000,
);
const PERFORMANCE_CACHE_MAX = Math.max(
  10,
  Number(process.env.PERFORMANCE_CACHE_MAX || 120),
);
const UPSTREAM_TIMEOUT_MS = Number(process.env.UPSTREAM_TIMEOUT_MS || 20000);
const FUND_CONCURRENCY = Math.max(1, Math.min(8, Number(process.env.FUND_CONCURRENCY || 4)));
const MAX_WATCHLIST = Math.max(1, Math.min(400, Number(process.env.MAX_WATCHLIST || 400)));
const MAX_QUERY = Math.max(MAX_WATCHLIST, 100);
const MAX_STOCK_QUERY = 50;
const HISTORY_PAGE_SIZE = 240;
const AUTO_REFRESH = !['0', 'false', 'no', 'off'].includes(
  String(process.env.AUTO_REFRESH || 'true').toLowerCase(),
);
const DEFAULT_AUTO_CHECK_TIMES = [
  '09:30',
  '19:30',
  '19:40',
  '19:50',
  '20:00', '20:10', '20:20', '20:30', '20:40', '20:50',
  '21:00', '21:10', '21:20', '21:30',
  '21:45', '22:00', '22:15', '22:30',
  '23:00', '23:30',
];
const AUTO_CHECK_TIMES = new Set(
  (process.env.AUTO_CHECK_TIMES || DEFAULT_AUTO_CHECK_TIMES.join(','))
    .split(',')
    .map((value) => value.trim())
    .filter((value) => /^\d{2}:\d{2}$/.test(value)),
);

// TiantianFundApi 中的六个数据接口和债券久期接口已迁入 lib/tiantian.js；另加一个 AI 基金解读兜底接口。
const tiantian = createTiantianClient({ timeoutMs: UPSTREAM_TIMEOUT_MS });
const holidayCalendar = createHolidayCalendar({ timeoutMs: 5000 });
const rankClient = createRankClient({
  timeoutMs: UPSTREAM_TIMEOUT_MS,
  cacheTtlMs: RANK_CACHE_TTL_MS,
});
const fundTypeClient = createFundTypeClient({
  timeoutMs: UPSTREAM_TIMEOUT_MS,
  cacheTtlMs: FUND_TYPES_CACHE_TTL_MS,
});
const UPSTREAM_CALLS = Object.freeze({
  jjxqy1_2: tiantian.getFundOverview, // 基金概况、阶段涨幅、特色数据
  jjxqy2: tiantian.getFundPosition, // 持仓与资产配置
  fundMNHisNetList: tiantian.getFundHistory, // 历史净值
  fundSearch: tiantian.searchFunds, // 基金搜索联想
  bondDuration: tiantian.getBondDuration, // 债券久期
  myQQStock: tiantian.getStockQuotes, // 腾讯股票行情（批量实时涨跌）
  mySinaFundValuation: tiantian.getSinaFundValuations, // 新浪基金估值（批量）
  fundInterpretationV2: tiantian.getFundInterpretation, // AI 秒懂基金兜底
  fundVPageAccV2: tiantian.getFundPerformance, // 累计收益走势
});

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const WATCHLIST_FILE = path.join(DATA_DIR, 'watchlist.json');
const PURCHASES_FILE = path.join(DATA_DIR, 'purchases.json');
const MARKS_FILE = path.join(DATA_DIR, 'marks.json');
const NOTES_FILE = path.join(DATA_DIR, 'notes.json');
const SECTORS_FILE = path.join(DATA_DIR, 'sectors.json');

const DEFAULT_CODES = [
  '025687',
  '110022',
  '110020',
  '000198',
  '003834',
  '016874',
  '161725',
  '005827',
  '110011',
  '000001',
];

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https://image.sinajs.cn",
    "connect-src 'self'",
    "font-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; '),
};

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

function logError(...args) {
  console.error(new Date().toISOString(), ...args);
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function isFundCode(value) {
  return /^\d{6}$/.test(String(value || ''));
}

function isStockCode(value) {
  return /^\d{5,6}$/.test(String(value || ''));
}

function normalizeCodes(values) {
  const result = [];
  for (const value of values) {
    const code = String(value ?? '').trim();
    if (isFundCode(code) && !result.includes(code)) result.push(code);
  }
  return result;
}

// ---------------------------------------------------------------------------
// 上游接口：直连数据源，带内存缓存、并发去重、超时与错误归一
// ---------------------------------------------------------------------------

const cache = new Map();
const inflight = new Map();
// 累计收益走势单独缓存归一化结果，不进入基金快照，也不受自选刷新影响。
const performanceCache = new Map();
const performanceInflight = new Map();
// 每只基金最近一次历史净值日期，以及最近一次完成概况+持仓全量刷新的日期。
const fundStates = new Map();

function setPerformanceCache(key, value) {
  performanceCache.set(key, { value, expiresAt: Date.now() + PERFORMANCE_TTL_MS });
  if (performanceCache.size > PERFORMANCE_CACHE_MAX) {
    const now = Date.now();
    for (const [cacheKey, entry] of performanceCache) {
      if (entry.expiresAt <= now) performanceCache.delete(cacheKey);
    }
    while (performanceCache.size > PERFORMANCE_CACHE_MAX) {
      performanceCache.delete(performanceCache.keys().next().value);
    }
  }
}

async function fetchUpstream(name, params = {}, { force = false, ttl = CACHE_TTL_MS } = {}) {
  const call = UPSTREAM_CALLS[name];
  if (!call) throw new Error(`未知上游接口：${name}`);
  const qs = new URLSearchParams(params).toString();
  const key = `${name}?${qs}`;

  if (!force) {
    const hit = cache.get(key);
    if (hit && hit.expiresAt > Date.now()) return hit.value;
  }
  if (inflight.has(key)) return inflight.get(key);

  const promise = (async () => {
    let data;
    try {
      data = await call(params);
    } catch (err) {
      // lib/tiantian.js 的报错已包含中文接口名与原因；这里只兜底非标准异常。
      throw new Error(err?.message || `请求上游接口 ${name} 失败`);
    }

    cache.set(key, { value: data, expiresAt: Date.now() + ttl });
    if (cache.size > 800) {
      const now = Date.now();
      for (const [k, entry] of cache) {
        if (entry.expiresAt <= now) cache.delete(k);
      }
      while (cache.size > 800) cache.delete(cache.keys().next().value);
    }
    return data;
  })();

  inflight.set(key, promise);
  try {
    return await promise;
  } finally {
    inflight.delete(key);
  }
}

function latestHistoryDate(history) {
  const rows = normalizeHistory(history);
  return rows.length ? rows[rows.length - 1].date : null;
}

function navCheckWindowOpen(now = new Date(), calendar = holidayCalendar) {
  const dateKey = calendar.dateKeyInTimeZone(now);
  const weekday = new Date(`${dateKey}T12:00:00+08:00`).getUTCDay();
  if (weekday < 1 || weekday > 5) return false;
  const timeKey = calendar.timeKeyInTimeZone(now);
  const [hour, minute] = timeKey.split(':').map(Number);
  const minutes = hour * 60 + minute;
  return minutes >= 19 * 60 + 30 && minutes <= 23 * 60 + 30;
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index], index);
    }
  });
  await Promise.all(runners);
  return results;
}

const CORE_SOURCE_LABELS = Object.freeze({
  overview: '基金概况',
  position: '持仓配置',
  history: '历史净值',
});

// 请求成功不等同于拿到了有效数据：检查核心接口的业务状态和必要结构，
// 防止把异常响应、空壳或截断内容当成一次成功刷新。
function coreResponseProblem(source, payload) {
  const label = CORE_SOURCE_LABELS[source];
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return `${label}返回内容无效`;
  }
  if (source === 'history') {
    if (payload.ErrCode !== undefined && Number(payload.ErrCode) !== 0) {
      return `${label}返回异常${payload.ErrMsg ? `：${payload.ErrMsg}` : ''}`;
    }
    if (!Array.isArray(payload.Datas) || normalizeHistory(payload).length === 0) {
      return `${label}返回内容不完整：缺少有效净值记录`;
    }
    return null;
  }
  if (payload.success === false) {
    return `${label}返回异常${payload.firstError ? `：${payload.firstError}` : ''}`;
  }
  const data = payload.data;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return `${label}返回内容不完整：缺少数据内容`;
  }
  if (source === 'overview') {
    if (!Array.isArray(data.baseInfo) || data.baseInfo.length === 0) {
      return `${label}返回内容不完整：缺少基金基本信息`;
    }
    return null;
  }
  const hasPosition =
    extractAllocation(data) !== null ||
    extractBondAllocation(data) !== null ||
    extractHoldings(data) !== null ||
    extractAiSummary(data) !== null;
  return hasPosition ? null : `${label}返回内容不完整：缺少有效持仓配置数据`;
}

async function fetchFundRow(code, mode = 'auto', expectedNavDate = null, dependencies = {}) {
  const getUpstream = dependencies.fetchUpstream || fetchUpstream;
  const states = dependencies.fundStates || fundStates;
  const calendar = dependencies.calendar || holidayCalendar;
  const makeRow = dependencies.buildRow || buildRow;
  const forceAll = mode === 'force';
  const checkNow = mode === 'smart';
  const previous = states.get(code) || null;
  const now = new Date();
  const today = calendar.dateKeyInTimeZone(now);
  if (
    mode !== 'force' &&
    previous?.row &&
    previous.fullRefreshNavDate &&
    previous.fullRefreshNavDate === previous.observedNavDate &&
    (previous.fullRefreshNavDate === today ||
      (!navCheckWindowOpen(now, calendar) &&
        (!expectedNavDate || previous.observedNavDate >= expectedNavDate)))
  ) {
    return {
      row: { ...previous.row },
      meta: {
        code,
        navDate: previous.observedNavDate,
        navUpdated: false,
        fullyRefreshed: false,
        cached: true,
        error: false,
      },
    };
  }
  const historyParams = {
    FCODE: code,
    pageIndex: 1,
    pagesize: HISTORY_PAGE_SIZE,
  };

  const requestSource = async (name, source, params, options) => {
    try {
      const payload = await getUpstream(name, params, options);
      const problem = coreResponseProblem(source, payload);
      return problem ? { ok: false, error: new Error(problem) } : { ok: true, payload };
    } catch (error) {
      return { ok: false, error };
    }
  };

  const historyResult = await requestSource(
    'fundMNHisNetList',
    'history',
    historyParams,
    { force: forceAll || checkNow },
  );
  let historyFallback = null;
  if (!historyResult.ok) {
    // 强制刷新不采用旧缓存冒充新结果，但可以把它作为明确的降级数据，下面会标注未更新。
    historyFallback = await requestSource(
      'fundMNHisNetList',
      'history',
      historyParams,
      {},
    );
  }

  const warnings = [];
  const staleSources = [];
  const failures = { history: null, overview: null, position: null };
  const labelFailure = (source, error) => {
    const label = CORE_SOURCE_LABELS[source];
    const reason = error?.message || '未知错误';
    const text = reason.startsWith(label) ? reason : `${label}获取失败：${reason}`;
    warnings.push(text);
    failures[source] = text;
  };

  if (!historyResult.ok) labelFailure('history', historyResult.error);

  // 先确定可用于计算的有效历史净值，再决定净值变化时是否绕过概况和持仓缓存。
  const provisionalHistory = historyResult.ok
    ? historyResult.payload
    : historyFallback?.ok
      ? historyFallback.payload
      : previous?.sources?.history || null;
  const provisionalNavDate =
    latestHistoryDate(provisionalHistory) || previous?.observedNavDate || null;
  const needsFullRefresh =
    forceAll ||
    !previous ||
    (provisionalNavDate !== null && provisionalNavDate !== previous.fullRefreshNavDate);

  const [overviewResult, positionResult] = await Promise.all([
    requestSource(
      'jjxqy1_2',
      'overview',
      { fcode: code },
      { force: forceAll || needsFullRefresh, ttl: OVERVIEW_TTL_MS },
    ),
    requestSource(
      'jjxqy2',
      'position',
      { fcode: code },
      { force: forceAll || needsFullRefresh, ttl: POSITION_TTL_MS },
    ),
  ]);

  if (!overviewResult.ok) labelFailure('overview', overviewResult.error);
  if (!positionResult.ok) labelFailure('position', positionResult.error);

  // 旧版本的状态可能只保存了成品行，没有原始来源。此时若部分失败，只回退整行。
  const coreFailed = Object.values(failures).some(Boolean);
  if (previous?.row && !previous.sources && coreFailed) {
    const failedKeys = Object.keys(failures).filter((key) => failures[key]);
    warnings.push('部分上游数据未更新，已沿用上次完整快照');
    return {
      row: {
        ...previous.row,
        warnings: [...warnings, ...(previous.row.warnings || [])],
        staleSources: failedKeys,
      },
      meta: {
        code,
        navDate: previous.observedNavDate || previous.row.navDate || null,
        navUpdated: false,
        fullyRefreshed: false,
        cached: false,
        error: true,
        partial: true,
        preserved: true,
        staleSources: failedKeys,
      },
    };
  }

  const previousSources = previous?.sources || null;
  const source = {};
  for (const key of ['history', 'overview', 'position']) {
    const result = key === 'history' ? historyResult
      : key === 'overview' ? overviewResult : positionResult;
    if (result.ok) {
      source[key] = result.payload;
    } else if (previousSources?.[key]) {
      source[key] = previousSources[key];
      staleSources.push(key);
      warnings.push(`${CORE_SOURCE_LABELS[key]}未更新，沿用上次成功数据`);
    } else if (key === 'history' && historyFallback?.ok) {
      source[key] = historyFallback.payload;
      staleSources.push(key);
      warnings.push(`${CORE_SOURCE_LABELS[key]}本次刷新失败，暂用已有缓存`);
    } else {
      source[key] = null;
    }
  }
  // 没有旧完整快照时，即使只拿到部分缓存也只能返回可用字段，不能标记为完整刷新。
  const allFresh = !coreFailed;
  const { overview, position, history } = source;

  const navDate = latestHistoryDate(history) || previous?.observedNavDate || null;

  let row;
  let built = false;
  try {
    row = makeRow(code, { overview, position, history, warnings });
    built = true;
  } catch (err) {
    logError(`解析基金 ${code} 失败`, err);
    warnings.push('数据解析失败，已保留基础信息');
    if (previous?.row) {
      warnings.push('已沿用上次完整快照');
      return {
        row: {
          ...structuredClone(previous.row),
          warnings: [...warnings, ...(previous.row.warnings || [])],
          staleSources: Object.keys(CORE_SOURCE_LABELS),
        },
        meta: {
          code,
          navDate: previous.observedNavDate || previous.row.navDate || null,
          navUpdated: false,
          fullyRefreshed: false,
          cached: false,
          error: true,
          partial: true,
          preserved: true,
          staleSources: Object.keys(CORE_SOURCE_LABELS),
        },
      };
    }
    row = {
      code,
      name: null,
      type: null,
      category: 'bond',
      company: null,
      navDate: null,
      dayGrowth: null,
      isMoneyFund: false,
      dailyGrowth: [],
      monthlyGrowth: [],
      streak: null,
      stdDev90d: null,
      historyTotal: 0,
      growth: { d3: null, w1: null, w2: null, m1: null, m3: null, m6: null, y1: null },
      growthSource: { d3: null, w1: null, w2: null, m1: null, m3: null, m6: null, y1: null },
      growthRank: { m1: null, m3: null, m6: null, y1: null },
      allocation: null,
      bondAllocation: null,
      bondDuration: null,
      holdings: null,
      sinaValuation: null,
      highlight: null,
      trade: null,
      relatedThemes: [],
      primaryTheme: null,
      sectorOverride: null,
      aiSummary: null,
      marks: [],
      note: null,
      available: false,
      warnings,
    };
  }

  if (!row.available && warnings.length === 0) {
    warnings.push('未找到该基金的数据，请检查基金代码');
  }
  if (row.category === 'bond') {
    const fallbackDuration = previous?.row?.bondDuration || null;
    try {
      const duration = await getUpstream(
        'bondDuration',
        { code, choiceFilter: `(SECURITY_CODE="${code}")` },
        {
          force: forceAll || needsFullRefresh,
          ttl: DURATION_TTL_MS,
        },
      );
      const extracted = extractBondDuration(duration);
      if (extracted === null && fallbackDuration) {
        row.bondDuration = fallbackDuration;
        staleSources.push('bondDuration');
        warnings.push('债券久期未更新，沿用上次成功数据');
      } else {
        row.bondDuration = extracted;
      }
    } catch {
      // 久期是可选补充数据；失败时保留旧值，不影响核心数据判定。
      if (fallbackDuration) {
        row.bondDuration = fallbackDuration;
        staleSources.push('bondDuration');
        warnings.push('债券久期未更新，沿用上次成功数据');
      }
    }
  }
  if (!row.aiSummary && previous?.row?.aiSummary) {
    // AI 兜底摘要改为按需加载（点击“AI 秒懂”时才请求），这里只沿用已获取过的结果。
    row.aiSummary = previous.row.aiSummary;
  }
  row.warnings = warnings;
  row.staleSources = staleSources;

  const fullyRefreshed =
    needsFullRefresh && allFresh && built;
  const snapshotOk = allFresh && built;
  const navUpdated = Boolean(
    navDate && (!previous || navDate !== previous.observedNavDate),
  );
  if (navDate && snapshotOk) {
    // 只有三个核心来源都成功解析后才更新完整快照和“全量刷新完成”日期。
    states.set(code, {
      observedNavDate: navDate,
      fullRefreshNavDate: fullyRefreshed
        ? navDate
        : previous?.fullRefreshNavDate || null,
      // 后续路由会补上估值、持有等页面字段，状态里保存独立副本。
      row: structuredClone(row),
      sources: { overview, position, history },
    });
  }

  return {
    row,
    meta: {
      code,
      navDate,
      navUpdated,
      fullyRefreshed,
      cached: false,
      error: !snapshotOk,
      partial: staleSources.length > 0,
      preserved: Boolean(previous?.row && !snapshotOk),
      staleSources,
    },
  };
}

let schedulerLastSlot = null;
let schedulerRunning = false;
let schedulerLastRunAt = null;
let schedulerLastChecked = 0;

async function runScheduledRefresh(now = new Date()) {
  if (!AUTO_REFRESH || schedulerRunning) return;
  const dateKey = holidayCalendar.dateKeyInTimeZone(now);
  const timeKey = holidayCalendar.timeKeyInTimeZone(now);
  if (!AUTO_CHECK_TIMES.has(timeKey)) return;
  const slot = `${dateKey} ${timeKey}`;
  if (schedulerLastSlot === slot) return;
  schedulerLastSlot = slot;

  if (!(await holidayCalendar.isTradingDay(dateKey))) return;

  const codes = [...watchlistStore.get()].filter(
    (code) => fundStates.get(code)?.fullRefreshNavDate !== dateKey,
  );
  if (!codes.length) return;
  const expectedNavDate = await holidayCalendar.expectedNavDate(now);

  schedulerRunning = true;
  schedulerLastRunAt = new Date().toISOString();
  schedulerLastChecked = codes.length;
  try {
    await mapLimit(codes, FUND_CONCURRENCY, async (code) => {
      try {
        await fetchFundRow(code, 'smart', expectedNavDate);
      } catch (err) {
        logError(`定时检查基金 ${code} 失败`, err);
      }
    });
  } finally {
    schedulerRunning = false;
  }
}

function startScheduler() {
  if (!AUTO_REFRESH) return;
  const timer = setInterval(() => {
    void runScheduledRefresh().catch((err) => logError('定时刷新失败', err));
  }, 30 * 1000);
  timer.unref();
}

// ---------------------------------------------------------------------------
// 自选列表持久化
// ---------------------------------------------------------------------------

const watchlistStore = createJsonStore({
  file: WATCHLIST_FILE,
  fileName: '自选列表',
  parse(parsed) {
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.codes)) {
      throw new CorruptDataError('缺少 codes 数组');
    }
    return normalizeCodes(parsed.codes);
  },
  serialize: (codes) => `${JSON.stringify({ codes }, null, 2)}\n`,
  createDefault: () => [...DEFAULT_CODES],
  createRecoveryDefault: () => [],
  createOnMissing: true,
});

// 首次创建写盘失败时应阻止启动，而不是带着默认列表继续运行。
async function loadWatchlist() {
  const result = await watchlistStore.load();
  if (result.status === 'corrupt') {
    logError(`自选列表已损坏，原文件保留在 ${result.quarantinePath}，当前以空白自选启动`);
  }
}

// ---------------------------------------------------------------------------
// 购买记录持久化（日期只存本地，不参与上游请求）
// ---------------------------------------------------------------------------

function createRecordStore({ file, fileName, field, normalize, serialize }) {
  return createJsonStore({
    file,
    fileName,
    parse(parsed) {
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        throw new CorruptDataError('顶层必须是对象');
      }
      // 兼容旧版数据文件直接以基金代码为顶层键；新版文件使用具名字段。
      const raw = Object.hasOwn(parsed, field) ? parsed[field] : parsed;
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
        throw new CorruptDataError(`字段 ${field} 必须是对象`);
      }
      return normalize(raw);
    },
    serialize,
    createDefault: () => Object.create(null),
    createOnMissing: false,
  });
}

const purchaseStore = createRecordStore({
  file: PURCHASES_FILE,
  fileName: '购买记录',
  field: 'purchases',
  normalize: normalizePurchases,
  serialize: serializePurchases,
});

async function loadStore(store, label) {
  const result = await store.load();
  if (result.status === 'corrupt') {
    logError(`${label}已损坏，原文件保留在 ${result.quarantinePath}，当前以空数据启动`);
  }
}

const loadPurchases = () => loadStore(purchaseStore, '购买记录');
const purchases = () => purchaseStore.get();

async function handlePurchasePut(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const body = await readJsonBody(req);
  let entry;
  try {
    entry = normalizePurchaseInput(body, { now: formatLocalDateTime() });
  } catch (err) {
    if (err instanceof PurchaseInputError) throw new HttpError(400, err.message);
    throw err;
  }

  const saved = await purchaseStore.update((draft) => {
    if (!entry.entries.length) delete draft[code];
    else draft[code] = entry;
  });
  sendJson(res, 200, { code, purchase: saved[code] || null });
}

async function handlePurchaseDelete(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const existed = Boolean(purchases()[code]);
  if (existed) {
    await purchaseStore.update((draft) => {
      delete draft[code];
    });
  }
  sendJson(res, 200, { code, purchase: null, removed: existed });
}

// ---------------------------------------------------------------------------
// 基金 emoji 标记持久化
// ---------------------------------------------------------------------------

const markStore = createRecordStore({
  file: MARKS_FILE,
  fileName: '基金标记',
  field: 'marks',
  normalize: normalizeMarkMap,
  serialize: serializeMarks,
});

const loadMarks = () => loadStore(markStore, '基金标记');
const fundMarks = () => markStore.get();

async function handleMarksPut(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const body = await readJsonBody(req);
  const list = normalizeMarks(body?.marks);
  const saved = await markStore.update((draft) => {
    if (list.length) draft[code] = list;
    else delete draft[code];
  });
  sendJson(res, 200, { code, marks: saved[code] || [] });
}

async function handleMarksDelete(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const existed = Boolean(fundMarks()[code]);
  if (existed) {
    await markStore.update((draft) => {
      delete draft[code];
    });
  }
  sendJson(res, 200, { code, marks: [], removed: existed });
}

// ---------------------------------------------------------------------------
// 基金备注持久化
// ---------------------------------------------------------------------------

const noteStore = createRecordStore({
  file: NOTES_FILE,
  fileName: '基金备注',
  field: 'notes',
  normalize: normalizeNotes,
  serialize: serializeNotes,
});

const loadNotes = () => loadStore(noteStore, '基金备注');
const fundNotes = () => noteStore.get();

async function handleNotePut(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const body = await readJsonBody(req);
  let note;
  try {
    note = normalizeNote(body?.note);
  } catch (err) {
    if (err instanceof NoteInputError) throw new HttpError(400, err.message);
    throw err;
  }
  const saved = await noteStore.update((draft) => {
    if (note) draft[code] = note;
    else delete draft[code];
  });
  sendJson(res, 200, { code, note: saved[code] || null });
}

async function handleNoteDelete(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const existed = Boolean(fundNotes()[code]);
  if (existed) {
    await noteStore.update((draft) => {
      delete draft[code];
    });
  }
  sendJson(res, 200, { code, note: null, removed: existed });
}

// ---------------------------------------------------------------------------
// 板块分类手动覆盖持久化
// ---------------------------------------------------------------------------

const sectorStore = createRecordStore({
  file: SECTORS_FILE,
  fileName: '板块分类覆盖',
  field: 'sectors',
  normalize: normalizeSectors,
  serialize: serializeSectors,
});

const loadSectors = () => loadStore(sectorStore, '板块分类覆盖');
const sectorOverrides = () => sectorStore.get();

const RECORD_STORES = Object.freeze({
  purchases: purchaseStore,
  marks: markStore,
  notes: noteStore,
  sectors: sectorStore,
});

async function clearRecords(codes) {
  const cleared = { purchases: [], marks: [], notes: [], sectors: [] };
  for (const [field, store] of Object.entries(RECORD_STORES)) {
    const current = store.get();
    const targets = codes.filter((code) => current[code] !== undefined);
    if (!targets.length) continue;
    await store.update((draft) => {
      for (const code of targets) delete draft[code];
    });
    cleared[field] = targets;
  }
  return cleared;
}

async function handleSectorPut(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const body = await readJsonBody(req);
  let sector;
  try {
    sector = normalizeSector(body?.sector);
  } catch (err) {
    if (err instanceof SectorInputError) throw new HttpError(400, err.message);
    throw err;
  }
  const saved = await sectorStore.update((draft) => {
    if (sector) draft[code] = sector;
    else delete draft[code];
  });
  sendJson(res, 200, { code, sector: saved[code] || null });
}

async function handleSectorDelete(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const existed = Boolean(sectorOverrides()[code]);
  if (existed) {
    await sectorStore.update((draft) => {
      delete draft[code];
    });
  }
  sendJson(res, 200, { code, sector: null, removed: existed });
}

function readJsonBody(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new HttpError(413, '请求体过大'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new HttpError(400, '请求体不是有效的 JSON'));
      }
    });
    req.on('error', reject);
  });
}

// ---------------------------------------------------------------------------
// API 路由
// ---------------------------------------------------------------------------

async function handleFunds(req, res, url) {
  const rawCodes = url.searchParams.get('codes');
  const codes = rawCodes === null
    ? [...watchlistStore.get()]
    : normalizeCodes(rawCodes.split(','));
  const refresh = ['1', 'true', 'yes', 'on'].includes(
    String(url.searchParams.get('refresh') || '').toLowerCase(),
  );
  const check = ['1', 'true', 'yes', 'on'].includes(
    String(url.searchParams.get('check') || '').toLowerCase(),
  );
  const mode = refresh ? 'force' : check ? 'smart' : 'auto';

  if (codes.length > MAX_QUERY) {
    throw new HttpError(400, `一次最多查询 ${MAX_QUERY} 只基金`);
  }
  if (rawCodes !== null) {
    const invalid = rawCodes.split(',').map((s) => s.trim()).filter(Boolean).find((c) => !isFundCode(c));
    if (invalid) throw new HttpError(400, `基金代码格式不正确：${invalid}（应为 6 位数字）`);
  }

  const startedAt = Date.now();
  const expectedNavDate = await holidayCalendar.expectedNavDate(new Date());
  const results = await mapLimit(codes, FUND_CONCURRENCY, async (code) => {
    try {
      return await fetchFundRow(code, mode, expectedNavDate);
    } catch (err) {
      logError(`加载基金 ${code} 失败`, err);
      const previous = fundStates.get(code);
      if (previous?.row) {
        const warning = `加载失败：${err.message || '未知错误'}；已沿用上次完整快照`;
        return {
          row: {
            ...structuredClone(previous.row),
            warnings: [warning, ...(previous.row.warnings || [])],
            staleSources: ['overview', 'position', 'history'],
          },
          meta: {
            code,
            navDate: previous.observedNavDate || previous.row.navDate || null,
            navUpdated: false,
            fullyRefreshed: false,
            cached: false,
            error: true,
            partial: true,
            preserved: true,
            staleSources: ['overview', 'position', 'history'],
          },
        };
      }
      return {
        row: {
          code,
          name: null,
          type: null,
          category: 'bond',
          company: null,
          navDate: null,
          dayGrowth: null,
          isMoneyFund: false,
          dailyGrowth: [],
          monthlyGrowth: [],
          streak: null,
          stdDev90d: null,
          historyTotal: 0,
          growth: { d3: null, w1: null, w2: null, m1: null, m3: null, m6: null, y1: null },
          growthSource: { d3: null, w1: null, w2: null, m1: null, m3: null, m6: null, y1: null },
          growthRank: { m1: null, m3: null, m6: null, y1: null },
          allocation: null,
          bondAllocation: null,
          bondDuration: null,
          holdings: null,
          sinaValuation: null,
          highlight: null,
          trade: null,
          relatedThemes: [],
          primaryTheme: null,
          sectorOverride: null,
          aiSummary: null,
          marks: [],
          note: null,
          available: false,
          warnings: [`加载失败：${err.message || '未知错误'}`],
        },
        meta: {
          code,
          navDate: null,
          navUpdated: false,
          fullyRefreshed: false,
          error: true,
        },
      };
    }
  });
  const rows = results.map((result) => result.row);
  const meta = {
    mode,
    checked: codes.length,
    navUpdated: results
      .filter((result) => result.meta.navUpdated)
      .map((result) => result.meta.code),
    fullyRefreshed: results
      .filter((result) => result.meta.fullyRefreshed)
      .map((result) => result.meta.code),
    errors: results
      .filter((result) => result.meta.error)
      .map((result) => result.meta.code),
    partial: results
      .filter((result) => result.meta.partial)
      .map((result) => result.meta.code),
    fromCache: results.filter((result) => result.meta.cached).length,
    expectedNavDate,
  };
  meta.unchanged = Math.max(0, meta.checked - meta.navUpdated.length);

  const valuationCodes = rows
    .filter((row) => row.category !== 'bond' && row.available !== false)
    .map((row) => row.code);
  const valuation = await fetchSinaValuations(valuationCodes, refresh);
  for (const row of rows) {
    row.sinaValuation = valuation.byCode.get(row.code) || null;
    const purchaseMap = purchaseStore.get();
    const markMap = markStore.get();
    const noteMap = noteStore.get();
    const sectorMap = sectorStore.get();
    row.purchase = purchaseMap[row.code] || null;
    row.marks = markMap[row.code] || [];
    row.note = noteMap[row.code] || null;
    row.sectorOverride = sectorMap[row.code] || null;
  }

  sendJson(res, 200, {
    generatedAt: new Date().toISOString(),
    elapsedMs: Date.now() - startedAt,
    codes,
    sinaValuationCodes: valuationCodes,
    rows,
    meta,
    sinaValuationError: valuation.error,
  });
}

function normalizeSinaValuation(item) {
  const code = String(item?.code || '').trim();
  if (!isFundCode(code)) return null;
  return {
    code,
    name: typeof item?.name === 'string' ? item.name : '',
    time: typeof item?.time === 'string' ? item.time : '',
    date: typeof item?.date === 'string' ? item.date : '',
    estVal: num(item?.estVal),
    nav: num(item?.nav),
    accNav: num(item?.accNav),
    changeAmt: num(item?.changeAmt),
    changePct: num(item?.changePct),
    deviation: typeof item?.deviation === 'string' ? item.deviation : null,
    direction: typeof item?.direction === 'string' ? item.direction : null,
  };
}

async function fetchSinaValuations(codes, force = false) {
  if (!codes.length) return { byCode: new Map(), error: null };
  try {
    const data = await fetchUpstream(
      'mySinaFundValuation',
      { codes: codes.join(',') },
      { force, ttl: 60 * 1000 },
    );
    if (!data || data.code !== 0) throw new Error(data?.msg || '上游返回异常');
    const byCode = new Map();
    for (const item of Array.isArray(data.data) ? data.data : []) {
      const valuation = normalizeSinaValuation(item);
      if (valuation && !byCode.has(valuation.code)) byCode.set(valuation.code, valuation);
    }
    return { byCode, error: null };
  } catch (err) {
    return { byCode: new Map(), error: err?.message || '未知错误' };
  }
}

async function handleValuation(req, res, url) {
  const raw = String(url.searchParams.get('codes') || '').trim();
  if (!raw) throw new HttpError(400, '请提供基金代码');
  const parts = raw.split(',').map((code) => code.trim()).filter(Boolean);
  if (!parts.length) throw new HttpError(400, '请提供基金代码');
  if (parts.length > MAX_QUERY) throw new HttpError(400, `一次最多查询 ${MAX_QUERY} 只基金`);
  const invalid = parts.find((code) => !isFundCode(code));
  if (invalid) throw new HttpError(400, `基金代码格式不正确：${invalid}（应为 6 位数字）`);
  const codes = [...new Set(parts)];

  const { byCode, error } = await fetchSinaValuations(codes, true);
  if (error) throw new HttpError(502, error.startsWith('新浪估值') ? error : `新浪估值获取失败：${error}`);
  sendJson(res, 200, {
    generatedAt: new Date().toISOString(),
    codes,
    valuations: [...byCode.values()],
    missing: codes.filter((code) => !byCode.has(code)),
  });
}

const GROWTH_DEFAULT_PAGE_SIZE = 30;
const GROWTH_MAX_PAGE_SIZE = 100;

/**
 * 按需返回 AI 秒懂兜底摘要：仅当用户点开“AI 秒懂”时才请求上游，
 * 避免全量加载时为每只没有持仓 AI 摘要的基金多发一次请求。
 */
async function handleFundAi(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');

  let interpretation;
  try {
    interpretation = await fetchUpstream(
      'fundInterpretationV2',
      { fundCode: code },
      { ttl: AI_TTL_MS },
    );
  } catch (err) {
    const message = err?.message || '未知错误';
    throw new HttpError(
      502,
      message.startsWith('AI基金解读') ? message : `AI 基金解读获取失败：${message}`,
    );
  }
  if (!interpretation || typeof interpretation !== 'object' || interpretation.success === false) {
    throw new HttpError(502, 'AI 基金解读返回内容无效');
  }

  const aiSummary = extractFundInterpretation(interpretation);
  // 命中后写回快照，后续 /api/funds 与再次点击都不再重复请求。
  const previous = fundStates.get(code);
  if (previous?.row && aiSummary) previous.row.aiSummary = aiSummary;
  sendJson(res, 200, { code, aiSummary });
}

async function handleFundGrowthHistory(req, res, url, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const rawPage = url.searchParams.get('page');
  const rawSize = url.searchParams.get('pageSize');
  const page = rawPage === null || rawPage === '' ? 1 : Number(rawPage);
  const pageSize = rawSize === null || rawSize === '' ? GROWTH_DEFAULT_PAGE_SIZE : Number(rawSize);
  if (!Number.isInteger(page) || page < 1 || page > 10000) throw new HttpError(400, '页码应为正整数');
  if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > GROWTH_MAX_PAGE_SIZE) {
    throw new HttpError(400, `每页数量应为 1–${GROWTH_MAX_PAGE_SIZE} 的整数`);
  }

  let data;
  try {
    data = await fetchUpstream('fundMNHisNetList', { FCODE: code, pageIndex: page, pagesize: pageSize });
  } catch (err) {
    const message = err?.message || '未知错误';
    throw new HttpError(502, message.startsWith('历史净值') ? message : `历史净值获取失败：${message}`);
  }

  const rows = extractDailyHistory(data);
  const reported = num(data?.TotalCount);
  const totalCount = reported !== null ? reported : rows.length;
  const hasMore = rows.length > 0 && page * pageSize < totalCount;
  sendJson(res, 200, { code, page, pageSize, totalCount, hasMore, rows });
}

async function handleFundPerformance(req, res, url, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const range = String(
    url.searchParams.get('range') || DEFAULT_PERFORMANCE_RANGE,
  ).trim();
  if (!PERFORMANCE_RANGES.includes(range)) {
    throw new HttpError(400, '走势区间不正确');
  }
  const indexCode = String(url.searchParams.get('indexCode') || '000300').trim();
  if (!/^\d{6}$/.test(indexCode)) throw new HttpError(400, '对比指数代码格式不正确');
  const startDate = startDateForRange(range);
  const key = `${code}|${range}|${indexCode}`;

  const hit = performanceCache.get(key);
  if (hit && hit.expiresAt > Date.now()) {
    return sendJson(res, 200, { ...hit.value, cached: true });
  }

  let task = performanceInflight.get(key);
  if (!task) {
    task = (async () => {
      let payload;
      try {
        payload = await tiantian.getFundPerformance({
          code,
          indexCode,
          startDate: startDate || '',
          pointCount: PERFORMANCE_POINT_COUNT,
        });
      } catch (err) {
        const message = err?.message || '未知错误';
        throw new HttpError(
          502,
          message.startsWith('累计收益') ? message : `累计收益获取失败：${message}`,
        );
      }
      let normalized;
      try {
        normalized = normalizeFundPerformance(payload, {
          code,
          range,
          indexCode,
          startDate: startDate || '',
        });
      } catch (err) {
        throw new HttpError(
          502,
          err?.message?.startsWith('累计收益')
            ? err.message
            : `累计收益获取失败：${err?.message || '未知错误'}`,
        );
      }
      setPerformanceCache(key, normalized);
      return normalized;
    })();
    performanceInflight.set(key, task);
    task.finally(() => {
      if (performanceInflight.get(key) === task) performanceInflight.delete(key);
    }).catch(() => {});
  }

  try {
    const data = await task;
    sendJson(res, 200, { ...data, cached: false });
  } catch (err) {
    throw err instanceof HttpError
      ? err
      : new HttpError(502, err?.message || '累计收益获取失败');
  }
}

async function handleSearch(req, res, url) {
  const query = String(url.searchParams.get('q') || '').trim();
  if (!query) return sendJson(res, 200, { results: [] });
  if (query.length > 40) throw new HttpError(400, '搜索关键词过长');

  let data;
  try {
    data = await fetchUpstream('fundSearch', { key: query, m: 1 }, { ttl: 60 * 1000 });
  } catch (err) {
    const message = err?.message || '未知错误';
    throw new HttpError(502, message.startsWith('基金搜索') ? message : `基金搜索失败：${message}`);
  }

  const list = Array.isArray(data?.Datas) ? data.Datas : [];
  const results = [];
  for (const item of list) {
    const code = String(item?.CODE || item?._id || '').trim();
    if (!isFundCode(code) || results.some((r) => r.code === code)) continue;
    const fundBase = item?.FundBaseInfo || {};
    results.push({
      code,
      name: item?.NAME || fundBase.SHORTNAME || '',
      type: fundBase.FTYPE || '',
      company: fundBase.JJGS || '',
      inWatchlist: watchlistStore.get().includes(code),
    });
    if (results.length >= 8) break;
  }
  sendJson(res, 200, { results });
}

async function handleStocks(req, res, url) {
  const raw = String(url.searchParams.get('codes') || '').trim();
  if (!raw) throw new HttpError(400, '请提供股票代码');
  const parts = raw
    .split(',')
    .map((code) => code.trim())
    .filter(Boolean);
  if (!parts.length) throw new HttpError(400, '请提供股票代码');
  if (parts.length > MAX_STOCK_QUERY) {
    throw new HttpError(400, `一次最多查询 ${MAX_STOCK_QUERY} 只股票`);
  }
  const invalid = parts.find((code) => !isStockCode(code));
  if (invalid) throw new HttpError(400, `股票代码格式不正确：${invalid}（应为 5–6 位数字）`);
  const codes = [...new Set(parts)];

  let data;
  try {
    // 实时行情不读取服务端缓存，每次打开持仓弹窗都会重新请求腾讯行情。
    data = await fetchUpstream('myQQStock', { codes: codes.join(',') }, { force: true, ttl: 5000 });
  } catch (err) {
    const message = err?.message || '未知错误';
    throw new HttpError(502, message.startsWith('腾讯行情') ? message : `腾讯行情获取失败：${message}`);
  }
  if (!data || data.code !== 0) {
    throw new HttpError(502, `腾讯行情获取失败：${data?.msg || '上游返回异常'}`);
  }

  const requested = new Set(codes);
  const seen = new Set();
  const quotes = [];
  for (const item of Array.isArray(data.data) ? data.data : []) {
    const code = String(item?.code || '').trim();
    if (!requested.has(code) || seen.has(code)) continue;
    seen.add(code);
    quotes.push({
      code,
      name: typeof item?.name === 'string' ? item.name : '',
      current: num(item?.current),
      changeAmt: num(item?.changeAmt),
      changePct: num(item?.changePct),
      time: typeof item?.time === 'string' && item.time ? item.time : null,
    });
  }

  sendJson(res, 200, {
    generatedAt: new Date().toISOString(),
    codes,
    quotes,
  });
}

async function handleWatchlistAdd(req, res) {
  const body = await readJsonBody(req);
  let incoming = [];
  if (Array.isArray(body.codes)) incoming = body.codes;
  else if (body.code !== undefined) incoming = [body.code];
  else throw new HttpError(400, '请提供基金代码');

  incoming = [...new Set(incoming.map((value) => String(value ?? '').trim()).filter(Boolean))];
  if (!incoming.length) throw new HttpError(400, '请提供基金代码');
  for (const code of incoming) {
    if (!isFundCode(code)) throw new HttpError(400, `基金代码格式不正确：${code}（应为 6 位数字）`);
  }
  if (incoming.length > MAX_WATCHLIST) {
    throw new HttpError(400, `一次最多添加 ${MAX_WATCHLIST} 只基金`);
  }

  let added = [];
  let existing = [];
  // 在存储队列内重新判定和检查上限，避免并发添加产生重复项或超出上限。
  const saved = await watchlistStore.update((draft) => {
    existing = incoming.filter((code) => draft.includes(code));
    added = incoming.filter((code) => !draft.includes(code));
    if (draft.length + added.length > MAX_WATCHLIST) {
      throw new HttpError(400, `自选列表最多保存 ${MAX_WATCHLIST} 只基金，当前已有 ${draft.length} 只`);
    }
    draft.push(...added);
  });
  sendJson(res, 200, { codes: saved, added, existing });
}

async function handleWatchlistRemove(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  let existed = false;
  const saved = await watchlistStore.update((draft) => {
    const index = draft.indexOf(code);
    existed = index !== -1;
    if (existed) draft.splice(index, 1);
  });
  const linked = await clearRecords([code]);
  const cleared = {
    purchases: linked.purchases.length > 0,
    marks: linked.marks.length > 0,
    note: linked.notes.length > 0,
    sector: linked.sectors.length > 0,
  };
  fundStates.delete(code);
  sendJson(res, 200, {
    codes: saved,
    removed: existed ? [code] : [],
    cleared,
  });
}

async function handleWatchlistBatchRemove(req, res) {
  const body = await readJsonBody(req);
  const incoming = Array.isArray(body.codes) ? body.codes : [];
  const codes = [
    ...new Set(incoming.map((value) => String(value ?? '').trim()).filter(Boolean)),
  ];
  if (!codes.length) throw new HttpError(400, '请提供要移除的基金代码');
  if (codes.length > MAX_QUERY) {
    throw new HttpError(400, `一次最多移除 ${MAX_QUERY} 只基金`);
  }
  for (const code of codes) {
    if (!isFundCode(code)) {
      throw new HttpError(400, `基金代码格式不正确：${code}（应为 6 位数字）`);
    }
  }

  let removed = [];
  const saved = await watchlistStore.update((draft) => {
    removed = draft.filter((code) => codes.includes(code));
    if (!removed.length) return undefined;
    return draft.filter((code) => !codes.includes(code));
  });
  const cleared = await clearRecords(codes);
  for (const code of codes) fundStates.delete(code);
  sendJson(res, 200, { codes: saved, removed, cleared });
}

async function handleFundRank(req, res, url) {
  let query;
  try {
    query = parseRankQuery(url.searchParams);
  } catch (err) {
    if (err instanceof RankQueryError) throw new HttpError(400, err.message);
    throw err;
  }
  try {
    const data = await rankClient.getRank(query);
    sendJson(res, 200, data);
  } catch (err) {
    console.error(new Date().toISOString(), '基金排行上游请求失败', {
      query,
      message: err?.message,
      cause: err?.cause?.code || err?.cause?.message,
    });
    sendJson(res, 502, {
      error:
        err instanceof RankUpstreamError
          ? err.message
          : '基金排行数据暂时不可用，请稍后重试',
    });
  }
}

async function handleFundTypes(req, res, url) {
  const refreshText = url.searchParams.get('refresh');
  const refresh =
    refreshText !== null && ['1', 'true', 'yes', 'on'].includes(refreshText.toLowerCase());
  try {
    sendJson(res, 200, await fundTypeClient.getTypes({ refresh }));
  } catch (err) {
    console.error(new Date().toISOString(), '基金类型字典请求失败', {
      message: err?.message,
      cause: err?.cause?.code || err?.cause?.message,
    });
    sendJson(res, 502, {
      error:
        err instanceof FundTypeUpstreamError
          ? err.message
          : '基金类型数据暂时不可用，请稍后重试',
    });
  }
}

async function handleApi(req, res, url, pathname) {
  if (pathname === '/api/health') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return sendJson(res, 200, {
      ok: true,
      dataSource: 'tiantian-direct',
      upstream: Object.keys(UPSTREAM_CALLS),
      autoRefresh: {
        enabled: AUTO_REFRESH,
        timeZone: 'Asia/Shanghai',
        checkTimes: [...AUTO_CHECK_TIMES].sort(),
        running: schedulerRunning,
        lastSlot: schedulerLastSlot,
        lastRunAt: schedulerLastRunAt,
        lastChecked: schedulerLastChecked,
      },
      time: new Date().toISOString(),
    });
  }

  if (pathname === '/api/funds') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleFunds(req, res, url);
  }

  if (pathname === '/api/fund-rank') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleFundRank(req, res, url);
  }

  if (pathname === '/api/fund-types') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleFundTypes(req, res, url);
  }

  const performanceMatch = /^\/api\/funds\/([^/]+)\/performance$/.exec(pathname);
  if (performanceMatch) {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleFundPerformance(req, res, url, performanceMatch[1]);
  }

  const growthMatch = /^\/api\/funds\/([^/]+)\/growth$/.exec(pathname);
  if (growthMatch) {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleFundGrowthHistory(req, res, url, growthMatch[1]);
  }

  const aiMatch = /^\/api\/funds\/([^/]+)\/ai$/.exec(pathname);
  if (aiMatch) {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleFundAi(req, res, aiMatch[1]);
  }

  if (pathname === '/api/search') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleSearch(req, res, url);
  }

  if (pathname === '/api/stocks') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleStocks(req, res, url);
  }

  if (pathname === '/api/valuation') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleValuation(req, res, url);
  }

  if (pathname === '/api/purchases') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return sendJson(res, 200, { purchases: purchaseStore.get() });
  }

  const purchaseMatch = /^\/api\/purchases\/([^/]+)$/.exec(pathname);
  if (purchaseMatch) {
    if (req.method === 'PUT') return handlePurchasePut(req, res, purchaseMatch[1]);
    if (req.method === 'DELETE') return handlePurchaseDelete(req, res, purchaseMatch[1]);
    if (req.method === 'GET') {
      const code = purchaseMatch[1];
      if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
      return sendJson(res, 200, { code, purchase: purchaseStore.get()[code] || null });
    }
    throw new HttpError(405, '不支持的请求方法');
  }

  if (pathname === '/api/marks') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return sendJson(res, 200, { marks: markStore.get() });
  }

  const marksMatch = /^\/api\/marks\/([^/]+)$/.exec(pathname);
  if (marksMatch) {
    if (req.method === 'PUT') return handleMarksPut(req, res, marksMatch[1]);
    if (req.method === 'DELETE') return handleMarksDelete(req, res, marksMatch[1]);
    if (req.method === 'GET') {
      const code = marksMatch[1];
      if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
      return sendJson(res, 200, { code, marks: markStore.get()[code] || [] });
    }
    throw new HttpError(405, '不支持的请求方法');
  }

  if (pathname === '/api/notes') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return sendJson(res, 200, { notes: noteStore.get() });
  }

  const notesMatch = /^\/api\/notes\/([^/]+)$/.exec(pathname);
  if (notesMatch) {
    if (req.method === 'PUT') return handleNotePut(req, res, notesMatch[1]);
    if (req.method === 'DELETE') return handleNoteDelete(req, res, notesMatch[1]);
    if (req.method === 'GET') {
      const code = notesMatch[1];
      if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
      return sendJson(res, 200, { code, note: noteStore.get()[code] || null });
    }
    throw new HttpError(405, '不支持的请求方法');
  }

  if (pathname === '/api/sectors') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return sendJson(res, 200, { sectors: sectorStore.get() });
  }

  const sectorMatch = /^\/api\/sectors\/([^/]+)$/.exec(pathname);
  if (sectorMatch) {
    if (req.method === 'PUT') return handleSectorPut(req, res, sectorMatch[1]);
    if (req.method === 'DELETE') return handleSectorDelete(req, res, sectorMatch[1]);
    if (req.method === 'GET') {
      const code = sectorMatch[1];
      if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
      return sendJson(res, 200, { code, sector: sectorStore.get()[code] || null });
    }
    throw new HttpError(405, '不支持的请求方法');
  }

  if (pathname === '/api/watchlist') {
    if (req.method === 'GET') {
      return sendJson(res, 200, { codes: watchlistStore.get(), max: MAX_WATCHLIST });
    }
    if (req.method === 'POST') return handleWatchlistAdd(req, res);
    throw new HttpError(405, '不支持的请求方法');
  }

  if (pathname === '/api/watchlist/batch-remove') {
    if (req.method !== 'POST') throw new HttpError(405, '不支持的请求方法');
    return handleWatchlistBatchRemove(req, res);
  }

  const match = /^\/api\/watchlist\/([^/]+)$/.exec(pathname);
  if (match) {
    if (req.method !== 'DELETE') throw new HttpError(405, '不支持的请求方法');
    return handleWatchlistRemove(req, res, match[1]);
  }

  throw new HttpError(404, '接口不存在');
}

// ---------------------------------------------------------------------------
// 静态资源
// ---------------------------------------------------------------------------

async function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new HttpError(405, '不支持的请求方法');
  }

  // pathname 已由 handleRequest 解码一次，这里不再重复解码
  if (pathname.includes('\0')) throw new HttpError(400, '无效的路径');

  let filePath = path.resolve(PUBLIC_DIR, `.${pathname === '/' ? '/index.html' : pathname}`);
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    throw new HttpError(403, '禁止访问');
  }

  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    throw new HttpError(404, '页面不存在');
  }
  if (stat.isDirectory()) {
    filePath = path.join(filePath, 'index.html');
    try {
      stat = await fsp.stat(filePath);
    } catch {
      throw new HttpError(404, '页面不存在');
    }
  }

  const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, {
    ...SECURITY_HEADERS,
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': 'no-store',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath)
    .on('error', (err) => {
      logError('读取静态文件失败', filePath, err);
      res.destroy(err);
    })
    .pipe(res);
}

async function handleRequest(req, res) {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    throw new HttpError(400, '无效的请求地址');
  }

  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    throw new HttpError(400, '无效的路径');
  }

  if (pathname.startsWith('/api/')) {
    await handleApi(req, res, url, pathname);
    return;
  }
  await serveStatic(req, res, pathname);
}

function createServer() {
  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      const status = err instanceof HttpError ? err.status : 500;
      const storageFailure = err instanceof StorageError;
      if (status >= 500) logError('请求处理失败', req.method, req.url, err);
      if (res.headersSent) {
        res.destroy();
        return;
      }
      sendJson(res, status, {
        // 写盘失败时返回真实原因，不能只告诉前端笼统的 500；底层 err/cause 仅写日志。
        error: storageFailure ? SAVE_ERROR_MESSAGE : status >= 500 ? '服务器内部错误' : err.message,
      });
    });
  });
  server.requestTimeout = 120000;
  server.headersTimeout = 30000;
  return server;
}

async function start() {
  await loadWatchlist();
  await loadPurchases();
  await loadMarks();
  await loadNotes();
  await loadSectors();
  const server = createServer();
  server.listen(PORT, HOST, () => {
    console.log(`基金数据看板已启动：http://${HOST}:${PORT}`);
  console.log('数据来源：内置直连（已迁入 TiantianFundApi 的 7 个数据接口，无需先启动 3000 端口）');
  const currentWatchlist = watchlistStore.get();
  console.log(
      `自选基金 ${currentWatchlist.length} 只，购买记录 ${Object.keys(purchaseStore.get()).length} 只，标记 ${Object.keys(markStore.get()).length} 只，备注 ${Object.keys(noteStore.get()).length} 只，板块分类设置 ${Object.keys(sectorStore.get()).length} 只，缓存 ${Math.round(CACHE_TTL_MS / 1000)} 秒`,
  );
  });
  startScheduler();
  const shutdown = (signal) => {
    console.log(`\n收到 ${signal}，正在关闭…`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  return server;
}

if (require.main === module) {
  start().catch((err) => {
    logError('启动失败', err);
    process.exit(1);
  });
}

module.exports = { createServer, start, fetchUpstream, fetchFundRow, DEFAULT_CODES };
