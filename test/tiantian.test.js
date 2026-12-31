'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  createTiantianClient,
  ENDPOINTS,
  DEFAULT_TIMEOUT_MS,
  toStockSymbol,
  parseStockQuote,
  parseSinaFuResponse,
} = require('../lib/tiantian');

const VALIDMARK =
  'aKVEnBbJF9Nip2Wjf4de/fSvA8W3X3iB4L6vT0Y5cxvZbEfEm17udZKUD2qy37dLRY3bzzHLDv+up/Yn3OTo5Q==';
const DEVICE_ID = '874C427C-7C24-4980-A835-66FD40B67605';

function mockClient(payloads, options = {}) {
  const calls = [];
  const client = createTiantianClient({
    ...options,
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      const index = calls.length - 1;
      const payload = Array.isArray(payloads) ? payloads[index] : payloads;
      // { __text } 用于模拟网页端脚本：每次生成新的 Response，body 可重复读取。
      if (payload && typeof payload === 'object' && typeof payload.__text === 'string') {
        return new Response(payload.__text, { status: 200 });
      }
      if (payload instanceof Response || (payload && typeof payload.text === 'function')) return payload;
      if (payload instanceof Error) throw payload;
      return new Response(JSON.stringify(payload ?? {}), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });
  return { client, calls };
}

function formOf(init) {
  return Object.fromEntries(new URLSearchParams(init.body));
}

test('client 工厂校验 fetchImpl 与 timeoutMs', () => {
  assert.throws(() => createTiantianClient({ fetchImpl: null }), /fetchImpl 必须是函数/);
  assert.throws(() => createTiantianClient({ timeoutMs: 0 }), /timeoutMs 必须是正数/);
  assert.throws(() => createTiantianClient({ timeoutMs: NaN }), /timeoutMs 必须是正数/);
  assert.doesNotThrow(() => createTiantianClient());
  assert.equal(DEFAULT_TIMEOUT_MS, 20000);
});

test('getFundOverview 用 POST 表单调用 jjxqy1_2，并带齐字段列表与 App 公共参数', async () => {
  const data = { data: { baseInfo: [{ SHORTNAME: '测试基金' }] }, success: true };
  const { client, calls } = mockClient(data);
  const result = await client.getFundOverview({ fcode: '025687', product: 'SHOULD_BE_OVERRIDDEN', ISRG: 9 });

  assert.deepEqual(result, data);
  assert.equal(calls.length, 1);
  const { url, init } = calls[0];
  assert.equal(url, ENDPOINTS.jjxqy1_2);
  assert.equal(url, 'https://dgs.tiantianfunds.com/merge/m/api/jjxqy1_2');
  assert.equal(init.method, 'POST');
  assert.match(init.headers['Content-Type'], /^application\/x-www-form-urlencoded/);
  assert.equal(init.headers.validmark, VALIDMARK);
  assert.ok(init.signal instanceof AbortSignal);
  assert.equal(init.headers.Accept, 'application/json, text/plain, */*');

  const form = formOf(init);
  // 公共参数与原 src/utils/index.js 的 baseData 一致，业务参数覆盖公共参数。
  assert.equal(form.product, 'SHOULD_BE_OVERRIDDEN');
  assert.equal(form.deviceid, DEVICE_ID);
  assert.equal(form.MobileKey, DEVICE_ID);
  assert.equal(form.plat, 'Iphone');
  assert.equal(form.PhoneType, 'IOS15.1.0');
  assert.equal(form.OSVersion, '15.5');
  assert.equal(form.version, '6.5.5');
  assert.equal(form.ServerVersion, '6.5.5');
  assert.equal(form.Version, '6.5.5');
  assert.equal(form.appVersion, '6.5.5');
  // 业务参数与模块固定字段（固定字段覆盖调用方传入的同名字段，与原模块展开顺序一致）。
  assert.equal(form.fcode, '025687');
  assert.equal(form.Fund, 'Fund');
  assert.equal(form.ISRG, '0');
  assert.equal(form.indexfields, '_id,INDEXCODE,BKID,INDEXNAME,INDEXVALUA,NEWINDEXTEXCH,PEP100');
  assert.match(form.fields, /^BENCH,ESTDIFF,INDEXNAME,LINKZSB,/);
  assert.match(form.fields, /,RZDF,PERIODNAME,SYL_1N,SYL_LN,SYL_Z,SOURCERATE,RATE,TSRQ,/);
  assert.match(form.fields, /,BESTDT_STRATEGY,BESTDT_Y,BESTDT_TWY,BESTDT_TRY,BESTDT_FY,TJDLIST,/);
  assert.match(form.fields, /,ZERODISCOUNTFLAG,ESTMARKET,MERGEESTABDATE$/);
  assert.match(form.fundUniqueInfo_fIELDS, /^FCODE,STDDEV1,STDDEV_1NRANK,/);
  assert.match(form.fundUniqueInfo_fIELDS, /,TRKERROR_5NFSC,,MAXRETRA_SDATE_SE,MAXRETRA_EDATE_SE,JGBL$/);
  assert.equal(form.fundUniqueInfo_fLFIELDS, 'FCODE,BUSINESSTYPE,BUSINESSTEXT,BUSINESSCODE,BUSINESSSUBTYPE,MARK');
  assert.equal(form.cfhFundFInfo_fields, 'INVESTMENTIDEAR,INVESTMENTIDEARIMG');
  assert.equal(form.relateThemeFields, 'FCODE,SEC_CODE,SEC_NAME,CORR_1Y,OL2TOP');
  assert.equal(form.themeFields, 'SEC_CODE,SEC_NAME,RISK_ALL,CHANCE_ALL,ISSHOW,ISSHOWSCORE,CORR_1Y');
  assert.equal(form.themeSortFields, 'CORR_1Y');
  assert.equal(form.themeSort, 'desc');
  assert.equal(form.companyFields, 'TOTALSCALE,ESTABDATE');
  assert.equal(form.fundTagFields, 'APPID,FEATYPE');
  assert.equal(form.BusinessTypeList, '1,4');
  assert.equal(form.infoFields, 'FCODE,ACTYPE,ISRG,AFSTMAX');
  assert.equal(form.rateFields, 'FIRSTCODE,MINDATE,MAXDATE,ACTYPE');
});

test('getFundPosition 用 POST 表单调用 jjxqy2 并透传业务参数与返回', async () => {
  const data = { data: { fundAssetAllocationByDate: { '2026-09-30': [] } }, success: true };
  const { client, calls } = mockClient(data);
  const result = await client.getFundPosition({ fcode: '110022', extra: 'x' });

  assert.deepEqual(result, data);
  const { url, init } = calls[0];
  assert.equal(url, ENDPOINTS.jjxqy2);
  assert.equal(url, 'https://dgs.tiantianfunds.com/merge/m/api/jjxqy2');
  assert.equal(init.method, 'POST');
  assert.equal(init.headers.validmark, VALIDMARK);
  assert.match(init.headers['Content-Type'], /^application\/x-www-form-urlencoded/);
  const form = formOf(init);
  assert.equal(form.fcode, '110022');
  assert.equal(form.extra, 'x');
  assert.equal(form.product, 'EFund');
  assert.equal(form.version, '6.5.5');
});

test('getFundInterpretation 用 GET 只传 fundCode 调用 AI 基金解读接口', async () => {
  const data = {
    data: { fundInterpret: { summary: 'QDII偏股基金，长期持有优质企业。' } },
    success: true,
  };
  const { client, calls } = mockClient(data);
  const result = await client.getFundInterpretation({ fundCode: '110011' });

  assert.deepEqual(result, data);
  const { url, init } = calls[0];
  const parsed = new URL(url);
  assert.equal(
    parsed.origin + parsed.pathname,
    'https://aicdn.tiantianfunds.com/ai-market/cdn/fundInterpretationV2',
  );
  assert.equal(init.method, 'GET');
  assert.equal(init.body, undefined);
  assert.equal(parsed.searchParams.get('fundCode'), '110011');
  assert.equal(parsed.searchParams.get('product'), null);
  assert.equal(parsed.searchParams.get('version'), null);
  assert.equal(init.headers.Referer, 'https://fund.eastmoney.com/');
  assert.equal(init.headers.validmark, VALIDMARK);
});

test('getFundHistory 优先解析网页端净值走势并按分页切片', async () => {
  const script =
    'var Data_netWorthTrend = [{"x":1798560000000,"y":3.151,"equityReturn":-0.2},{"x":1798646400000,"y":3.157,"equityReturn":0.19}];';
  const { client, calls } = mockClient({ __text: script });
  const first = await client.getFundHistory({ FCODE: '110022', pageIndex: 1, pagesize: 1 });

  assert.deepEqual(first, {
    Datas: [{ FSRQ: '2026-12-31', DWJZ: '3.157', JZZZL: '0.19' }],
    TotalCount: 2,
  });
  const { url, init } = calls[0];
  assert.match(url, /^https:\/\/fund\.eastmoney\.com\/pingzhongdata\/110022\.js/);
  assert.equal(init.method, 'GET');
  assert.equal(init.headers.Referer, 'https://fund.eastmoney.com/110022.html');

  const second = await client.getFundHistory({ FCODE: '110022', pageIndex: 2, pagesize: 1 });
  assert.deepEqual(second.Datas, [{ FSRQ: '2026-12-30', DWJZ: '3.151', JZZZL: '-0.2' }]);
  assert.equal(second.TotalCount, 2);
});

test('getFundHistory 对货币基金改用每万份收益序列', async () => {
  const script = 'var Data_millionCopiesIncome = [[1798560000000,0.207],[1798646400000,0.2056]];';
  const { client } = mockClient({ __text: script });
  const result = await client.getFundHistory({ FCODE: '000198', pageIndex: 1, pagesize: 20 });
  assert.deepEqual(result.Datas, [
    { FSRQ: '2026-12-31', DWJZ: '0.2056', JZZZL: '--' },
    { FSRQ: '2026-12-30', DWJZ: '0.207', JZZZL: '--' },
  ]);
  assert.equal(result.TotalCount, 2);
});

test('getFundHistory 在网页端不可用时回退 fundMNHisNetList', async () => {
  const data = {
    Datas: [{ FSRQ: '2026-12-18', DWJZ: '1.6643', JZZZL: '0.63' }],
    ErrCode: 0,
    Success: true,
  };
  const { client, calls } = mockClient([new Response('not found', { status: 404 }), data]);
  const result = await client.getFundHistory({ FCODE: '025687', pageIndex: 1, pagesize: 240 });

  assert.deepEqual(result, data);
  assert.equal(calls.length, 2);
  assert.match(calls[0].url, /pingzhongdata\/025687\.js/);
  assert.equal(calls[1].url, ENDPOINTS.fundMNHisNetList);
  const form = formOf(calls[1].init);
  assert.equal(form.FCODE, '025687');
  assert.equal(form.pageIndex, '1');
  assert.equal(form.pagesize, '240');
  assert.equal(form.product, 'EFund');
  assert.equal(form.deviceid, DEVICE_ID);
});

test('getBondDuration 用 GET 传递基金代码与 choiceFilter', async () => {
  const data = {
    data: {
      bondDuration: { duration: 10.8, rankingPercentile: '98%', calDate: '2026-12-25' },
      choiceDuration: [],
    },
    success: true,
  };
  const { client, calls } = mockClient(data);
  const result = await client.getBondDuration({ code: '519942' });

  assert.deepEqual(result, data);
  const { url, init } = calls[0];
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, ENDPOINTS.bondDuration);
  assert.equal(init.method, 'GET');
  assert.equal(init.body, undefined);
  assert.equal(parsed.searchParams.get('code'), '519942');
  assert.equal(parsed.searchParams.get('choiceFilter'), '(SECURITY_CODE="519942")');
  assert.equal(parsed.searchParams.get('product'), null);
  assert.equal(init.headers.Referer, 'https://fund.eastmoney.com/');
  assert.equal(init.headers.validmark, VALIDMARK);
});

