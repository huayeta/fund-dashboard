'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');

const {
  SectorInputError,
  normalizeSector,
  normalizeSectors,
  serializeSectors,
} = require('../lib/sectors');

test('normalizeSector 去除首尾空白并支持自动、id、label 和 other', () => {
  assert.equal(normalizeSector(' 1 '), '1');
  assert.equal(normalizeSector(' 银行 '), '银行');
  assert.equal(normalizeSector('other'), 'other');
  assert.equal(normalizeSector('auto'), '');
  assert.equal(normalizeSector(''), '');
  assert.equal(normalizeSector(null), '');
  assert.throws(
    () => normalizeSector('x'.repeat(101)),
    SectorInputError,
  );
  assert.throws(
    () => normalizeSector('bad\nvalue'),
    SectorInputError,
  );
});

test('normalizeSectors 忽略损坏代码和空值，并按固定结构序列化', () => {
  const themes = normalizeSectors({
    '016371': '1',
    '011452': { theme: 'other' },
    '12345': '银行',
    '000001': 'auto',
    '000002': '',
    '000003': 'x'.repeat(101),
  });
  assert.deepEqual({ ...themes }, { '016371': '1', '011452': 'other' });
  assert.equal(
    serializeSectors(themes),
    '{\n  "sectors": {\n    "016371": "1",\n    "011452": "other"\n  }\n}\n',
  );
  assert.deepEqual(normalizeSectors(null), Object.create(null));
});
