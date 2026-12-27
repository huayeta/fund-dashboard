'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');

const { createJsonStore, StorageError, SAVE_ERROR_MESSAGE } = require('../lib/json-store');
const { normalizeNotes, serializeNotes } = require('../lib/notes');

async function tempDir(t) {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'fund-dashboard-store-'));
  t.after(() => fsp.rm(dir, { recursive: true, force: true }));
  return dir;
}

function makeStore(file, options = {}) {
  return createJsonStore({
    file,
    parse: (value) => normalizeNotes(value.notes ?? value),
    serialize: serializeNotes,
    createDefault: () => Object.create(null),
    ...options,
  });
}

test('写入失败会拒绝且不提交内存，之后可正常重试', async (t) => {
  const dir = await tempDir(t);
  const file = path.join(dir, 'notes.json');
  const store = makeStore(file, { fileName: '基金备注' });
  await store.load();
  // 用临时目录占住目标路径，使 rename 无法替换（Windows 与 POSIX 都会失败）。
  await fsp.mkdir(file);
  await assert.rejects(
    store.update((draft) => {
      draft['000001'] = '不应提交';
    }),
    (err) => err instanceof StorageError && err.message === SAVE_ERROR_MESSAGE,
  );
  assert.deepEqual({ ...store.get() }, {});

  const leftovers = (await fsp.readdir(dir)).filter((name) => name.endsWith('.tmp'));
  assert.deepEqual(leftovers, []);
  await fsp.rm(file, { recursive: true });
  await store.update((draft) => {
    draft['000001'] = '重试成功';
  });
  assert.deepEqual({ ...store.get() }, { '000001': '重试成功' });
  assert.deepEqual(JSON.parse(await fsp.readFile(file, 'utf8')), {
    notes: { '000001': '重试成功' },
  });
});

test('读取错误与首次创建写盘失败都会让 load 明确报错，不假装已加载默认值', async (t) => {
  const dir = await tempDir(t);
  const blocker = path.join(dir, 'not-a-directory');
  await fsp.writeFile(blocker, 'x');
  const impossible = createJsonStore({
    file: path.join(blocker, 'watchlist.json'),
    fileName: '自选列表',
    parse: (value) => value.codes,
    serialize: (value) => JSON.stringify({ codes: value }),
    createDefault: () => ['000001'],
    createOnMissing: true,
  });
  await assert.rejects(impossible.load(), StorageError);
  assert.deepEqual([...impossible.get()], ['000001']);
  assert.equal(await fsp.readFile(blocker, 'utf8'), 'x');

  const file = path.join(dir, 'watchlist.json');
  await fsp.mkdir(file);
  const store = createJsonStore({
    file,
    parse: (value) => value.codes,
    serialize: (value) => JSON.stringify({ codes: value }),
    createDefault: () => ['000001'],
    createOnMissing: true,
  });
  await assert.rejects(store.load(), StorageError);
});

test('损坏的 JSON 会被完整隔离，当前值回到安全的空/默认状态', async (t) => {
  const dir = await tempDir(t);
  const file = path.join(dir, 'notes.json');
  const broken = '{"notes":{"000001":"写到一半';
  await fsp.writeFile(file, broken, 'utf8');
  const store = makeStore(file, { fileName: '基金备注' });

  const result = await store.load();
  assert.equal(result.status, 'corrupt');
  assert.match(path.basename(result.quarantinePath), /^notes\.json\.corrupt-/);
  assert.equal(await fsp.readFile(result.quarantinePath, 'utf8'), broken);
  await assert.rejects(fsp.access(file), { code: 'ENOENT' });
  assert.deepEqual({ ...store.get() }, {});
});

test('自选损坏时不会回写默认列表；结构错误同样视为损坏', async (t) => {
  const dir = await tempDir(t);
  const file = path.join(dir, 'watchlist.json');
  const original = JSON.stringify({ codes: 'not-an-array' });
  await fsp.writeFile(file, original, 'utf8');
  const { CorruptDataError } = require('../lib/json-store');
  const store = createJsonStore({
    file,
    parse(value) {
      if (!value || !Array.isArray(value.codes)) throw new CorruptDataError('缺少 codes 数组');
      return value.codes;
    },
    serialize: (value) => JSON.stringify({ codes: value }),
    createDefault: () => ['000001'],
    createRecoveryDefault: () => [],
    createOnMissing: true,
  });
  const result = await store.load();
  assert.equal(result.status, 'corrupt');
  assert.deepEqual([...store.get()], []);
  assert.equal(await fsp.readFile(result.quarantinePath, 'utf8'), original);
  await assert.rejects(fsp.access(file), { code: 'ENOENT' });
});

test('并发修改按顺序应用，写盘成功后 .bak 保留上一版本', async (t) => {
  const dir = await tempDir(t);
  const file = path.join(dir, 'notes.json');
  const store = makeStore(file);
  await store.load();
  const initial = await fsp.readFile(file, 'utf8').catch(() => null);
  assert.equal(initial, null);

  const [a, b] = await Promise.all([
    store.update((draft) => {
      draft['000001'] = '甲';
    }),
    store.update((draft) => {
      draft['000002'] = '乙';
    }),
  ]);
  assert.deepEqual({ ...a }, { '000001': '甲' });
  assert.deepEqual({ ...b }, { '000001': '甲', '000002': '乙' });
  assert.deepEqual({ ...store.get() }, { '000001': '甲', '000002': '乙' });
  assert.deepEqual(JSON.parse(await fsp.readFile(file, 'utf8')).notes, {
    '000001': '甲',
    '000002': '乙',
  });
  assert.deepEqual(JSON.parse(await fsp.readFile(`${file}.bak`, 'utf8')).notes, {
    '000001': '甲',
  });

  // 内容没有变化时不重写目标文件。
  const before = await fsp.stat(file);
  await store.update(() => {});
  assert.equal((await fsp.stat(file)).mtimeMs, before.mtimeMs);
});

test('mutator 抛错不写盘，也不阻塞后续修改', async (t) => {
  const dir = await tempDir(t);
  const file = path.join(dir, 'notes.json');
  const store = makeStore(file);
  await store.load();
  await store.update((draft) => {
    draft['000001'] = '原始';
  });
  const before = await fsp.readFile(file, 'utf8');

  await assert.rejects(
    store.update((draft) => {
      draft['000001'] = '未提交';
      throw new Error('校验失败');
    }),
    /校验失败/,
  );
  assert.equal(await fsp.readFile(file, 'utf8'), before);
  assert.deepEqual({ ...store.get() }, { '000001': '原始' });

  await store.update((draft) => {
    draft['000002'] = '后续成功';
  });
  assert.deepEqual({ ...store.get() }, { '000001': '原始', '000002': '后续成功' });
});