test('searchFunds 用 GET 查询串调用 fundSearch，中文关键词与公共参数正确编码', async () => {
  const data = { Datas: [{ CODE: '005827', NAME: '易方达蓝筹精选混合A' }], ErrCode: 0 };
  const { client, calls } = mockClient(data);
  const result = await client.searchFunds({ key: '易方达蓝筹', m: 1 });

  assert.deepEqual(result, data);
  const { url, init } = calls[0];
  const parsed = new URL(url);
  assert.equal(parsed.origin + parsed.pathname, ENDPOINTS.fundSearch);
  assert.equal(parsed.origin + parsed.pathname, 'https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx');
  assert.equal(init.method, 'GET');
  assert.equal(init.body, undefined);
  assert.equal(init.headers.validmark, VALIDMARK);
  assert.equal(init.headers['Content-Type'], undefined);
  assert.equal(parsed.searchParams.get('key'), '易方达蓝筹');
  assert.equal(parsed.searchParams.get('m'), '1');
  assert.equal(parsed.searchParams.get('product'), 'EFund');
  assert.equal(parsed.searchParams.get('deviceid'), DEVICE_ID);
  assert.equal(parsed.searchParams.get('version'), '6.5.5');
  assert.match(url, /key=%E6%98%93%E6%96%B9%E8%BE%BE%E8%93%9D%E7%AD%B9/);
});

