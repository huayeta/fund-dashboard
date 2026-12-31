'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  FUND_TYPES_URL,
  FundTypeUpstreamError,
  normalizeFundTypes,
  createFundTypeClient,
} = require('../lib/fund-types.js');

const typePayload = {
  data: [
    {
      PARAM_DES: '--',
      PARAM_CODE: '000',
      C_ID: '3',
      C_ISDEL: '--',
      PARAM_VAL: '指数型',
      PALID_FLAG: 1,
      VALID_FLAG: 1,
      PARENT_ID: '1',
    },
    {
      PARAM_CODE: '000001',
      C_ID: '14',
      PARAM_VAL: '指数型-股票',
      VALID_FLAG: 1,
      PARENT_ID: '3',
    },
    {
      PARAM_CODE: '000002',
      C_ID: '15',
      PARAM_VAL: '指数型-固收',
      VALID_FLAG: 1,
      PARENT_ID: '3',
    },
    {
      PARAM_CODE: '001',
      C_ID: '4',
      PARAM_VAL: '股票型',
      VALID_FLAG: 1,
      PARENT_ID: '1',
    },
    {
      PARAM_CODE: '001001',
      C_ID: '19',
      PARAM_VAL: '股票型',
      VALID_FLAG: 1,
      PARENT_ID: '4',
    },
    {
      PARAM_CODE: '002',
      C_ID: '5',
      PARAM_VAL: '混合型',
      VALID_FLAG: 1,
      PARENT_ID: '1',
    },
    {
      PARAM_CODE: '002001',
      C_ID: '20',
      PARAM_VAL: '混合型-偏股',
      VALID_FLAG: 1,
      PARENT_ID: '5',
    },
    {
      PARAM_CODE: '002002',
      C_ID: '21',
      PARAM_VAL: '混合型-平衡',
      VALID_FLAG: 1,
      PARENT_ID: '5',
    },
    {
      PARAM_CODE: '011',
      C_ID: '10',
      PARAM_VAL: 'REITs',
      VALID_FLAG: 1,
      PARENT_ID: '1',
    },
    {
      PARAM_CODE: '011001',
      C_ID: '43',
      PARAM_VAL: 'REITs',
      VALID_FLAG: 1,
      PARENT_ID: '10',
    },
    {
      PARAM_CODE: '099',
      C_ID: '99',
      PARAM_VAL: '停用类型',
      VALID_FLAG: 0,
      PARENT_ID: '1',
    },
    {
      PARAM_CODE: '099001',
      C_ID: '100',
      PARAM_VAL: '停用类型-子类',
      VALID_FLAG: 1,
      PARENT_ID: '99',
    },
    {
      PARAM_CODE: '012',
      C_ID: '12',
      PARAM_VAL: '没有子类的类型',
      VALID_FLAG: 1,
      PARENT_ID: '1',
    },
  ],
};

function fakeResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

test('normalizeFundTypes 生成两级类型、短标签并过滤停用与孤立节点', () => {
  const categories = normalizeFundTypes(typePayload);
  assert.deepEqual(
    categories.map((category) => ({
      code: category.code,
      label: category.label,
      shortLabel: category.shortLabel,
      children: category.children.map((child) => [child.code, child.label, child.shortLabel]),
    })),
    [
      {
        code: '000',
        label: '指数型',
        shortLabel: '指数',
        children: [
          ['000001', '指数型-股票', '股票'],
          ['000002', '指数型-固收', '固收'],
        ],
      },
      {
        code: '001',
        label: '股票型',
        shortLabel: '股票',
        children: [['001001', '股票型', '股票型']],
      },
      {
        code: '002',
        label: '混合型',
        shortLabel: '混合',
        children: [
          ['002001', '混合型-偏股', '偏股'],
          ['002002', '混合型-平衡', '平衡'],
        ],
      },
      {
        code: '011',
        label: 'REITs',
        shortLabel: 'REITs',
        children: [['011001', 'REITs', 'REITs']],
      },
    ],
  );
});

