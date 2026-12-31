'use strict';

/**
 * 把上游三个原始响应（基金概况 jjxqy1_2、持仓配置 jjxqy2、历史净值 fundMNHisNetList）
 * 加工成表格一行所需的纯数据对象。所有计算集中在这里，方便单测。
 */

const PERIOD_TITLES = Object.freeze({
  m1: 'Y', // 近 1 月
  m3: '3Y', // 近 3 月
  m6: '6Y', // 近 6 月
  y1: '1N', // 近 1 年
});

const PERIOD_MONTHS = Object.freeze({ m1: 1, m3: 3, m6: 6, y1: 12 });

/** 上游大量使用字符串数字，"--"、""、null 都表示缺失。 */
function num(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = String(value).trim();
  if (text === '' || text === '--' || text === '---' || text === 'null') return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

/** 上游文本字段清洗：把空字符串、"--" 等缺失值统一成空字符串。 */
function cleanText(value) {
  if (value === null || value === undefined) return '';
  const text = String(value).trim();
  return text === '--' || text === '---' || text === 'null' ? '' : text;
}

/**
 * 基金三类展示口径：QDII 优先按类型识别（即使股票有占比也归 QDII）；
 * 其余基金中资产配置股票占比大于 0 的归股基，其他（含占比为 0 或缺失）归债基。
 * 三类互斥且穷尽，便于前端按分类筛选。
 */
function classifyFundCategory(type, allocation) {
  if (/QDII/i.test(String(type ?? ''))) return 'qdii';
  const stock = num(allocation?.stock);
  const fund = num(allocation?.fund);
  if (
    allocation &&
    ((stock !== null && stock > 20) || (fund !== null && fund > 0))
  ) {
    return 'stock';
  }
  return 'bond';
}

function round(value, digits = 4) {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

/** 'YYYY-MM-DD' -> UTC 毫秒时间戳（避免本地时区把日期挪一天）。 */
function parseDateUTC(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''));
  if (!match) return NaN;
  return Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** 按自然月回退；遇到 3 月 31 日回退 1 个月这类情况收敛到当月最后一天。 */
function shiftMonthsUTC(ts, months) {
  const d = new Date(ts);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d.getTime();
}

/** 历史净值按日期升序整理（上游默认倒序，最新在前）。 */
function normalizeHistory(history) {
  const list = history && Array.isArray(history.Datas) ? history.Datas : [];
  return list
    .map((r) => ({
      date: typeof r?.FSRQ === 'string' ? r.FSRQ.slice(0, 10) : '',
      nav: num(r?.DWJZ),
      pct: num(r?.JZZZL),
    }))
    .filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** 历史净值响应按日期从新到旧整理成日涨跌幅列表，供弹窗表格和分页接口使用。 */
function extractDailyHistory(history) {
  return normalizeHistory(history)
    .map(({ date, pct }) => ({ date, pct }))
    .reverse();
}

/**
 * 最近 N 个交易日累计涨幅（%）。
 * rows 为日期升序：最近 N 天的日涨跌幅复利；任何一天缺失则退回
 * “最新单位净值 / N 个交易日前单位净值 - 1”（成立首日涨跌幅常为 "--"）。
 */
function compoundTradingDays(rows, days) {
  if (!Array.isArray(rows) || rows.length <= days || days <= 0) return null;
  const slice = rows.slice(-days);
  let factor = 1;
  let allValid = true;
  for (const r of slice) {
    if (r.pct === null) {
      allValid = false;
      break;
    }
    factor *= 1 + r.pct / 100;
  }
  if (allValid) return (factor - 1) * 100;
  const ref = rows[rows.length - days - 1];
  const last = rows[rows.length - 1];
  if (ref && last && ref.nav > 0 && last.nav > 0) return (last.nav / ref.nav - 1) * 100;
  return null;
}

/**
 * 从目标日期（含）之后到最新一天的累计涨幅（%）。
 * ref = 最后一个 date <= targetTs 的记录，区间为 (ref, latest]。
 */
function compoundSinceDate(rows, targetTs) {
  if (!Array.isArray(rows) || rows.length < 2 || !Number.isFinite(targetTs)) return null;
  let refIdx = -1;
  for (let i = 0; i < rows.length; i++) {
    const ts = parseDateUTC(rows[i].date);
    if (ts <= targetTs) refIdx = i;
    else break;
  }
  if (refIdx < 0 || refIdx >= rows.length - 1) return null;
  const ref = rows[refIdx];
  const last = rows[rows.length - 1];
  let factor = 1;
  let allValid = true;
  for (let i = refIdx + 1; i < rows.length; i++) {
    if (rows[i].pct === null) {
      allValid = false;
      break;
    }
    factor *= 1 + rows[i].pct / 100;
  }
  if (allValid) return (factor - 1) * 100;
  if (ref.nav > 0 && last.nav > 0) return (last.nav / ref.nav - 1) * 100;
  return null;
}

/**
 * 最近 N 个交易日日涨跌幅（%）的样本标准差（除以 N-1，未年化）。
 * rows 为日期升序；不足 N 条或窗口内任一天涨跌幅缺失时返回 null，避免用不完整样本给出误导性波动。
 */
function dailyReturnStdDev(rows, days = 90) {
  if (!Array.isArray(rows) || !Number.isInteger(days) || days < 2 || rows.length < days) return null;
  const window = rows.slice(-days);
  let sum = 0;
  for (const row of window) {
    if (row.pct === null || row.pct === undefined || !Number.isFinite(row.pct)) return null;
    sum += row.pct;
  }
  const mean = sum / days;
  let sumSquares = 0;
  for (const row of window) {
    const diff = row.pct - mean;
    sumSquares += diff * diff;
  }
  return Math.sqrt(sumSquares / (days - 1));
}

/**
 * 按自然月把日涨跌幅复利为月涨跌幅，返回最近 months 个月（升序）。
 * 只累计有数字的日涨跌幅；数据不足的月份可能只包含部分交易日。
 */
function monthlyReturnSeries(rows, months = 12) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const groups = new Map();
  for (const row of rows) {
    const month = typeof row.date === 'string' ? row.date.slice(0, 7) : '';
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    if (row.pct === null || row.pct === undefined || !Number.isFinite(row.pct)) continue;
    const group = groups.get(month) || { factor: 1, days: 0 };
    group.factor *= 1 + row.pct / 100;
    group.days += 1;
    groups.set(month, group);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-Math.max(1, months))
    .map(([month, group]) => ({
      month,
      pct: round((group.factor - 1) * 100, 2),
      days: group.days,
    }));
}

function streakSummary(rows) {
  if (!Array.isArray(rows) || !rows.length) return null;
  const last = rows[rows.length - 1];
  const lastPct = num(last?.pct);
  if (lastPct === null || lastPct === 0) return null;
  const direction = lastPct > 0 ? 'up' : 'down';
  let factor = 1;
  let days = 0;
  let startDate = last.date;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const point = rows[i];
    const pct = num(point?.pct);
    if (pct === null) break;
    if ((direction === 'up' && pct <= 0) || (direction === 'down' && pct >= 0)) break;
    factor *= 1 + pct / 100;
    days += 1;
    startDate = point.date;
  }
  if (!days) return null;
  return {
    direction,
    days,
    totalPct: round((factor - 1) * 100, 2),
    startDate,
    endDate: last.date,
  };
}

