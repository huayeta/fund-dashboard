'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  RANK_ORIGIN,
  RankQueryError,
  RankUpstreamError,
  parseRankQuery,
  buildRankRequest,
  normalizeRankItem,
  normalizeCount,
  createRankClient,
} = require('../lib/rank.js');

const sampleRaw = {
  fundCode: '025687',
  fundName: '示例成长混合A',
  ftype: '混合型-偏股',
  ptype: 'F',
  company: '示例基金',
  fundSize: '1234567890.5',
  fundtype: '002',
  feature: '',
  jzrq: '1798646400000',
  establishDate: '1634486400000',
  perNav: '3.2445',
  daySyl: '0.63',
  weekSyl: '-1.2%',
  monthSyl: '2.3',
  qsyl: '4.5',
  hySyl: '8.1',
  sySyl: '12.2',
  yearSyl: '34.56',
  twySyl: '80',
  trySyl: '120.5',
  fySyl: '200',
  lnSyl: '300',
  ptdtY: '4.2',
  ptdtTWY: '10.2',
  ptdtTRY: '15.2',
  ptdtFY: '25.2',
  bestDtY: '8.2',
  bestDtTWY: '20.2',
  bestDtTRY: '',
  bestDtFY: '--',
};

const selectPayload = {
  Succeed: true,
  ErrCode: 0,
  Data: [sampleRaw],
};
const countPayload = { Succeed: true, ErrCode: 0, Data: 23991 };

function fakeResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

function createFakeFetch({ onSelect, onCount } = {}) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    if (url.endsWith('/fundSelect')) {
      return onSelect ? onSelect(url, init) : fakeResponse(selectPayload);
    }
    if (url.endsWith('/fundCount')) {
      return onCount ? onCount(url, init) : fakeResponse(countPayload);
    }
    throw new Error(`unexpected URL: ${url}`);
  };
  return { calls, fetchImpl };
}

test('parseRankQuery 默认按近1年收益降序、20条/页', () => {
  assert.deepEqual(parseRankQuery(new URLSearchParams()), {
    view: 'sy',
    category: 'all',
    subtype: null,
    otherTypes: [],
    hkTypes: [],
    period: null,
    sort: 'y1',
    order: 'desc',
    page: 1,
    pageSize: 20,
    refresh: false,
  });
  assert.deepEqual(parseRankQuery({}), {
    view: 'sy',
    category: 'all',
    subtype: null,
    otherTypes: [],
    hkTypes: [],
    period: null,
    sort: 'y1',
    order: 'desc',
    page: 1,
    pageSize: 20,
    refresh: false,
  });
});

test('parseRankQuery 解析定投类别、周期、排序、分页和强制刷新', () => {
  const query = parseRankQuery(
    new URLSearchParams(
      'view=DT&category=stock&period=2Y&sort=Ordinary&order=ASC&page=3&pageSize=50&refresh=1&otherType=031&hkType=hk001,hk002&rawParams=ignored',
    ),
  );
  assert.deepEqual(query, {
    view: 'dt',
    category: 'stock',
    subtype: null,
    otherTypes: ['031'],
    hkTypes: ['hk001', 'hk002'],
    period: '2y',
    sort: 'ordinary',
    order: 'asc',
    page: 3,
    pageSize: 50,
    refresh: true,
  });
  assert.equal('rawParams' in query, false);
});