test('normalizeFundTypes 拒绝格式错误或没有可用类型的响应', () => {
  for (const payload of [null, {}, { data: null }, { data: [] }, { data: [{ bad: true }] }]) {
    assert.throws(() => normalizeFundTypes(payload), (error) => {
      assert.ok(error instanceof FundTypeUpstreamError);
      return true;
    });
  }
});

test('基金类型客户端使用固定字典 URL、缓存并支持强制刷新', async () => {
  let currentTime = 1000;
  let calls = 0;
  const seenUrls = [];
  const client = createFundTypeClient({
    fetchImpl: async (url, init) => {
      calls += 1;
      seenUrls.push(url);
      assert.equal(init.method, 'GET');
      assert.equal(init.headers.Accept.includes('application/json'), true);
      return fakeResponse(typePayload);
    },
    now: () => currentTime,
    cacheTtlMs: 1000,
  });

  const first = await client.getTypes();
  assert.equal(first.fromCache, false);
  assert.equal(first.categories.length, 4);
  assert.equal(first.source, 'fundRsDimDict');
  assert.equal(new Date(first.updatedAt).getTime(), 1000);
  assert.equal(seenUrls[0], FUND_TYPES_URL);
  assert.match(seenUrls[0], /fundRsDimDict/);
  assert.match(seenUrls[0], /FIELDS=C_ID,PARAM_CODE/);

  const cached = await client.getTypes();
  assert.equal(cached.fromCache, true);
  assert.equal(calls, 1);

  currentTime = 2001;
  const expired = await client.getTypes();
  assert.equal(expired.fromCache, false);
  assert.equal(calls, 2);

  const forced = await client.getTypes({ refresh: true });
  assert.equal(forced.fromCache, false);
  assert.equal(calls, 3);
});

test('基金类型客户端合并并发请求并转换错误为友好信息', async () => {
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let calls = 0;
  const client = createFundTypeClient({
    fetchImpl: async () => {
      calls += 1;
      await gate;
      return fakeResponse(typePayload);
    },
  });
  const first = client.getTypes();
  const second = client.getTypes();
  release();
  const [a, b] = await Promise.all([first, second]);
  assert.equal(calls, 1);
  assert.equal(a.fromCache, false);
  assert.equal(b.fromCache, true);

  const httpClient = createFundTypeClient({
    fetchImpl: async () => fakeResponse({ error: 'bad' }, 500),
  });
  await assert.rejects(() => httpClient.getTypes(), /HTTP 500/);

  const timeoutClient = createFundTypeClient({
    fetchImpl: async () => {
      const error = new Error('The operation was aborted');
      error.name = 'TimeoutError';
      throw error;
    },
  });
  await assert.rejects(() => timeoutClient.getTypes(), /响应超时/);

  const networkClient = createFundTypeClient({
    fetchImpl: async () => {
      throw new TypeError('fetch failed');
    },
  });
  await assert.rejects(() => networkClient.getTypes(), /暂时不可用/);

  const invalidJsonClient = createFundTypeClient({
    fetchImpl: async () => ({
      ok: true,
      status: 200,
      json: async () => {
        throw new Error('bad json');
      },
    }),
  });
  await assert.rejects(() => invalidJsonClient.getTypes(), /返回格式异常/);

  const invalidDataClient = createFundTypeClient({
    fetchImpl: async () => fakeResponse({ data: [] }),
  });
  await assert.rejects(() => invalidDataClient.getTypes(), /没有可用的类型/);
});

test('createFundTypeClient 校验注入配置', () => {
  assert.throws(() => createFundTypeClient({ fetchImpl: null }), /fetchImpl 必须是函数/);
  assert.throws(
    () => createFundTypeClient({ fetchImpl: async () => {}, timeoutMs: 0 }),
    /timeoutMs 必须是正数/,
  );
  assert.throws(
    () => createFundTypeClient({ fetchImpl: async () => {}, cacheTtlMs: -1 }),
    /cacheTtlMs 必须是非负数/,
  );
  assert.throws(
    () => createFundTypeClient({ fetchImpl: async () => {}, now: 'now' }),
    /now 必须是函数/,
  );
});
