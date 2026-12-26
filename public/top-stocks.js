(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FundTopStocks = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  function text(value) {
    return typeof value === 'string' ? value.trim() : '';
  }

  function number(value) {
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  /**
   * 汇总一批基金的最新重仓股票：
   * - 同一只股票按代码合并，权重为各基金 `pct`（占净值比）之和；
   * - 同一基金内重复出现的股票只计一次；
   * - 只统计代码非空、占比为正的股票；
   * - 按权重降序，权重相同再按持有基金数降序、股票代码升序；
   * - 默认返回前十只。
   */
  function aggregateTopStocks(rows, limit = 10) {
    const list = Array.isArray(rows) ? rows : [];
    const max = Number.isInteger(limit) && limit > 0 ? Math.min(limit, 50) : 10;
    const byCode = new Map();
    const reportDates = new Set();
    let fundCount = 0;
    let fundsWithHoldings = 0;

    for (const row of list) {
      if (!row || typeof row !== 'object') continue;
      fundCount += 1;
      const stocks = Array.isArray(row.holdings?.stocks) ? row.holdings.stocks : [];
      if (!stocks.length) continue;

      const seen = new Set();
      let contributed = false;
      for (const stock of stocks) {
        if (!stock || typeof stock !== 'object') continue;
        const code = text(stock.code);
        if (!code || seen.has(code)) continue;
        const pct = number(stock.pct);
        if (pct === null || pct <= 0) continue;
        seen.add(code);
        contributed = true;

        let entry = byCode.get(code);
        if (!entry) {
          entry = {
            code,
            name: '',
            weight: 0,
            funds: 0,
            industries: new Map(),
          };
          byCode.set(code, entry);
        }
        entry.weight += pct;
        entry.funds += 1;
        if (!entry.name) entry.name = text(stock.name);
        const industry = text(stock.industry);
        if (industry) {
          entry.industries.set(industry, (entry.industries.get(industry) || 0) + 1);
        }
      }

      if (contributed) {
        fundsWithHoldings += 1;
        const reportDate = text(row.holdings?.reportDate);
        if (/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) reportDates.add(reportDate);
      }
    }

    const items = [...byCode.values()]
      .map((entry) => {
        let industry = '';
        let industryCount = 0;
        for (const [name, count] of entry.industries) {
          if (count > industryCount) {
            industry = name;
            industryCount = count;
          }
        }
        return {
          code: entry.code,
          name: entry.name || entry.code,
          industry,
          weight: entry.weight,
          funds: entry.funds,
        };
      })
      .sort(
        (a, b) =>
          b.weight - a.weight ||
          b.funds - a.funds ||
          a.code.localeCompare(b.code),
      );

    return {
      items: items.slice(0, max),
      fundCount,
      fundsWithHoldings,
      uniqueCount: items.length,
      reportDates: [...reportDates].sort(),
    };
  }

  return { aggregateTopStocks };
});