test('parseRankQuery 拒绝未知视图、类型、排序字段、方向、周期和非法分页', () => {
  const invalid = [
    [{ view: 'nav' }, /排行类型/],
    [{ category: 'etf' }, /基金类型/],
    [{ sort: 'income' }, /收益排行不支持/],
    [{ category: 'money', sort: 'nav' }, /货币基金排行不支持/],
    [{ subtype: '12345' }, /细分类型/],
    [{ subtype: 'abc123' }, /细分类型/],
    [{ otherType: '999' }, /其他属性/],
    [{ otherType: 'ETF' }, /其他属性/],
    [{ hkType: 'hk003' }, /香港基金/],
    [{ order: 'sideways' }, /排序方向/],
    [{ view: 'dt', sort: 'day' }, /定投排行只支持/],
    [{ view: 'dt', period: '10y' }, /定投周期/],
    [{ page: '0' }, /页码/],
    [{ page: '1.5' }, /页码必须是正整数/],
    [{ page: '1000001' }, /页码超出/],
    [{ pageSize: '25' }, /每页条数只支持/],
    [{ pageSize: 'abc' }, /每页条数必须是正整数/],
  ];
  for (const [params, pattern] of invalid) {
    assert.throws(() => parseRankQuery(params), (err) => {
      assert.ok(err instanceof RankQueryError);
      assert.match(err.message, pattern);
      return true;
    });
  }
});

test('收益榜请求使用真实 orderField，分类仅通过 rsbType 传递', () => {
  const query = parseRankQuery({ category: 'stock' });
  const { select, count } = buildRankRequest(query);
  assert.equal(select.pageType, '2');
  assert.equal(select.rankSy, '1');
  assert.equal(select.abnormal, '3');
  assert.equal(select.isSale, '1');
  assert.equal(select.orderField, '5_6_-1');
  assert.equal(select.rsbType, '001001');
  assert.equal(select.pageIndex, '1');
  assert.equal(select.pageNum, '20');
  assert.equal(select.fundCount, undefined);
  assert.equal(count.isSale, '1');
  assert.equal(count.isDt, undefined);
  assert.equal(count.rsbType, '001001');
  assert.equal(count.pageIndex, undefined);
  assert.equal(count.rankSy, undefined);

  const asc = buildRankRequest(parseRankQuery({ sort: 'm1', order: 'asc', page: 2, pageSize: 50 }));
  assert.equal(asc.select.orderField, '5_3__1');
  assert.equal(asc.select.pageIndex, '2');
  assert.equal(asc.select.pageNum, '50');
  assert.equal(asc.select.rsbType, undefined);

  const reits = buildRankRequest(parseRankQuery({ category: 'reits' }));
  assert.equal(reits.select.rsbType, '011001');
  assert.equal(reits.count.rsbType, '011001');

  const bond = buildRankRequest(parseRankQuery({ category: 'bond' }));
  assert.equal(bond.select.rsbType, '003001,003006,003007,003002,003003,003004');

  const subtype = buildRankRequest(
    parseRankQuery({ category: 'mixed', subtype: '002003' }),
  );
  assert.equal(subtype.select.rsbType, '002003');
  assert.equal(subtype.count.rsbType, '002003');

  const etfOnExchange = buildRankRequest(parseRankQuery({ otherType: '010' }));
  assert.equal(etfOnExchange.select.otherType, '010');
  assert.equal(etfOnExchange.select.isSale, undefined);
  assert.equal(etfOnExchange.count.otherType, '010');
  assert.equal(etfOnExchange.count.isSale, undefined);

  const etfFeeder = buildRankRequest(parseRankQuery({ otherType: '031' }));
  assert.equal(etfFeeder.select.otherType, '031');
  assert.equal(etfFeeder.select.isSale, '1');
  assert.equal(etfFeeder.count.isSale, '1');

  const multiAttribute = buildRankRequest(
    parseRankQuery({ otherType: '031,010,031' }),
  );
  assert.equal(multiAttribute.select.otherType, '010,031');
  assert.equal(multiAttribute.select.isSale, undefined);
  assert.equal(multiAttribute.count.otherType, '010,031');

  const hk = buildRankRequest(parseRankQuery({ hkType: 'hk001,hk002' }));
  assert.equal(hk.select.rsbType, 'hk001,hk002');
  assert.equal(hk.select.isSale, '1');
  assert.equal(hk.count.rsbType, 'hk001,hk002');
  assert.equal(hk.count.isSale, '1');

  const hkWithCategory = buildRankRequest(
    parseRankQuery({ category: 'mixed', hkType: 'hk001' }),
  );
  assert.equal(
    hkWithCategory.select.rsbType,
    '002001,002002,002003,002004,002005,hk001',
  );
});

