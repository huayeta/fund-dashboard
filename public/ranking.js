(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.FundRanking = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  'use strict';

  const CATEGORY_LABELS = Object.freeze({
    stock: '股基',
    bond: '债基',
    qdii: 'QDII',
  });

  const RANK_METRICS = Object.freeze([
    ['dayGrowth', '日涨幅'],
    ['d3', '近3天'],
    ['w1', '近1周'],
    ['w2', '近2周'],
    ['m1', '近1月'],
    ['m3', '近3月'],
    ['m6', '近6月'],
    ['y1', '近1年'],
  ]);

  /** 与表格分类筛选一致：QDII 优先，其次股票占净值比大于 0 为股基，其余为债基。 */
  function categoryOfRow(row) {
    if (row && (row.category === 'qdii' || row.category === 'stock' || row.category === 'bond')) {
      return row.category;
    }
    if (/QDII/i.test(String(row?.type || ''))) return 'qdii';
    const stock = row?.allocation ? row.allocation.stock : null;
    return typeof stock === 'number' && Number.isFinite(stock) && stock > 0 ? 'stock' : 'bond';
  }

  /** 读取某只基金某个涨幅指标的数值；缺失或非有限数字返回 null。 */
  function growthValue(row, key) {
    if (!row) return null;
    const value = key === 'dayGrowth' ? row.dayGrowth : row.growth ? row.growth[key] : null;
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  /** 排名按页面展示的两位小数口径比较，避免相同显示值出现不同名次。 */
  function rankValue(value) {
    return Number(value.toFixed(2));
  }

  /**
   * 以当前自选列表的全部基金为总体，分别在各分类（股基 / 债基 / QDII）内计算涨幅排名。
   * - 涨幅越高排名越靠前（降序）；相同数值并列同名次，后续名次按“1 + 严格更高的人数”跳号。
   * - 比较前按页面展示的两位小数取整，保证显示相同的数值名次相同。
   * - 缺失值不参与比较；该指标缺失的基金本身没有名次。
   * - total 始终是该分类的基金只数（与用户口径“股基的个数”一致）。
   * 返回 Map<code, { category, categoryLabel, total, metrics }>，
   * metrics[key] 为 { rank, total, category, categoryLabel, name } 或 null。
   */
  function computeGrowthRanks(rows) {
    const list = Array.isArray(rows) ? rows : [];
    const groups = new Map();
    for (const row of list) {
      if (!row || !row.code) continue;
      const category = categoryOfRow(row);
      if (!groups.has(category)) groups.set(category, new Map());
      if (!groups.get(category).has(row.code)) groups.get(category).set(row.code, row);
    }

    const result = new Map();
    for (const [category, members] of groups) {
      const rowsInCategory = [...members.values()];
      const total = rowsInCategory.length;
      const categoryLabel = CATEGORY_LABELS[category] || category;
      const sortedByMetric = new Map();
      for (const [metric] of RANK_METRICS) {
        sortedByMetric.set(
          metric,
          rowsInCategory
            .map((row) => {
              const value = growthValue(row, metric);
              return value === null ? null : rankValue(value);
            })
            .filter((value) => value !== null)
            .sort((a, b) => b - a),
        );
      }

      for (const row of rowsInCategory) {
        const metrics = {};
        for (const [metric, name] of RANK_METRICS) {
          const value = growthValue(row, metric);
          if (value === null) {
            metrics[metric] = null;
            continue;
          }
          const sorted = sortedByMetric.get(metric);
          metrics[metric] = {
            rank: sorted.indexOf(rankValue(value)) + 1,
            total,
            category,
            categoryLabel,
            name,
          };
        }
        result.set(row.code, { category, categoryLabel, total, metrics });
      }
    }
    return result;
  }

  return {
    CATEGORY_LABELS,
    RANK_METRICS,
    categoryOfRow,
    growthValue,
    rankValue,
    computeGrowthRanks,
  };
});
