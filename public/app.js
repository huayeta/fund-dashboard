'use strict';

(() => {
  const state = {
    rows: [],
    sort: { key: null, direction: 1 },
    filter: '',
    suggestions: [],
    activeSuggestion: -1,
    loading: false,
    adding: false,
    lastUpdated: null,
    messageTimer: null,
    searchTimer: null,
    searchSeq: 0,
    growth: {
      code: null,
      pageSize: 30,
      page: 1,
      totalCount: 0,
      hasMore: false,
      loading: false,
      rows: [],
    },
  };

  const els = {
    status: document.querySelector('.status'),
    statusText: document.getElementById('statusText'),
    refreshBtn: document.getElementById('refreshBtn'),
    addForm: document.getElementById('addForm'),
    addInput: document.getElementById('addInput'),
    addBtn: document.getElementById('addBtn'),
    suggestions: document.getElementById('suggestions'),
    formMessage: document.getElementById('formMessage'),
    summaryChips: document.getElementById('summaryChips'),
    filterForm: document.getElementById('filterForm'),
    filterInput: document.getElementById('fundFilter'),
    clearFilter: document.getElementById('clearFilter'),
    growthDialog: document.getElementById('growthDialog'),
    growthDialogTitle: document.getElementById('growthDialogTitle'),
    growthDialogMeta: document.getElementById('growthDialogMeta'),
    growthDialogSummary: document.getElementById('growthDialogSummary'),
    growthDialogClose: document.getElementById('growthDialogClose'),
    growthTableSection: document.getElementById('growthTableSection'),
    growthTableTitle: document.getElementById('growthTableTitle'),
    growthTableBody: document.getElementById('growthTableBody'),
    growthCount: document.getElementById('growthCount'),
    growthLoadMore: document.getElementById('growthLoadMore'),
    growthLoadMessage: document.getElementById('growthLoadMessage'),
    growthDialogNote: document.getElementById('growthDialogNote'),
    table: document.getElementById('fundTable'),
    tbody: document.getElementById('fundBody'),
    tableSub: document.getElementById('tableSub'),
    wrapper: document.querySelector('.table-wrapper'),
  };

  // ---------------------------------------------------------------------------
  // 小工具
  // ---------------------------------------------------------------------------

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function isNum(value) {
    return typeof value === 'number' && Number.isFinite(value);
  }

  function two(n) {
    return String(n).padStart(2, '0');
  }

  function formatPercent(value) {
    if (!isNum(value)) return '—';
    return `${value > 0 ? '+' : ''}${value.toFixed(2)}%`;
  }

  function formatUnsignedPercent(value) {
    if (!isNum(value)) return '—';
    return `${value.toFixed(2)}%`;
  }

  function formatPlain(value, digits = 2) {
    if (!isNum(value)) return '—';
    return value.toFixed(digits);
  }

  function trend(value) {
    if (!isNum(value)) return 'na';
    if (value > 0) return 'up';
    if (value < 0) return 'down';
    return 'flat';
  }

  function formatShortStamp(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '—';
    return `${two(date.getMonth() + 1)}-${two(date.getDate())} ${two(date.getHours())}:${two(
      date.getMinutes(),
    )}`;
  }

  function formatStamp(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '—';
    return `${formatShortStamp(date)}:${two(date.getSeconds())}`;
  }

  // ---------------------------------------------------------------------------
  // 状态提示
  // ---------------------------------------------------------------------------

  function setStatus(text, kind = 'ok') {
    els.statusText.textContent = text;
    els.status.dataset.state = kind;
  }

  function setLoadingUi(busy) {
    els.refreshBtn.disabled = busy;
    els.refreshBtn.classList.toggle('is-loading', busy);
    els.refreshBtn.setAttribute('aria-busy', String(busy));
    els.table.setAttribute('aria-busy', String(busy));
  }

  function showMessage(text, kind = 'info') {
    window.clearTimeout(state.messageTimer);
    els.formMessage.textContent = text;
    els.formMessage.className = `form-message ${kind}`;
    els.formMessage.hidden = false;
    if (kind !== 'error') {
      state.messageTimer = window.setTimeout(
        () => hideMessage(),
        kind === 'success' ? 6000 : 5000,
      );
    }
  }

  function hideMessage() {
    els.formMessage.hidden = true;
    els.formMessage.textContent = '';
  }

  // ---------------------------------------------------------------------------
  // 表格渲染
  // ---------------------------------------------------------------------------

  function filterTokens() {
    return state.filter
      .trim()
      .toLocaleLowerCase('zh-CN')
      .split(/\s+/)
      .filter(Boolean);
  }

  function getFilteredRows() {
    const tokens = filterTokens();
    if (!tokens.length) return state.rows.slice();
    return state.rows.filter((row) => {
      const haystack = [row.code, row.name, row.type, row.company]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('zh-CN');
      return tokens.every((token) => haystack.includes(token));
    });
  }

  function sortValue(row, key) {
    if (key === 'code') return row.code || '';
    if (key === 'name') return row.name || '';
    if (key === 'dayGrowth') return isNum(row.dayGrowth) ? row.dayGrowth : null;
    const value = row.growth ? row.growth[key] : null;
    return isNum(value) ? value : null;
  }

  function getSortedRows() {
    const { key, direction } = state.sort;
    const rows = getFilteredRows();
    if (!key) return rows;
    return rows.sort((a, b) => {
      const va = sortValue(a, key);
      const vb = sortValue(b, key);
      const aMissing = va === null || va === '';
      const bMissing = vb === null || vb === '';
      if (aMissing && bMissing) return 0;
      if (aMissing) return 1;
      if (bMissing) return -1;
      let cmp;
      if (typeof va === 'string' || typeof vb === 'string') {
        cmp = String(va).localeCompare(String(vb), 'zh-CN', { numeric: true });
      } else {
        cmp = va - vb;
      }
      return cmp * direction;
    });
  }

  function updateSortIndicators() {
    for (const th of els.table.querySelectorAll('thead th[aria-sort]')) {
      const btn = th.querySelector('button[data-sort]');
      if (!btn) continue;
      const active = btn.dataset.sort === state.sort.key;
      th.setAttribute(
        'aria-sort',
        active ? (state.sort.direction === 1 ? 'ascending' : 'descending') : 'none',
      );
    }
  }

  function updateTableSub(rows) {
    const total = state.rows.length;
    const query = state.filter.trim();
    if (!total) {
      els.tableSub.textContent = '暂无自选基金';
      return;
    }
    if (!rows.length) {
      els.tableSub.textContent = query
        ? `没有匹配“${query}”的基金 · 共 ${total} 只自选`
        : '暂无自选基金';
      return;
    }
    const parts = [query ? `匹配 ${rows.length} / ${total} 只基金` : `共 ${total} 只基金`];
    const unavailable = rows.filter((row) => row.available === false).length;
    if (unavailable) parts.push(`${unavailable} 只数据异常`);
    if (state.lastUpdated) parts.push(`数据时间 ${formatShortStamp(state.lastUpdated)}`);
    if (query) parts.push(`搜索“${query}”`);
    parts.push('点击带箭头的表头可排序');
    if (els.wrapper.scrollWidth > els.wrapper.clientWidth + 1) {
      parts.push('可左右滑动查看全部列');
    }
    els.tableSub.textContent = parts.join(' · ');
  }

  function makeGrowthCell(label, value, options = {}) {
    const td = el('td', 'num');
    td.dataset.label = label;
    const span = el('span', `pct ${trend(value)}`, formatPercent(value));
    const tips = [];
    if (isNum(value)) {
      if (options.hint) tips.push(options.hint);
      if (options.source === 'official') {
        tips.push(isNum(options.rank) ? `官方区间涨幅；同类排名 ${options.rank}` : '官方区间涨幅');
      } else if (options.source === 'calc') {
        tips.push('按历史净值计算（非官方区间）');
      }
    } else {
      tips.push(options.emptyHint || '暂无数据');
    }
    span.title = tips.join('；');
    td.append(span);
    return td;
  }

  function makeAllocationCell(allocation) {
    const td = el('td', 'col-alloc');
    td.dataset.label = '资产配置';
    if (!allocation) {
      td.append(el('span', 'na', '暂无数据'));
      return td;
    }

    const wrap = el('div', 'alloc-wrap');
    const entries = [
      ['stock', '股票', 'var(--alloc-stock)'],
      ['bond', '债券', 'var(--alloc-bond)'],
      ['cash', '现金', 'var(--alloc-cash)'],
      ['other', '其他', 'var(--alloc-other)'],
      ['fund', '基金', 'var(--alloc-fund)'],
    ].filter(([key]) => isNum(allocation[key]) && allocation[key] > 0);

    if (!entries.length) {
      td.append(el('span', 'na', '暂无数据'));
      return td;
    }

    const total = entries.reduce((sum, [key]) => sum + allocation[key], 0);
    const bar = el('div', 'alloc-bar');
    bar.setAttribute('role', 'img');
    bar.setAttribute(
      'aria-label',
      `资产配置：${entries
        .map(([key, label]) => `${label} ${formatUnsignedPercent(allocation[key])}`)
        .join('，')}`,
    );
    for (const [key, label, color] of entries) {
      const seg = el('span', 'alloc-seg');
      seg.style.background = color;
      seg.style.width = `${(allocation[key] / total) * 100}%`;
      seg.title = `${label} ${formatUnsignedPercent(allocation[key])}`;
      bar.append(seg);
    }
    wrap.append(bar);

    const legend = el('div', 'alloc-legend');
    legend.setAttribute('aria-hidden', 'true');
    for (const [key, label, color] of entries) {
      const item = el('span', 'alloc-item');
      const swatch = el('i', 'swatch');
      swatch.style.background = color;
      item.append(swatch, `${label} ${formatUnsignedPercent(allocation[key])}`);
      legend.append(item);
    }
    wrap.append(legend);

    wrap.append(el('span', 'alloc-date', `报告期 ${allocation.date}`));
    td.append(wrap);
    return td;
  }

  function makeBondAllocationCell(bond) {
    const td = el('td', 'col-bond');
    td.dataset.label = '券种分类';
    if (!bond) {
      td.append(el('span', 'na', '暂无数据'));
      return td;
    }

    const list = el('div', 'kv-list');
    const items = [
      ['interestRate', '利率债'],
      ['credit', '信用债'],
      ['convertible', '可转债'],
      ['other', '其他'],
    ].filter(([key]) => isNum(bond[key]) && bond[key] > 0);

    if (!items.length) {
      td.append(el('span', 'na', '暂无数据'));
      return td;
    }
    for (const [key, label] of items) {
      const row = el('div', 'kv-row');
      row.append(el('span', 'kv-key', label), el('span', 'kv-val', formatUnsignedPercent(bond[key])));
      list.append(row);
    }
    td.append(list);
    return td;
  }

  function makeHighlightCell(highlight) {
    const td = el('td', 'col-feature');
    td.dataset.label = '特色数据';
    if (!highlight) {
      td.append(el('span', 'na', '暂无数据'));
      return td;
    }

    const wrap = el('div', 'feature');
    if (Array.isArray(highlight.labels) && highlight.labels.length) {
      const labels = el('div', 'feature-labels');
      for (const label of highlight.labels) labels.append(el('span', 'feature-label', label));
      wrap.append(labels);
    }

    const metrics = [
      {
        label: '最大回撤',
        value: highlight.maxDrawdown1y,
        rank: highlight.maxDrawdownRank,
        kind: 'percent',
        name: '近 1 年最大回撤',
      },
      {
        label: '夏普比率',
        value: highlight.sharpe1y,
        rank: highlight.sharpeRank,
        kind: 'plain',
        name: '近 1 年夏普比率',
      },
      {
        label: '波动率',
        value: highlight.volatility1y,
        rank: highlight.volatilityRank,
        kind: 'percent',
        name: '近 1 年波动率',
      },
      {
        label: '跟踪误差',
        value: highlight.trackingError1y,
        rank: highlight.trackingErrorRank,
        kind: 'percent',
        name: '近 1 年跟踪误差',
      },
    ].filter((metric) => isNum(metric.value));

    if (metrics.length) {
      const dl = el('dl', 'feature-metrics');
      for (const metric of metrics) {
        const row = el('div');
        const dt = el('dt', null, metric.label);
        const dd = el(
          'dd',
          null,
          metric.kind === 'percent'
            ? formatUnsignedPercent(metric.value)
            : formatPlain(metric.value),
        );
        dt.title = isNum(metric.rank)
          ? `${metric.name}（同类排名 ${metric.rank}）`
          : metric.name;
        row.append(dt, dd);
        dl.append(row);
      }
      wrap.append(dl);
    }

    if (!wrap.childNodes.length) wrap.append(el('span', 'na', '暂无数据'));
    td.append(wrap);
    return td;
  }

  function buildRowElement(row) {
    const tr = el('tr');
    if (!row.available) tr.classList.add('is-unavailable');

    // 代码（行表头）
    const codeTh = el('th', 'col-code', row.code);
    codeTh.scope = 'row';
    codeTh.dataset.label = '代码';
    tr.append(codeTh);

    // 名称
    const nameTd = el('td', 'col-name');
    nameTd.dataset.label = '名称';
    const nameMain = el(
      'button',
      'fund-name fund-name-btn',
      row.name || (row.available ? '未命名基金' : '暂无基金资料'),
    );
    nameMain.type = 'button';
    nameMain.dataset.fundCode = row.code;
    nameMain.setAttribute('aria-haspopup', 'dialog');
    nameMain.title = '查看日涨幅';
    nameTd.append(nameMain);

    const subBits = [row.type, row.company].filter(Boolean);
    const warnings = Array.isArray(row.warnings) ? row.warnings : [];
    if (subBits.length || warnings.length) {
      const sub = el('span', 'fund-sub');
      if (subBits.length) sub.append(document.createTextNode(subBits.join(' · ')));
      if (warnings.length) {
        const warn = el('span', 'warn-chip', '部分数据缺失');
        warn.title = warnings.join('\n');
        const assistive = el('span', 'visually-hidden', `（数据提示：${warnings.join('；')}）`);
        sub.append(warn, assistive);
      }
      nameTd.append(sub);
    }
    tr.append(nameTd);

    const growth = row.growth || {};
    const growthSource = row.growthSource || {};
    const growthRank = row.growthRank || {};
    const moneyHint = row.isMoneyFund ? '货币基金暂不展示该涨跌幅口径' : undefined;

    tr.append(
      makeGrowthCell('日涨幅', row.dayGrowth, {
        hint: '最新净值日相对上一净值日的涨跌幅',
        emptyHint: moneyHint || '暂无数据',
      }),
      makeGrowthCell('近3天', growth.d3, {
        hint: '最近 3 个交易日累计涨幅（按日涨跌幅复利）',
        source: growthSource.d3,
        emptyHint: moneyHint || '历史净值不足以覆盖最近 3 个交易日',
      }),
      makeGrowthCell('近1周', growth.w1, {
        hint: '最近 5 个交易日累计涨幅（按日涨跌幅复利）',
        source: growthSource.w1,
        emptyHint: moneyHint || '历史净值不足以覆盖最近 5 个交易日',
      }),
      makeGrowthCell('近2周', growth.w2, {
        hint: '最近 10 个交易日累计涨幅（按日涨跌幅复利）',
        source: growthSource.w2,
        emptyHint: moneyHint || '历史净值不足以覆盖最近 10 个交易日',
      }),
      makeGrowthCell('近1月', growth.m1, {
        hint: row.isMoneyFund
          ? '货币基金沿用官方近 1 月涨幅'
          : '最近 20 个交易日累计涨幅（按日涨跌幅复利）',
        source: growthSource.m1,
        rank: growthRank.m1,
        emptyHint: row.isMoneyFund ? '暂无官方近 1 月数据' : '历史净值不足以覆盖最近 20 个交易日',
      }),
      makeGrowthCell('近3月', growth.m3, {
        hint: '近 3 月涨幅',
        source: growthSource.m3,
        rank: growthRank.m3,
      }),
      makeGrowthCell('近6月', growth.m6, {
        hint: '近 6 月涨幅',
        source: growthSource.m6,
        rank: growthRank.m6,
      }),
      makeGrowthCell('近1年', growth.y1, {
        hint: '近 1 年涨幅',
        source: growthSource.y1,
        rank: growthRank.y1,
      }),
    );

    tr.append(makeAllocationCell(row.allocation));
    tr.append(makeBondAllocationCell(row.bondAllocation));

    const navTd = el('td', 'col-navdate', row.navDate || '—');
    navTd.dataset.label = '净值日期';
    if (!row.navDate) navTd.classList.add('na');
    tr.append(navTd);

    tr.append(makeHighlightCell(row.highlight));

    const actionTd = el('td', 'col-action');
    actionTd.dataset.label = '操作';
    const removeBtn = el('button', 'btn-remove', '移除');
    removeBtn.type = 'button';
    removeBtn.dataset.removeCode = row.code;
    removeBtn.setAttribute(
      'aria-label',
      `从自选中移除 ${row.name || row.code}（${row.code}）`,
    );
    actionTd.append(removeBtn);
    tr.append(actionTd);

    return tr;
  }

  function makeStateRow(badge, title, description, action) {
    const tr = el('tr', 'state-row');
    const td = el('td');
    td.colSpan = 15;
    const box = el('div', 'empty-state');
    const icon = el('span', 'empty-badge', badge);
    icon.setAttribute('aria-hidden', 'true');
    box.append(icon, el('h3', null, title), el('p', null, description));
    if (action) {
      const btn = el('button', 'btn btn-primary', action.label);
      btn.type = 'button';
      btn.addEventListener('click', action.onClick);
      box.append(btn);
    }
    td.append(box);
    tr.append(td);
    return tr;
  }

  function renderSkeleton(rowCount = 6) {
    const frag = document.createDocumentFragment();
    for (let i = 0; i < rowCount; i++) {
      const tr = el('tr', 'skeleton-row');
      const td = el('td');
      td.colSpan = 15;
      const cells = el('div', 'skeleton-cells');
      for (let j = 0; j < 8; j++) cells.append(el('span', 'skeleton-bar'));
      td.append(cells);
      tr.append(td);
      frag.append(tr);
    }
    els.tbody.replaceChildren(frag);
  }

  function applyFilter(value) {
    state.filter = value;
    els.clearFilter.hidden = !String(value).trim();
    renderTable();
    renderSummary();
  }

  function clearFilter() {
    els.filterInput.value = '';
    applyFilter('');
    els.filterInput.focus();
  }

  function renderTable() {
    const rows = getSortedRows();
    els.tbody.replaceChildren();
    updateSortIndicators();
    if (!rows.length) {
      const query = state.filter.trim();
      if (state.rows.length && query) {
        els.tbody.append(
          makeStateRow(
            '⌕',
            '没有匹配的基金',
            `没有找到与“${query}”匹配的自选基金，可以尝试代码、名称、类型或基金公司。`,
            { label: '清除搜索', onClick: clearFilter },
          ),
        );
      } else {
        els.tbody.append(
          makeStateRow(
            '＋',
            '自选列表为空',
            '在上方输入基金代码或名称，或一次粘贴多个代码（逗号或空格分隔）开始添加。',
          ),
        );
      }
    } else {
      const frag = document.createDocumentFragment();
      for (const row of rows) frag.append(buildRowElement(row));
      els.tbody.append(frag);
    }
    updateTableSub(rows);
  }

  function renderSummary() {
    els.summaryChips.replaceChildren();
    const rows = getFilteredRows();
    const total = state.rows.length;
    if (!rows.length) {
      if (total && filterTokens().length) {
        els.summaryChips.append(el('span', 'chip', `匹配 0 / 共 ${total} 只`));
      }
      return;
    }

    let up = 0;
    let down = 0;
    let flat = 0;
    let missing = 0;
    const dayValues = [];
    for (const row of rows) {
      if (!isNum(row.dayGrowth)) {
        missing += 1;
        continue;
      }
      dayValues.push(row.dayGrowth);
      if (row.dayGrowth > 0) up += 1;
      else if (row.dayGrowth < 0) down += 1;
      else flat += 1;
    }

    const chips = [];
    chips.push(
      el(
        'span',
        'chip',
        filterTokens().length ? `匹配 ${rows.length} / 共 ${total} 只` : `共 ${rows.length} 只`,
      ),
    );
    if (up) chips.push(el('span', 'chip up', `上涨 ${up}`));
    if (down) chips.push(el('span', 'chip down', `下跌 ${down}`));
    if (flat) chips.push(el('span', 'chip', `平盘 ${flat}`));
    if (missing) chips.push(el('span', 'chip', `无日涨幅 ${missing}`));
    if (dayValues.length) {
      const avg = dayValues.reduce((a, b) => a + b, 0) / dayValues.length;
      chips.push(el('span', `chip ${trend(avg)}`, `平均日涨幅 ${formatPercent(avg)}`));
    }
    els.summaryChips.append(...chips);
  }

  function growthSeriesNewestFirst(list) {
    return (Array.isArray(list) ? list : [])
      .filter((point) => point && /^\d{4}-\d{2}-\d{2}$/.test(point.date))
      .slice()
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }

  function hideGrowthLoadMessage() {
    els.growthLoadMessage.hidden = true;
    els.growthLoadMessage.textContent = '';
    els.growthLoadMessage.className = 'growth-load-message';
  }

  function showGrowthLoadMessage(text, kind = 'info') {
    els.growthLoadMessage.textContent = text;
    els.growthLoadMessage.className = `growth-load-message ${kind}`;
    els.growthLoadMessage.hidden = false;
  }

  function makeDailyGrowthRow(point) {
    const tr = el('tr');
    tr.append(
      el('td', 'growth-date', point.date),
      el('td', 'growth-pct'),
    );
    tr.lastElementChild.append(
      el('span', `pct ${trend(point.pct)}`, formatPercent(point.pct)),
    );
    return tr;
  }

  function updateGrowthMoreUi() {
    const g = state.growth;
    const total = isNum(g.totalCount) && g.totalCount > 0 ? g.totalCount : g.rows.length;
    els.growthCount.textContent = `已显示 ${g.rows.length} / 共 ${total} 个交易日`;
    els.growthLoadMore.hidden = !g.hasMore;
    els.growthLoadMore.disabled = g.loading;
    els.growthLoadMore.textContent = g.loading ? '加载中…' : '加载更多';
    els.growthLoadMore.setAttribute('aria-busy', String(g.loading));
  }

  function renderGrowthSummary(row) {
    const g = state.growth;
    const validSeries = g.rows.filter((point) => isNum(point.pct));

    const latest = el('div', 'growth-latest');
    latest.append(
      el('span', 'growth-latest-label', '最新日涨幅'),
      el(
        'strong',
        `growth-latest-value ${trend(row.dayGrowth)}`,
        formatPercent(row.dayGrowth),
      ),
    );

    const stats = el('dl', 'growth-stats');
    const addStat = (label, value) => {
      const item = el('div', 'growth-stat');
      item.append(el('dt', null, label), el('dd', null, value));
      stats.append(item);
    };
    addStat('净值日期', row.navDate || '—');
    if (row.isMoneyFund) {
      addStat('适用口径', '货币基金不适用日涨跌幅');
    } else {
      addStat('历史样本', validSeries.length ? `${validSeries.length} 个交易日` : '暂无历史');
      if (validSeries.length) {
        const up = validSeries.filter((point) => point.pct > 0).length;
        const down = validSeries.filter((point) => point.pct < 0).length;
        addStat('上涨 / 下跌', `${up} / ${down} 天`);
      }
    }
    els.growthDialogSummary.replaceChildren(latest, stats);
  }

  function renderGrowthTable({ append = null } = {}) {
    const g = state.growth;
    if (append === null) {
      els.growthTableBody.replaceChildren();
      for (const point of g.rows) els.growthTableBody.append(makeDailyGrowthRow(point));
    } else {
      for (const point of append) els.growthTableBody.append(makeDailyGrowthRow(point));
    }
    updateGrowthMoreUi();
  }

  async function loadMoreGrowth() {
    const g = state.growth;
    if (!g.code || g.loading || !g.hasMore) return;
    const nextPage = g.page + 1;
    g.loading = true;
    hideGrowthLoadMessage();
    updateGrowthMoreUi();
    try {
      const response = await fetch(
        `/api/funds/${encodeURIComponent(g.code)}/growth?page=${nextPage}&pageSize=${g.pageSize}`,
        { headers: { Accept: 'application/json' }, cache: 'no-store' },
      );
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* 非 JSON 响应在下面统一报错 */
      }
      if (!response.ok) throw new Error(data?.error || `加载失败（HTTP ${response.status}）`);
      if (state.growth !== g) return;

      const seen = new Set(g.rows.map((point) => point.date));
      const incoming = growthSeriesNewestFirst(data?.rows).filter((point) => !seen.has(point.date));
      g.rows = g.rows.concat(incoming);
      g.page = nextPage;
      if (isNum(data?.totalCount)) g.totalCount = Math.max(data.totalCount, g.rows.length);
      g.hasMore = Boolean(data?.hasMore) && incoming.length > 0 && g.rows.length < g.totalCount;
      renderGrowthTable({ append: incoming });
      const row = state.rows.find((item) => item.code === g.code);
      if (row) renderGrowthSummary(row);
      if (!incoming.length && g.hasMore) {
        g.hasMore = false;
        updateGrowthMoreUi();
      }
    } catch (err) {
      if (state.growth !== g) return;
      showGrowthLoadMessage(`加载更多失败：${err.message || '网络错误'}，请重试。`, 'error');
    } finally {
      g.loading = false;
      if (state.growth === g) updateGrowthMoreUi();
    }
  }

  function showGrowthDialog(code) {
    const row = state.rows.find((item) => item.code === code);
    if (!row) return;

    const rows = growthSeriesNewestFirst(row.dailyGrowth);
    const reportedTotal = isNum(row.historyTotal) ? row.historyTotal : rows.length;
    const totalCount = Math.max(reportedTotal, rows.length);
    state.growth = {
      code: row.code,
      pageSize: 30,
      page: 1,
      totalCount,
      hasMore: totalCount > rows.length,
      loading: false,
      rows,
    };

    els.growthDialogTitle.textContent = row.name || `基金 ${row.code}`;
    els.growthDialogMeta.textContent = [row.code, row.type, row.company]
      .filter(Boolean)
      .join(' · ');
    renderGrowthSummary(row);
    hideGrowthLoadMessage();

    if (row.isMoneyFund) {
      els.growthTableSection.hidden = true;
      els.growthDialogNote.textContent =
        '货币基金通常以万份收益和七日年化收益率展示，不适用普通基金的日涨跌幅口径。';
    } else {
      els.growthTableSection.hidden = false;
      els.growthTableTitle.textContent = '每日涨跌幅';
      if (rows.length) {
        renderGrowthTable();
        els.growthDialogNote.textContent =
          '表格逐日列出最近的历史净值日涨跌幅，点击底部“加载更多”可继续拉取更早的交易日；最近 30 个交易日来自当前行情数据，更早的数据按页向上游请求。历史业绩不代表未来表现。';
      } else {
        els.growthTableBody.replaceChildren();
        els.growthTableTitle.textContent = '每日涨跌幅';
        els.growthCount.textContent = '暂无历史日涨跌幅数据';
        els.growthLoadMore.hidden = true;
        els.growthDialogNote.textContent = '没有可用的历史净值日涨跌幅数据。';
      }
    }

    if (!els.growthDialog.open) els.growthDialog.showModal();
  }

  // ---------------------------------------------------------------------------
  // 加载与刷新
  // ---------------------------------------------------------------------------

  async function loadFunds({ refresh = false } = {}) {
    if (state.loading) return;
    state.loading = true;
    setLoadingUi(true);
    setStatus(refresh ? '正在刷新基金数据…' : '正在加载基金数据…', 'loading');
    if (!state.rows.length) {
      els.tableSub.textContent = '正在加载基金数据…';
      renderSkeleton();
    }

    try {
      const response = await fetch(`/api/funds${refresh ? '?refresh=1' : ''}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* 非 JSON 响应在下面统一报错 */
      }
      if (!response.ok) throw new Error(data?.error || `数据接口返回 HTTP ${response.status}`);
      if (!Array.isArray(data?.rows)) throw new Error('数据接口返回格式异常');

      state.rows = data.rows;
      state.lastUpdated = data.generatedAt ? new Date(data.generatedAt) : new Date();
      renderTable();
      renderSummary();
      setStatus(`已更新 ${formatStamp(state.lastUpdated)}`, 'ok');
    } catch (err) {
      if (!state.rows.length) {
        els.tbody.replaceChildren(
          makeStateRow(
            '!',
            '数据加载失败',
            `${err.message || '网络错误'}。请确认看板服务正在运行并检查本机网络连接，然后重试。`,
            { label: '重试', onClick: () => loadFunds() },
          ),
        );
        els.tableSub.textContent = '数据加载失败';
      } else {
        showMessage(`刷新数据失败：${err.message || '网络错误'}`, 'error');
      }
      setStatus('加载失败', 'error');
    } finally {
      state.loading = false;
      setLoadingUi(false);
    }
  }

  async function removeCode(code, button) {
    if (button) button.disabled = true;
    try {
      const response = await fetch(`/api/watchlist/${encodeURIComponent(code)}`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* ignore */
      }
      if (!response.ok) throw new Error(data?.error || `移除失败（HTTP ${response.status}）`);
      state.rows = state.rows.filter((row) => row.code !== code);
      renderTable();
      renderSummary();
      showMessage(`已从自选中移除 ${code}。`, 'info');
    } catch (err) {
      if (button) button.disabled = false;
      showMessage(`移除失败：${err.message || '网络错误'}`, 'error');
    }
  }

  // ---------------------------------------------------------------------------
  // 添加基金 + 搜索联想
  // ---------------------------------------------------------------------------

  function hideDropdown() {
    els.suggestions.hidden = true;
    els.addInput.setAttribute('aria-expanded', 'false');
    els.addInput.removeAttribute('aria-activedescendant');
  }

  function resetSuggestions() {
    state.suggestions = [];
    state.activeSuggestion = -1;
    state.searchSeq += 1;
    els.suggestions.replaceChildren();
    hideDropdown();
  }

  function renderSuggestions() {
    if (!state.suggestions.length) {
      hideDropdown();
      return;
    }
    els.suggestions.replaceChildren();
    state.suggestions.forEach((item, index) => {
      const li = el('li');
      li.id = `suggestion-${index}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', index === state.activeSuggestion ? 'true' : 'false');
      if (index === state.activeSuggestion) li.classList.add('is-active');
      li.dataset.code = item.code;

      const top = el('span', 'sg-top');
      top.append(
        el('span', 'sg-name', item.name || item.code),
        el('span', 'sg-code', item.code),
      );
      const metaText = [item.type, item.company].filter(Boolean).join(' · ');
      li.append(top, el('span', 'sg-meta', metaText || '基金'));
      if (item.inWatchlist) li.append(el('span', 'sg-badge', '已添加'));
      els.suggestions.append(li);
    });

    els.suggestions.hidden = false;
    els.addInput.setAttribute('aria-expanded', 'true');
    if (state.activeSuggestion >= 0) {
      els.addInput.setAttribute(
        'aria-activedescendant',
        `suggestion-${state.activeSuggestion}`,
      );
    } else {
      els.addInput.removeAttribute('aria-activedescendant');
    }
    const active = els.suggestions.querySelector('.is-active');
    if (active) active.scrollIntoView({ block: 'nearest' });
  }

  async function searchFunds(query) {
    const token = ++state.searchSeq;
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* ignore */
      }
      if (token !== state.searchSeq) return null;
      if (!response.ok) {
        resetSuggestions();
        showMessage(data?.error || `搜索失败（HTTP ${response.status}）`, 'error');
        return null;
      }
      state.suggestions = Array.isArray(data?.results) ? data.results : [];
      state.activeSuggestion = -1;
      if (document.activeElement === els.addInput) renderSuggestions();
      else hideDropdown();
      return state.suggestions;
    } catch (err) {
      if (token !== state.searchSeq) return null;
      resetSuggestions();
      showMessage(`搜索失败：${err.message || '网络错误'}`, 'error');
      return null;
    }
  }

  async function addCodes(codes) {
    if (state.adding) return;
    state.adding = true;
    const originalLabel = els.addBtn.textContent;
    els.addBtn.disabled = true;
    els.addBtn.textContent = '添加中…';
    try {
      const response = await fetch('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ codes }),
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* ignore */
      }
      if (!response.ok) throw new Error(data?.error || `添加失败（HTTP ${response.status}）`);

      const added = Array.isArray(data?.added) ? data.added : [];
      const existing = Array.isArray(data?.existing) ? data.existing : [];
      if (added.length) {
        els.addInput.value = '';
        resetSuggestions();
        hideMessage();
        showMessage(
          `已添加 ${added.join('、')}${existing.length ? `；${existing.join('、')} 已在自选中` : ''}。`,
          'success',
        );
        await loadFunds();
      } else {
        resetSuggestions();
        showMessage(`${existing.join('、') || '所选基金'} 已在自选中。`, 'info');
      }
    } catch (err) {
      showMessage(err.message || '添加失败，请稍后重试。', 'error');
    } finally {
      state.adding = false;
      els.addBtn.disabled = false;
      els.addBtn.textContent = originalLabel;
    }
  }

  async function chooseSuggestion(code) {
    const item = state.suggestions.find((suggestion) => suggestion.code === code);
    if (!item) return;
    if (item.inWatchlist) {
      hideDropdown();
      showMessage(`“${item.name || item.code}”（${item.code}）已在自选中。`, 'info');
      els.addInput.select();
      return;
    }
    await addCodes([code]);
  }

  // ---------------------------------------------------------------------------
  // 事件绑定
  // ---------------------------------------------------------------------------

  els.refreshBtn.addEventListener('click', () => loadFunds({ refresh: true }));

  els.filterInput.addEventListener('input', () => applyFilter(els.filterInput.value));

  els.filterInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && state.filter) {
      event.preventDefault();
      clearFilter();
    }
  });

  els.filterForm.addEventListener('submit', (event) => {
    event.preventDefault();
    applyFilter(els.filterInput.value);
  });

  els.clearFilter.addEventListener('click', clearFilter);

  els.table.querySelector('thead').addEventListener('click', (event) => {
    const button = event.target.closest('button[data-sort]');
    if (!button) return;
    const key = button.dataset.sort;
    if (state.sort.key === key) {
      state.sort.direction *= -1;
    } else {
      state.sort = { key, direction: key === 'code' || key === 'name' ? 1 : -1 };
    }
    renderTable();
  });

  els.tbody.addEventListener('click', (event) => {
    const nameButton = event.target.closest('button[data-fund-code]');
    if (nameButton && els.tbody.contains(nameButton)) {
      showGrowthDialog(nameButton.dataset.fundCode);
      return;
    }
    const button = event.target.closest('button[data-remove-code]');
    if (!button || !els.tbody.contains(button)) return;
    removeCode(button.dataset.removeCode, button);
  });

  els.growthDialogClose.addEventListener('click', () => els.growthDialog.close());
  els.growthDialog.addEventListener('click', (event) => {
    if (event.target === els.growthDialog) els.growthDialog.close();
  });
  els.growthLoadMore.addEventListener('click', loadMoreGrowth);

  els.addInput.addEventListener('input', () => {
    window.clearTimeout(state.searchTimer);
    const value = els.addInput.value.trim();
    if (value.length < 2 || /^\d{6}$/.test(value) || /^[\d\s,，、;；]+$/.test(value)) {
      resetSuggestions();
      return;
    }
    state.searchSeq += 1; // 使旧请求失效
    state.searchTimer = window.setTimeout(() => searchFunds(value), 280);
  });

  els.addInput.addEventListener('keydown', (event) => {
    if (event.isComposing) return;
    const open = !els.suggestions.hidden && state.suggestions.length > 0;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!open) return;
      event.preventDefault();
      const delta = event.key === 'ArrowDown' ? 1 : -1;
      const count = state.suggestions.length;
      if (state.activeSuggestion === -1) {
        state.activeSuggestion = delta === 1 ? 0 : count - 1;
      } else {
        state.activeSuggestion = (state.activeSuggestion + delta + count) % count;
      }
      renderSuggestions();
    } else if (event.key === 'Escape') {
      if (open || state.suggestions.length) {
        event.preventDefault();
        resetSuggestions();
      }
    } else if (event.key === 'Enter') {
      if (open && state.activeSuggestion >= 0) {
        event.preventDefault();
        chooseSuggestion(state.suggestions[state.activeSuggestion].code);
      }
    }
  });

  els.addInput.addEventListener('focus', () => {
    if (state.suggestions.length && els.addInput.value.trim().length >= 2) {
      renderSuggestions();
    }
  });

  els.addInput.addEventListener('blur', () => {
    window.setTimeout(() => {
      if (document.activeElement !== els.addInput) hideDropdown();
    }, 160);
  });

  // 鼠标点选联想项时不抢走输入框焦点
  els.suggestions.addEventListener('mousedown', (event) => event.preventDefault());
  els.suggestions.addEventListener('click', (event) => {
    const li = event.target.closest('li[role="option"]');
    if (!li || !els.suggestions.contains(li)) return;
    chooseSuggestion(li.dataset.code);
  });

  els.addForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (state.adding) return;
    const raw = els.addInput.value.trim();
    if (!raw) {
      showMessage('请输入基金代码或基金名称。', 'error');
      els.addInput.focus();
      return;
    }
    window.clearTimeout(state.searchTimer);
    hideDropdown();

    const tokens = raw.split(/[\s,，、;；]+/).filter(Boolean);
    if (tokens.length && tokens.every((token) => /^\d{6}$/.test(token))) {
      await addCodes([...new Set(tokens)]);
      return;
    }
    if (/^\d{6}$/.test(raw)) {
      await addCodes([raw]);
      return;
    }
    if (/^[\d\s,，、;；]+$/.test(raw)) {
      showMessage('基金代码应为 6 位数字，例如 025687。', 'error');
      els.addInput.focus();
      return;
    }

    const result = await searchFunds(raw);
    if (result === null) return;
    if (!result.length) {
      showMessage(`没有找到与“${raw}”匹配的基金，请检查名称，或直接输入 6 位基金代码。`, 'error');
      els.addInput.focus();
      return;
    }
    els.addInput.focus();
    renderSuggestions();
    showMessage('找到匹配的基金，请在搜索下拉列表中选择要添加的基金。', 'info');
  });

  // 决定本地日期/时间的格式化；从这里启动
  loadFunds();
})();
