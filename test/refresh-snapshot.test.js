'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const { fetchFundRow } = require('../server');
const { buildRow } = require('../lib/aggregate');

const CODE = '025687';

function overview({ name = '旧基金', navDate = '2026-01-05', success = true } = {}) {
  return {
    success,
    data: {
      baseInfo: [
        {
          FCODE: CODE,
          SHORTNAME: name,
          FTYPE: '股票型',
          JJGS: '示例基金公司',
          RZDF: '1.00',
          FSRQ: navDate,
        },
      ],
      FundPeriodIncrease: [],
      uniqueInfo: [],
    },
  };
}

function position({ stock = '80', holding = '旧重仓', empty = false } = {}) {
  if (empty) return { success: true, data: {} };
  return {
    success: true,
    data: {
      fundAssetAllocationByDate: {
        '2025-12-31': [{ GP: stock, ZQ: '10', HB: '5', QT: '0', JJ: '0' }],
      },
      fundInverstPosition: {
        fundStocks: [{ GPDM: '000001', GPJC: holding, JZBL: '20' }],
        fundboods: [],
      },
    },
  };
}

function history({ navDate = '2026-01-05', pct = '1.00', err = null } = {}) {
  const result = {
    ErrCode: 0,
    TotalCount: 3,
    Datas: [
      { FSRQ: navDate, DWJZ: '1.20', JZZZL: pct },
      { FSRQ: '2026-01-02', DWJZ: '1.18', JZZZL: '0.50' },
      { FSRQ: '2025-12-31', DWJZ: '1.17', JZZZL: '-0.20' },
    ],
  };
  if (err) {
    result.ErrCode = err.code;
    result.ErrMsg = err.message;
  }
  return result;
}

function createFixture(overrides = {}) {
  const current = {
    overview: overview(),
    position: position(),
    history: history(),
    interpretation: '旧解读',
    duration: { estimated: { duration: 2.5, calDate: '2026-01-01' } },
  };
  const failing = new Set();
  const calls = [];
  const states = new Map();
  let clockDay = '2026-01-05';
  const calendar = {
    dateKeyInTimeZone: () => clockDay,
    timeKeyInTimeZone: () => '20:00',
  };

  async function fetchUpstream(name, params, options = {}) {
    calls.push({ name, params, options: { ...options } });
    if (name === 'jjxqy1_2') {
      if (failing.has('overview')) throw new Error('基金概况请求超时');
      return current.overview;
    }
    if (name === 'jjxqy2') {
      if (failing.has('position')) throw new Error('持仓配置请求超时');
      return current.position;
    }
    if (name === 'fundMNHisNetList') {
      if (failing.has('history')) throw new Error('历史净值网络错误');
      return current.history;
    }
    if (name === 'bondDuration') {
      if (failing.has('duration')) throw new Error('债券久期请求超时');
      return { data: { bondDuration: { duration: current.duration.estimated.duration, calDate: current.duration.estimated.calDate } } };
    }
    if (name === 'fundInterpretationV2') {
      if (failing.has('interpretation')) throw new Error('AI基金解读请求超时');
      return { success: true, data: { fundInterpret: { summary: current.interpretation } } };
    }
    throw new Error(`测试中未预期的上游接口：${name}`);
  }

  const deps = {
    fetchUpstream,
    fundStates: states,
    calendar,
    ...(overrides.buildRow ? { buildRow: overrides.buildRow } : {}),
  };
  return {
    current,
    failing,
    calls,
    states,
    deps,
    setClock(day) {
      clockDay = day;
    },
    refresh(mode = 'force') {
      return fetchFundRow(CODE, mode, null, deps);
    },
  };
}

const staleLabels = {
  overview: '基金概况',
  position: '持仓配置',
  history: '历史净值',
};

function assertCoreIncomplete(result, source) {
  assert.equal(result.meta.error, true);
  assert.equal(result.meta.partial, true);
  assert.equal(result.meta.preserved, true);
  assert.equal(result.meta.fullyRefreshed, false);
  assert.deepEqual(result.meta.staleSources, [source]);
  assert.ok(
    result.row.warnings.some((warning) => warning.includes(staleLabels[source])),
    '提示应指出未更新的来源',
  );
  assert.ok(
    result.row.warnings.some((warning) => warning.includes('沿用上次成功数据')),
    '提示应说明沿用了旧数据',
  );
}