test('getStockQuotes 批量请求腾讯行情并解析 changePct', async () => {
  const fields = Array(88).fill('');
  Object.assign(fields, {
    0: '1',
    1: 'TestStock',
    2: '688361',
    3: '315.14',
    4: '316.10',
    5: '319.00',
    6: '5775289',
    30: '20261218161500',
    31: '-0.96',
    32: '-0.30',
    33: '322.68',
    34: '314.71',
    37: '183468',
  });
  const line = `v_sh688361="${fields.join('~')}";\n`;
  const { client, calls } = mockClient(
    new Response(Buffer.from(line, 'utf8'), {
      status: 200,
      headers: { 'content-type': 'text/html; charset=GBK' },
    }),
  );

  const result = await client.getStockQuotes({ codes: '688361,300604,01801' });
  assert.equal(result.code, 0);
  assert.deepEqual(result.data, [
    {
      code: '688361',
      name: 'TestStock',
      open: '319.00',
      prevClose: '316.10',
      current: '315.14',
      high: '322.68',
      low: '314.71',
      volume: '5775289',
      amount: '183468',
      changeAmt: '-0.96',
      changePct: '-0.30',
      time: '2026-12-18 16:15:00',
      arrow: '📉',
      isHK: false,
    },
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://qt.gtimg.cn/q=sh688361,sz300604,hk01801');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Referer, 'https://gu.qq.com/');
  assert.ok(calls[0].init.signal instanceof AbortSignal);

  assert.deepEqual(await client.getStockQuotes({ codes: '' }), {
    code: -1,
    msg: '请输入股票代码',
    data: [],
  });
  assert.equal(calls.length, 1);
  assert.equal(toStockSymbol('01801'), 'hk01801');
  assert.equal(toStockSymbol('920037'), 'bj920037');
  assert.equal(parseStockQuote('not a quote'), null);
});

test('getSinaFundValuations 批量请求新浪估值并解析涨跌与时间', async () => {
  const line =
    'var hq_str_fu_025687="TestFund,16:05:00,1.6657,1.6538,1.6538,0,0.7174,2026-12-18,1.6655,0.7055";\n' +
    'var hq_str_fu_021917="";\n';
  const { client, calls } = mockClient(
    new Response(Buffer.from(line, 'utf8'), {
      status: 200,
      headers: { 'content-type': 'application/javascript; charset=GB18030' },
    }),
  );

  const result = await client.getSinaFundValuations({ codes: '025687,021917' });
  assert.equal(result.code, 0);
  assert.deepEqual(result.data, [
    {
      code: '025687',
      name: 'TestFund',
      time: '16:05:00',
      estVal: '1.6657',
      nav: '1.6538',
      accNav: '1.6538',
      changeAmt: '0',
      changePct: '0.7174',
      date: '2026-12-18',
      deviation: '+0.72%',
      direction: '📈',
    },
  ]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://hq.sinajs.cn/list=fu_025687,fu_021917');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Referer, 'https://finance.sina.com.cn/');
  assert.ok(calls[0].init.signal instanceof AbortSignal);
  assert.deepEqual(await client.getSinaFundValuations({ codes: '' }), {
    code: -1,
    msg: '请输入基金代码',
    data: [],
  });
  assert.equal(calls.length, 1);
  assert.deepEqual(parseSinaFuResponse('var hq_str_fu_021917="";'), []);
  assert.deepEqual(parseSinaFuResponse('not a sina quote'), []);
});

test('各接口响应互不串用，同一 client 可连续调用并返回新的 JSON', async () => {
  const trend = 'var Data_netWorthTrend = [{"x":1798560000000,"y":1,"equityReturn":0}];';
  const { client, calls } = mockClient([{ n: 1 }, { n: 2 }, { __text: trend }, { n: 4 }]);
  assert.deepEqual(await client.getFundOverview({ fcode: '000001' }), { n: 1 });
  assert.deepEqual(await client.getFundPosition({ fcode: '000001' }), { n: 2 });
  assert.deepEqual(await client.getFundHistory({ FCODE: '000001' }), {
    Datas: [{ FSRQ: '2026-12-30', DWJZ: '1', JZZZL: '0' }],
    TotalCount: 1,
  });
  assert.deepEqual(await client.searchFunds({ key: '华夏' }), { n: 4 });
  assert.equal(calls.length, 4);
  assert.deepEqual(
    calls.map((c) => new URL(c.url).origin),
    ['https://dgs.tiantianfunds.com', 'https://dgs.tiantianfunds.com', 'https://fund.eastmoney.com', 'https://fundsuggest.eastmoney.com'],
  );
});

test('错误类型：HTTP 状态码', async () => {
  await assert.rejects(
    mockClient(new Response('upstream busy', { status: 503 })).client.getFundOverview({ fcode: '025687' }),
    /基金概况接口返回 HTTP 503/,
  );
  await assert.rejects(
    mockClient(new Response('{}', { status: 500 })).client.searchFunds({ key: '易方达' }),
    /基金搜索接口返回 HTTP 500/,
  );
});

test('错误类型：非 JSON 与读取响应失败', async () => {
  await assert.rejects(
    mockClient(new Response('<html>维护中</html>', { status: 200 })).client.getFundPosition({ fcode: '110022' }),
    /持仓配置接口返回了非 JSON 内容/,
  );
  const brokenResponse = {
    ok: true,
    status: 200,
    async text() {
      throw new Error('stream closed');
    },
  };
  await assert.rejects(
    mockClient(brokenResponse).client.getFundHistory({ FCODE: '110022' }),
    /历史净值读取响应失败：stream closed/,
  );
});

test('错误类型：网络异常保留底层错误码', async () => {
  const networkError = new TypeError('fetch failed', { cause: Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }) });
  await assert.rejects(
    mockClient(networkError).client.getFundOverview({ fcode: '025687' }),
    /基金概况网络错误：ECONNREFUSED/,
  );
  await assert.rejects(mockClient(new Error('socket hang up')).client.getFundOverview({ fcode: '025687' }), /基金概况网络错误：socket hang up/);
});

test('错误类型：超时使用 TimeoutError 并标注配置的超时毫秒数', async () => {
  const timeoutError = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
  await assert.rejects(
    mockClient(timeoutError, { timeoutMs: 1234 }).client.searchFunds({ key: '易方达' }),
    (err) => err.message === '基金搜索请求超时（1234ms）' && err.cause === timeoutError,
  );
  const abortError = new DOMException('This operation was aborted', 'AbortError');
  await assert.rejects(
    mockClient(abortError, { timeoutMs: 4321 }).client.getFundPosition({ fcode: '025687' }),
    /持仓配置请求超时（4321ms）/,
  );
});
