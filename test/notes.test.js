'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  MAX_NOTE_LENGTH,
  normalizeNote,
  normalizeNotes,
  serializeNotes,
} = require('../lib/notes');

test('normalizeNote 去除首尾空白并限制 1000 字符', () => {
  assert.equal(normalizeNote('  长期持有，关注回撤  '), '长期持有，关注回撤');
  assert.equal(normalizeNote('第一行\n第二行'), '第一行\n第二行');
  assert.equal(normalizeNote(null), '');
  assert.equal(normalizeNote(undefined), '');
  assert.equal(normalizeNote('x'.repeat(MAX_NOTE_LENGTH)).length, 1000);
  assert.throws(() => normalizeNote('x'.repeat(MAX_NOTE_LENGTH + 1)), /最多 1000 个字符/);
});

test('normalizeNotes 忽略损坏代码和空备注，并序列化为 notes 对象', () => {
  const notes = normalizeNotes({
    '025687': '半导体主题，波动较大',
    '110022': { note: '消费行业' },
    bad: '忽略',
    '000001': '   ',
  });
  assert.deepEqual(JSON.parse(JSON.stringify(notes)), {
    '025687': '半导体主题，波动较大',
    '110022': '消费行业',
  });
  assert.deepEqual(JSON.parse(serializeNotes(notes)), {
    notes: {
      '025687': '半导体主题，波动较大',
      '110022': '消费行业',
    },
  });
  assert.deepEqual(JSON.parse(JSON.stringify(normalizeNotes(null))), {});
});
