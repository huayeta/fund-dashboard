'use strict';

class SectorInputError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SectorInputError';
  }
}

function normalizeSector(value) {
  if (value === null || value === undefined) return '';
  const text = String(value).trim();
  if (!text || text.toLowerCase() === 'auto') return '';
  if (text.length > 100) {
    throw new SectorInputError('板块分类标识最多 100 个字符');
  }
  if (/[\u0000-\u001f\u007f]/u.test(text)) {
    throw new SectorInputError('板块分类标识包含非法控制字符');
  }
  return text;
}

function normalizeSectors(raw) {
  const themes = Object.create(null);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return themes;
  for (const code of Object.keys(raw)) {
    if (!/^\d{6}$/.test(code)) continue;
    try {
      const theme = normalizeSector(raw[code]?.theme ?? raw[code]);
      if (theme) themes[code] = theme;
    } catch {
      /* 忽略损坏的旧覆盖值，避免整个映射文件不可用 */
    }
  }
  return themes;
}

function serializeSectors(themes) {
  return `${JSON.stringify({ sectors: themes }, null, 2)}\n`;
}

module.exports = {
  SectorInputError,
  normalizeSector,
  normalizeSectors,
  serializeSectors,
};
