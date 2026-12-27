'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const SAVE_ERROR_MESSAGE =
  '保存失败，数据未写入磁盘，请检查磁盘空间、目录权限或文件占用后重试。';

class StorageError extends Error {
  constructor(message, options) {
    super(message, options);
    this.name = 'StorageError';
  }
}

class CorruptDataError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CorruptDataError';
  }
}

function tempPathFor(file) {
  return path.join(
    path.dirname(file),
    `.${path.basename(file)}.${process.pid}.${randomUUID()}.tmp`,
  );
}

async function replaceWithTemp(target, writeTemp) {
  const temp = tempPathFor(target);
  let committed = false;
  try {
    await fsp.mkdir(path.dirname(target), { recursive: true });
    await writeTemp(temp);
    await fsp.rename(temp, target);
    committed = true;
  } finally {
    if (!committed) await fsp.rm(temp, { force: true }).catch(() => {});
  }
}

async function writeFileAtomic(file, snapshot) {
  const temp = tempPathFor(file);
  let committed = false;
  try {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    // 先在目标目录写好并刷盘临时文件。
    const handle = await fsp.open(temp, 'wx');
    try {
      await handle.writeFile(snapshot, 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch (err) {
    await fsp.rm(temp, { force: true }).catch(() => {});
    throw new StorageError(SAVE_ERROR_MESSAGE, { cause: err });
  }

  // 在替换前备份旧文件，.bak 始终是一份完整的上一个版本。
  // 备份失败不清除临时文件、不替换目标文件；错误只记日志，不阻止新数据写入。
  try {
    await replaceWithTemp(`${file}.bak`, async (temp) => {
      await fsp.copyFile(file, temp);
    });
  } catch (err) {
    // 首次写入没有旧文件可备份，属于正常情况，不输出噪声日志。
    if (err.code !== 'ENOENT') {
      console.error(new Date().toISOString(), `更新数据备份失败：${file}.bak`, err);
    }
  }

  try {
    await fsp.rename(temp, file);
    committed = true;
  } catch (err) {
    throw new StorageError(SAVE_ERROR_MESSAGE, { cause: err });
  } finally {
    if (!committed) await fsp.rm(temp, { force: true }).catch(() => {});
  }
}

function clone(value) {
  return structuredClone(value);
}

/**
 * 单文件 JSON 存储：读取时隔离损坏文件，写入时原子替换并保留 .bak。
 * update() 在同一文件的修改之间串行执行，只有写盘成功后才会提交内存值。
 */
function createJsonStore({
  file,
  parse,
  serialize,
  createDefault,
  createRecoveryDefault = createDefault,
  createOnMissing = false,
  fileName = path.basename(file),
}) {
  if (!file || typeof parse !== 'function' || typeof serialize !== 'function' || typeof createDefault !== 'function') {
    throw new TypeError('JSON 存储需要 file、parse、serialize 和 createDefault');
  }

  let current = createDefault();
  let currentSerialized = serialize(current);
  let queue = Promise.resolve();

  async function quarantineCorruptedFile() {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    for (let attempt = 0; attempt < 1000; attempt += 1) {
      const suffix = attempt === 0 ? '' : `-${attempt}`;
      const target = `${file}.corrupt-${stamp}${suffix}`;
      try {
        await fsp.rename(file, target);
        return target;
      } catch (err) {
        if (err.code === 'EEXIST') continue;
        throw new StorageError(
          `${fileName} 已损坏且无法隔离，已停止加载以保护原文件，请检查目录权限或先手动备份该文件。`,
          { cause: err },
        );
      }
    }
    throw new StorageError(`${fileName} 已损坏且无法生成隔离文件名，请先手动备份该文件。`);
  }

  const store = {
    file,

    /** 返回当前已提交的值；调用方不得直接修改它。 */
    get() {
      return current;
    },

    async load() {
      let raw;
      try {
        raw = await fsp.readFile(file, 'utf8');
      } catch (err) {
        if (err.code !== 'ENOENT') {
          throw new StorageError(`读取 ${fileName} 失败，请检查文件权限后重试。`, { cause: err });
        }
        current = createDefault();
        currentSerialized = serialize(current);
        if (createOnMissing) {
          await writeFileAtomic(file, currentSerialized);
        }
        return { status: 'missing' };
      }

      try {
        const parsed = JSON.parse(raw);
        current = parse(parsed);
        currentSerialized = serialize(current);
        return { status: 'ok' };
      } catch (err) {
        // 非法 JSON（或结构校验失败）不能视为空数据；先保留原文件，绝不直接覆盖。
        if (!(err instanceof SyntaxError) && !(err instanceof CorruptDataError)) throw err;
        const quarantinePath = await quarantineCorruptedFile();
        current = createRecoveryDefault();
        currentSerialized = serialize(current);
        return {
          status: 'corrupt',
          quarantinePath,
          error: err.message,
        };
      }
    },

    /**
     * 串行修改：mutator 在已提交值的副本上运行，可同步抛错取消本次写入。
     * 写盘成功后才提交 current；失败时保持原内存值和原磁盘文件不变。
     */
    update(mutator) {
      if (typeof mutator !== 'function') return Promise.reject(new TypeError('mutator 必须是函数'));
      const operation = queue.then(async () => {
        const draft = clone(current);
        const next = await mutator(draft);
        const value = next === undefined ? draft : next;
        const snapshot = serialize(value);
        if (snapshot !== currentSerialized) {
          await writeFileAtomic(file, snapshot);
        }
        current = value;
        currentSerialized = snapshot;
        return clone(value);
      });
      // 一次失败不能让后续修改永久卡在 rejected 状态。
      queue = operation.then(
        () => undefined,
        () => undefined,
      );
      return operation;
    },
  };
  return store;
}

module.exports = {
  CorruptDataError,
  SAVE_ERROR_MESSAGE,
  StorageError,
  createJsonStore,
};