test('强制刷新概况失败：沿用旧名称，最新持仓和历史仍更新，且不覆盖完整快照', async () => {
  const fx = createFixture();
  const first = await fx.refresh();
  assert.equal(first.row.name, '旧基金');
  assert.equal(first.meta.fullyRefreshed, true);
  assert.equal(first.meta.error, false);
  assert.equal(first.meta.partial, false);
  const completeState = fx.states.get(CODE);
  assert.ok(completeState.sources);

  fx.current.overview = overview({ name: '新基金', navDate: '2026-01-06' });
  fx.current.position = position({ stock: '85', holding: '新重仓' });
  fx.current.history = history({ navDate: '2026-01-06', pct: '2.00' });
  fx.failing.add('overview');

  const result = await fx.refresh();
  assert.equal(result.row.name, '旧基金');
  assert.equal(result.row.allocation.stock, 85);
  assert.equal(result.row.holdings.stocks[0].name, '新重仓');
  assert.equal(result.row.navDate, '2026-01-06');
  assert.equal(result.row.dayGrowth, 2);
  assertCoreIncomplete(result, 'overview');
  assert.equal(fx.states.get(CODE), completeState, '部分成功不能替换上一次完整快照');
  assert.equal(fx.states.get(CODE).row.name, '旧基金');
  assert.equal(fx.states.get(CODE).observedNavDate, '2026-01-05');
  assert.ok(fx.calls.some((call) => call.name === 'jjxqy1_2' && call.options.force === true));

  fx.failing.delete('overview');
  const retried = await fx.refresh();
  assert.equal(retried.row.name, '新基金');
  assert.equal(retried.meta.error, false);
  assert.equal(retried.meta.partial, false);
  assert.equal(retried.meta.fullyRefreshed, true);
  assert.equal(retried.row.staleSources.length, 0);
  assert.equal(fx.states.get(CODE).row.name, '新基金');
  assert.equal(fx.states.get(CODE).fullRefreshNavDate, '2026-01-06');
});

test('强制刷新持仓失败：沿用旧持仓和配置，最新概况仍更新，空壳响应不算成功', async () => {
  const fx = createFixture();
  await fx.refresh();
  const completeState = fx.states.get(CODE);
  fx.current.overview = overview({ name: '新基金', navDate: '2026-01-06' });
  fx.current.position = position({ stock: '95', holding: '新重仓', empty: true });
  fx.current.history = history({ navDate: '2026-01-06', pct: '2.00' });

  const result = await fx.refresh();
  assert.equal(result.row.name, '新基金');
  assert.equal(result.row.allocation.stock, 80);
  assert.equal(result.row.holdings.stocks[0].name, '旧重仓');
  assert.equal(result.row.navDate, '2026-01-06');
  assert.equal(result.row.dayGrowth, 2);
  assertCoreIncomplete(result, 'position');
  assert.ok(
    result.row.warnings.some((warning) => warning.includes('缺少有效持仓配置数据')),
    '结构存在但没有有效内容也不能当作成功刷新',
  );
  assert.equal(fx.states.get(CODE), completeState);

  fx.current.position = position({ stock: '95', holding: '新重仓' });
  const retried = await fx.refresh();
  assert.equal(retried.row.allocation.stock, 95);
  assert.equal(retried.row.holdings.stocks[0].name, '新重仓');
  assert.equal(retried.meta.error, false);
  assert.equal(fx.states.get(CODE).row.allocation.stock, 95);
});

test('强制刷新历史净值业务异常：保留旧净值和走势，概况与持仓仍可更新', async () => {
  const fx = createFixture();
  await fx.refresh();
  const completeState = fx.states.get(CODE);
  fx.current.overview = overview({ name: '新基金', navDate: '2026-01-06' });
  fx.current.position = position({ stock: '95', holding: '新重仓' });
  fx.current.history = history({
    navDate: '2026-01-06',
    pct: '9.00',
    err: { code: -1, message: '上游繁忙' },
  });

  const result = await fx.refresh();
  assert.equal(result.row.name, '新基金');
  assert.equal(result.row.allocation.stock, 95);
  assert.equal(result.row.holdings.stocks[0].name, '新重仓');
  assert.equal(result.row.navDate, '2026-01-05', '失败的净值响应不能覆盖旧日期');
  assert.equal(result.row.dayGrowth, 1, '失败的净值涨跌不能替换旧走势');
  assert.equal(result.meta.navUpdated, false);
  assertCoreIncomplete(result, 'history');
  assert.ok(result.row.warnings.some((warning) => warning.includes('上游繁忙')));
  assert.equal(fx.states.get(CODE), completeState);

  // 净值日期变化时，自动检查仍须强制请求概况和持仓，不能沿用缓存跳过。
  fx.current.history = history({ navDate: '2026-01-06', pct: '2.00' });
  fx.current.overview = overview({ name: '更新后基金', navDate: '2026-01-06' });
  fx.setClock('2026-01-06');
  const callsBefore = fx.calls.length;
  const checked = await fx.refresh('auto');
  const calls = fx.calls.slice(callsBefore);
  for (const name of ['jjxqy1_2', 'jjxqy2']) {
    assert.ok(
      calls.some((call) => call.name === name && call.options.force === true),
      `${name} 在净值日期变化后应绕过缓存`,
    );
  }
  assert.equal(checked.row.name, '更新后基金');
  assert.equal(checked.row.navDate, '2026-01-06');
  assert.equal(checked.meta.fullyRefreshed, true);
  assert.equal(fx.states.get(CODE).fullRefreshNavDate, '2026-01-06');
});

