'use strict';

/**
 * 天天基金数据抓取层（从 TiantianFundApi 项目迁入，仅保留看板用到的 4 个接口）。
 *
 * 原项目：https://github.com/kouchao/TiantianFundApi （MIT License，Copyright (c) 2021 kouchao）
 * 原实现依赖 axios + Koa，在单独的 3000 端口进程中转发以下请求：
 *   src/module/jjxqy1_2.js          基金概况
 *   src/module/jjxqy2.js            持仓 / 资产配置
 *   src/module/fundMNHisNetList.js  历史净值
 *   src/module/fundSearch.js        基金搜索
 *   src/utils/index.js              baseData、validmark 及表单/查询参数组装
 *
 * 迁入后改用 Node 内置 fetch、URLSearchParams、AbortSignal.timeout，不依赖 axios，也不需要再启动
 * TiantianFundApi。公开函数只接受业务参数，不发散为通用代理；请求目标固定为下面的四个 HTTPS 地址。
 */

const ENDPOINTS = Object.freeze({
  jjxqy1_2: 'https://dgs.tiantianfunds.com/merge/m/api/jjxqy1_2',
  jjxqy2: 'https://dgs.tiantianfunds.com/merge/m/api/jjxqy2',
  fundMNHisNetList: 'https://fundmobapi.eastmoney.com/FundMNewApi/FundMNHisNetList',
  fundSearch: 'https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx',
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

// 以下字段列表与原 src/module/jjxqy1_2.js 的请求体一致。
const OVERVIEW_FIELDS = Object.freeze({
  indexfields: '_id,INDEXCODE,BKID,INDEXNAME,INDEXVALUA,NEWINDEXTEXCH,PEP100',
  fields:
    'BENCH,ESTDIFF,INDEXNAME,LINKZSB,INDEXCODE,NEWTEXCH,FTYPE,FCODE,BAGTYPE,RISKLEVEL,TTYPENAME,PTDT_FY,PTDT_TRY,PTDT_TWY,PTDT_Y,DWDT_FY,DWDT_TRY,DWDT_TWY,DWDT_Y,MBDT_FY,MBDT_TRY,MBDT_TWY,MBDT_Y,YDDT_FY,YDDT_TRY,YDDT_TWY,YDDT_Y,BFUNDTYPE,YMATCHCODEA,RLEVEL_SZ,RLEVEL_CX,ESTABDATE,JJGS,JJGSID,ENDNAV,FEGMRQ,SHORTNAME,TTYPE,TJDIN,FUNDEXCHG,LISTTEXCHMARK,FSRQ,ISSBDATE,ISSEDATE,FEATURE,DWJZ,LJJZ,MINRG,RZDF,PERIODNAME,SYL_1N,SYL_LN,SYL_Z,SOURCERATE,RATE,TSRQ,BTYPE,BUY,BENCHCODE,BENCH_CORR,TRKERROR,BENCHRATIO,NEWINDEXTEXCH,BESTDT_STRATEGY,BESTDT_Y,BESTDT_TWY,BESTDT_TRY,BESTDT_FY',
  fundUniqueInfo_fIELDS:
    'FCODE,STDDEV1,STDDEV_1NRANK,STDDEV_1NFSC,STDDEV3,STDDEV_3NRANK,STDDEV_3NFSC,STDDEV5,STDDEV_5NRANK,STDDEV_5NFSC,SHARP1,SHARP_1NRANK,SHARP_1NFSC,SHARP3,SHARP_3NRANK,SHARP_3NFSC,SHARP5,SHARP_5NRANK,SHARP_5NFSC,MAXRETRA1,MAXRETRA_1NRANK,MAXRETRA_1NFSC,MAXRETRA3,MAXRETRA_3NRANK,MAXRETRA_3NFSC,MAXRETRA5,MAXRETRA_5NRANK,MAXRETRA_5NFSC,TRKERROR1,TRKERROR_1NRANK,TRKERROR_1NFSC,TRKERROR3,TRKERROR_3NRANK,TRKERROR_3NFSC,TRKERROR5,TRKERROR_5NRANK,TRKERROR_5NFSC',
  fundUniqueInfo_fLFIELDS: 'FCODE,BUSINESSTYPE,BUSINESSTEXT,BUSINESSCODE,BUSINESSSUBTYPE,MARK',
  cfhFundFInfo_fields: 'INVESTMENTIDEAR,INVESTMENTIDEARIMG',
  ISRG: 0,
  relateThemeFields: 'FCODE,SEC_CODE,SEC_NAME,CORR_1Y,OL2TOP',
});

const DEFAULT_TIMEOUT_MS = 20000;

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

  async function requestJson(label, endpoint, method, params) {
    const url = new URL(endpoint);
    const headers = { ...APP_HEADERS };
    const init = { method, headers, signal: AbortSignal.timeout(timeout) };

    if (method === 'GET') {
      // 与原 src/utils/index.js 的 request() 一致：公共参数在前，业务参数在后。
      url.search = new URLSearchParams({ ...APP_QUERY, ...params }).toString();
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
      return JSON.parse(text);
    } catch {
      throw new Error(`${label}接口返回了非 JSON 内容`);
    }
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
    /** 历史净值：对应原 fundMNHisNetList 接口。 */
    getFundHistory(params = {}) {
      return requestJson('历史净值', ENDPOINTS.fundMNHisNetList, 'POST', { ...params });
    },
    /** 基金搜索：对应原 fundSearch 接口。 */
    searchFunds(params = {}) {
      return requestJson('基金搜索', ENDPOINTS.fundSearch, 'GET', { ...params });
    },
  });
}

const defaultClient = createTiantianClient();

module.exports = {
  ENDPOINTS,
  DEFAULT_TIMEOUT_MS,
  createTiantianClient,
  getFundOverview: defaultClient.getFundOverview,
  getFundPosition: defaultClient.getFundPosition,
  getFundHistory: defaultClient.getFundHistory,
  searchFunds: defaultClient.searchFunds,
};
