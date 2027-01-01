'use strict';

/**
 * 天天基金数据抓取层（从 TiantianFundApi 项目迁入 6 个接口，另加 1 个 AI 基金解读兜底接口）。
 *
 * 原项目：https://github.com/kouchao/TiantianFundApi （MIT License，Copyright (c) 2021 kouchao）
 * 原实现依赖 axios + Koa，在单独的 3000 端口进程中转发以下请求：
 *   src/module/jjxqy1_2.js          基金概况
 *   src/module/jjxqy2.js            持仓 / 资产配置
 *   src/module/fundMNHisNetList.js  历史净值
 *   src/module/fundSearch.js        基金搜索
 *   src/module/myQQStock.js         腾讯股票行情（批量实时涨跌）
 *   src/module/mySinaFundValuation.js 新浪基金估值（批量估值）
 *   src/utils/index.js              baseData、validmark 及表单/查询参数组装
 *
 * 迁入后改用 Node 内置 fetch、URLSearchParams、AbortSignal.timeout，不依赖 axios，也不需要再启动
 * TiantianFundApi。公开函数只接受业务参数，不发散为通用代理；请求目标固定为下面的 HTTPS 地址。
 */

const ENDPOINTS = Object.freeze({
  jjxqy1_2: 'https://dgs.tiantianfunds.com/merge/m/api/jjxqy1_2',
  jjxqy2: 'https://dgs.tiantianfunds.com/merge/m/api/jjxqy2',
  fundMNHisNetList: 'https://fundmobapi.eastmoney.com/FundMNewApi/FundMNHisNetList',
  // 网页端净值走势脚本：单请求返回全量历史，作为 fundMNHisNetList 的主数据源。
  fundNetWorthTrend: 'https://fund.eastmoney.com/pingzhongdata/',
  fundSearch: 'https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx',
  bondDuration: 'https://dgs.tiantianfunds.com/merge/m/api/bondDuration',
  myQQStock: 'https://qt.gtimg.cn/q=',
  mySinaFundValuation: 'https://hq.sinajs.cn/list=',
  fundInterpretationV2: 'https://aicdn.tiantianfunds.com/ai-market/cdn/fundInterpretationV2',
  // 基金累计收益走势：基金、同类、指数、业绩基准的累计收益率。
  fundVPageAccV2: 'https://fundcomapi.tiantianfunds.com/mm/newCore/FundVPageAccV2',
});

// 原 src/utils/index.js 中随 App 请求一起提交的公共参数与请求头，保持原值以兼容上游校验。
const DEVICE_ID = '874C427C-7C24-4980-A835-66FD40B67605';
const VERSION = '6.5.5';
const APP_QUERY = Object.freeze({
  product: 'EFund',
  deviceid: DEVICE_ID,
  MobileKey: DEVICE_ID,
  plat: 'Iphone',
  PhoneType: 'IOS15.1.0',
  OSVersion: '15.5',
  version: VERSION,
  ServerVersion: VERSION,
  Version: VERSION,
  appVersion: VERSION,
});

const APP_HEADERS = Object.freeze({
  Accept: 'application/json, text/plain, */*',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  'User-Agent': 'fund-dashboard/1.0 (TiantianFundApi port)',
  validmark:
    'aKVEnBbJF9Nip2Wjf4de/fSvA8W3X3iB4L6vT0Y5cxvZbEfEm17udZKUD2qy37dLRY3bzzHLDv+up/Yn3OTo5Q==',
});

// 网页端接口按浏览器身份校验，需要独立 UA 与 Referer。
const WEB_HEADERS = Object.freeze({
  Accept: '*/*',
  'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36',
});

