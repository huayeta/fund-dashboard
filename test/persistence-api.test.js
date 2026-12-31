'use strict';

const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { SAVE_ERROR_MESSAGE } = require('../lib/json-store');

// DATA_DIR 必须在加载 server.js 前设置；所有测试文件都只操作临时目录。
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fund-dashboard-api-'));
process.env.DATA_DIR = dataDir;
process.env.PORT = '0';
process.env.HOST = '127.0.0.1';
process.env.AUTO_REFRESH = '0';

const brokenNotes = '{"notes":{"000001":"写到一半';
fs.writeFileSync(path.join(dataDir, 'notes.json'), brokenNotes, 'utf8');

const { start } = require('../server');

let server;
let baseUrl;
let listenersBefore = {};

before(async () => {
  // 故障注入会触发预期的错误日志；测试进程里静默，避免输出被误认为失败。
  console.error = () => {};
  for (const signal of ['SIGINT', 'SIGTERM']) {
    listenersBefore[signal] = new Set(process.listeners(signal));
  }
  server = await start();
  if (!server.listening) {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
  }
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  for (const signal of ['SIGINT', 'SIGTERM']) {
    for (const listener of process.listeners(signal)) {
      if (!listenersBefore[signal]?.has(listener)) process.removeListener(signal, listener);
    }
  }
  await fsp.rm(dataDir, { recursive: true, force: true });
});