function extractAllocation(pos) {
  const byDate = pos && pos.fundAssetAllocationByDate;
  if (!byDate || typeof byDate !== 'object') return null;
  const dates = Object.keys(byDate)
    .filter((k) => Array.isArray(byDate[k]) && byDate[k].length > 0)
    .sort()
    .reverse();
  if (!dates.length) return null;
  const date = dates[0];
  const a = byDate[date][0] || {};
  const allocation = {
    date,
    stock: num(a.GP), // 股票占净值比 %
    bond: num(a.ZQ), // 债券
    cash: num(a.HB), // 货币资金/现金
    other: num(a.QT), // 其他
    fund: num(a.JJ), // 基金（FOF/ETF 联接持有份额）
  };
  const hasValue = ['stock', 'bond', 'cash', 'other', 'fund'].some((k) => allocation[k] !== null);
  return hasValue ? allocation : null;
}

/**
 * 券种分类（占净值比 %）：取最新报告期的 fundBondInvestDistri。
 * BONDTYPENEW：2=利率债，1=信用债，3=可转债，4=其他；PCTNV 为占比。
 */
function extractBondAllocation(pos) {
  const list = pos && Array.isArray(pos.fundBondInvestDistri) ? pos.fundBondInvestDistri : [];
  const byDate = new Map();
  for (const item of list) {
    const date = typeof item?.REPORTDATE === 'string' ? item.REPORTDATE.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const type = num(item?.BONDTYPENEW);
    const pct = num(item?.PCTNV);
    if (pct === null || ![1, 2, 3, 4].includes(type)) continue;
    if (!byDate.has(date)) {
      byDate.set(date, { interestRate: null, credit: null, convertible: null, other: null });
    }
    const bucket = byDate.get(date);
    if (type === 2) bucket.interestRate = pct;
    else if (type === 1) bucket.credit = pct;
    else if (type === 3) bucket.convertible = pct;
    else bucket.other = pct;
  }
  if (!byDate.size) return null;
  const date = [...byDate.keys()].sort().at(-1);
  return { date, ...byDate.get(date) };
}