/** 东财时间戳为北京时间当天 00:00，加 8 小时后取 UTC 日期即为该交易日。 */
function trendDate(ms) {
  const value = Number(ms);
  if (!Number.isFinite(value)) return null;
  const date = new Date(value + 8 * 60 * 60 * 1000);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function trendText(value) {
  return value === null || value === undefined ? '--' : String(value);
}

/**
 * 从 pingzhongdata 脚本解析历史序列，统一成 FundMNHisNetList 的 `Datas` 形状（最新在前）。
 * 普通基金取单位净值走势；货币基金没有净值序列，改用每万份收益（历史净值接口同样以它作 DWJZ）。
 */
function parseFundNetWorthTrend(text) {
  const netWorth = /var\s+Data_netWorthTrend\s*=\s*(\[[\s\S]*?\]);/.exec(text);
  if (netWorth) {
    let list = null;
    try {
      list = JSON.parse(netWorth[1]);
    } catch {
      list = null;
    }
    if (Array.isArray(list) && list.length) {
      return list
        .map((item) => ({
          FSRQ: trendDate(item?.x),
          DWJZ: trendText(item?.y),
          JZZZL: trendText(item?.equityReturn),
        }))
        .filter((row) => row.FSRQ)
        .reverse();
    }
  }

  const income = /var\s+Data_millionCopiesIncome\s*=\s*(\[[\s\S]*?\]);/.exec(text);
  if (income) {
    let list = null;
    try {
      list = JSON.parse(income[1]);
    } catch {
      list = null;
    }
    if (Array.isArray(list) && list.length) {
      return list
        .map((item) => {
          const pair = Array.isArray(item) ? item : [item?.x, item?.y];
          return {
            FSRQ: trendDate(pair[0]),
            DWJZ: trendText(pair[1]),
            // 货币基金没有普通日涨跌幅口径。
            JZZZL: '--',
          };
        })
        .filter((row) => row.FSRQ)
        .reverse();
    }
  }

  return null;
}

// 以下字段列表与原 src/module/jjxqy1_2.js 的请求体一致。
const OVERVIEW_FIELDS = Object.freeze({
  Fund: 'Fund',
  indexfields: '_id,INDEXCODE,BKID,INDEXNAME,INDEXVALUA,NEWINDEXTEXCH,PEP100',
  fields:
    'BENCH,ESTDIFF,INDEXNAME,LINKZSB,INDEXCODE,NEWTEXCH,FTYPE,FCODE,BAGTYPE,RISKLEVEL,TTYPENAME,PTDT_FY,PTDT_TRY,PTDT_TWY,PTDT_Y,DWDT_FY,DWDT_TRY,DWDT_TWY,DWDT_Y,MBDT_FY,MBDT_TRY,MBDT_TWY,MBDT_Y,YDDT_FY,YDDT_TRY,YDDT_TWY,YDDT_Y,BFUNDTYPE,YMATCHCODEA,RLEVEL_SZ,RLEVEL_CX,ESTABDATE,JJGS,JJGSID,ENDNAV,FEGMRQ,SHORTNAME,TTYPE,FUNDEXCHG,LISTTEXCHMARK,FSRQ,ISSBDATE,ISSEDATE,FEATURE,DWJZ,LJJZ,MINRG,RZDF,PERIODNAME,SYL_1N,SYL_LN,SYL_Z,SOURCERATE,RATE,TSRQ,BTYPE,BUY,BENCHCODE,BENCH_CORR,TRKERROR,BENCHRATIO,NEWINDEXTEXCH,BESTDT_STRATEGY,BESTDT_Y,BESTDT_TWY,BESTDT_TRY,BESTDT_FY,TJDLIST,TJDIN,RSFUNDTYPE,RSBTYPE,MAXSG,ETFCODE,CYCLE,SHRATE7,SHRATE30,MAXRGINVESTED,DISCOUNT,ISZHDT,ISABNORMAL_NDATE,ABNORMALDATE,KFR1,ZERODISCOUNTFLAG,ESTMARKET,MERGEESTABDATE',
  fundUniqueInfo_fIELDS:
    'FCODE,STDDEV1,STDDEV_1NRANK,STDDEV_1NFSC,STDDEV3,STDDEV_3NRANK,STDDEV_3NFSC,STDDEV5,STDDEV_5NRANK,STDDEV_5NFSC,SHARP1,SHARP_1NRANK,SHARP_1NFSC,SHARP3,SHARP_3NRANK,SHARP_3NFSC,SHARP5,SHARP_5NRANK,SHARP_5NFSC,MAXRETRA_SE,MAXRETRA1,MAXRETRA_1NRANK,MAXRETRA_1NFSC,MAXRETRA3,MAXRETRA_3NRANK,MAXRETRA_3NFSC,MAXRETRA5,MAXRETRA_5NRANK,MAXRETRA_5NFSC,TRKERROR1,TRKERROR_1NRANK,TRKERROR_1NFSC,TRKERROR3,TRKERROR_3NRANK,TRKERROR_3NFSC,TRKERROR5,TRKERROR_5NRANK,TRKERROR_5NFSC,,MAXRETRA_SDATE_SE,MAXRETRA_EDATE_SE,JGBL',
  fundUniqueInfo_fLFIELDS: 'FCODE,BUSINESSTYPE,BUSINESSTEXT,BUSINESSCODE,BUSINESSSUBTYPE,MARK',
  cfhFundFInfo_fields: 'INVESTMENTIDEAR,INVESTMENTIDEARIMG',
  ISRG: 0,
  relateThemeFields: 'FCODE,SEC_CODE,SEC_NAME,CORR_1Y,OL2TOP',
  themeFields: 'SEC_CODE,SEC_NAME,RISK_ALL,CHANCE_ALL,ISSHOW,ISSHOWSCORE,CORR_1Y',
  themeSortFields: 'CORR_1Y',
  themeSort: 'desc',
  companyFields: 'TOTALSCALE,ESTABDATE',
  fundTagFields: 'APPID,FEATYPE',
  BusinessTypeList: '1,4',
  infoFields: 'FCODE,ACTYPE,ISRG,AFSTMAX',
  rateFields: 'FIRSTCODE,MINDATE,MAXDATE,ACTYPE',
});

const DEFAULT_TIMEOUT_MS = 20000;

/**
 * 将股票代码转为腾讯行情接口的交易所前缀格式。
 * 已带前缀原样返回；5 位数字视为港股；8/4/920 开头为北交所；5/6/9 开头为上海，其余为深圳。
 */
function toStockSymbol(code) {
  const value = String(code ?? '').trim();
  if (/^(hk|rt_hk|us|bj|sh|sz)/i.test(value)) return value;
  if (/^\d{5}$/.test(value)) return `hk${value}`;
  if (/^(8|4|920)/.test(value)) return `bj${value}`;
  if (/^[569]/.test(value)) return `sh${value}`;
  return `sz${value}`;
}

let gbkDecoder = null;
try {
  gbkDecoder = new TextDecoder('gbk');
} catch {
  gbkDecoder = null;
}

/** 腾讯行情与新浪估值返回 GBK 编码；Node 未带 GBK 解码器时退回 UTF-8，至少保留数字字段。 */
function decodeGbkResponse(buffer) {
  if (gbkDecoder) return gbkDecoder.decode(new Uint8Array(buffer));
  return new TextDecoder('utf-8').decode(new Uint8Array(buffer));
}

/** 解析 v_sh688361="..." 行情行；字段位置与 TiantianFundApi 的 myQQStock 模块一致。 */
function parseStockQuote(line) {
  const match = String(line || '')
    .trim()
    .match(/^v_(\w+)="(.*)";?$/);
  if (!match) return null;
  const rawCode = match[1];
  const fields = match[2].split('~');
  if (fields.length < 35 || !fields[1]) return null;

  const isHK = rawCode.startsWith('hk');
  const code = fields[2];
  const name = fields[1];
  const current = fields[3];
  const prevClose = fields[4];
  const open = fields[5];
  const high = fields[33];
  const low = fields[34];
  const volume = fields[6];
  const amount = fields[37];
  const changeAmt = fields[31];
  const changePct = fields[32];
  const rawTime = fields[30] || '';

  let time = rawTime;
  if (rawTime.length >= 14) {
    time = `${rawTime.slice(0, 4)}-${rawTime.slice(4, 6)}-${rawTime.slice(6, 8)} ${rawTime.slice(8, 10)}:${rawTime.slice(10, 12)}:${rawTime.slice(12, 14)}`;
  }

  const pctNum = Number.parseFloat(changePct);
  const arrow = pctNum > 0 ? '📈' : pctNum < 0 ? '📉' : '＝';

  return {
    code,
    name,
    open,
    prevClose,
    current,
    high,
    low,
    volume,
    amount,
    changeAmt,
    changePct,
    time,
    arrow,
    isHK,
  };
}

/** 解析新浪 fu_ 估值响应文本；空行情（如 fu_021917=""）不会产出条目。 */
function parseSinaFuResponse(text) {
  const results = [];
  for (const line of String(text || '').split('\n').filter(Boolean)) {
    const match = line.match(/var hq_str_fu_(\d+)="(.*)";?/);
    if (!match) continue;
    const code = match[1];
    const fields = match[2].split(',');
    if (fields.length < 7 || !fields[0]) continue;
    results.push({ code, fields });
  }
  return results;
}

/** 把新浪 fu_ 的逗号字段格式化为 mySinaFundValuation 原始响应中的数据项。 */
function formatSinaFundValuation(code, fields) {
  const name = fields[0];
  const time = fields[1];
  const estVal = fields[2];
  const nav = fields[3];
  const accNav = fields[4];
  const changeAmt = fields[5];
  const changePct = fields[6];
  const date = fields[7];
  const pctNum = Number.parseFloat(changePct);
  const direction = pctNum > 0 ? '📈' : pctNum < 0 ? '📉' : '＝';
  const estNum = Number.parseFloat(estVal);
  const navNum = Number.parseFloat(nav);
  let deviation = '--';
  if (!Number.isNaN(estNum) && !Number.isNaN(navNum) && navNum > 0) {
    const dev = ((estNum - navNum) / navNum) * 100;
    deviation = (dev > 0 ? '+' : '') + dev.toFixed(2) + '%';
  }
  return {
    code,
    name,
    time,
    estVal,
    nav,
    accNav,
    changeAmt,
    changePct,
    date,
    deviation,
    direction,
  };
}

/**
 * 创建天天基金客户端。`fetchImpl` 可注入，便于单测；生产使用 Node 内置 fetch。
 * @param {{ fetchImpl?: typeof fetch, timeoutMs?: number }} [options]
 */
function createTiantianClient({ fetchImpl = globalThis.fetch, timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('fetchImpl 必须是函数（需要 Node.js 18.17+ 内置 fetch）');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new TypeError('timeoutMs 必须是正数');
  }
  const timeout = Math.max(1, Math.floor(timeoutMs));

  async function requestJson(label, endpoint, method, params, options = {}) {
    const url = new URL(endpoint);
    const headers = { ...APP_HEADERS, ...(options.headers || {}) };
    const init = { method, headers, signal: AbortSignal.timeout(timeout) };

    if (method === 'GET') {
      // 与原 src/utils/index.js 的 request() 一致：公共参数在前，业务参数在后。
      url.search = new URLSearchParams({
        ...(options.appParams === false ? {} : APP_QUERY),
        ...params,
      }).toString();
    } else {
      // 与原 post() + axios 一致：表单编码，公共参数在前，业务参数在后。
      headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
      init.body = new URLSearchParams({ ...APP_QUERY, ...params }).toString();
    }

    let response;
    try {
      response = await fetchImpl(url, init);
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new Error(`${label}请求超时（${timeout}ms）`, { cause: err });
      }
      const causeCode = err?.cause?.code || err?.code || err?.cause?.message || err?.message;
      throw new Error(`${label}网络错误：${causeCode || '未知错误'}`, { cause: err });
    }

    let text;
    try {
      text = await response.text();
    } catch (err) {
      throw new Error(`${label}读取响应失败：${err?.message || '未知错误'}`, { cause: err });
    }
    if (!response.ok) throw new Error(`${label}接口返回 HTTP ${response.status}`);

    try {
      return JSON.parse(text.replace(/^\uFEFF/, ''));
    } catch {
      throw new Error(`${label}接口返回了非 JSON 内容`);
    }
  }

  /**
   * 取东财网页端净值走势脚本并解析为全量历史（最新在前）。
   * 单请求覆盖全部历史，避免分页接口每页 20 条的限制。
   */
  async function fetchNetWorthTrend(code) {
    const url = new URL(`${ENDPOINTS.fundNetWorthTrend}${code}.js`);
    // 10 分钟内复用同一 CDN 版本，避免每次请求都回源。
    url.searchParams.set('v', String(Math.floor(Date.now() / (10 * 60 * 1000))));

    let response;
    try {
      response = await fetchImpl(url, {
        method: 'GET',
        headers: { ...WEB_HEADERS, Referer: `https://fund.eastmoney.com/${code}.html` },
        signal: AbortSignal.timeout(timeout),
      });
    } catch (err) {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        throw new Error(`历史净值请求超时（${timeout}ms）`, { cause: err });
      }
      const causeCode = err?.cause?.code || err?.code || err?.cause?.message || err?.message;
      throw new Error(`历史净值网络错误：${causeCode || '未知错误'}`, { cause: err });
    }
    if (!response.ok) throw new Error(`历史净值接口返回 HTTP ${response.status}`);

    const text = await response.text();
    const rows = parseFundNetWorthTrend(text);
    if (!rows || !rows.length) throw new Error('历史净值接口返回内容无法解析');
    return rows;
  }

  return Object.freeze({
    /** 基金概况、阶段涨幅、特色数据：对应原 jjxqy1_2 接口。 */
    getFundOverview(params = {}) {
      return requestJson('基金概况', ENDPOINTS.jjxqy1_2, 'POST', { ...params, ...OVERVIEW_FIELDS });
    },
    /** 持仓与资产配置：对应原 jjxqy2 接口。 */
    getFundPosition(params = {}) {
      return requestJson('持仓配置', ENDPOINTS.jjxqy2, 'POST', { ...params });
    },
    /** AI 秒懂基金兜底：jjxqy2 没有 fundHoldAiReportInfo 时使用。 */
    getFundInterpretation(params = {}) {
      return requestJson(
        'AI基金解读',
        ENDPOINTS.fundInterpretationV2,
        'GET',
        { fundCode: String(params.fundCode ?? '').trim() },
        { appParams: false, headers: { Referer: 'https://fund.eastmoney.com/' } },
      );
    },
    /**
     * 历史净值：优先用网页端净值走势（单请求全量），按 pageIndex/pagesize 切片成
     * 与 FundMNHisNetList 相同的 `{ Datas, TotalCount }`；网页端不可用时回退原 App 接口。
     */
    async getFundHistory(params = {}) {
      const code = String(params.FCODE ?? params.fundCode ?? '').trim();
      const pageIndex = Math.max(1, Math.floor(Number(params.pageIndex) || 1));
      const pageSize = Math.max(1, Math.floor(Number(params.pagesize ?? params.pageSize) || 20));
      if (/^\d{6}$/.test(code)) {
        try {
          const rows = await fetchNetWorthTrend(code);
          const start = (pageIndex - 1) * pageSize;
          return { Datas: rows.slice(start, start + pageSize), TotalCount: rows.length };
        } catch {
          // 网页端不可用时保持原有 App 接口行为。
        }
      }
      return requestJson('历史净值', ENDPOINTS.fundMNHisNetList, 'POST', { ...params });
    },
    /** 累计收益走势：基金、同类、所选指数与业绩基准，按 startDate 归零。 */
    getFundPerformance(params = {}) {
      const code = String(params.code ?? params.FCODE ?? '').trim();
      const startDate = String(params.startDate ?? '').trim();
      const pointCount = Math.max(1, Math.floor(Number(params.pointCount) || 500));
      return requestJson(
        '累计收益',
        ENDPOINTS.fundVPageAccV2,
        'GET',
        {
          product: 'EFund',
          plat: 'Iphone',
          FCODE: code,
          RANGE: 'ln',
          POINTCOUNT: String(pointCount),
          INDEXCODE: String(params.indexCode ?? '000300').trim() || '000300',
          startDate,
        },
        {
          appParams: false,
          headers: { ...WEB_HEADERS, Referer: 'https://fund.eastmoney.com/' },
        },
      );
    },
    /** 基金搜索：对应原 fundSearch 接口。 */
    searchFunds(params = {}) {
      return requestJson('基金搜索', ENDPOINTS.fundSearch, 'GET', { ...params });
    },
    /** 债券久期：真实久期取定期报告披露，测算久期由净值走势拟合。 */
    getBondDuration(params = {}) {
      const code = String(params.code ?? '').trim();
      return requestJson(
        '债券久期',
        ENDPOINTS.bondDuration,
        'GET',
        {
          code,
          choiceFilter: `(SECURITY_CODE="${code}")`,
        },
        {
          appParams: false,
          headers: { Referer: 'https://fund.eastmoney.com/' },
        },
      );
    },
    /** 腾讯股票行情：批量获取股票最新价与 changePct，对应原 myQQStock 接口。 */
    async getStockQuotes(params = {}) {
      const raw = Array.isArray(params.codes) ? params.codes.join(',') : String(params.codes ?? '');
      const codes = [...new Set(raw.split(',').map((code) => code.trim()).filter(Boolean))];
      if (!codes.length) return { code: -1, msg: '请输入股票代码', data: [] };

      const url = ENDPOINTS.myQQStock + codes.map(toStockSymbol).join(',');
      let response;
      try {
        response = await fetchImpl(url, {
          method: 'GET',
          headers: {
            Accept: '*/*',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            Referer: 'https://gu.qq.com/',
            'User-Agent': 'fund-dashboard/1.0 (TiantianFundApi port)',
          },
          signal: AbortSignal.timeout(timeout),
        });
      } catch (err) {
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
          throw new Error(`腾讯行情请求超时（${timeout}ms）`, { cause: err });
        }
        const causeCode = err?.cause?.code || err?.code || err?.cause?.message || err?.message;
        throw new Error(`腾讯行情网络错误：${causeCode || '未知错误'}`, { cause: err });
      }

      let buffer;
      try {
        buffer = await response.arrayBuffer();
      } catch (err) {
        throw new Error(`腾讯行情读取响应失败：${err?.message || '未知错误'}`, { cause: err });
      }
      if (!response.ok) throw new Error(`腾讯行情接口返回 HTTP ${response.status}`);

      let text;
      try {
        text = decodeGbkResponse(buffer);
      } catch (err) {
        throw new Error(`腾讯行情解码失败：${err?.message || '未知错误'}`, { cause: err });
      }

      const results = [];
      for (const line of text.split(/\r?\n/).filter(Boolean)) {
        if (line.includes('none_match') || line.includes('FAILED')) continue;
        const stock = parseStockQuote(line);
        if (stock) results.push(stock);
      }
      return { code: 0, msg: 'success', data: results };
    },
    /** 新浪基金估值：批量获取估值涨跌与估值时间，对应原 mySinaFundValuation 接口。 */
    async getSinaFundValuations(params = {}) {
      const raw = Array.isArray(params.codes) ? params.codes.join(',') : String(params.codes ?? '');
      const codes = [...new Set(raw.split(',').map((code) => code.trim()).filter(Boolean))];
      if (!codes.length) return { code: -1, msg: '请输入基金代码', data: [] };

      const url = ENDPOINTS.mySinaFundValuation + codes.map((code) => `fu_${code}`).join(',');
      let response;
      try {
        response = await fetchImpl(url, {
          method: 'GET',
          headers: {
            Accept: '*/*',
            'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
            Referer: 'https://finance.sina.com.cn/',
            'User-Agent': 'fund-dashboard/1.0 (TiantianFundApi port)',
          },
          signal: AbortSignal.timeout(timeout),
        });
      } catch (err) {
        if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
          throw new Error(`新浪估值请求超时（${timeout}ms）`, { cause: err });
        }
        const causeCode = err?.cause?.code || err?.code || err?.cause?.message || err?.message;
        throw new Error(`新浪估值网络错误：${causeCode || '未知错误'}`, { cause: err });
      }

      let buffer;
      try {
        buffer = await response.arrayBuffer();
      } catch (err) {
        throw new Error(`新浪估值读取响应失败：${err?.message || '未知错误'}`, { cause: err });
      }
      if (!response.ok) throw new Error(`新浪估值接口返回 HTTP ${response.status}`);

      let text;
      try {
        text = decodeGbkResponse(buffer);
      } catch (err) {
        throw new Error(`新浪估值解码失败：${err?.message || '未知错误'}`, { cause: err });
      }
      const data = parseSinaFuResponse(text).map((item) =>
        formatSinaFundValuation(item.code, item.fields),
      );
      return { code: 0, msg: 'success', data };
    },
  });
}

const defaultClient = createTiantianClient();

module.exports = {
  ENDPOINTS,
  DEFAULT_TIMEOUT_MS,
  createTiantianClient,
  toStockSymbol,
  parseStockQuote,
  parseSinaFuResponse,
  getFundOverview: defaultClient.getFundOverview,
  getFundPosition: defaultClient.getFundPosition,
  getFundInterpretation: defaultClient.getFundInterpretation,
  getFundHistory: defaultClient.getFundHistory,
  searchFunds: defaultClient.searchFunds,
  getBondDuration: defaultClient.getBondDuration,
  getStockQuotes: defaultClient.getStockQuotes,
  getSinaFundValuations: defaultClient.getSinaFundValuations,
};