test('货币榜使用货币列排序字段并可单独指定分类', () => {
  const sevenDay = buildRankRequest(parseRankQuery({ category: 'money', sort: 'y7' }));
  assert.equal(sevenDay.select.orderField, '15_-1');
  assert.equal(sevenDay.select.rsbType, '005001,005002');
  assert.equal(sevenDay.count.rsbType, '005001,005002');
  assert.equal(sevenDay.select.isSale, '1');

  const incomeAsc = buildRankRequest(
    parseRankQuery({ category: 'money', sort: 'income', order: 'asc' }),
  );
  assert.equal(incomeAsc.select.orderField, 'DWJZ__1');
  assert.equal(parseRankQuery({ category: 'money' }).sort, 'y1');
});

test('定投榜按普通/智能列和周期生成专用排序代码', () => {
  const defaults = buildRankRequest(parseRankQuery({ view: 'dt' }));
  assert.equal(defaults.select.orderField, '19_6_-1');
  assert.equal(defaults.select.rankDt, '1');
  assert.equal(defaults.select.isDt, '1');
  assert.equal(defaults.select.rankSy, undefined);
  assert.equal(defaults.select.isSale, undefined);
  assert.equal(defaults.count.isDt, '1');
  assert.equal(defaults.count.rankDt, undefined);
  assert.equal(defaults.select.rsbType, undefined);

  const ordinary = buildRankRequest(
    parseRankQuery({
      view: 'dt',
      category: 'mixed',
      period: '3y',
      sort: 'ordinary',
      order: 'asc',
    }),
  );
  assert.equal(ordinary.select.orderField, '9_8__1');
  assert.equal(ordinary.select.rsbType, '002001,002002,002003,002004,002005');
  assert.equal(ordinary.count.isDt, '1');

  const smartFive = buildRankRequest(parseRankQuery({ view: 'dt', period: '5y', sort: 'smart' }));
  assert.equal(smartFive.select.orderField, '19_9_-1');
});

test('normalizeRankItem 转换数值、缺失值、日期并限制文本', () => {
  const item = normalizeRankItem(sampleRaw);
  assert.equal(item.code, '025687');
  assert.equal(item.name, '示例成长混合A');
  assert.equal(item.type, '混合型-偏股');
  assert.equal(item.company, '示例基金');
  assert.equal(item.fundSize, 1234567890.5);
  assert.equal(item.navDate, '2026-12-31');
  assert.equal(item.establishDate, '2021-10-18');
  assert.equal(item.moneyStandard, false);
  assert.deepEqual(item.values, {
    nav: 3.2445,
    day: 0.63,
    w1: -1.2,
    m1: 2.3,
    m3: 4.5,
    m6: 8.1,
    ytd: 12.2,
    y1: 34.56,
    y2: 80,
    y3: 120.5,
    y5: 200,
    all: 300,
    scale: 1234567890.5,
    income: null,
    y7: null,
    y14: null,
    y28: null,
    y35: null,
    ordinary: { '1y': 4.2, '2y': 10.2, '3y': 15.2, '5y': 25.2 },
    smart: { '1y': 8.2, '2y': 20.2, '3y': null, '5y': null },
  });

  const dirty = normalizeRankItem({
    fundCode: '000001',
    fundName: '名'.repeat(300),
    daySyl: 'not-a-number',
  });
  assert.equal(dirty.name.length, 200);
  assert.equal(dirty.values.day, null);
  assert.equal(dirty.type, null);
});