/**
 * 债券久期：
 * - real 取 choiceDuration 最新报告期的 DURATION（同一报告期重复记录只取一条）；
 * - estimated 取 bondDuration.duration 与 calDate；
 * - history 保留去重后的报告期序列，供前端提示或后续历史展示。
 */
function extractBondDuration(payload) {
  const data = payload && payload.data ? payload.data : null;
  if (!data) return null;
  const estimatedRaw = data.bondDuration;
  const estimatedValue = num(estimatedRaw?.duration);
  const estimatedDate = cleanText(estimatedRaw?.calDate).slice(0, 10);
  const estimated =
    estimatedValue === null
      ? null
      : {
          value: estimatedValue,
          date: /^\d{4}-\d{2}-\d{2}$/.test(estimatedDate) ? estimatedDate : null,
          percentile: cleanText(estimatedRaw?.rankingPercentile) || null,
        };

  const byDate = new Map();
  const list = Array.isArray(data.choiceDuration) ? data.choiceDuration : [];
  for (const item of list) {
    const date = cleanText(item?.REPOAT_DATE).slice(0, 10);
    const value = num(item?.DURATION);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || value === null) continue;
    if (!byDate.has(date)) {
      byDate.set(date, {
        date,
        value,
        rank: num(item?.SIMILAR_RANK),
        total: num(item?.SIMILAR_NUM),
      });
    }
  }
  const history = [...byDate.values()].sort((a, b) =>
    b.date.localeCompare(a.date),
  );
  const real = history.length ? history[0] : null;
  if (!estimated && !real) return null;
  return { estimated, real, history };
}

/** 上游 BONDTYPE：1 信用债，2 利率债，3 可转债，4 其他，5 同业存单。 */
const BOND_TYPE_LABELS = Object.freeze({
  1: '信用债',
  2: '利率债',
  3: '可转债',
  4: '其他',
  5: '同业存单',
});

/** 列示持仓的占净值比合计；没有任何有效占比时返回 null。 */
function sumHoldingPct(items) {
  const values = items.map((item) => item.pct).filter((value) => value !== null);
  if (!values.length) return null;
  return round(
    values.reduce((sum, value) => sum + value, 0),
    2,
  );
}

