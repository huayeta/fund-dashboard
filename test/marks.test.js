'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  MARK_KEYS,
  normalizeMarks,
  normalizeMarkMap,
  serializeMarks,
} = require('../lib/marks');

test('normalizeMarks 只保留四个合法标记并按固定顺序去重', () => {
  assert.deepEqual(MARK_KEYS, ['heart', 'shield', 'lift', 'money']);
  assert.deepEqual(
    normalizeMarks(['money', 'heart', 'invalid', 'heart', null, 'lift']),
    ['heart', 'lift', 'money'],
  );
  assert.deepEqual(normalizeMarks('heart'), []);
  assert.deepEqual(normalizeMarks(null), []);
});

test('normalizeMarkMap 忽略损坏代码与空标记，并序列化为 marks 对象', () => {
  const marks = normalizeMarkMap({
    '025687': { marks: ['money', 'heart', 'money'] },
    '110022': ['shield'],
    bad: ['heart'],
    '000001': [],
  });
  assert.deepEqual(JSON.parse(JSON.stringify(marks)), {
    '025687': ['heart', 'money'],
    '110022': ['shield'],
  });
  assert.deepEqual(JSON.parse(serializeMarks(marks)), {
    marks: {
      '025687': ['heart', 'money'],
      '110022': ['shield'],
    },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(normalizeMarkMap(null))), {});
});
