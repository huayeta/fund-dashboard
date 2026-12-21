(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FundPurchaseCalc = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DAY_MS = 24 * 60 * 60 * 1000;
  const CONFIRMATION_CUTOFF_MINUTES = 15 * 60;

  function two(value) {
    return String(value).padStart(2, '0');
  }

  function formatDate(date) {
    return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
  }

  function localDateString(date = new Date()) {
    return formatDate(date);
  }

  function localDateTimeString(date = new Date()) {
    return `${formatDate(date)}T${two(date.getHours())}:${two(date.getMinutes())}:${two(
      date.getSeconds(),
    )}`;
  }

  function parseDate(value) {
    const text = String(value ?? '').trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    return date;
  }

  function parsePurchaseDateTime(value) {
    const text = String(value ?? '').trim();
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    const match =
      /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(text) ||
      (dateOnly ? [...dateOnly, '00', '00', '00'] : null);
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const hour = Number(match[4]);
    const minute = Number(match[5]);
    const second = Number(match[6] || 0);
    if (
      year < 1900 ||
      month < 1 ||
      month > 12 ||
      day < 1 ||
      day > 31 ||
      hour < 0 ||
      hour > 23 ||
      minute < 0 ||
      minute > 59 ||
      second < 0 ||
      second > 59
    ) {
      return null;
    }
    const date = new Date(year, month - 1, day);
    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) {
      return null;
    }
    return {
      text: `${year}-${two(month)}-${two(day)}T${two(hour)}:${two(minute)}:${two(second)}`,
      date,
      dateText: `${year}-${two(month)}-${two(day)}`,
      time: `${two(hour)}:${two(minute)}:${two(second)}`,
      minutes: hour * 60 + minute,
    };
  }

  function addDays(date, days) {
    return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
  }

  function isWeekend(date) {
    const day = date.getDay();
    return day === 0 || day === 6;
  }

  function confirmationFor(value) {
    const parsed = parsePurchaseDateTime(value);
    if (!parsed) return null;
    let confirmation = parsed.date;
    const cutoffApplied = parsed.minutes >= CONFIRMATION_CUTOFF_MINUTES;
    if (cutoffApplied) confirmation = addDays(confirmation, 1);
    let weekendShifted = false;
    while (isWeekend(confirmation)) {
      confirmation = addDays(confirmation, 1);
      weekendShifted = true;
    }
    return {
      purchaseAt: parsed.text,
      purchaseDate: parsed.dateText,
      time: parsed.time,
      confirmationDate: formatDate(confirmation),
      confirmationDateObj: confirmation,
      cutoffApplied,
      weekendShifted,
    };
  }

  function dayDiff(from, to) {
    const start = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
    const end = Date.UTC(to.getFullYear(), to.getMonth(), to.getDate());
    return Math.floor((end - start) / DAY_MS);
  }

  function parseRate(value) {
    const match = /(-?\d+(?:\.\d+)?)\s*%/.exec(String(value ?? ''));
    if (!match) return null;
    const rate = Number(match[1]);
    return Number.isFinite(rate) ? rate : null;
  }

  function parseDayBounds(condition) {
    const text = String(condition ?? '').replace(/\s+/g, '');
    if (!text.includes('持有')) return null;

    const range = /(\d+)天([<≤])持有(?:期限|期)([<≤])(\d+)天/.exec(text);
    if (range) {
      return {
        minDays: range[2] === '<' ? Number(range[1]) + 1 : Number(range[1]),
        maxDays: range[3] === '<' ? Number(range[4]) - 1 : Number(range[4]),
      };
    }

    const upper = /持有(?:期限|期)([<≤])(\d+)天/.exec(text);
    if (upper) {
      const limit = Number(upper[2]);
      return { minDays: null, maxDays: upper[1] === '<' ? limit - 1 : limit };
    }

    const lower = /持有(?:期限|期)([≥>])(\d+)天/.exec(text);
    if (lower) return { minDays: Number(lower[2]), maxDays: null };

    return null;
  }

  function parseRedemptionTiers(trade) {
    const fees = Array.isArray(trade?.redemption?.fees) ? trade.redemption.fees : [];
    const tiers = [];
    for (const fee of fees) {
      const condition = String(fee?.condition ?? '').trim();
      const rate = parseRate(fee?.rate);
      if (rate === null || condition.length > 60) continue;
      const bounds = parseDayBounds(condition);
      const zeroCatchAll = !bounds && rate === 0 && /不收取赎回费/.test(condition);
      if (!bounds && !zeroCatchAll) continue;
      tiers.push({
        condition,
        rate,
        minDays: bounds ? bounds.minDays : 0,
        maxDays: bounds ? bounds.maxDays : null,
      });
    }
    tiers.sort((a, b) => {
      const aMin = a.minDays === null ? -1 : a.minDays;
      const bMin = b.minDays === null ? -1 : b.minDays;
      if (aMin !== bMin) return aMin - bMin;
      const aMax = a.maxDays === null ? Number.MAX_SAFE_INTEGER : a.maxDays;
      const bMax = b.maxDays === null ? Number.MAX_SAFE_INTEGER : b.maxDays;
      return aMax - bMax;
    });
    return tiers;
  }

  function tierAt(tiers, days) {
    for (const tier of tiers) {
      const aboveMin = tier.minDays === null || days >= tier.minDays;
      const belowMax = tier.maxDays === null || days <= tier.maxDays;
      if (aboveMin && belowMax) return tier;
    }
    return null;
  }

  function nextTier(tiers, days, currentRate) {
    if (currentRate === null || currentRate <= 0) return null;
    const candidates = tiers
      .filter(
        (tier) =>
          tier.rate < currentRate &&
          tier.minDays !== null &&
          tier.minDays > days,
      )
      .sort((a, b) => a.minDays - b.minDays || a.rate - b.rate);
    const tier = candidates[0];
    if (!tier) return null;
    return { ...tier, daysUntil: tier.minDays - days };
  }

  function freeTier(tiers, days, currentRate) {
    if (currentRate === null) return null;
    if (currentRate <= 0) {
      const current = tierAt(tiers, Math.max(0, days));
      return current ? { ...current, daysUntil: 0 } : null;
    }
    const candidates = tiers
      .filter((tier) => tier.rate <= 0 && (tier.minDays === null || tier.minDays > days))
      .sort((a, b) => (a.minDays === null ? 0 : a.minDays) - (b.minDays === null ? 0 : b.minDays));
    const tier = candidates[0];
    if (!tier) return null;
    return { ...tier, daysUntil: Math.max(0, tier.minDays === null ? 0 : tier.minDays - days) };
  }

  function holdingDays(value, today = new Date()) {
    const confirmation = confirmationFor(value);
    if (!confirmation) return null;
    return Math.max(0, dayDiff(confirmation.confirmationDateObj, today));
  }

  function calculateLot(value, trade, today = new Date()) {
    const confirmation = confirmationFor(value);
    if (!confirmation) {
      return {
        at: String(value ?? ''),
        purchaseDate: null,
        time: null,
        confirmationDate: null,
        cutoffApplied: false,
        weekendShifted: false,
        holdingDays: null,
        rawHoldingDays: null,
        current: null,
        next: null,
        free: null,
      };
    }
    const rawHoldingDays = dayDiff(confirmation.confirmationDateObj, today);
    const displayHoldingDays = Math.max(0, rawHoldingDays);
    const tiers = parseRedemptionTiers(trade);
    const current = tierAt(tiers, displayHoldingDays);
    const next = current ? nextTier(tiers, rawHoldingDays, current.rate) : null;
    if (next) next.applyDate = formatDate(addDays(today, next.daysUntil));
    const free = current ? freeTier(tiers, rawHoldingDays, current.rate) : null;
    if (free) free.applyDate = formatDate(addDays(today, free.daysUntil));
    return {
      at: confirmation.purchaseAt,
      purchaseDate: confirmation.purchaseDate,
      time: confirmation.time,
      confirmationDate: confirmation.confirmationDate,
      cutoffApplied: confirmation.cutoffApplied,
      weekendShifted: confirmation.weekendShifted,
      holdingDays: displayHoldingDays,
      rawHoldingDays,
      current,
      next,
      free,
    };
  }

  function calculateLots(entries, trade, today = new Date()) {
    const list = Array.isArray(entries) ? entries : [];
    return list
      .map((entry) => calculateLot(entry, trade, today))
      .sort((a, b) => String(a.at).localeCompare(String(b.at)));
  }

  function summarizeLots(lots) {
    const valid = lots.filter((lot) => lot && lot.current);
    if (!valid.length) {
      return {
        currentRate: null,
        currentCondition: null,
        currentLot: null,
        next: null,
        nextRate: null,
        nextDays: null,
        nextLotDate: null,
        multipleRates: false,
        freeDays: null,
        firstFreeDays: null,
        freeApplyDate: null,
        firstFreeApplyDate: null,
        hasFreeTier: false,
      };
    }
    const currentRate = Math.max(...valid.map((lot) => lot.current.rate));
    const currentLot = valid.find((lot) => lot.current.rate === currentRate) || valid[0];
    const nextCandidates = valid
      .filter((lot) => lot.next)
      .sort(
        (a, b) =>
          a.next.daysUntil - b.next.daysUntil ||
          a.next.rate - b.next.rate ||
          String(a.at).localeCompare(String(b.at)),
      );
    const nextLot = nextCandidates[0] || null;
    const freeLots = valid.filter((lot) => lot.free);
    const hasFreeTier = freeLots.length === valid.length;
    const freeMaxLot = freeLots.length
      ? freeLots.reduce((latest, lot) =>
          lot.free.daysUntil > latest.free.daysUntil ? lot : latest,
        )
      : null;
    const firstFreeLot = freeLots.length
      ? freeLots.reduce((earliest, lot) =>
          lot.free.daysUntil < earliest.free.daysUntil ? lot : earliest,
        )
      : null;
    return {
      currentRate,
      currentCondition: currentLot.current.condition,
      currentLot,
      next: nextLot ? nextLot.next : null,
      nextRate: nextLot ? nextLot.next.rate : null,
      nextDays: nextLot ? nextLot.next.daysUntil : null,
      nextLotDate: nextLot ? nextLot.at : null,
      multipleRates: new Set(valid.map((lot) => lot.current.rate)).size > 1,
      freeDays: hasFreeTier ? Math.max(...freeLots.map((lot) => lot.free.daysUntil)) : null,
      firstFreeDays: freeLots.length
        ? Math.min(...freeLots.map((lot) => lot.free.daysUntil))
        : null,
      freeApplyDate: freeMaxLot?.free.applyDate || null,
      firstFreeApplyDate: firstFreeLot?.free.applyDate || null,
      hasFreeTier,
    };
  }

  function feeTone(rate) {
    if (rate === null || rate === undefined) return 'unknown';
    if (rate <= 0) return 'free';
    if (rate <= 0.1) return 'r010';
    if (rate <= 0.25) return 'r025';
    if (rate <= 0.5) return 'r050';
    if (rate <= 0.75) return 'r075';
    if (rate < 1.5) return 'r100';
    return 'r150';
  }

  function formatRate(rate) {
    return rate === null || rate === undefined || !Number.isFinite(Number(rate))
      ? '—'
      : `${Number(rate).toFixed(2)}%`;
  }

  function formatPurchaseTime(value) {
    const parsed = parsePurchaseDateTime(value);
    return parsed ? parsed.text.replace('T', ' ') : String(value ?? '');
  }

  function deserialize(value, trade, today) {
    const lots = calculateLots([value], trade, today);
    return lots[0] || null;
  }

  return {
    DAY_MS,
    CONFIRMATION_CUTOFF_MINUTES,
    localDateString,
    localDateTimeString,
    formatDate,
    parseDate,
    parsePurchaseDateTime,
    confirmationFor,
    holdingDays,
    parseRate,
    parseDayBounds,
    parseRedemptionTiers,
    tierAt,
    nextTier,
    freeTier,
    calculateLot,
    calculateLots,
    summarizeLots,
    feeTone,
    formatRate,
    formatPurchaseTime,
    deserialize,
  };
});