/**
 * 重仓股票与重仓债券：取 fundInverstPosition.fundStocks / fundboods 两个数组。
 * 保留上游顺序；股票 shares 单位为万股，pct / change 为占净值比及其较上期变化。
 */
function extractHoldings(pos) {
  const source = pos && typeof pos === 'object' ? pos.fundInverstPosition : null;
  if (!source || typeof source !== 'object') return null;

  const readDate = (value) => {
    const text = typeof value === 'string' ? value.trim().slice(0, 10) : '';
    return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : null;
  };
  const dateCandidates = (
    Array.isArray(pos.fundBondInvestDistri) ? pos.fundBondInvestDistri : []
  )
    .map((item) => readDate(item?.REPORTDATE))
    .filter(Boolean)
    .sort();
  const reportDate = readDate(pos.expansion) || dateCandidates.at(-1) || null;

  const stocks = (Array.isArray(source.fundStocks) ? source.fundStocks : [])
    .map((item) => ({
      code: cleanText(item?.GPDM) || null,
      name: cleanText(item?.GPJC) || null,
      industry: cleanText(item?.INDEXNAME) || null,
      pct: num(item?.JZBL),
      change: num(item?.PCTNVCHG),
      changeType: cleanText(item?.PCTNVCHGTYPE) || null,
      shares: num(item?.HOLDCOUNT),
    }))
    .filter((item) => item.code || item.name);

  const bonds = (Array.isArray(source.fundboods) ? source.fundboods : [])
    .map((item) => ({
      code: cleanText(item?.ZQDM) || null,
      name: cleanText(item?.ZQMC) || null,
      type: BOND_TYPE_LABELS[num(item?.BONDTYPE)] || null,
      pct: num(item?.ZJZBL),
      change: num(item?.PCTNVCHG),
      changeType: cleanText(item?.PCTNVCHGTYPE) || null,
      rating: cleanText(item?.BOND_RATING) || null,
    }))
    .filter((item) => item.code || item.name);

  if (!stocks.length && !bonds.length) return null;
  return {
    reportDate,
    stockTotalPct: sumHoldingPct(stocks),
    bondTotalPct: sumHoldingPct(bonds),
    stocks,
    bonds,
  };
}

/**
 * 从基金概况的 rateInfo / riskInfo 提取该基金自己的申购费与卖出赎回费、申购限购。
 * sh 为赎回费档位，sg 为申购（买入）费档位，money 为购买金额分档，source 为原费率；
 * MAXSG 为单日累计购买上限（仅“限大额”等限购状态有效），
 * 上游用 100000000000 表示未设置实际限额，因此开放申购时不把它当作限购金额。
 */
function extractTradeInfo(info) {
  const rate = info && info.rateInfo && typeof info.rateInfo === 'object' ? info.rateInfo : null;
  if (!rate) return null;

  const fees = (Array.isArray(rate.sh) ? rate.sh : [])
    .map((item) => ({
      condition: cleanText(item?.time) || cleanText(item?.money),
      rate: cleanText(item?.rate),
    }))
    .filter((item) => item.condition || item.rate);

  const purchaseFees = (Array.isArray(rate.sg) ? rate.sg : [])
    .map((item) => {
      const feeRate = cleanText(item?.rate);
      const source = cleanText(item?.source);
      return {
        condition: cleanText(item?.money) || cleanText(item?.time),
        rate: feeRate,
        // 原费率与折后费率相同时不重复展示（如按笔固定收费）。
        source: source && source !== feeRate ? source : null,
      };
    })
    .filter((item) => item.condition || item.rate);

  const redemptionStatus = cleanText(rate.SHZT);
  const purchaseStatus = cleanText(rate.SGZT);
  const rawMax = num(rate.MAXSG);
  const maxDailyAmount =
    /限/.test(purchaseStatus) && rawMax !== null && rawMax > 0 ? rawMax : null;

  const notes = Array.isArray(info?.riskInfo?.tradeMarkList)
    ? info.riskInfo.tradeMarkList
        .map((item) => cleanText(item?.text))
        .filter((text) => text && /限|购|申购|暂停|额/.test(text))
    : [];
  const notice = notes[0] || cleanText(info?.riskInfo?.sgztMark) || null;

  if (
    !redemptionStatus &&
    !purchaseStatus &&
    !maxDailyAmount &&
    !notice &&
    !fees.length &&
    !purchaseFees.length
  ) {
    return null;
  }

  return {
    redemption: {
      status: redemptionStatus || null,
      fees,
    },
    purchase: {
      status: purchaseStatus || null,
      maxDailyAmount,
      notice,
      fees: purchaseFees,
    },
  };
}