test('全部核心接口成功但解析异常时仍保留上次完整快照，恢复后可重试', async (t) => {
  t.mock.method(console, 'error', () => {});
  let failParsing = false;
  const fx = createFixture({
    buildRow(code, sources) {
      if (failParsing) throw new Error('测试解析故障');
      return buildRow(code, sources);
    },
  });
  const first = await fx.refresh();
  const completeState = fx.states.get(CODE);
  failParsing = true;
  fx.current.overview = overview({ name: '新基金' });

  const result = await fx.refresh();
  assert.equal(result.row.name, '旧基金');
  assert.equal(result.row.navDate, '2026-01-05');
  assert.equal(result.meta.error, true);
  assert.equal(result.meta.partial, true);
  assert.equal(result.meta.preserved, true);
  assert.deepEqual(result.meta.staleSources, Object.keys(staleLabels));
  assert.ok(result.row.warnings.some((warning) => warning.includes('数据解析失败')));
  assert.equal(fx.states.get(CODE), completeState);
  assert.equal(first.meta.error, false);

  failParsing = false;
  const retried = await fx.refresh();
  assert.equal(retried.row.name, '新基金');
  assert.equal(retried.meta.error, false);
  assert.equal(fx.states.get(CODE).row.name, '新基金');
});

test('可选久期失败时沿用旧值；AI 摘要改为按需加载，不再自动请求兜底接口', async () => {
  const fx = createFixture();
  fx.current.overview.data.baseInfo[0].FTYPE = '债券型';
  fx.current.position = position({ stock: '0', holding: '旧债券' });
  const first = await fx.refresh();
  assert.equal(first.row.category, 'bond');
  assert.equal(first.row.bondDuration.estimated.value, 2.5);
  assert.equal(first.row.aiSummary, null, '持仓没有 AI 摘要时不自动请求兜底');
  assert.equal(
    fx.calls.some((call) => call.name === 'fundInterpretationV2'),
    false,
    '全量刷新不应调用 fundInterpretationV2',
  );
  assert.equal(first.meta.error, false);

  await fx.refresh();
  fx.current.duration.estimated.duration = 1.8;
  fx.failing.add('duration');
  const result = await fx.refresh();
  assert.equal(result.row.bondDuration.estimated.value, 2.5);
  assert.deepEqual(result.row.staleSources, ['bondDuration']);
  assert.equal(result.meta.partial, true);
  assert.equal(result.meta.error, false, '可选数据失败不阻断核心数据刷新');
  assert.equal(result.meta.fullyRefreshed, true, '债券久期不阻断核心数据刷新');
  assert.ok(result.row.warnings.some((warning) => warning.includes('债券久期')));
  assert.equal(
    result.row.warnings.some((warning) => warning.includes('AI 基金解读')),
    false,
    '不再自动刷新 AI 解读，因此不会产生相关提示',
  );

  fx.failing.delete('duration');
  const retried = await fx.refresh();
  assert.equal(retried.row.bondDuration.estimated.value, 1.8);
  assert.equal(retried.meta.error, false);
  assert.equal(retried.meta.partial, false);
});

test('按需加载得到的 AI 摘要会沿用，避免重复请求', async () => {
  const fx = createFixture();
  await fx.refresh();
  assert.equal(fx.states.get(CODE).row.aiSummary, null);

  // 模拟用户点开“AI 秒懂”后接口命中并写回快照
  const summary = { reportDate: null, text: '按需加载的解读' };
  fx.states.get(CODE).row.aiSummary = summary;

  const second = await fx.refresh();
  assert.deepEqual(second.row.aiSummary, summary);
  assert.equal(
    fx.calls.filter((call) => call.name === 'fundInterpretationV2').length,
    0,
    '再次刷新不应重复请求兜底接口',
  );
});

test('首次加载就部分失败时不保存残缺快照，也不会标记为完整刷新', async () => {
  const fx = createFixture();
  fx.failing.add('history');
  const partial = await fx.refresh('auto');
  assert.equal(partial.row.available, true, '仍可使用已成功获取的概况和持仓');
  assert.equal(partial.row.name, '旧基金');
  assert.equal(partial.row.navDate, null);
  assert.equal(partial.meta.error, true);
  assert.equal(partial.meta.fullyRefreshed, false);
  assert.equal(partial.meta.preserved, false);
  assert.equal(fx.states.has(CODE), false, '缺少核心来源时不能保存为完整快照');

  fx.failing.delete('history');
  const complete = await fx.refresh('auto');
  assert.equal(complete.meta.error, false);
  assert.equal(complete.meta.fullyRefreshed, true);
  assert.equal(complete.row.navDate, '2026-01-05');
  assert.equal(fx.states.get(CODE).row.navDate, '2026-01-05');
});