test('normalizeRankItem 仅对普通货币基金填写万份收益和年化字段', () => {
  const ordinary = normalizeRankItem({
    fundCode: '004078',
    fundName: '普通货币',
    fundtype: '005',
    perNav: '0.3308',
    accPerNav: '2.0350',
    ftyi: '1.75',
    teyi: '1.38',
    tfyi: '1.30',
  });
  assert.equal(ordinary.moneyStandard, true);
  assert.equal(ordinary.values.income, 0.3308);
  assert.equal(ordinary.values.y7, 2.035);
  assert.equal(ordinary.values.y14, 1.75);
  assert.equal(ordinary.values.y28, 1.38);
  assert.equal(ordinary.values.y35, 1.3);
  assert.equal(ordinary.values.nav, 0.3308);

  const floatingNav = normalizeRankItem({
    fundCode: '003816',
    fundName: '浮动净值货币',
    fundtype: '205',
    perNav: '100.0516',
    accPerNav: '134.1408',
    ftyi: '',
  });
  assert.equal(floatingNav.moneyStandard, false);
  assert.equal(floatingNav.values.nav, 100.0516);
  assert.equal(floatingNav.values.income, null);
  assert.equal(floatingNav.values.y7, null);
  assert.equal(floatingNav.values.y14, null);
  assert.equal(floatingNav.values.y28, null);
  assert.equal(floatingNav.values.y35, null);
});

test('normalizeRankItem 丢弃非6位代码或非对象条目', () => {
  assert.equal(normalizeRankItem(null), null);
  assert.equal(normalizeRankItem([]), null);
  assert.equal(normalizeRankItem({ fundCode: 'abc' }), null);
  assert.equal(normalizeRankItem({ fundCode: '12345' }), null);
  assert.equal(normalizeCount('23991'), 23991);
  assert.equal(normalizeCount(0), 0);
  assert.equal(normalizeCount(-1), null);
  assert.equal(normalizeCount(1.5), null);
  assert.equal(normalizeCount(''), null);
});

test('排行客户端并行请求列表和总数、转换响应并命中缓存', async () => {
  let nowMs = 1_800_000_000_000;
  const { calls, fetchImpl } = createFakeFetch();
  const client = createRankClient({
    fetchImpl,
    timeoutMs: 1234,
    cacheTtlMs: 60000,
    now: () => nowMs,
  });
  const query = parseRankQuery({ pageSize: 10, page: 2, sort: 'day' });
  const result = await client.getRank(query);

  assert.equal(calls.length, 2);
  const selectCall = calls.find((call) => call.url.endsWith('/fundSelect'));
  const countCall = calls.find((call) => call.url.endsWith('/fundCount'));
  assert.ok(selectCall.url.startsWith(`${RANK_ORIGIN}/condition/conditionFund/`));
  assert.equal(selectCall.init.method, 'POST');
  assert.equal(selectCall.init.headers['Content-Type'], 'application/x-www-form-urlencoded; charset=UTF-8');
  assert.ok(selectCall.init.signal instanceof AbortSignal);
  const selectBody = new URLSearchParams(selectCall.init.body);
  const countBody = new URLSearchParams(countCall.init.body);
  assert.equal(selectBody.get('orderField'), '5_1_-1');
  assert.equal(selectBody.get('pageIndex'), '2');
  assert.equal(selectBody.get('pageNum'), '10');
  assert.equal(selectBody.get('pageType'), '2');
  assert.equal(countBody.get('pageType'), '2');
  assert.equal(countBody.get('isSale'), '1');
  assert.equal(countBody.get('pageIndex'), null);
  assert.equal(selectBody.get('pageIndex'), '2');

  assert.equal(result.ok, true);
  assert.equal(result.total, 23991);
  assert.equal(result.totalPages, 2400);
  assert.equal(result.page, 2);
  assert.equal(result.pageSize, 10);
  assert.equal(result.fromCache, false);
  assert.equal(result.updatedAt, new Date(nowMs).toISOString());
  assert.equal(result.items.length, 1);
  assert.equal(result.items[0].code, '025687');
  assert.equal(result.items[0].values.y1, 34.56);
  assert.equal('Succeed' in result, false);

  const cached = await client.getRank(query);
  assert.equal(cached.fromCache, true);
  assert.equal(cached.updatedAt, result.updatedAt);
  assert.equal(calls.length, 2);

  nowMs += 60001;
  const refreshed = await client.getRank(query);
  assert.equal(refreshed.fromCache, false);
  assert.equal(calls.length, 4);

  const forced = await client.getRank({ ...query, refresh: true });
  assert.equal(forced.fromCache, false);
  assert.equal(calls.length, 6);
});