function extractHighlight(info) {
  const u = info && Array.isArray(info.uniqueInfo) && info.uniqueInfo.length ? info.uniqueInfo[0] || {} : {};
  const labels = [];
  if (Array.isArray(u.LABELINFO)) {
    for (const item of u.LABELINFO) {
      const text = item && typeof item.BUSINESSTEXT === 'string' ? item.BUSINESSTEXT.trim() : '';
      if (text && !labels.includes(text)) labels.push(text);
    }
  }
  const highlight = {
    labels,
    maxDrawdown1y: num(u.MAXRETRA1),
    maxDrawdownRank: num(u.MAXRETRA_1NRANK),
    sharpe1y: num(u.SHARP1),
    sharpeRank: num(u.SHARP_1NRANK),
    volatility1y: num(u.STDDEV1),
    volatilityRank: num(u.STDDEV_1NRANK),
    trackingError1y: num(u.TRKERROR1),
    trackingErrorRank: num(u.TRKERROR_1NRANK),
  };
  const hasMetric = [
    'maxDrawdown1y',
    'sharpe1y',
    'volatility1y',
    'trackingError1y',
  ].some((k) => highlight[k] !== null);
  return hasMetric || labels.length ? highlight : null;
}

function extractRelatedThemes(info) {
  const list = Array.isArray(info?.fundRelateTheme) ? info.fundRelateTheme : [];
  const themes = [];
  for (const [index, item] of list.entries()) {
    const name = cleanText(item?.SEC_NAME);
    if (!name || themes.some((theme) => theme.name === name)) continue;
    themes.push({
      code: cleanText(item?.SEC_CODE) || null,
      name,
      corr: num(item?.CORR_1Y),
      overlap: num(item?.OL2TOP),
      index,
    });
  }
  return themes
    .sort((a, b) => {
      if (a.corr !== null && b.corr !== null) {
        return (
          b.corr - a.corr ||
          (b.overlap ?? -Infinity) - (a.overlap ?? -Infinity) ||
          a.index - b.index
        );
      }
      if (a.corr !== null) return -1;
      if (b.corr !== null) return 1;
      return (
        (b.overlap ?? -Infinity) - (a.overlap ?? -Infinity) ||
        a.index - b.index
      );
    })
    .map(({ code, name }) => ({ code, name }));
}

function extractPrimaryTheme(info) {
  const raw = info?.fundRelateThemeInfo;
  const list = Array.isArray(raw) ? raw : raw && typeof raw === 'object' ? [raw] : [];
  return cleanText(list[0]?.SEC_NAME) || null;
}

function extractAiSummary(position) {
  const block = position?.fundHoldAiReportInfo;
  const list = Array.isArray(block?.data) ? block.data : [];
  const reports = list
    .map((item) => ({
      reportDate: cleanText(item?.date) || null,
      text: cleanText(item?.text_summary),
    }))
    .filter((item) => item.text)
    .sort((a, b) => String(b.reportDate || '').localeCompare(String(a.reportDate || '')));
  if (!reports.length) return null;
  return reports[0];
}

function extractFundInterpretation(payload) {
  const text = cleanText(payload?.data?.fundInterpret?.summary);
  if (!text) return null;
  return { reportDate: null, text };
}

