'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createTiantianClient, ENDPOINTS } = require('../lib/tiantian');

function makeClient(payloadText) {
  const calls = [];
  const client = createTiantianClient({
    fetchImpl: async (url, init) => {
      calls.push({ url: String(url), init });
      return {
        ok: true,
        status: 200,
        async text() {
          return payloadText;
        },
      };
    },
  });
  return { client, calls };
}

test('getFundPerformance 使用独立累计收益接口和最小查询参数', async () => {
  const payload = {
    success: true,
    errorCode: 0,
    data: [{ PDATE: '2026-12-31', YIELD: '18.77' }],
    totalCount: 1,
  };
  const { client, calls } = makeClient('\uFEFF' + JSON.stringify(payload));
  const result = await client.getFundPerformance({
    code: '110022',
    indexCode: '000300',
    startDate: '2026-01-02',
    pointCount: 500,
  });

  assert.deepEqual(result, payload);
  assert.equal(calls.length, 1);
  const url = new URL(calls[0].url);
  assert.equal(url.origin + url.pathname, ENDPOINTS.fundVPageAccV2);
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.headers.Referer, 'https://fund.eastmoney.com/');
  const params = url.searchParams;
  assert.equal(params.get('product'), 'EFund');
  assert.equal(params.get('plat'), 'Iphone');
  assert.equal(params.get('FCODE'), '110022');
  assert.equal(params.get('RANGE'), 'ln');
  assert.equal(params.get('POINTCOUNT'), '500');
  assert.equal(params.get('INDEXCODE'), '000300');
  assert.equal(params.get('startDate'), '2026-01-02');
  assert.equal(params.get('deviceid'), null);
});

test('getFundPerformance 成立以来不传 startDate，默认指数为沪深300', async () => {
  const { client, calls } = makeClient(
    JSON.stringify({ success: true, errorCode: 0, data: [] }),
  );
  await client.getFundPerformance({ FCODE: '013835', startDate: '' });
  const params = new URL(calls[0].url).searchParams;
  assert.equal(params.get('FCODE'), '013835');
  assert.equal(params.get('INDEXCODE'), '000300');
  assert.equal(params.get('startDate'), '');
  assert.equal(params.get('POINTCOUNT'), '500');
});