test('排行客户端缓存不同查询，并合并同时进行的相同请求', async () => {
  let release;
  let blocked = true;
  let nowMs = 1_800_000_000_000;
  const { calls, fetchImpl } = createFakeFetch({
    onSelect: async () => {
      if (blocked) await new Promise((resolve) => { release = resolve; });
      return fakeResponse(selectPayload);
    },
  });
  const client = createRankClient({ fetchImpl, cacheTtlMs: 60000, now: () => nowMs });
  const firstQuery = parseRankQuery({ category: 'stock' });
  const firstPromise = client.getRank(firstQuery);
  const secondPromise = client.getRank(firstQuery);
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls.length, 2);
  blocked = false;
  release();
  const [first, second] = await Promise.all([firstPromise, secondPromise]);
  assert.equal(first.fromCache, false);
  assert.equal(second.fromCache, true);
  assert.equal(first.total, 23991);
  assert.equal(calls.length, 2);

  const other = await client.getRank(parseRankQuery({ category: 'bond' }));
  assert.equal(other.fromCache, false);
  assert.equal(calls.length, 4);
  assert.equal(calls[2].init.body.includes('rsbType=003001'), true);
});

test('排行客户端把超时、网络、HTTP 和非成功载荷转换为友好错误', async () => {
  const query = parseRankQuery();
  const clients = [
    {
      fetchImpl: async () => {
        throw Object.assign(new Error('timed out'), { name: 'TimeoutError' });
      },
      pattern: /请求超时/,
    },
    {
      fetchImpl: async () => {
        throw new TypeError('fetch failed');
      },
      pattern: /网络请求失败/,
    },
    {
      fetchImpl: async () => fakeResponse({ Succeed: true, ErrCode: 0, Data: [] }, 500),
      pattern: /HTTP 500/,
    },
    {
      fetchImpl: async () => fakeResponse({ Succeed: false, ErrCode: 1, Data: [] }),
      pattern: /返回异常/,
    },
    {
      fetchImpl: async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError('bad'); } }),
      pattern: /返回格式异常/,
    },
  ];
  for (const { fetchImpl, pattern } of clients) {
    const client = createRankClient({ fetchImpl });
    await assert.rejects(client.getRank(query), (err) => {
      assert.ok(err instanceof RankUpstreamError);
      assert.match(err.message, pattern);
      return true;
    });
  }
});

test('排行客户端校验列表与总数结构，错误不会暴露原始响应', async () => {
  const query = parseRankQuery();
  const badList = createFakeFetch({ onSelect: () => fakeResponse({ Succeed: true, ErrCode: 0, Data: {} }) });
  await assert.rejects(
    createRankClient({ fetchImpl: badList.fetchImpl }).getRank(query),
    (err) => err instanceof RankUpstreamError && /列表格式异常/.test(err.message),
  );

  const badCount = createFakeFetch({
    onCount: () => fakeResponse({ Succeed: true, ErrCode: 0, Data: 'secret-value' }),
  });
  await assert.rejects(
    createRankClient({ fetchImpl: badCount.fetchImpl }).getRank(query),
    (err) => {
      assert.ok(err instanceof RankUpstreamError);
      assert.match(err.message, /总数格式异常/);
      assert.equal(err.message.includes('secret-value'), false);
      return true;
    },
  );
});

test('createRankClient 校验注入配置', () => {
  assert.throws(() => createRankClient({ fetchImpl: null }), /fetchImpl 必须是函数/);
  assert.throws(() => createRankClient({ fetchImpl: async () => {}, timeoutMs: 0 }), /timeoutMs 必须是正数/);
  assert.throws(() => createRankClient({ fetchImpl: async () => {}, cacheTtlMs: -1 }), /cacheTtlMs 必须是非负数/);
  assert.throws(() => createRankClient({ fetchImpl: async () => {}, now: 'now' }), /now 必须是函数/);
});