/**
 * 基金规模：baseInfo.ENDNAV 为最新报告期资产净值，单位是元；
 * FEGMRQ 为该规模的报告期。缺失或非正数时返回 null。
 */
function extractFundSize(base) {
  const value = num(base?.ENDNAV);
  if (value === null || value <= 0) return null;
  return {
    value,
    reportDate: cleanText(base?.FEGMRQ) || null,
  };
}

function buildRow(code, { overview = null, position = null, history = null, warnings = [] } = {}) {
  const info = overview && overview.data ? overview.data : null;
  const pos = position && position.data ? position.data : null;
  const base = info && Array.isArray(info.baseInfo) && info.baseInfo.length ? info.baseInfo[0] || {} : null;
  const histRows = normalizeHistory(history);
  const isMoneyFund = /货币/.test(String(base?.FTYPE || ''));
  const dailyGrowth = histRows.slice(-30).map((row) => ({ date: row.date, pct: row.pct }));
  const monthlyGrowth = monthlyReturnSeries(histRows, 12);
  const streak = streakSummary(histRows);
  const stdDev = isMoneyFund ? null : dailyReturnStdDev(histRows, 90);
  const stdDevWindow = stdDev === null ? [] : histRows.slice(-90);
  const stdDev90d = stdDev === null
    ? null
    : {
        value: round(stdDev, 4),
        days: 90,
        startDate: stdDevWindow[0].date,
        endDate: stdDevWindow[stdDevWindow.length - 1].date,
      };
  const reportedTotal = num(history?.TotalCount);
  const historyTotal = reportedTotal !== null ? reportedTotal : histRows.length;

  // ---- 日涨幅 ----
  let dayGrowth = num(base?.RZDF);
  if (!isMoneyFund && histRows.length) {
    const latest = histRows[histRows.length - 1];
    const baseDate =
      typeof base?.FSRQ === 'string' && /^\d{4}-\d{2}-\d{2}/.test(base.FSRQ)
        ? base.FSRQ.slice(0, 10)
        : '';
    // 概况接口偶尔在净值日更新后仍返回上一交易日的 RZDF；同一净值日以历史净值为准校正。
    if (dayGrowth === null && latest.pct !== null) {
      dayGrowth = latest.pct;
    } else if (
      dayGrowth !== null &&
      latest.pct !== null &&
      baseDate &&
      latest.date >= baseDate &&
      Math.abs(dayGrowth - latest.pct) > 0.005
    ) {
      dayGrowth = latest.pct;
    }
  }

  // ---- 阶段涨幅 ----
  const periodMap = new Map();
  const periodComparison = {};
  if (info && Array.isArray(info.FundPeriodIncrease)) {
    for (const p of info.FundPeriodIncrease) {
      if (!p || !p.title) continue;
      const title = String(p.title).toUpperCase();
      periodMap.set(title, p);
      // 保留官方区间完整对比字段，供涨幅详情里的“阶段对比”展示。
      const comparison = {
        growth: num(p.syl),
        rank: num(p.rank),
        total: num(p.sc),
        avg: num(p.avg),
        hs300: num(p.hs300),
        benchmark: num(p.benchmark),
        index: num(p.index),
      };
      if (Object.values(comparison).some((value) => value !== null)) {
        periodComparison[title] = comparison;
      }
    }
  }
  const growth = { d3: null, w1: null, w2: null, m1: null, m3: null, m6: null, y1: null };
  const growthSource = { d3: null, w1: null, w2: null, m1: null, m3: null, m6: null, y1: null };
  const growthRank = { m1: null, m3: null, m6: null, y1: null };

  // 货币基金没有“日涨跌幅”口径，近 3 天/1 周/2 周/1 月不使用交易日复利，避免给出误导性的 0%。
  if (!isMoneyFund && histRows.length) {
    const d3 = compoundTradingDays(histRows, 3);
    if (d3 !== null) {
      growth.d3 = round(d3);
      growthSource.d3 = 'calc';
    }
    const w1 = compoundTradingDays(histRows, 5);
    if (w1 !== null) {
      growth.w1 = round(w1);
      growthSource.w1 = 'calc';
    }
    const w2 = compoundTradingDays(histRows, 10);
    if (w2 !== null) {
      growth.w2 = round(w2);
      growthSource.w2 = 'calc';
    }
    // 近 1 月固定取最近 20 个交易日复利，不再优先使用官方 title="Y" 区间。
    const m1 = compoundTradingDays(histRows, 20);
    if (m1 !== null) {
      growth.m1 = round(m1);
      growthSource.m1 = 'calc';
    }
  }

  const latestTs = histRows.length ? parseDateUTC(histRows[histRows.length - 1].date) : NaN;
  for (const [key, title] of Object.entries(PERIOD_TITLES)) {
    // 非货币基金的近 1 月只认最近 20 个交易日，历史不足时留空；货币基金仍沿用官方近 1 月。
    if (key === 'm1' && !isMoneyFund) continue;
    const officialRow = periodMap.get(title);
    const official = num(officialRow?.syl);
    if (official !== null) {
      growth[key] = official;
      growthSource[key] = 'official';
      growthRank[key] = num(officialRow?.rank);
      continue;
    }
    if (isMoneyFund || !Number.isFinite(latestTs)) continue;
    // 官方区间为空（多为次新基金）：用历史净值按自然月回退估算，历史不够则保持 null。
    const target = shiftMonthsUTC(latestTs, PERIOD_MONTHS[key]);
    const estimated = compoundSinceDate(histRows, target);
    if (estimated !== null) {
      growth[key] = round(estimated);
      growthSource[key] = 'calc';
    }
  }

  const allocation = extractAllocation(pos);
  const bondAllocation = extractBondAllocation(pos);
  const holdings = extractHoldings(pos);
  const highlight = extractHighlight(info);
  const trade = extractTradeInfo(info);
  const relatedThemes = extractRelatedThemes(info);
  const primaryTheme = extractPrimaryTheme(info);
  const aiSummary = extractAiSummary(pos);

  const row = {
    code,
    name: base?.SHORTNAME || null,
    type: base?.FTYPE || null,
    category: classifyFundCategory(base?.FTYPE, allocation),
    company: base?.JJGS || null,
    navDate: histRows.length ? histRows[histRows.length - 1].date : null,
    dayGrowth,
    isMoneyFund,
    dailyGrowth,
    monthlyGrowth,
    streak,
    stdDev90d,
    historyTotal,
    growth,
    growthSource,
    growthRank,
    periodComparison: Object.keys(periodComparison).length ? periodComparison : null,
    allocation,
    bondAllocation,
    bondDuration: null,
    holdings,
    highlight,
    trade,
    relatedThemes,
    primaryTheme,
    aiSummary,
    fundSize: extractFundSize(base),
    warnings: Array.isArray(warnings) ? warnings.slice() : [],
  };
  row.available = Boolean(
    base ||
      histRows.length ||
      allocation ||
      bondAllocation ||
      holdings ||
      highlight ||
      trade ||
      relatedThemes.length ||
      aiSummary ||
      row.dayGrowth !== null ||
      Object.values(growth).some((v) => v !== null),
  );
  return row;
}

module.exports = {
  PERIOD_TITLES,
  PERIOD_MONTHS,
  num,
  classifyFundCategory,
  round,
  parseDateUTC,
  shiftMonthsUTC,
  normalizeHistory,
  extractDailyHistory,
  compoundTradingDays,
  compoundSinceDate,
  dailyReturnStdDev,
  monthlyReturnSeries,
  streakSummary,
  extractAllocation,
  extractBondAllocation,
  extractBondDuration,
  extractHoldings,
  extractTradeInfo,
  extractHighlight,
  extractRelatedThemes,
  extractPrimaryTheme,
  extractAiSummary,
  extractFundInterpretation,
  extractFundSize,
  buildRow,
};
