'use strict';

(() => {
  const tablist = document.getElementById('mainTablist');
  const watchlistTab = document.getElementById('watchlistTab');
  const rankTab = document.getElementById('rankTab');
  const watchlistPanel = document.getElementById('watchlistPanel');
  const rankPanel = document.getElementById('rankPanel');
  if (!tablist || !watchlistTab || !rankTab || !watchlistPanel || !rankPanel) return;

  const tabs = [watchlistTab, rankTab];

  const els = {
    skipLink: document.querySelector('.skip-link'),
    rankCard: document.getElementById('rankCard'),
    rankSummary: document.getElementById('rankSummary'),
    rankRefreshBtn: document.getElementById('rankRefreshBtn'),
    rankActionMessage: document.getElementById('rankActionMessage'),
    rankViewBar: document.getElementById('rankViewBar'),
    rankCategoryBar: document.getElementById('rankCategoryBar'),
    rankSubtypeRow: document.getElementById('rankSubtypeRow'),
    rankSubtypeBar: document.getElementById('rankSubtypeBar'),
    rankPeriodRow: document.getElementById('rankPeriodRow'),
    rankPeriodBar: document.getElementById('rankPeriodBar'),
    rankFilterNote: document.getElementById('rankFilterNote'),
    rankTableRegion: document.getElementById('rankTableRegion'),
    rankTable: document.getElementById('rankTable'),
    rankTableCaption: document.getElementById('rankTableCaption'),
    rankCols: document.getElementById('rankCols'),
    rankHead: document.getElementById('rankHead'),
    rankBody: document.getElementById('rankBody'),
    rankState: document.getElementById('rankState'),
    rankStateMark: document.getElementById('rankStateMark'),
    rankStateTitle: document.getElementById('rankStateTitle'),
    rankStateMessage: document.getElementById('rankStateMessage'),
    rankRetryBtn: document.getElementById('rankRetryBtn'),
    rankPagination: document.getElementById('rankPagination'),
    rankPageInfo: document.getElementById('rankPageInfo'),
    rankPageSize: document.getElementById('rankPageSize'),
    rankPager: document.getElementById('rankPager'),
    rankMethodNote: document.getElementById('rankMethodNote'),
    rankLive: document.getElementById('rankLive'),
  };
  if (Object.values(els).some((el) => !el)) return;

  const ALLOWED_PAGE_SIZES = new Set([10, 20, 50]);
  const PERIOD_LABELS = Object.freeze({
    '1y': '近1年',
    '2y': '近2年',
    '3y': '近3年',
    '5y': '近5年',
  });
  const CATEGORY_LABELS = Object.freeze({
    all: '全部',
    stock: '股票',
    mixed: '混合',
    index: '指数',
    bond: '债券',
    money: '货币',
    qdii: 'QDII',
    fof: 'FOF',
    commodity: '商品',
    reits: 'REITs',
    hongkong: '香港基金',
    other: '其他属性',
  });
  const VIEW_CATEGORY_NAMES = Object.freeze({
    all: '全部基金',
    stock: '股票型基金',
    mixed: '混合型基金',
    index: '指数型基金',
    bond: '债券型基金',
    money: '货币型基金',
    qdii: 'QDII基金',
    fof: 'FOF基金',
    commodity: '商品型基金',
    reits: 'REITs基金',
    hongkong: '香港基金',
    other: '其他属性基金',
  });
  const CATEGORY_TYPE_CODES = Object.freeze({
    index: '000',
    stock: '001',
    mixed: '002',
    bond: '003',
    money: '005',
    qdii: '007',
    fof: '009',
    commodity: '010',
    reits: '011',
  });
  const PREFERRED_CATEGORY_ORDER = Object.freeze([
    'stock',
    'mixed',
    'index',
    'bond',
    'money',
    'qdii',
    'fof',
    'commodity',
    'reits',
    'hongkong',
    'other',
  ]);
  const ATTRIBUTE_LABELS = Object.freeze({
    '010': 'ETF场内',
    '031': 'ETF联接',
    '020': 'LOF',
  });
  const ATTRIBUTE_ORDER = Object.freeze(['010', '031', '020']);
  const HK_LABELS = Object.freeze({
    hk001: '权益型',
    hk002: '债券型',
  });
  const HK_ORDER = Object.freeze(['hk001', 'hk002']);

  const SY_COLUMNS = Object.freeze([
    { key: 'nav', label: '净值', format: 'nav', title: '单位净值（元）', withDate: true },
    { key: 'day', label: '日涨幅', format: 'percent', title: '日涨幅' },
    { key: 'w1', label: '近1周', format: 'percent', title: '近1周涨跌幅' },
    { key: 'm1', label: '近1月', format: 'percent', title: '近1月涨跌幅' },
    { key: 'm3', label: '近3月', format: 'percent', title: '近3月涨跌幅' },
    { key: 'm6', label: '近6月', format: 'percent', title: '近6月涨跌幅' },
    { key: 'ytd', label: '今年来', format: 'percent', title: '今年以来涨跌幅' },
    { key: 'y1', label: '近1年', format: 'percent', title: '近1年涨跌幅' },
    { key: 'y2', label: '近2年', format: 'percent', title: '近2年涨跌幅' },
    { key: 'y3', label: '近3年', format: 'percent', title: '近3年涨跌幅' },
    { key: 'y5', label: '近5年', format: 'percent', title: '近5年涨跌幅' },
    { key: 'all', label: '成立来', format: 'percent', title: '成立以来涨跌幅' },
    { key: 'scale', label: '规模', format: 'scale', title: '基金规模' },
  ]);
  const MONEY_COLUMNS = Object.freeze([
    { key: 'income', label: '万份收益', format: 'income', title: '万份收益（元/万份）', withDate: true },
    { key: 'y7', label: '7日年化', format: 'rate4', title: '7日年化收益率' },
    { key: 'y14', label: '14日年化', format: 'percent', title: '14日年化收益率' },
    { key: 'y28', label: '28日年化', format: 'percent', title: '28日年化收益率' },
    { key: 'y35', label: '35日年化', format: 'percent', title: '35日年化收益率' },
    { key: 'm1', label: '近1月', format: 'percent', title: '近1月涨跌幅' },
    { key: 'm3', label: '近3月', format: 'percent', title: '近3月涨跌幅' },
    { key: 'm6', label: '近6月', format: 'percent', title: '近6月涨跌幅' },
    { key: 'ytd', label: '今年来', format: 'percent', title: '今年以来涨跌幅' },
    { key: 'y1', label: '近1年', format: 'percent', title: '近1年涨跌幅' },
    { key: 'scale', label: '规模', format: 'scale', title: '基金规模' },
  ]);
  const DT_COLUMNS = Object.freeze([
    { key: 'ordinary', label: '普通定投', group: 'ordinary', format: 'percent', title: '普通定投累计收益率' },
    { key: 'smart', label: '智能定投', group: 'smart', format: 'percent', title: '智能定投累计收益率' },
  ]);
  const SY_SORT_KEYS = Object.freeze(SY_COLUMNS.map((column) => column.key));
  const MONEY_SORT_KEYS = Object.freeze(MONEY_COLUMNS.map((column) => column.key));
  const DT_SORT_KEYS = Object.freeze(DT_COLUMNS.map((column) => column.key));

  const state = {
    activeTab: 'watchlist',
    initialized: false,
    loading: false,
    requestSeq: 0,
    data: null,
    error: null,
    query: {
      view: 'sy',
      // 排行页默认展示债券型-长债；用户仍可切换到其他类型或细分类型。
      category: 'bond',
      subtype: '003001',
      otherTypes: [],
      hkTypes: [],
      period: '1y',
      sort: 'y1',
      order: 'desc',
      page: 1,
      pageSize: 20,
    },
    watchlist: new Set(),
    watchlistLoaded: false,
    watchlistPromise: null,
    watchlistVersion: 0,
    adding: new Set(),
    pendingWatchlistRefresh: false,
    actionTimer: null,
    liveTimer: null,
    pendingFocus: null,
    pendingScroll: false,
    fundTypes: null,
    fundTypesLoaded: false,
    fundTypesRequested: false,
    fundTypesPromise: null,
  };

  const updateFormatter = new Intl.DateTimeFormat('zh-CN', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });

  function make(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function prefersReducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function toFiniteNumber(value) {
    if (typeof value === 'number') return Number.isFinite(value) ? value : null;
    if (typeof value === 'string' && value.trim()) {
      const number = Number(value);
      return Number.isFinite(number) ? number : null;
    }
    return null;
  }

  function numberTone(value) {
    const number = toFiniteNumber(value);
    if (number === null) return null;
    if (number > 0) return 'up';
    if (number < 0) return 'down';
    return 'flat';
  }

  function formatPercent(value, digits = 2) {
    const number = toFiniteNumber(value);
    if (number === null) return '—';
    const normalized = Object.is(number, -0) ? 0 : number;
    return `${normalized > 0 ? '+' : ''}${normalized.toFixed(digits)}%`;
  }

  function formatFixed(value, digits) {
    const number = toFiniteNumber(value);
    if (number === null) return '—';
    const normalized = Object.is(number, -0) ? 0 : number;
    return normalized.toFixed(digits);
  }

  function formatScale(value) {
    const number = toFiniteNumber(value);
    if (number === null) return '—';
    const absolute = Math.abs(number);
    if (absolute >= 1e8) return `${(number / 1e8).toFixed(2)} 亿`;
    if (absolute >= 1e4) return `${(number / 1e4).toFixed(2)} 万`;
    return `${Math.round(number).toLocaleString('zh-CN')} 元`;
  }

  function formatUpdatedAt(value) {
    const date = value ? new Date(value) : new Date();
    if (Number.isNaN(date.getTime())) return '—';
    const parts = {};
    for (const part of updateFormatter.formatToParts(date)) parts[part.type] = part.value;
    return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
  }

  function formatColumnValue(column, value) {
    if (column.format === 'percent') return { text: formatPercent(value, 2), tone: numberTone(value) };
    if (column.format === 'rate4') return { text: formatPercent(value, 4), tone: numberTone(value) };
    if (column.format === 'nav') return { text: formatFixed(value, 4), tone: null };
    if (column.format === 'income') return { text: formatFixed(value, 4), tone: null };
    if (column.format === 'scale') return { text: formatScale(value), tone: null };
    return { text: '—', tone: null };
  }

  function getColumns() {
    if (state.query.view === 'dt') return DT_COLUMNS;
    return state.query.category === 'money' ? MONEY_COLUMNS : SY_COLUMNS;
  }

  function getAllowedSortKeys() {
    if (state.query.view === 'dt') return DT_SORT_KEYS;
    return state.query.category === 'money' ? MONEY_SORT_KEYS : SY_SORT_KEYS;
  }

  function getCategoryTypeEntry(category) {
    const typeCode = CATEGORY_TYPE_CODES[category];
    if (!state.fundTypes || !typeCode) return null;
    return state.fundTypes.categories.find((item) => item.code === typeCode) || null;
  }

  function getSelectedSubtype() {
    if (state.query.category === 'hongkong' || state.query.category === 'other') return null;
    const entry = getCategoryTypeEntry(state.query.category);
    if (!entry || !state.query.subtype) return null;
    return entry.children.find((child) => child.code === state.query.subtype) || null;
  }

  function getCategoryChipLabel(category) {
    const entry = getCategoryTypeEntry(category);
    return entry ? entry.shortLabel : CATEGORY_LABELS[category] || '全部';
  }

  function getAttributeLabels() {
    if (state.query.category !== 'other') return [];
    return state.query.otherTypes
      .map((code) => ATTRIBUTE_LABELS[code])
      .filter(Boolean);
  }

  function getHkLabels() {
    if (state.query.category !== 'hongkong') return [];
    return state.query.hkTypes
      .map((code) => HK_LABELS[code])
      .filter(Boolean);
  }

  function getCategoryName() {
    if (state.query.category === 'other') {
      const attributes = state.query.otherTypes.map((code) => ATTRIBUTE_LABELS[code]).filter(Boolean);
      return attributes.length ? `其他属性 · ${attributes.join(' + ')}` : '其他属性基金';
    }
    if (state.query.category === 'hongkong') {
      const labels = state.query.hkTypes.map((code) => HK_LABELS[code]).filter(Boolean);
      return labels.length ? `香港基金 · ${labels.join(' + ')}` : '香港基金';
    }
    const base = VIEW_CATEGORY_NAMES[state.query.category] || '全部基金';
    const subtype = getSelectedSubtype();
    const parts = [base];
    if (subtype) parts.push(subtype.shortLabel);
    return parts.join(' · ');
  }

  function getViewLabel() {
    return state.query.view === 'dt' ? '定投排行' : '收益排行';
  }

  function getSortLabel(key) {
    const column = getColumns().find((item) => item.key === key);
    return column ? column.label : '—';
  }

  function getSortDescription() {
    if (state.query.view === 'dt') {
      const period = PERIOD_LABELS[state.query.period] || PERIOD_LABELS['1y'];
      return `${period}${getSortLabel(state.query.sort)}`;
    }
    return getSortLabel(state.query.sort);
  }

  function getTotalPages(data) {
    const total = data ? Number(data.total) : 0;
    const pageSize = data && ALLOWED_PAGE_SIZES.has(Number(data.pageSize))
      ? Number(data.pageSize)
      : state.query.pageSize;
    return Math.max(1, Math.ceil(Math.max(0, total) / pageSize));
  }

  function getCaptionText() {
    const direction = state.query.order === 'asc' ? '从低到高' : '从高到低';
    const kind = state.query.view === 'dt' ? '定投排行' : '排行';
    return `全市场基金${kind}：${getCategoryName()}，按${getSortDescription()}${direction}，第${state.query.page}页`;
  }

  function updateNotes() {
    const selectedSubtype = getSelectedSubtype();
    if (state.query.view === 'dt') {
      els.rankFilterNote.textContent = `定投排行展示所选周期下普通定投与智能定投的历史模拟收益；点击列名可排序。${
        state.query.category === 'other' && state.query.otherTypes.includes('010')
          ? ' ETF场内暂无定投回测数据，可切回收益排行或取消该属性。'
          : ''
      }`;
      els.rankMethodNote.textContent =
        '定投收益为历史模拟回测，每月1日投入、遇非交易日顺延，收益率=期末累计收益/期末本金；仅供参考，不代表未来表现。';
    } else if (state.query.category === 'money') {
      els.rankFilterNote.textContent =
        '货币基金展示万份收益、7/14/28/35日年化及阶段收益；浮动净值型等不适用或未披露的指标显示“—”。';
      els.rankMethodNote.textContent =
        '收益、净值与规模为天天基金排行接口返回口径；货币基金中部分特殊品种不适用或暂未披露的指标以“—”表示。';
    } else if (state.query.category === 'reits') {
      els.rankFilterNote.textContent =
        'REITs 暂无阶段收益数据，可点击净值、规模等列排序；细分类型来自基金类型字典。';
      els.rankMethodNote.textContent =
        'REITs 排行取自天天基金公开排行接口；暂无阶段涨幅的指标以“—”表示，历史数据不代表未来表现。';
    } else if (state.query.category === 'hongkong') {
      els.rankFilterNote.textContent =
        '香港基金来自前端分类常量，可通过细分类型切换权益型、债券型或多选组合；按近1年收益排序。';
      els.rankMethodNote.textContent =
        '香港基金与普通基金共用同一排行接口，通过 rsbType=hk001/hk002 传递；历史业绩不代表未来表现。';
    } else if (state.query.category === 'other') {
      const attributes = getAttributeLabels();
      els.rankFilterNote.textContent =
        state.query.view === 'dt'
          ? `定投排行中其他属性提供 ETF联接、LOF 回测数据（ETF场内暂无定投数据）；${
              attributes.length ? `当前属性：${attributes.join(' + ')}。` : '默认展示全部可用定投数据。'
            }`
          : `其他属性支持 ETF场内、ETF联接、LOF 多选；${
              attributes.length ? `当前属性：${attributes.join(' + ')}。` : '默认展示全部其他属性。'
            }`;
      els.rankMethodNote.textContent =
        '其他属性通过 otherType 传递，ETF场内、ETF联接、LOF 可组合筛选；场内 ETF 不带销售状态过滤。';
    } else {
      const currentType = `${getCategoryChipLabel(state.query.category)}${
        selectedSubtype ? ` / ${selectedSubtype.shortLabel}` : ''
      }`;
      els.rankFilterNote.textContent = `点击表头可切换排序：首次点击按降序，再次点击切换升序；当前类型：${currentType}。`;
      els.rankMethodNote.textContent =
        '收益、净值与规模为天天基金排行接口返回口径；阶段涨幅为空或暂未披露的指标以“—”表示。';
    }
  }

  function makeCategoryButton(category, label, title) {
    const button = make('button', 'rank-chip', label);
    button.type = 'button';
    button.dataset.rankCategory = category;
    button.setAttribute('aria-pressed', String(category === state.query.category));
    if (title) button.title = title;
    return button;
  }

  function renderCategoryChips() {
    if (!state.fundTypes) return;
    const active = document.activeElement;
    const focusedCategory =
      active && els.rankCategoryBar.contains(active) ? active.dataset.rankCategory || null : null;
    const fragment = document.createDocumentFragment();
    fragment.append(makeCategoryButton('all', '全部', '全部基金类型'));
    for (const category of PREFERRED_CATEGORY_ORDER) {
      if (category === 'hongkong' || category === 'other') {
        fragment.append(
          makeCategoryButton(
            category,
            CATEGORY_LABELS[category],
            category === 'hongkong' ? '香港基金：权益型、债券型' : '其他属性：ETF场内、ETF联接、LOF',
          ),
        );
        continue;
      }
      const entry = getCategoryTypeEntry(category);
      const label = entry ? entry.shortLabel : CATEGORY_LABELS[category];
      if (!label) continue;
      fragment.append(makeCategoryButton(category, label, entry ? entry.label : undefined));
    }
    els.rankCategoryBar.replaceChildren(fragment);
    if (focusedCategory) {
      els.rankCategoryBar
        .querySelector(`[data-rank-category="${focusedCategory}"]`)
        ?.focus({ preventScroll: true });
    }
  }

  function renderSubtypeChips() {
    const entry = getCategoryTypeEntry(state.query.category);
    if (state.query.category === 'hongkong') {
      els.rankSubtypeRow.hidden = false;
      const fragment = document.createDocumentFragment();
      const allButton = make('button', 'rank-chip', '全部');
      allButton.type = 'button';
      allButton.dataset.rankHk = '';
      allButton.setAttribute('aria-pressed', String(state.query.hkTypes.length === 0));
      allButton.title = '全部香港基金';
      fragment.append(allButton);
      for (const code of HK_ORDER) {
        const button = make('button', 'rank-chip', HK_LABELS[code]);
        button.type = 'button';
        button.dataset.rankHk = code;
        button.setAttribute('aria-pressed', String(state.query.hkTypes.includes(code)));
        button.title = `香港基金${HK_LABELS[code]}，可多选`;
        fragment.append(button);
      }
      els.rankSubtypeBar.replaceChildren(fragment);
      return;
    }
    if (state.query.category === 'other') {
      els.rankSubtypeRow.hidden = false;
      const fragment = document.createDocumentFragment();
      const allButton = make('button', 'rank-chip', '全部');
      allButton.type = 'button';
      allButton.dataset.rankAttribute = '';
      allButton.setAttribute('aria-pressed', String(state.query.otherTypes.length === 0));
      allButton.title = '全部其他属性';
      fragment.append(allButton);
      for (const code of ATTRIBUTE_ORDER) {
        const button = make('button', 'rank-chip', ATTRIBUTE_LABELS[code]);
        button.type = 'button';
        button.dataset.rankAttribute = code;
        button.setAttribute('aria-pressed', String(state.query.otherTypes.includes(code)));
        button.title = code === '010' ? '场内交易的 ETF，可多选' : code === '031' ? 'ETF 联接基金，可多选' : '上市开放式基金 LOF，可多选';
        fragment.append(button);
      }
      els.rankSubtypeBar.replaceChildren(fragment);
      return;
    }
    const children = entry ? entry.children : [];
    const show =
      children.length > 1 ||
      (children.length === 1 && children[0].label !== entry.label);
    els.rankSubtypeRow.hidden = !show;
    if (!show) {
      els.rankSubtypeBar.replaceChildren();
      return;
    }

    const fragment = document.createDocumentFragment();
    const allButton = make('button', 'rank-chip', '全部');
    allButton.type = 'button';
    allButton.dataset.rankSubtype = '';
    allButton.setAttribute('aria-pressed', String(state.query.subtype === null));
    allButton.title = `全部${entry.label}`;
    fragment.append(allButton);
    for (const child of children) {
      const button = make('button', 'rank-chip', child.shortLabel);
      button.type = 'button';
      button.dataset.rankSubtype = child.code;
      button.setAttribute('aria-pressed', String(state.query.subtype === child.code));
      button.title = child.label;
      fragment.append(button);
    }
    els.rankSubtypeBar.replaceChildren(fragment);
  }

  async function loadFundTypes() {
    try {
      const response = await fetch('/api/fund-types', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        /* 非 JSON 响应在下面统一处理 */
      }
      if (!response.ok) throw new Error(payload?.error || `基金类型接口返回 HTTP ${response.status}`);
      if (!Array.isArray(payload?.categories) || !payload.categories.length) {
        throw new Error('基金类型接口返回格式异常');
      }
      state.fundTypes = payload;
      state.fundTypesLoaded = true;
      renderCategoryChips();
      renderSubtypeChips();
      updateQueryUi();
    } catch (error) {
      console.warn('排行页读取基金类型字典失败', error);
      state.fundTypesRequested = false;
    } finally {
      state.fundTypesPromise = null;
    }
  }

  function requestFundTypes() {
    if (state.fundTypesLoaded || state.fundTypesPromise) return state.fundTypesPromise;
    const task = loadFundTypes();
    state.fundTypesPromise = task;
    return task;
  }

  function updateQueryUi() {
    for (const button of els.rankViewBar.querySelectorAll('[data-rank-view]')) {
      button.setAttribute('aria-pressed', String(button.dataset.rankView === state.query.view));
    }
    for (const button of els.rankCategoryBar.querySelectorAll('[data-rank-category]')) {
      button.setAttribute('aria-pressed', String(button.dataset.rankCategory === state.query.category));
    }
    for (const button of els.rankSubtypeBar.querySelectorAll('[data-rank-subtype]')) {
      button.setAttribute(
        'aria-pressed',
        String((button.dataset.rankSubtype || null) === state.query.subtype),
      );
    }
    for (const button of els.rankSubtypeBar.querySelectorAll('[data-rank-attribute]')) {
      const code = button.dataset.rankAttribute || '';
      const pressed = code
        ? state.query.otherTypes.includes(code)
        : state.query.otherTypes.length === 0;
      button.setAttribute('aria-pressed', String(pressed));
    }
    for (const button of els.rankSubtypeBar.querySelectorAll('[data-rank-hk]')) {
      const code = button.dataset.rankHk || '';
      const pressed = code ? state.query.hkTypes.includes(code) : state.query.hkTypes.length === 0;
      button.setAttribute('aria-pressed', String(pressed));
    }
    for (const button of els.rankPeriodBar.querySelectorAll('[data-rank-period]')) {
      button.setAttribute('aria-pressed', String(button.dataset.rankPeriod === state.query.period));
    }
    els.rankPeriodRow.hidden = state.query.view !== 'dt';
    updateNotes();
  }

  function applyLoadingUi() {
    els.rankCard.classList.toggle('is-loading', state.loading);
    els.rankCard.classList.toggle('has-data', Boolean(state.data));
    els.rankCard.setAttribute('aria-busy', String(state.loading));
    els.rankTable.setAttribute('aria-busy', String(state.loading));
    els.rankRefreshBtn.disabled = state.loading;
    els.rankRefreshBtn.classList.toggle('is-loading', state.loading);
    els.rankRefreshBtn.setAttribute('aria-busy', String(state.loading));
  }

  function applyLoadingSummary() {
    els.rankSummary.textContent = `正在${state.data ? '更新' : '加载'}${getViewLabel()}…`;
  }

  function renderSkeleton() {
    const columns = getColumns();
    const fragment = document.createDocumentFragment();
    for (let rowIndex = 0; rowIndex < 7; rowIndex += 1) {
      const row = make('tr', 'rank-skeleton-row');
      row.setAttribute('aria-hidden', 'true');
      for (let cellIndex = 0; cellIndex < columns.length + 2; cellIndex += 1) {
        const cell = make('td', 'rank-skeleton-cell');
        if (cellIndex === 0) cell.classList.add('rank-rank-col');
        if (cellIndex === 1) cell.classList.add('rank-fund-col');
        cell.append(make('span', 'rank-skeleton-bar'));
        row.append(cell);
      }
      fragment.append(row);
    }
    els.rankBody.replaceChildren(fragment);
  }

  function renderHead() {
    const columns = getColumns();
    els.rankTable.dataset.view = state.query.view;
    els.rankTable.dataset.category = state.query.category;
    els.rankTableCaption.textContent = getCaptionText();

    const colFragment = document.createDocumentFragment();
    colFragment.append(make('col', 'rank-col-index'), make('col', 'rank-col-fund'));
    for (let index = 0; index < columns.length; index += 1) {
      colFragment.append(make('col', 'rank-col-data'));
    }
    els.rankCols.replaceChildren(colFragment);

    const row = make('tr');
    const rankHeader = make('th', 'rank-head-cell rank-rank-col', '排名');
    rankHeader.scope = 'col';
    const fundHeader = make('th', 'rank-head-cell rank-fund-col', '基金');
    fundHeader.scope = 'col';
    row.append(rankHeader, fundHeader);

    for (const column of columns) {
      const cell = make('th', 'rank-head-cell rank-data-col');
      cell.scope = 'col';
      const active = column.key === state.query.sort;
      if (active) {
        cell.setAttribute('aria-sort', state.query.order === 'asc' ? 'ascending' : 'descending');
      }

      const button = make('button', 'rank-sort-btn');
      button.type = 'button';
      button.dataset.sort = column.key;
      const label = make('span', 'rank-sort-label', column.label);
      const arrow = make('span', 'rank-sort-arrow');
      arrow.setAttribute('aria-hidden', 'true');
      button.append(label, arrow);

      const fullLabel = column.group
        ? `${column.title || column.label}（${PERIOD_LABELS[state.query.period] || PERIOD_LABELS['1y']}）`
        : column.title || column.label;
      button.title = active
        ? `${fullLabel}：当前${state.query.order === 'asc' ? '升序' : '降序'}，点击切换为${
            state.query.order === 'asc' ? '降序' : '升序'
          }`
        : `${fullLabel}：点击按降序排序`;
      cell.append(button);
      row.append(cell);
    }
    els.rankHead.replaceChildren(row);
  }

  function resolveColumnValue(item, column) {
    const values = item && item.values;
    if (!values || typeof values !== 'object') return null;
    if (column.group) {
      const group = values[column.group];
      return group && typeof group === 'object' ? group[state.query.period] ?? null : null;
    }
    return values[column.key] ?? null;
  }

  function renderRows() {
    const data = state.data;
    if (!data) return;
    const columns = getColumns();
    const page = Math.max(1, Number(data.page) || state.query.page);
    const pageSize = Number(data.pageSize) || state.query.pageSize;
    const offset = (page - 1) * pageSize;
    const fragment = document.createDocumentFragment();

    data.items.forEach((item, index) => {
      const code = item && /^\d{6}$/.test(String(item.code || '')) ? String(item.code) : '';
      if (!code) return;
      const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : code;
      const type = typeof item.type === 'string' && item.type.trim() ? item.type.trim() : '未分类';
      const company = typeof item.company === 'string' ? item.company.trim() : '';
      const navDate = typeof item.navDate === 'string' ? item.navDate.trim() : '';

      const row = make('tr', 'rank-row');
      row.dataset.rankCode = code;

      const rankCell = make('td', 'rank-rank-col rank-number', String(offset + index + 1));
      const fundCell = make('th', 'rank-fund-col rank-fund-th');
      fundCell.scope = 'row';

      const fund = make('div', 'rank-fund');
      const info = make('div', 'rank-fund-info');
      const nameNode = make('button', 'rank-fund-name fund-name-btn', name);
      nameNode.type = 'button';
      nameNode.dataset.rankGrowthCode = code;
      nameNode.setAttribute('aria-haspopup', 'dialog');
      nameNode.setAttribute('aria-controls', 'growthDialog');
      nameNode.title = `${name} · 点击查看涨幅详情`;
      const meta = make('div', 'rank-fund-meta');
      const codeNode = make('span', 'rank-fund-code', code);
      const typeNode = make('span', 'rank-fund-type', type);
      typeNode.title = type;
      meta.append(codeNode, typeNode);
      info.append(nameNode, meta);
      if (company) {
        const companyNode = make('span', 'rank-fund-company', company);
        companyNode.title = company;
        info.append(companyNode);
      }

      const watchButton = make('button', 'rank-watch-btn');
      watchButton.type = 'button';
      watchButton.dataset.rankWatchCode = code;
      watchButton.dataset.rankWatchName = name;
      syncWatchButton(watchButton);
      fund.append(info, watchButton);
      fundCell.append(fund);
      row.append(rankCell, fundCell);

      for (const column of columns) {
        const value = resolveColumnValue(item, column);
        const formatted = formatColumnValue(column, value);
        const cell = make('td', 'rank-data-cell');
        const valueNode = make('span', 'rank-value', formatted.text);
        if (formatted.tone) valueNode.classList.add(formatted.tone);
        if (column.withDate && navDate && toFiniteNumber(value) !== null) {
          const stack = make('span', 'rank-value-stack');
          const dateNode = make('span', 'rank-date', navDate);
          dateNode.title = `净值日期：${navDate}`;
          stack.append(valueNode, dateNode);
          cell.append(stack);
        } else {
          cell.append(valueNode);
        }
        const label = column.title || column.label;
        cell.title =
          formatted.text === '—'
            ? `${label}：暂无数据`
            : `${label}：${formatted.text}${column.withDate && navDate ? `（${navDate}）` : ''}`;
        row.append(cell);
      }
      fragment.append(row);
    });

    els.rankBody.replaceChildren(fragment);
  }

  function getPagerTokens(currentPage, totalPages) {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }
    const pages = new Set([1, totalPages, currentPage, currentPage - 1, currentPage + 1]);
    const sorted = [...pages].filter((page) => page >= 1 && page <= totalPages).sort((a, b) => a - b);
    const tokens = [];
    let previous = 0;
    for (const page of sorted) {
      if (previous && page - previous > 1) tokens.push('gap');
      tokens.push(page);
      previous = page;
    }
    return tokens;
  }

  function renderPager() {
    const data = state.data;
    if (!data) return;
    const total = data.total;
    const page = Math.max(1, Number(data.page) || state.query.page);
    const pageSize = Number(data.pageSize) || state.query.pageSize;
    const totalPages = getTotalPages(data);
    const start = total ? (page - 1) * pageSize + 1 : 0;
    const end = total ? Math.min(total, start + data.items.length - 1) : 0;
    els.rankPageInfo.textContent = total
      ? `第 ${start.toLocaleString('zh-CN')}–${end.toLocaleString('zh-CN')} 名 / 共 ${total.toLocaleString(
          'zh-CN',
        )} 只`
      : '暂无可排名的基金';
    els.rankPageSize.value = String(state.query.pageSize);

    const fragment = document.createDocumentFragment();
    const previousButton = make('button', 'rank-page-btn rank-page-step', '上一页');
    previousButton.type = 'button';
    previousButton.dataset.rankNav = 'prev';
    if (page <= 1) {
      previousButton.classList.add('is-disabled');
      previousButton.setAttribute('aria-disabled', 'true');
    }
    fragment.append(previousButton);

    for (const token of getPagerTokens(page, totalPages)) {
      if (token === 'gap') {
        const gap = make('span', 'rank-pager-gap', '…');
        gap.setAttribute('aria-hidden', 'true');
        fragment.append(gap);
        continue;
      }
      const button = make('button', 'rank-page-btn', String(token));
      button.type = 'button';
      button.dataset.rankPage = String(token);
      button.setAttribute('aria-label', `第 ${token} 页`);
      if (token === page) {
        button.classList.add('is-current');
        button.setAttribute('aria-current', 'page');
      }
      fragment.append(button);
    }

    const nextButton = make('button', 'rank-page-btn rank-page-step', '下一页');
    nextButton.type = 'button';
    nextButton.dataset.rankNav = 'next';
    if (page >= totalPages) {
      nextButton.classList.add('is-disabled');
      nextButton.setAttribute('aria-disabled', 'true');
    }
    fragment.append(nextButton);
    els.rankPager.replaceChildren(fragment);
  }

  function showState(kind, title, message) {
    els.rankState.dataset.kind = kind;
    els.rankStateMark.textContent = kind === 'empty' ? '∅' : '!';
    els.rankStateTitle.textContent = title;
    els.rankStateMessage.textContent = message;
    els.rankState.hidden = false;
  }

  function renderLoadingState() {
    renderHead();
    renderSkeleton();
    updateNotes();
    if (els.rankRefreshBtn) {
      els.rankRefreshBtn.disabled = true;
    }
    els.rankState.hidden = true;
    els.rankTableRegion.hidden = false;
    els.rankPagination.hidden = true;
    applyLoadingSummary();
  }

  function renderErrorState() {
    renderHead();
    updateNotes();
    els.rankBody.replaceChildren();
    showState('error', '排行加载失败', state.error || '请稍后重试。');
    els.rankTableRegion.hidden = true;
    els.rankPagination.hidden = true;
    els.rankSummary.textContent = '排行加载失败，请稍后重试。';
  }

  function renderDataState() {
    const data = state.data;
    if (!data) return;
    renderHead();
    updateNotes();
    if (!data.items.length) {
      els.rankBody.replaceChildren();
      const empty = data.total === 0;
      showState(
        'empty',
        empty ? '暂无排行数据' : '本页暂无排行数据',
        empty
          ? '当前筛选条件下没有可展示的基金，请调整基金类型、细分类型或其他属性，或稍后重试。'
          : `排行接口显示共有 ${data.total.toLocaleString('zh-CN')} 只基金，但本页没有可展示条目，请重新加载。`,
      );
      els.rankTableRegion.hidden = true;
      els.rankPagination.hidden = true;
      els.rankSummary.textContent = empty
        ? '当前筛选下暂无排行数据。'
        : `本页暂无数据，共 ${data.total.toLocaleString('zh-CN')} 只基金。`;
      return;
    }
    els.rankState.hidden = true;
    els.rankTableRegion.hidden = false;
    els.rankPagination.hidden = false;
    renderRows();
    renderPager();
    els.rankSummary.textContent = `共 ${data.total.toLocaleString('zh-CN')} 只基金 · ${
      data.fromCache ? '服务端缓存' : '已获取最新数据'
    } · 更新于 ${formatUpdatedAt(data.updatedAt)}`;
  }

  function announce(text) {
    if (state.activeTab !== 'rank') return;
    window.clearTimeout(state.liveTimer);
    els.rankLive.textContent = '';
    state.liveTimer = window.setTimeout(() => {
      if (state.activeTab === 'rank') els.rankLive.textContent = text;
    }, 30);
  }

  function announceLoaded() {
    const data = state.data;
    if (!data) return;
    const total = data.total.toLocaleString('zh-CN');
    const category = getCategoryName();
    const view = state.query.view === 'dt' ? '定投排行' : '收益排行';
    if (!data.items.length) {
      const pageText = data.total === 0
        ? '当前筛选下暂无数据'
        : `第 ${data.page} 页暂无数据，共 ${total} 只基金`;
      announce(`已显示${category}${view}，${pageText}。`);
      return;
    }
    const direction = state.query.order === 'asc' ? '从低到高' : '从高到低';
    announce(
      `已显示${category}${view}，共 ${total} 只基金，第 ${data.page} 页，按${getSortDescription()}${direction}排序。`,
    );
  }

  function announceCurrentState() {
    if (state.activeTab !== 'rank') return;
    if (state.loading) {
      announce(`正在加载${getViewLabel()}…`);
      return;
    }
    if (state.error) {
      announce(`排行加载失败：${state.error}`);
      return;
    }
    if (!state.data) {
      announce('基金排行尚未加载。');
      return;
    }
    announceLoaded();
  }

  function buildRankUrl(force) {
    const params = new URLSearchParams();
    params.set('view', state.query.view);
    params.set('category', state.query.category);
    if (state.query.subtype) params.set('subtype', state.query.subtype);
    if (state.query.category === 'other' && state.query.otherTypes.length) {
      params.set('otherType', state.query.otherTypes.join(','));
    }
    if (state.query.category === 'hongkong' && state.query.hkTypes.length) {
      params.set('hkType', state.query.hkTypes.join(','));
    }
    if (state.query.view === 'dt') params.set('period', state.query.period);
    params.set('sort', state.query.sort);
    params.set('order', state.query.order);
    params.set('page', String(state.query.page));
    params.set('pageSize', String(state.query.pageSize));
    if (force) params.set('refresh', '1');
    return `/api/fund-rank?${params.toString()}`;
  }

  function isValidRankPayload(payload) {
    return Boolean(
      payload &&
        typeof payload === 'object' &&
        Array.isArray(payload.items) &&
        typeof payload.total === 'number' &&
        Number.isFinite(payload.total) &&
        payload.total >= 0,
    );
  }

  function friendlyError(error) {
    const raw = error && typeof error.message === 'string' ? error.message.trim() : '';
    if (!raw || /failed to fetch|networkerror|load failed|fetch failed|network request failed/i.test(raw)) {
      return '网络异常，请检查服务是否正常运行，然后重试。';
    }
    return raw;
  }

  function scrollToRankTop() {
    const top = els.rankCard.getBoundingClientRect().top + window.scrollY - 12;
    window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
  }

  function restoreFocus() {
    const pending = state.pendingFocus;
    if (!pending) return;
    state.pendingFocus = null;
    window.requestAnimationFrame(() => {
      if (state.activeTab !== 'rank') return;
      let target = null;
      if (pending.type === 'sort') {
        target = els.rankHead.querySelector(`button[data-sort="${pending.key}"]`);
      } else if (pending.type === 'pager') {
        target = els.rankPager.querySelector(
          `button[data-rank-page="${state.query.page}"][aria-current="page"]`,
        );
      } else if (pending.type === 'table') {
        target = els.rankTableRegion;
      }
      if ((!target || !target.getClientRects().length) && !els.rankState.hidden) {
        target = els.rankRetryBtn;
      }
      if (target && target.isConnected && target.getClientRects().length) {
        target.focus({ preventScroll: true });
      }
    });
  }

  async function requestRank({ force = false, focus = null, scrollTop = false } = {}) {
    state.requestSeq += 1;
    const seq = state.requestSeq;
    state.loading = true;
    state.error = null;
    state.pendingFocus = focus;
    state.pendingScroll = Boolean(scrollTop);

    if (!state.data) {
      renderLoadingState();
    } else {
      applyLoadingSummary();
    }
    applyLoadingUi();

    let nextData = null;
    let adjustedPage = false;
    try {
      for (;;) {
        const response = await fetch(buildRankUrl(force), {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        let payload = null;
        try {
          payload = await response.json();
        } catch {
          /* 非 JSON 响应由下方统一报错 */
        }
        if (!response.ok) {
          throw new Error(payload?.error || `排行接口返回 HTTP ${response.status}`);
        }
        if (!isValidRankPayload(payload)) throw new Error('排行接口返回格式异常');
        if (seq !== state.requestSeq) return;

        const totalPages = Math.max(
          1,
          Math.ceil(payload.total / (Number(payload.pageSize) || state.query.pageSize)),
        );
        if (
          payload.items.length === 0 &&
          payload.total > 0 &&
          state.query.page > totalPages &&
          !adjustedPage
        ) {
          state.query.page = totalPages;
          adjustedPage = true;
          continue;
        }
        nextData = payload;
        break;
      }

      if (seq !== state.requestSeq) return;
      const actualPage =
        Number.isInteger(nextData.page) && nextData.page > 0 ? nextData.page : state.query.page;
      state.data = {
        ...nextData,
        total: nextData.total,
        page: actualPage,
        pageSize: ALLOWED_PAGE_SIZES.has(Number(nextData.pageSize))
          ? Number(nextData.pageSize)
          : state.query.pageSize,
        fromCache: nextData.fromCache === true,
      };
      state.query.page = actualPage;
      state.loading = false;
      state.error = null;
      applyLoadingUi();
      renderDataState();
      announceLoaded();
      if (state.pendingScroll) {
        state.pendingScroll = false;
        scrollToRankTop();
      }
      restoreFocus();
    } catch (error) {
      if (seq !== state.requestSeq) return;
      state.loading = false;
      state.data = null;
      state.error = friendlyError(error);
      state.pendingScroll = false;
      applyLoadingUi();
      renderErrorState();
      if (state.pendingFocus) {
        state.pendingFocus = null;
        window.requestAnimationFrame(() => {
          if (
            state.activeTab === 'rank' &&
            !els.rankState.hidden &&
            els.rankRetryBtn.getClientRects().length
          ) {
            els.rankRetryBtn.focus({ preventScroll: true });
          }
        });
      }
      announce(`排行加载失败：${state.error}`);
    } finally {
      if (seq === state.requestSeq) {
        state.loading = false;
        applyLoadingUi();
      }
    }
  }

  function showActionMessage(text, kind = 'success') {
    window.clearTimeout(state.actionTimer);
    els.rankActionMessage.textContent = text;
    els.rankActionMessage.className = `rank-action-message ${kind}`;
    els.rankActionMessage.hidden = false;
    if (kind !== 'error') {
      state.actionTimer = window.setTimeout(() => {
        els.rankActionMessage.hidden = true;
        els.rankActionMessage.textContent = '';
      }, 4500);
    }
  }

  function setWatchButtonState(button) {
    const code = button.dataset.rankWatchCode || '';
    const name = button.dataset.rankWatchName || code;
    const added = state.watchlist.has(code);
    const adding = state.adding.has(code);
    button.classList.toggle('is-added', added);
    button.classList.toggle('is-adding', adding);
    button.disabled = added || adding;
    button.textContent = added ? '已在自选' : adding ? '添加中…' : '加入自选';
    button.setAttribute('aria-label', added
      ? `已在自选：${name}（${code}）`
      : adding
        ? `正在加入自选：${name}（${code}）`
        : `加入自选：${name}（${code}）`);
    button.title = added
      ? '该基金已在自选列表中'
      : adding
        ? '正在加入自选'
        : '将基金加入自选列表';
  }

  function syncWatchButton(button) {
    setWatchButtonState(button);
  }

  function syncWatchButtons() {
    for (const button of els.rankBody.querySelectorAll('button[data-rank-watch-code]')) {
      setWatchButtonState(button);
    }
  }

  async function loadRankWatchlist() {
    const version = state.watchlistVersion;
    try {
      const response = await fetch('/api/watchlist', {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        /* 非 JSON 响应在下面统一处理 */
      }
      if (!response.ok) throw new Error(payload?.error || `自选列表返回 HTTP ${response.status}`);
      if (!Array.isArray(payload?.codes)) throw new Error('自选列表返回格式异常');
      if (version === state.watchlistVersion) {
        state.watchlist = new Set(payload.codes.map((code) => String(code)));
      }
      state.watchlistLoaded = true;
      syncWatchButtons();
    } catch (error) {
      console.warn('排行页读取自选列表失败', error);
    } finally {
      state.watchlistPromise = null;
    }
  }

  function refreshRankWatchlist() {
    if (state.watchlistPromise) return state.watchlistPromise;
    const task = loadRankWatchlist();
    state.watchlistPromise = task;
    return task;
  }

  async function addRankFund(code, name) {
    const fundCode = String(code || '');
    if (!/^\d{6}$/.test(fundCode) || state.watchlist.has(fundCode) || state.adding.has(fundCode)) return;
    state.adding.add(fundCode);
    syncWatchButtons();
    announce(`正在将${name}（${fundCode}）加入自选。`);
    try {
      const response = await fetch('/api/watchlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ code: fundCode }),
      });
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        /* 非 JSON 响应在下面统一处理 */
      }
      if (!response.ok) throw new Error(payload?.error || `添加失败（HTTP ${response.status}）`);
      if (!Array.isArray(payload?.codes)) throw new Error('加入自选返回格式异常');

      state.watchlistVersion += 1;
      state.watchlist = new Set(payload.codes.map((value) => String(value)));
      state.watchlistLoaded = true;
      const wasAdded =
        Array.isArray(payload.added) && payload.added.map((value) => String(value)).includes(fundCode);
      const message = wasAdded
        ? `已加入自选：${name}（${fundCode}）`
        : `已在自选中：${name}（${fundCode}）`;
      showActionMessage(message, 'success');
      announce(message);
      if (state.activeTab === 'watchlist') {
        window.dispatchEvent(new CustomEvent('fund-dashboard:watchlist-changed'));
      } else {
        state.pendingWatchlistRefresh = true;
      }
    } catch (error) {
      const message = `添加失败：${friendlyError(error)}`;
      showActionMessage(message, 'error');
      announce(message);
    } finally {
      state.adding.delete(fundCode);
      syncWatchButtons();
    }
  }

  function setActiveTabUi(activeTab) {
    const selectedId = activeTab === 'rank' ? 'rankTab' : 'watchlistTab';
    for (const tab of tabs) {
      const selected = tab.id === selectedId;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      const panel = document.getElementById(tab.getAttribute('aria-controls'));
      if (panel) panel.hidden = !selected;
    }
    document.body.dataset.activeTab = activeTab;
    els.skipLink.setAttribute('href', activeTab === 'rank' ? '#rankTableRegion' : '#fund-table-region');
    els.skipLink.textContent = activeTab === 'rank' ? '跳到基金排行' : '跳到基金表格';
  }

  function scrollTablistIfOffscreen() {
    const rect = tablist.getBoundingClientRect();
    if (rect.bottom <= 0 || rect.top >= window.innerHeight) {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
  }

  function tabForName(name) {
    return name === 'rank' ? rankTab : watchlistTab;
  }

  function switchTab(nextTab, { focus = false } = {}) {
    if (nextTab !== 'rank' && nextTab !== 'watchlist') return;
    if (nextTab === state.activeTab) {
      if (focus) tabForName(nextTab).focus();
      return;
    }
    scrollTablistIfOffscreen();
    state.activeTab = nextTab;
    setActiveTabUi(nextTab);
    if (focus) tabForName(nextTab).focus();

    if (nextTab === 'rank') {
      void refreshRankWatchlist();
      if (!state.fundTypesRequested) {
        state.fundTypesRequested = true;
        void requestFundTypes();
      }
      if (!state.initialized) {
        state.initialized = true;
        void requestRank();
      } else if (!state.loading) {
        announceCurrentState();
      }
      return;
    }

    state.pendingFocus = null;
    state.pendingScroll = false;
    if (state.pendingWatchlistRefresh) {
      state.pendingWatchlistRefresh = false;
      window.dispatchEvent(new CustomEvent('fund-dashboard:watchlist-changed'));
    }
  }

  function setView(view) {
    if (view !== 'sy' && view !== 'dt') return;
    if (view === state.query.view) return;
    const previousPeriod = PERIOD_LABELS[state.query.period] ? state.query.period : '1y';
    state.query.view = view;
    if (view === 'dt') {
      state.query.sort = 'smart';
      state.query.period = '1y';
      state.query.hkTypes = [];
      if (state.query.category === 'hongkong') state.query.category = 'all';
    } else {
      state.query.period = previousPeriod;
      state.query.sort = 'y1';
    }
    state.query.order = 'desc';
    state.query.page = 1;
    renderSubtypeChips();
    updateQueryUi();
    void requestRank();
  }

  function setCategory(category) {
    if (!(category in CATEGORY_LABELS)) return;
    if (category === state.query.category) {
      if (category === 'hongkong') {
        if (!state.query.hkTypes.length) return;
        state.query.hkTypes = [];
      } else if (category === 'other') {
        if (!state.query.otherTypes.length) return;
        state.query.otherTypes = [];
      } else {
        if (!state.query.subtype) return;
        state.query.subtype = null;
      }
      state.query.page = 1;
      renderSubtypeChips();
      updateQueryUi();
      void requestRank();
      return;
    }
    state.query.category = category;
    state.query.subtype = null;
    if (category !== 'hongkong') state.query.hkTypes = [];
    if (category !== 'other') state.query.otherTypes = [];
    state.query.page = 1;
    if (state.query.view === 'sy' && !getAllowedSortKeys().includes(state.query.sort)) {
      state.query.sort = 'y1';
    }
    renderSubtypeChips();
    updateQueryUi();
    void requestRank();
  }

  function setSubtype(subtype) {
    const entry = getCategoryTypeEntry(state.query.category);
    if (!entry) return;
    const nextSubtype = subtype || null;
    if (nextSubtype !== null && !entry.children.some((child) => child.code === nextSubtype)) return;
    if (nextSubtype === state.query.subtype) return;
    state.query.subtype = nextSubtype;
    state.query.page = 1;
    updateQueryUi();
    void requestRank();
  }

  function setAttributeFilter(code) {
    if (state.query.category !== 'other') return;
    if (code && !Object.hasOwn(ATTRIBUTE_LABELS, code)) return;
    if (!code) {
      if (!state.query.otherTypes.length) return;
      state.query.otherTypes = [];
    } else {
      const selected = new Set(state.query.otherTypes);
      if (selected.has(code)) selected.delete(code);
      else selected.add(code);
      state.query.otherTypes = ATTRIBUTE_ORDER.filter((value) => selected.has(value));
    }
    state.query.page = 1;
    renderSubtypeChips();
    updateQueryUi();
    void requestRank();
  }

  function setHkFilter(code) {
    if (state.query.view !== 'sy' || state.query.category !== 'hongkong') return;
    if (code && !Object.hasOwn(HK_LABELS, code)) return;
    if (!code) {
      if (!state.query.hkTypes.length) return;
      state.query.hkTypes = [];
    } else {
      const selected = new Set(state.query.hkTypes);
      if (selected.has(code)) selected.delete(code);
      else selected.add(code);
      state.query.hkTypes = HK_ORDER.filter((value) => selected.has(value));
    }
    state.query.page = 1;
    renderSubtypeChips();
    updateQueryUi();
    void requestRank();
  }

  function setPeriod(period) {
    if (state.query.view !== 'dt' || !(period in PERIOD_LABELS)) return;
    if (period === state.query.period) return;
    state.query.period = period;
    state.query.page = 1;
    updateQueryUi();
    void requestRank();
  }

  function setPageSize(value) {
    const pageSize = Number(value);
    if (!ALLOWED_PAGE_SIZES.has(pageSize)) {
      els.rankPageSize.value = String(state.query.pageSize);
      return;
    }
    if (pageSize === state.query.pageSize) return;
    state.query.pageSize = pageSize;
    state.query.page = 1;
    updateQueryUi();
    void requestRank();
  }

  function toggleSort(key) {
    if (!getAllowedSortKeys().includes(key)) return;
    if (state.query.sort === key) {
      state.query.order = state.query.order === 'asc' ? 'desc' : 'asc';
    } else {
      state.query.sort = key;
      state.query.order = 'desc';
    }
    state.query.page = 1;
    void requestRank({ focus: { type: 'sort', key } });
  }

  function goToPage(targetPage) {
    if (!state.data) return;
    const totalPages = getTotalPages(state.data);
    if (
      !Number.isInteger(targetPage) ||
      targetPage < 1 ||
      targetPage > totalPages ||
      targetPage === state.query.page
    ) {
      return;
    }
    state.query.page = targetPage;
    void requestRank({ focus: { type: 'pager' }, scrollTop: true });
  }

  tablist.addEventListener('click', (event) => {
    const tab = event.target.closest?.('[role="tab"]');
    if (!tab || !tabs.includes(tab)) return;
    switchTab(tab === rankTab ? 'rank' : 'watchlist', { focus: true });
  });

  tablist.addEventListener('keydown', (event) => {
    const currentIndex = tabs.indexOf(document.activeElement);
    if (currentIndex < 0) return;
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    switchTab(nextTab === rankTab ? 'rank' : 'watchlist', { focus: true });
  });

  els.rankViewBar.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[data-rank-view]');
    if (!button || !els.rankViewBar.contains(button)) return;
    setView(button.dataset.rankView);
  });

  els.rankCategoryBar.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[data-rank-category]');
    if (!button || !els.rankCategoryBar.contains(button)) return;
    setCategory(button.dataset.rankCategory);
  });

  els.rankSubtypeBar.addEventListener('click', (event) => {
    const attributeButton = event.target.closest?.('button[data-rank-attribute]');
    if (attributeButton && els.rankSubtypeBar.contains(attributeButton)) {
      setAttributeFilter(attributeButton.dataset.rankAttribute || '');
      return;
    }
    const hkButton = event.target.closest?.('button[data-rank-hk]');
    if (hkButton && els.rankSubtypeBar.contains(hkButton)) {
      setHkFilter(hkButton.dataset.rankHk || '');
      return;
    }
    const button = event.target.closest?.('button[data-rank-subtype]');
    if (!button || !els.rankSubtypeBar.contains(button)) return;
    setSubtype(button.dataset.rankSubtype || null);
  });

  els.rankPeriodBar.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[data-rank-period]');
    if (!button || !els.rankPeriodBar.contains(button)) return;
    setPeriod(button.dataset.rankPeriod);
  });

  els.rankHead.addEventListener('click', (event) => {
    const button = event.target.closest?.('button[data-sort]');
    if (!button || !els.rankHead.contains(button)) return;
    toggleSort(button.dataset.sort);
  });

  els.rankBody.addEventListener('click', (event) => {
    const growthButton = event.target.closest?.('button[data-rank-growth-code]');
    if (growthButton && els.rankBody.contains(growthButton)) {
      const code = growthButton.dataset.rankGrowthCode || '';
      const item = (state.data?.items || []).find(
        (entry) => String(entry?.code || '') === code,
      );
      const text = (value) => (typeof value === 'string' ? value.trim() : '');
      window.dispatchEvent(
        new CustomEvent('fund-dashboard:open-fund-growth', {
          detail: {
            code,
            name: text(item?.name) || text(growthButton.textContent),
            type: text(item?.type),
            company: text(item?.company),
          },
        }),
      );
      return;
    }
    const button = event.target.closest?.('button[data-rank-watch-code]');
    if (!button || !els.rankBody.contains(button) || button.disabled) return;
    void addRankFund(button.dataset.rankWatchCode, button.dataset.rankWatchName || '');
  });

  els.rankPager.addEventListener('click', (event) => {
    const button = event.target.closest?.('button');
    if (!button || !els.rankPager.contains(button)) return;
    if (button.getAttribute('aria-disabled') === 'true') return;
    if (button.dataset.rankPage) {
      goToPage(Number(button.dataset.rankPage));
      return;
    }
    if (button.dataset.rankNav === 'prev') goToPage(state.query.page - 1);
    else if (button.dataset.rankNav === 'next') goToPage(state.query.page + 1);
  });

  els.rankPageSize.addEventListener('change', () => setPageSize(els.rankPageSize.value));
  els.rankRefreshBtn.addEventListener('click', () => void requestRank({ force: true }));
  els.rankRetryBtn.addEventListener('click', () =>
    void requestRank({ force: true, focus: { type: 'table' } }),
  );

  document.addEventListener(
    'pointerdown',
    () => {
      if (state.pendingFocus) state.pendingFocus = null;
    },
    true,
  );
  document.addEventListener('focusin', () => {
    if (state.loading && state.pendingFocus) state.pendingFocus = null;
  });

  setActiveTabUi(state.activeTab);
  updateQueryUi();

  window.fundRankPage = Object.freeze({
    isActive: () => state.activeTab === 'rank',
    refresh: () => {
      if (state.activeTab !== 'rank') return false;
      void requestRank({ force: true });
      return true;
    },
    focusTarget: () => {
      if (state.activeTab !== 'rank') return null;
      return els.rankTableRegion.hidden ? rankTab : els.rankTableRegion;
    },
  });
})();
