'use strict';

const MAX_NOTE_LENGTH = 1000;

class NoteInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NoteInputError';
  }
}

function normalizeNote(value) {
  if (value === null || value === undefined) return '';
  const text = String(value).trim();
  if (text.length > MAX_NOTE_LENGTH) {
    throw new NoteInputError(`备注最多 ${MAX_NOTE_LENGTH} 个字符`);
  }
  return text;
}

function normalizeNotes(raw) {
  const notes = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return notes;
  for (const code of Object.keys(raw)) {
    if (!/^\d{6}$/.test(code)) continue;
    try {
      const text = normalizeNote(raw[code]?.note ?? raw[code]);
      if (text) notes[code] = text;
    } catch {
      /* 忽略损坏或超长的旧备注，避免整个文件不可用 */
    }
  }
  return notes;
}

function serializeNotes(notes) {
  return `${JSON.stringify({ notes }, null, 2)}\n`;
}

module.exports = {
  MAX_NOTE_LENGTH,
  NoteInputError,
  normalizeNote,
  normalizeNotes,
  serializeNotes,
};
