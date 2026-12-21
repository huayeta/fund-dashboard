'use strict';

const MARK_KEYS = Object.freeze(['heart', 'shield', 'lift', 'money']);

function normalizeMarks(value) {
  if (!Array.isArray(value)) return [];
  const present = new Set(
    value
      .map((item) => String(item ?? '').trim())
      .filter((item) => MARK_KEYS.includes(item)),
  );
  return MARK_KEYS.filter((key) => present.has(key));
}

function normalizeMarkMap(raw) {
  const marks = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return marks;
  for (const code of Object.keys(raw)) {
    if (!/^\d{6}$/.test(code)) continue;
    const list = normalizeMarks(raw[code]?.marks ?? raw[code]);
    if (list.length) marks[code] = list;
  }
  return marks;
}

function serializeMarks(marks) {
  return `${JSON.stringify({ marks }, null, 2)}\n`;
}

module.exports = {
  MARK_KEYS,
  normalizeMarks,
  normalizeMarkMap,
  serializeMarks,
};