async function request(method, pathname, body) {
  const response = await fetch(`${baseUrl}${pathname}`, {
    method,
    headers: body === undefined ? { Accept: 'application/json' } : {
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  return { status: response.status, body: await response.json() };
}

async function blockFile(file) {
  await fsp.rm(file, { force: true });
  await fsp.mkdir(file);
}

async function unblockFile(file) {
  await fsp.rm(file, { recursive: true, force: true });
}

async function listTempFiles() {
  return (await fsp.readdir(dataDir)).filter((name) => name.endsWith('.tmp'));
}

test('启动时损坏的备注文件被原样隔离，不会被空记录覆盖', async () => {
  const entries = await fsp.readdir(dataDir);
  const quarantine = entries.find((name) => /^notes\.json\.corrupt-/.test(name));
  assert.ok(quarantine, '应生成损坏文件隔离副本');
  assert.equal(await fsp.readFile(path.join(dataDir, quarantine), 'utf8'), brokenNotes);
  await assert.rejects(fsp.access(path.join(dataDir, 'notes.json')), { code: 'ENOENT' });
  assert.deepEqual((await request('GET', '/api/notes/000001')).body, {
    code: '000001',
    note: null,
  });
  assert.equal(await fsp.readFile(path.join(dataDir, quarantine), 'utf8'), brokenNotes);
});

test('五类数据写盘失败都返回明确错误，内存与磁盘保留旧值，解除故障后重试成功', async () => {
  const cases = [
    {
      file: 'notes.json',
      path: '/api/notes/000001',
      method: 'PUT',
      seed: { note: '原备注' },
      next: { note: '新备注' },
      read: async () => (await request('GET', '/api/notes/000001')).body.note,
    },
    {
      file: 'marks.json',
      path: '/api/marks/000001',
      method: 'PUT',
      seed: { marks: ['heart'] },
      next: { marks: ['money'] },
      read: async () => (await request('GET', '/api/marks/000001')).body.marks[0],
      compare: (actual, payload) => assert.deepEqual(actual, payload.marks),
    },
    {
      file: 'sectors.json',
      path: '/api/sectors/000001',
      method: 'PUT',
      seed: { sector: '2' },
      next: { sector: '3' },
      read: async () => (await request('GET', '/api/sectors/000001')).body.sector,
    },
    {
      file: 'purchases.json',
      path: '/api/purchases/000001',
      method: 'PUT',
      seed: { active: true, entries: ['2024-01-02T10:00:00'] },
      next: { active: true, entries: ['2024-02-03T10:00:00'] },
      read: async () => (await request('GET', '/api/purchases/000001')).body.purchase.entries[0],
    },
    {
      file: 'watchlist.json',
      path: '/api/watchlist',
      method: 'POST',
      seed: { code: '123456' },
      next: { code: '654321' },
      read: async () => (await request('GET', '/api/watchlist')).body.codes.includes('654321'),
    },
  ];

  for (const item of cases) {
    const seeded = await request(item.method, item.path, item.seed);
    assert.equal(seeded.status, 200, `${item.file} 初始写入应成功`);
    const beforeWrite = item.read ? await item.read() : null;
    if (item.file === 'watchlist.json') assert.equal(beforeWrite, false);

    await blockFile(path.join(dataDir, item.file));
    const failed = await request(item.method, item.path, item.next);
    assert.equal(failed.status, 500, `${item.file} 写盘失败应返回 500`);
    assert.equal(failed.body.error, SAVE_ERROR_MESSAGE);

    const afterFailure = await item.read();
    if (item.file === 'watchlist.json') {
      assert.equal(afterFailure, false, '失败的自选添加不应出现在内存中');
      assert.deepEqual((await request('GET', '/api/watchlist')).body.codes.includes('123456'), true);
    } else {
      assert.deepEqual(afterFailure, beforeWrite, `${item.file} 失败后内存应保持旧值`);
    }
    assert.deepEqual(await listTempFiles(), [], `${item.file} 失败后不应遗留临时文件`);

    await unblockFile(path.join(dataDir, item.file));
    const retried = await request(item.method, item.path, item.next);
    assert.equal(retried.status, 200, `${item.file} 解除故障后重试应成功`);
    if (item.file === 'watchlist.json') {
      assert.equal((await item.read()), true);
      const disk = JSON.parse(await fsp.readFile(path.join(dataDir, 'watchlist.json'), 'utf8'));
      assert.ok(disk.codes.includes('654321'));
    } else {
      assert.equal(await item.read(), item.next.entries?.[0] ?? item.next.marks?.[0] ?? item.next.note ?? item.next.sector);
      const disk = JSON.parse(await fsp.readFile(path.join(dataDir, item.file), 'utf8'));
      const saved = disk[Object.keys(disk)[0]]['000001'];
      const expected = item.next.entries?.[0] ?? item.next.marks?.[0] ?? item.next.note ?? item.next.sector;
      assert.equal(Array.isArray(saved) ? saved[0] : typeof saved === 'object' ? saved.entries[0] : saved, expected);
    }
  }
});

test('AI 摘要按需接口校验基金代码与请求方法', async () => {
  const badCode = await request('GET', '/api/funds/abc/ai');
  assert.equal(badCode.status, 400);
  assert.match(badCode.body.error, /基金代码格式不正确/);

  const badMethod = await request('POST', '/api/funds/003983/ai');
  assert.equal(badMethod.status, 405);
});

test('删除自选时关联记录清理中途失败可安全重试，不误报完成', async () => {
  const code = '222222';
  assert.equal((await request('POST', '/api/watchlist', { code })).status, 200);
  assert.equal((await request('PUT', `/api/purchases/${code}`, {
    active: true,
    entries: ['2024-01-02T10:00:00'],
  })).status, 200);
  assert.equal((await request('PUT', `/api/marks/${code}`, { marks: ['heart'] })).status, 200);
  assert.equal((await request('PUT', `/api/notes/${code}`, { note: '保留到重试' })).status, 200);
  assert.equal((await request('PUT', `/api/sectors/${code}`, { sector: '2' })).status, 200);

  // 购买和标记会先清理成功，备注在此处受阻；板块分类尚未处理。
  await blockFile(path.join(dataDir, 'notes.json'));
  const failed = await request('DELETE', `/api/watchlist/${code}`);
  assert.equal(failed.status, 500);
  assert.equal(failed.body.error, SAVE_ERROR_MESSAGE);
  assert.equal((await request('GET', '/api/watchlist')).body.codes.includes(code), false);
  assert.equal((await request('GET', `/api/purchases/${code}`)).body.purchase, null);
  assert.deepEqual((await request('GET', `/api/marks/${code}`)).body.marks, []);
  assert.equal((await request('GET', `/api/notes/${code}`)).body.note, '保留到重试');
  assert.equal((await request('GET', `/api/sectors/${code}`)).body.sector, '2');

  await unblockFile(path.join(dataDir, 'notes.json'));
  const retried = await request('DELETE', `/api/watchlist/${code}`);
  assert.equal(retried.status, 200);
  assert.deepEqual(retried.body.removed, [], '重试时已不在自选列表中');
  assert.equal((await request('GET', `/api/notes/${code}`)).body.note, null);
  assert.equal((await request('GET', `/api/sectors/${code}`)).body.sector, null);
  assert.deepEqual(await listTempFiles(), []);
});
