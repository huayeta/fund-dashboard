'use strict';

const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

const {
  buildRow,
  extractBondDuration,
  extractDailyHistory,
  extractFundInterpretation,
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

const PORT = Number(process.env.PORT || 5180);
const HOST = process.env.HOST || '127.0.0.1';
const CACHE_TTL_MS = Number(process.env.CACHE_TTL_MS || 5 * 60 * 1000);
const OVERVIEW_TTL_MS = Number(process.env.OVERVIEW_TTL_MS || 6 * 60 * 60 * 1000);
const POSITION_TTL_MS = Number(process.env.POSITION_TTL_MS || 24 * 60 * 60 * 1000);
const AI_TTL_MS = Number(process.env.AI_TTL_MS || 6 * 60 * 60 * 1000);
const DURATION_TTL_MS = Number(process.env.DURATION_TTL_MS || 30 * 60 * 1000);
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
const UPSTREAM_CALLS = Object.freeze({
  jjxqy1_2: tiantian.getFundOverview, // 基金概况、阶段涨幅、特色数据
  jjxqy2: tiantian.getFundPosition, // 持仓与资产配置
  fundMNHisNetList: tiantian.getFundHistory, // 历史净值
  fundSearch: tiantian.searchFunds, // 基金搜索联想
  bondDuration: tiantian.getBondDuration, // 债券久期
  myQQStock: tiantian.getStockQuotes, // 腾讯股票行情（批量实时涨跌）
  mySinaFundValuation: tiantian.getSinaFundValuations, // 新浪基金估值（批量）
  fundInterpretationV2: tiantian.getFundInterpretation, // AI 秒懂基金兜底
});

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const DATA_DIR = path.resolve(__dirname, 'data');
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
// 每只基金最近一次历史净值日期，以及最近一次完成概况+持仓全量刷新的日期。
const fundStates = new Map();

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

function navCheckWindowOpen(now = new Date()) {
  const dateKey = holidayCalendar.dateKeyInTimeZone(now);
  const weekday = new Date(`${dateKey}T12:00:00+08:00`).getUTCDay();
  if (weekday < 1 || weekday > 5) return false;
  const timeKey = holidayCalendar.timeKeyInTimeZone(now);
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

async function fetchFundRow(code, mode = 'auto', expectedNavDate = null) {
  const forceAll = mode === 'force';
  const checkNow = mode === 'smart';
  const previous = fundStates.get(code) || null;
  const now = new Date();
  const today = holidayCalendar.dateKeyInTimeZone(now);
  if (
    mode !== 'force' &&
    previous?.row &&
    previous.fullRefreshNavDate &&
    previous.fullRefreshNavDate === previous.observedNavDate &&
    (previous.fullRefreshNavDate === today ||
      (!navCheckWindowOpen(now) &&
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
  const warnings = [];
  const historyParams = {
    FCODE: code,
    pageIndex: 1,
    pagesize: HISTORY_PAGE_SIZE,
  };

  let history = null;
  let historyFresh = false;
  let historyError = null;
  try {
    history = await fetchUpstream('fundMNHisNetList', historyParams, {
      force: forceAll || checkNow,
    });
    historyFresh = true;
  } catch (err) {
    historyError = err;
    try {
      history = await fetchUpstream('fundMNHisNetList', historyParams);
    } catch {
      history = null;
    }
  }

  const navDate = latestHistoryDate(history);
  const needsFullRefresh =
    forceAll ||
    !previous ||
    (navDate !== null && navDate !== previous.fullRefreshNavDate);
  const fundOptions = { force: needsFullRefresh };
  const settled = await Promise.allSettled([
    fetchUpstream('jjxqy1_2', { fcode: code }, {
      ...fundOptions,
      ttl: OVERVIEW_TTL_MS,
    }),
    fetchUpstream('jjxqy2', { fcode: code }, {
      ...fundOptions,
      ttl: POSITION_TTL_MS,
    }),
  ]);

  const unwrap = (result, label) => {
    if (result.status === 'fulfilled') return result.value;
    const reason = result.reason?.message || '未知错误';
    warnings.push(reason.startsWith(label) ? reason : `${label}获取失败：${reason}`);
    return null;
  };

  if (historyError) {
    const reason = historyError.message || '未知错误';
    warnings.push(reason.startsWith('历史净值') ? reason : `历史净值获取失败：${reason}`);
  }

  const overview = unwrap(settled[0], '基金概况');
  const position = unwrap(settled[1], '持仓配置');

  if (overview && overview.success === false) {
    warnings.push(`基金概况返回异常${overview.firstError ? `：${overview.firstError}` : ''}`);
  }
  if (position && position.success === false) {
    warnings.push(`持仓配置返回异常${position.firstError ? `：${position.firstError}` : ''}`);
  }
  if (history && history.ErrCode !== undefined && Number(history.ErrCode) !== 0) {
    warnings.push(`历史净值返回异常${history.ErrMsg ? `：${history.ErrMsg}` : ''}`);
  }

  let row;
  try {
    row = buildRow(code, { overview, position, history, warnings });
  } catch (err) {
    logError(`解析基金 ${code} 失败`, err);
    warnings.push('数据解析失败，已保留基础信息');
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
    try {
      const duration = await fetchUpstream(
        'bondDuration',
        { code, choiceFilter: `(SECURITY_CODE="${code}")` },
        {
          force: forceAll || needsFullRefresh,
          ttl: DURATION_TTL_MS,
        },
      );
      row.bondDuration = extractBondDuration(duration);
    } catch {
      // 久期是可选补充数据；失败时保持 null，不影响基金主数据。
    }
  }
  if (!row.aiSummary) {
    try {
      const interpretation = await fetchUpstream(
        'fundInterpretationV2',
        { fundCode: code },
        {
          force: forceAll || needsFullRefresh,
          ttl: AI_TTL_MS,
        },
      );
      row.aiSummary = extractFundInterpretation(interpretation);
    } catch {
      // AI 解读是可选补充数据；失败时保持 null，不影响基金主数据。
    }
  }
  row.warnings = warnings;

  const overviewOk = settled[0].status === 'fulfilled';
  const positionOk = settled[1].status === 'fulfilled';
  const fullyRefreshed =
    needsFullRefresh && historyFresh && overviewOk && positionOk;
  const snapshotOk = historyFresh && overviewOk && positionOk;
  const navUpdated = Boolean(
    navDate && (!previous || navDate !== previous.observedNavDate),
  );
  if (navDate) {
    fundStates.set(code, {
      observedNavDate: navDate,
      fullRefreshNavDate: fullyRefreshed
        ? navDate
        : previous?.fullRefreshNavDate || null,
      row: snapshotOk ? { ...row } : previous?.row || null,
    });
  } else if (previous) {
    fundStates.set(code, previous);
  }

  return {
    row,
    meta: {
      code,
      navDate,
      navUpdated,
      fullyRefreshed,
      cached: false,
      error: Boolean(historyError && !history),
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

  const codes = [...watchlist].filter(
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

let watchlist = [...DEFAULT_CODES];
let persistChain = Promise.resolve();

async function loadWatchlist() {
  try {
    const raw = await fsp.readFile(WATCHLIST_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.codes)) {
      watchlist = normalizeCodes(parsed.codes);
    }
  } catch (err) {
    if (err.code !== 'ENOENT') logError('读取自选列表失败，将使用默认列表', err);
    watchlist = normalizeCodes(DEFAULT_CODES);
    await saveWatchlist();
  }
}

function saveWatchlist() {
  const snapshot = `${JSON.stringify({ codes: watchlist }, null, 2)}\n`;
  persistChain = persistChain
    .then(async () => {
      await fsp.mkdir(DATA_DIR, { recursive: true });
      await fsp.writeFile(WATCHLIST_FILE, snapshot, 'utf8');
    })
    .catch((err) => logError('写入自选列表失败', err));
  return persistChain;
}

// ---------------------------------------------------------------------------
// 购买记录持久化（日期只存本地，不参与上游请求）
// ---------------------------------------------------------------------------

let purchases = Object.create(null);
let purchasePersistChain = Promise.resolve();

async function loadPurchases() {
  try {
    const raw = await fsp.readFile(PURCHASES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    purchases = normalizePurchases(parsed?.purchases ?? parsed);
  } catch (err) {
    if (err.code !== 'ENOENT') logError('读取购买记录失败，将使用空记录', err);
    purchases = Object.create(null);
  }
}

function savePurchases() {
  const snapshot = serializePurchases(purchases);
  purchasePersistChain = purchasePersistChain
    .then(async () => {
      await fsp.mkdir(DATA_DIR, { recursive: true });
      await fsp.writeFile(PURCHASES_FILE, snapshot, 'utf8');
    })
    .catch((err) => logError('写入购买记录失败', err));
  return purchasePersistChain;
}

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

  if (!entry.entries.length) delete purchases[code];
  else purchases[code] = entry;
  await savePurchases();
  sendJson(res, 200, { code, purchase: purchases[code] || null });
}

async function handlePurchaseDelete(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const existed = Boolean(purchases[code]);
  delete purchases[code];
  if (existed) await savePurchases();
  sendJson(res, 200, { code, purchase: null, removed: existed });
}

// ---------------------------------------------------------------------------
// 基金 emoji 标记持久化
// ---------------------------------------------------------------------------

let fundMarks = Object.create(null);
let marksPersistChain = Promise.resolve();

async function loadMarks() {
  try {
    const raw = await fsp.readFile(MARKS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    fundMarks = normalizeMarkMap(parsed?.marks ?? parsed);
  } catch (err) {
    if (err.code !== 'ENOENT') logError('读取基金标记失败，将使用空标记', err);
    fundMarks = Object.create(null);
  }
}

function saveMarks() {
  const snapshot = serializeMarks(fundMarks);
  marksPersistChain = marksPersistChain
    .then(async () => {
      await fsp.mkdir(DATA_DIR, { recursive: true });
      await fsp.writeFile(MARKS_FILE, snapshot, 'utf8');
    })
    .catch((err) => logError('写入基金标记失败', err));
  return marksPersistChain;
}

async function handleMarksPut(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const body = await readJsonBody(req);
  const list = normalizeMarks(body?.marks);
  if (list.length) fundMarks[code] = list;
  else delete fundMarks[code];
  await saveMarks();
  sendJson(res, 200, { code, marks: fundMarks[code] || [] });
}

async function handleMarksDelete(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const existed = Boolean(fundMarks[code]);
  delete fundMarks[code];
  if (existed) await saveMarks();
  sendJson(res, 200, { code, marks: [], removed: existed });
}

// ---------------------------------------------------------------------------
// 基金备注持久化
// ---------------------------------------------------------------------------

let fundNotes = Object.create(null);
let notesPersistChain = Promise.resolve();

async function loadNotes() {
  try {
    const raw = await fsp.readFile(NOTES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    fundNotes = normalizeNotes(parsed?.notes ?? parsed);
  } catch (err) {
    if (err.code !== 'ENOENT') logError('读取基金备注失败，将使用空备注', err);
    fundNotes = Object.create(null);
  }
}

function saveNotes() {
  const snapshot = serializeNotes(fundNotes);
  notesPersistChain = notesPersistChain
    .then(async () => {
      await fsp.mkdir(DATA_DIR, { recursive: true });
      await fsp.writeFile(NOTES_FILE, snapshot, 'utf8');
    })
    .catch((err) => logError('写入基金备注失败', err));
  return notesPersistChain;
}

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
  if (note) fundNotes[code] = note;
  else delete fundNotes[code];
  await saveNotes();
  sendJson(res, 200, { code, note: fundNotes[code] || null });
}

async function handleNoteDelete(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const existed = Boolean(fundNotes[code]);
  delete fundNotes[code];
  if (existed) await saveNotes();
  sendJson(res, 200, { code, note: null, removed: existed });
}

// ---------------------------------------------------------------------------
// 板块分类手动覆盖持久化
// ---------------------------------------------------------------------------

let sectorOverrides = Object.create(null);
let sectorsPersistChain = Promise.resolve();

async function loadSectors() {
  try {
    const raw = await fsp.readFile(SECTORS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    sectorOverrides = normalizeSectors(parsed?.sectors ?? parsed);
  } catch (err) {
    if (err.code !== 'ENOENT') logError('读取板块分类覆盖失败，将使用自动归类', err);
    sectorOverrides = Object.create(null);
  }
}

function saveSectors() {
  const snapshot = serializeSectors(sectorOverrides);
  sectorsPersistChain = sectorsPersistChain
    .then(async () => {
      await fsp.mkdir(DATA_DIR, { recursive: true });
      await fsp.writeFile(SECTORS_FILE, snapshot, 'utf8');
    })
    .catch((err) => logError('写入板块分类覆盖失败', err));
  return sectorsPersistChain;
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
  if (sector) sectorOverrides[code] = sector;
  else delete sectorOverrides[code];
  await saveSectors();
  sendJson(res, 200, { code, sector: sectorOverrides[code] || null });
}

async function handleSectorDelete(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const existed = Boolean(sectorOverrides[code]);
  delete sectorOverrides[code];
  if (existed) await saveSectors();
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
    ? [...watchlist]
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
    row.purchase = purchases[row.code] || null;
    row.marks = fundMarks[row.code] || [];
    row.note = fundNotes[row.code] || null;
    row.sectorOverride = sectorOverrides[row.code] || null;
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
      inWatchlist: watchlist.includes(code),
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

  const existing = incoming.filter((code) => watchlist.includes(code));
  const added = incoming.filter((code) => !watchlist.includes(code));
  if (watchlist.length + added.length > MAX_WATCHLIST) {
    throw new HttpError(400, `自选列表最多保存 ${MAX_WATCHLIST} 只基金，当前已有 ${watchlist.length} 只`);
  }

  watchlist = [...watchlist, ...added];
  if (added.length) await saveWatchlist();
  sendJson(res, 200, { codes: watchlist, added, existing });
}

async function handleWatchlistRemove(req, res, code) {
  if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
  const removed = watchlist.includes(code);
  if (removed) {
    watchlist = watchlist.filter((item) => item !== code);
    await saveWatchlist();
  }

  const cleared = {
    purchases: Boolean(purchases[code]),
    marks: Boolean(fundMarks[code]),
    note: Boolean(fundNotes[code]),
    sector: Boolean(sectorOverrides[code]),
  };
  delete purchases[code];
  delete fundMarks[code];
  delete fundNotes[code];
  delete sectorOverrides[code];
  fundStates.delete(code);

  const writes = [];
  if (cleared.purchases) writes.push(savePurchases());
  if (cleared.marks) writes.push(saveMarks());
  if (cleared.note) writes.push(saveNotes());
  if (cleared.sector) writes.push(saveSectors());
  if (writes.length) await Promise.all(writes);

  sendJson(res, 200, {
    codes: watchlist,
    removed: removed ? [code] : [],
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

  const removed = codes.filter((code) => watchlist.includes(code));
  if (removed.length) {
    watchlist = watchlist.filter((code) => !codes.includes(code));
    await saveWatchlist();
  }

  const cleared = { purchases: [], marks: [], notes: [], sectors: [] };
  for (const code of codes) {
    if (purchases[code]) {
      delete purchases[code];
      cleared.purchases.push(code);
    }
    if (fundMarks[code]) {
      delete fundMarks[code];
      cleared.marks.push(code);
    }
    if (fundNotes[code]) {
      delete fundNotes[code];
      cleared.notes.push(code);
    }
    if (sectorOverrides[code]) {
      delete sectorOverrides[code];
      cleared.sectors.push(code);
    }
    fundStates.delete(code);
  }
  const writes = [];
  if (cleared.purchases.length) writes.push(savePurchases());
  if (cleared.marks.length) writes.push(saveMarks());
  if (cleared.notes.length) writes.push(saveNotes());
  if (cleared.sectors.length) writes.push(saveSectors());
  if (writes.length) await Promise.all(writes);

  sendJson(res, 200, { codes: watchlist, removed, cleared });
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

  const growthMatch = /^\/api\/funds\/([^/]+)\/growth$/.exec(pathname);
  if (growthMatch) {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return handleFundGrowthHistory(req, res, url, growthMatch[1]);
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
    return sendJson(res, 200, { purchases });
  }

  const purchaseMatch = /^\/api\/purchases\/([^/]+)$/.exec(pathname);
  if (purchaseMatch) {
    if (req.method === 'PUT') return handlePurchasePut(req, res, purchaseMatch[1]);
    if (req.method === 'DELETE') return handlePurchaseDelete(req, res, purchaseMatch[1]);
    if (req.method === 'GET') {
      const code = purchaseMatch[1];
      if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
      return sendJson(res, 200, { code, purchase: purchases[code] || null });
    }
    throw new HttpError(405, '不支持的请求方法');
  }

  if (pathname === '/api/marks') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return sendJson(res, 200, { marks: fundMarks });
  }

  const marksMatch = /^\/api\/marks\/([^/]+)$/.exec(pathname);
  if (marksMatch) {
    if (req.method === 'PUT') return handleMarksPut(req, res, marksMatch[1]);
    if (req.method === 'DELETE') return handleMarksDelete(req, res, marksMatch[1]);
    if (req.method === 'GET') {
      const code = marksMatch[1];
      if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
      return sendJson(res, 200, { code, marks: fundMarks[code] || [] });
    }
    throw new HttpError(405, '不支持的请求方法');
  }

  if (pathname === '/api/notes') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return sendJson(res, 200, { notes: fundNotes });
  }

  const notesMatch = /^\/api\/notes\/([^/]+)$/.exec(pathname);
  if (notesMatch) {
    if (req.method === 'PUT') return handleNotePut(req, res, notesMatch[1]);
    if (req.method === 'DELETE') return handleNoteDelete(req, res, notesMatch[1]);
    if (req.method === 'GET') {
      const code = notesMatch[1];
      if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
      return sendJson(res, 200, { code, note: fundNotes[code] || null });
    }
    throw new HttpError(405, '不支持的请求方法');
  }

  if (pathname === '/api/sectors') {
    if (req.method !== 'GET') throw new HttpError(405, '不支持的请求方法');
    return sendJson(res, 200, { sectors: sectorOverrides });
  }

  const sectorMatch = /^\/api\/sectors\/([^/]+)$/.exec(pathname);
  if (sectorMatch) {
    if (req.method === 'PUT') return handleSectorPut(req, res, sectorMatch[1]);
    if (req.method === 'DELETE') return handleSectorDelete(req, res, sectorMatch[1]);
    if (req.method === 'GET') {
      const code = sectorMatch[1];
      if (!isFundCode(code)) throw new HttpError(400, '基金代码格式不正确');
      return sendJson(res, 200, { code, sector: sectorOverrides[code] || null });
    }
    throw new HttpError(405, '不支持的请求方法');
  }

  if (pathname === '/api/watchlist') {
    if (req.method === 'GET') {
      return sendJson(res, 200, { codes: watchlist, max: MAX_WATCHLIST });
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
      if (status >= 500) logError('请求处理失败', req.method, req.url, err);
      if (res.headersSent) {
        res.destroy();
        return;
      }
      sendJson(res, status, {
        error: status >= 500 ? '服务器内部错误' : err.message,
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
    console.log(
      `自选基金 ${watchlist.length} 只，购买记录 ${Object.keys(purchases).length} 只，标记 ${Object.keys(fundMarks).length} 只，备注 ${Object.keys(fundNotes).length} 只，板块分类设置 ${Object.keys(sectorOverrides).length} 只，缓存 ${Math.round(CACHE_TTL_MS / 1000)} 秒`,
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
