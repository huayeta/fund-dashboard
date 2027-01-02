'use strict';

(() => {
  const state = {
    rows: [],
    sort: { key: null, direction: 1 },
    filter: '',
    category: 'all',
    sector: '',
    stockFilter: null,
    primaryThemeFilter: '',
    ownedOnly: false,
    markFilter: new Set(),
    themeFilter: new Set(),
    selectedCodes: new Set(),
    compare: { mode: null, columns: [], fundOrder: [], sortKey: null, direction: -1 },
    removeTarget: null,
    ownedRemoval: null,
    suggestions: [],
    activeSuggestion: -1,
    loading: false,
    adding: false,
    lastUpdated: null,
    messageTimer: null,
    searchTimer: null,
    searchSeq: 0,
    purchaseDialog: {
      code: null,
      entries: [],
      stored: false,
      saving: false,
      saved: false,
      suspended: false,
    },
    growth: {
      code: null,
      pageSize: 30,
      page: 1,
      totalCount: 0,
      hasMore: false,
      loading: false,
      rows: [],
    },
    performance: {
      code: null,
      range: '1y',
      data: null,
      loading: false,
      error: null,
      seq: 0,
      controller: null,
      cache: new Map(),
    },
    // 从排行页按需加载的基金行，仅用于涨幅详情弹窗，不属于自选列表。
    growthDetailRows: new Map(),
  };

  // 排行页新增或移除了自选基金后，等当前自选请求结束再静默同步一次列表。
  let pendingExternalWatchlistReload = false;
  // 同一只基金在涨幅详情尚未返回时重复点击，共享同一个请求。
  const growthDetailRequests = new Map();

  const els = {
    status: document.querySelector('.status'),
    statusText: document.getElementById('statusText'),
    refreshBtn: document.getElementById('refreshBtn'),
    checkBtn: document.getElementById('checkBtn'),
    addForm: document.getElementById('addForm'),
    addInput: document.getElementById('addInput'),
    addBtn: document.getElementById('addBtn'),
    suggestions: document.getElementById('suggestions'),
    formMessage: document.getElementById('formMessage'),
    summaryChips: document.getElementById('summaryChips'),
    filterForm: document.getElementById('filterForm'),
    filterInput: document.getElementById('fundFilter'),
    clearFilter: document.getElementById('clearFilter'),
    categoryFilters: document.getElementById('categoryFilters'),
    sectorBar: document.getElementById('sectorBar'),
    sectorFilters: document.getElementById('sectorFilters'),
    primaryThemeBar: document.getElementById('primaryThemeBar'),
    primaryThemeFilters: document.getElementById('primaryThemeFilters'),
    ownedFilter: document.getElementById('ownedFilter'),
    ownedCount: document.getElementById('ownedCount'),
    markFilters: document.getElementById('markFilters'),
    clearMarkFilter: document.getElementById('clearMarkFilter'),
    themeFilterBar: document.getElementById('themeFilterBar'),
    themeFilterChips: document.getElementById('themeFilterChips'),
    clearThemeFilter: document.getElementById('clearThemeFilter'),
    selectionBar: document.getElementById('selectionBar'),
    selectionSummary: document.getElementById('selectionSummary'),
    clearSelection: document.getElementById('clearSelection'),
    batchDeleteBtn: document.getElementById('batchDeleteBtn'),
    selectAllBtn: document.getElementById('selectAllBtn'),
    stockHoldingFilterBar: document.getElementById('stockHoldingFilterBar'),
    stockHoldingFilterValue: document.getElementById('stockHoldingFilterValue'),
    clearStockHoldingFilter: document.getElementById('clearStockHoldingFilter'),
    topStocks: document.getElementById('topStocks'),
    topStocksMeta: document.getElementById('topStocksMeta'),
    topStocksList: document.getElementById('topStocksList'),
    topStocksStatus: document.getElementById('topStocksStatus'),
    topStocksEmpty: document.getElementById('topStocksEmpty'),
    growthDialog: document.getElementById('growthDialog'),
    growthDialogTitle: document.getElementById('growthDialogTitle'),
    growthDialogTitleStatus: document.getElementById('growthDialogTitleStatus'),
    growthDialogMeta: document.getElementById('growthDialogMeta'),
    growthDialogSummary: document.getElementById('growthDialogSummary'),
    growthTabs: document.getElementById('growthTabs'),
    growthTabDaily: document.getElementById('growthTabDaily'),
    growthTabMonthly: document.getElementById('growthTabMonthly'),
    growthTabPeriod: document.getElementById('growthTabPeriod'),
    growthTabHoldings: document.getElementById('growthTabHoldings'),
    growthTabTrade: document.getElementById('growthTabTrade'),
    growthDialogClose: document.getElementById('growthDialogClose'),
    growthTableSection: document.getElementById('growthTableSection'),
    growthMonthlySection: document.getElementById('growthMonthlySection'),
    growthPeriodSection: document.getElementById('growthPeriodSection'),
    growthHoldingsSection: document.getElementById('growthHoldingsSection'),
    growthHoldingsContent: document.getElementById('growthHoldingsContent'),
    growthTradeSection: document.getElementById('growthTradeSection'),
    growthTradeContent: document.getElementById('growthTradeContent'),
    growthPerformanceRanges: document.getElementById('growthPerformanceRanges'),
    growthPerformanceStatus: document.getElementById('growthPerformanceStatus'),
    growthPerformanceLegend: document.getElementById('growthPerformanceLegend'),
    growthPerformanceChart: document.getElementById('growthPerformanceChart'),
    growthPerformanceWarning: document.getElementById('growthPerformanceWarning'),
    growthPerformanceDetails: document.getElementById('growthPerformanceDetails'),
    growthPerformanceTable: document.getElementById('growthPerformanceTable'),
    growthPerformanceCaption: document.getElementById('growthPerformanceCaption'),
    growthTableTitle: document.getElementById('growthTableTitle'),
    growthTableBody: document.getElementById('growthTableBody'),
    growthMonthlyBody: document.getElementById('growthMonthlyBody'),
    growthPeriodBody: document.getElementById('growthPeriodBody'),
    growthCount: document.getElementById('growthCount'),
    growthLoadMore: document.getElementById('growthLoadMore'),
    growthLoadMessage: document.getElementById('growthLoadMessage'),
    growthDialogNote: document.getElementById('growthDialogNote'),
    tradePreview: document.getElementById('tradePreview'),
    rowMenu: document.getElementById('rowMenu'),
    tradeDialog: document.getElementById('tradeDialog'),
    tradeDialogTitle: document.getElementById('tradeDialogTitle'),
    tradeDialogMeta: document.getElementById('tradeDialogMeta'),
    tradeDialogBody: document.getElementById('tradeDialogBody'),
    tradeDialogClose: document.getElementById('tradeDialogClose'),
    purchaseDialog: document.getElementById('purchaseDialog'),
    purchaseDialogTitle: document.getElementById('purchaseDialogTitle'),
    purchaseDialogMeta: document.getElementById('purchaseDialogMeta'),
    purchaseDialogClose: document.getElementById('purchaseDialogClose'),
    purchaseStatus: document.getElementById('purchaseStatus'),
    purchaseAddForm: document.getElementById('purchaseAddForm'),
    purchaseAt: document.getElementById('purchaseAt'),
    purchaseFormMessage: document.getElementById('purchaseFormMessage'),
    purchaseList: document.getElementById('purchaseList'),
    purchaseCancel: document.getElementById('purchaseCancel'),
    purchaseSave: document.getElementById('purchaseSave'),
    noteDialog: document.getElementById('noteDialog'),
    noteDialogTitle: document.getElementById('noteDialogTitle'),
    noteDialogMeta: document.getElementById('noteDialogMeta'),
    noteDialogClose: document.getElementById('noteDialogClose'),
    noteForm: document.getElementById('noteForm'),
    noteText: document.getElementById('noteText'),
    noteCount: document.getElementById('noteCount'),
    noteMessage: document.getElementById('noteMessage'),
    noteDelete: document.getElementById('noteDelete'),
    noteCancel: document.getElementById('noteCancel'),
    noteSave: document.getElementById('noteSave'),
    sectorDialog: document.getElementById('sectorDialog'),
    sectorDialogTitle: document.getElementById('sectorDialogTitle'),
    sectorDialogMeta: document.getElementById('sectorDialogMeta'),
    sectorDialogClose: document.getElementById('sectorDialogClose'),
    sectorForm: document.getElementById('sectorForm'),
    sectorSelect: document.getElementById('sectorSelect'),
    sectorDialogHint: document.getElementById('sectorDialogHint'),
    sectorMessage: document.getElementById('sectorMessage'),
    sectorCancel: document.getElementById('sectorCancel'),
    sectorSave: document.getElementById('sectorSave'),
    compareDialog: document.getElementById('compareDialog'),
    compareDialogMeta: document.getElementById('compareDialogMeta'),
    compareDialogClose: document.getElementById('compareDialogClose'),
    compareTabs: document.getElementById('compareTabs'),
    compareTabDaily: document.getElementById('compareTabDaily'),
    compareTabMonthly: document.getElementById('compareTabMonthly'),
    comparePanels: {
      daily: {
        panel: document.getElementById('comparePanelDaily'),
        wrap: document.getElementById('compareTableWrapDaily'),
        head: document.getElementById('compareHeadDaily'),
        body: document.getElementById('compareBodyDaily'),
        empty: document.getElementById('compareEmptyDaily'),
      },
      monthly: {
        panel: document.getElementById('comparePanelMonthly'),
        wrap: document.getElementById('compareTableWrapMonthly'),
        head: document.getElementById('compareHeadMonthly'),
        body: document.getElementById('compareBodyMonthly'),
        empty: document.getElementById('compareEmptyMonthly'),
      },
    },
    removeDialog: document.getElementById('removeDialog'),
    removeDialogTitle: document.getElementById('removeDialogTitle'),
    removeDialogBody: document.getElementById('removeDialogBody'),
    removeDialogClose: document.getElementById('removeDialogClose'),
    removeCancel: document.getElementById('removeCancel'),
    removeConfirm: document.getElementById('removeConfirm'),
    ownedRemoveDialog: document.getElementById('ownedRemoveDialog'),
    ownedRemoveDialogTitle: document.getElementById('ownedRemoveDialogTitle'),
    ownedRemoveDialogBody: document.getElementById('ownedRemoveDialogBody'),
    ownedRemoveDialogClose: document.getElementById('ownedRemoveDialogClose'),
    ownedRemoveCancel: document.getElementById('ownedRemoveCancel'),
    ownedRemoveConfirm: document.getElementById('ownedRemoveConfirm'),
    batchDeleteDialog: document.getElementById('batchDeleteDialog'),
    batchDeleteTitle: document.getElementById('batchDeleteTitle'),
    batchDeleteBody: document.getElementById('batchDeleteBody'),
    batchDeleteDialogClose: document.getElementById('batchDeleteDialogClose'),
    batchDeleteCancel: document.getElementById('batchDeleteCancel'),
    batchDeleteConfirm: document.getElementById('batchDeleteConfirm'),
    aiDialog: document.getElementById('aiDialog'),
    aiDialogTitle: document.getElementById('aiDialogTitle'),
    aiDialogMeta: document.getElementById('aiDialogMeta'),
    aiDialogClose: document.getElementById('aiDialogClose'),
    aiDialogThemes: document.getElementById('aiDialogThemes'),
    aiDialogBody: document.getElementById('aiDialogBody'),
    holdingsDialog: document.getElementById('holdingsDialog'),
    holdingsDialogTitle: document.getElementById('holdingsDialogTitle'),
    holdingsDialogMeta: document.getElementById('holdingsDialogMeta'),
    holdingsDialogBody: document.getElementById('holdingsDialogBody'),
    holdingsDialogClose: document.getElementById('holdingsDialogClose'),
    durationDialog: document.getElementById('durationDialog'),
    durationDialogMeta: document.getElementById('durationDialogMeta'),
    durationDialogCards: document.getElementById('durationDialogCards'),
    durationDialogClose: document.getElementById('durationDialogClose'),
    durationHistorySection: document.getElementById('durationHistorySection'),
    durationHistoryList: document.getElementById('durationHistoryList'),
    valuationDialog: document.getElementById('valuationDialog'),
    valuationDialogTitle: document.getElementById('valuationDialogTitle'),
    valuationDialogMeta: document.getElementById('valuationDialogMeta'),
    valuationDialogClose: document.getElementById('valuationDialogClose'),
    valuationChart: document.getElementById('valuationChart'),
    valuationChartStatus: document.getElementById('valuationChartStatus'),
    backToTop: document.getElementById('backToTop'),
    table: document.getElementById('fundTable'),
    tbody: document.getElementById('fundBody'),
    tableSub: document.getElementById('tableSub'),
    wrapper: document.querySelector('.table-wrapper'),
  };

  // ---------------------------------------------------------------------------
  // 小工具
  // ---------------------------------------------------------------------------

  const CATEGORY_LABELS = Object.freeze({
    all: '全部',
    qdii: 'QDII',
    stock: '股基',
    bond: '债基',
  });
  const OFFICIAL_PERIODS = Object.freeze([
    { title: 'Z', label: '近1周' },
    { title: 'Y', label: '近1月' },
    { title: '3Y', label: '近3月' },
    { title: '6Y', label: '近6月' },
    { title: '1N', label: '近1年' },
    { title: '2N', label: '近2年' },
    { title: '3N', label: '近3年' },
    { title: '5N', label: '近5年' },
    { title: 'JN', label: '今年来' },
    { title: 'LN', label: '成立来' },
  ]);
  const purchaseCalc =
    typeof FundPurchaseCalc === 'object' && FundPurchaseCalc ? FundPurchaseCalc : null;
  const MARK_DEFS = Object.freeze([
    { key: 'heart', emoji: '❤️', name: '爱心' },
    { key: 'shield', emoji: '🛡️', name: '盾牌' },
    { key: 'lift', emoji: '🏋🏿', name: '举重' },
    { key: 'money', emoji: '💸', name: '金钱' },
  ]);
  const SECTOR_DEFS = Object.freeze([
    { id: '1', label: 'CPO通信', aliases: ['CPO', 'CPO通信', '光模块', '光通信','通信设备', '通信', '5G', 'PCB','元件'] },
    { id: '2', label: '半导体', aliases: ['半导体', '第三代半导体', '光刻胶'] },
    { id: '3', label: '机器人', aliases: ['机器人', '人形机器人', '汽车热管理'] },
    { id: '4', label: '算力', aliases: ['算力', '算力租赁', '东数西算', '云计算', '计算机'] },
    { id: '5', label: '电池', aliases: ['电池', '锂电池', '固态电池', '新能源车'] },
    { id: '6', label: '创新药', aliases: ['创新药', '化学制药', 'CRO', '精准医疗', '医药生物', '医疗服务', '中药'], nameAliases: ['医疗', '创新药', '医药'] },
    { id: '7', label: '军工', aliases: ['军工', '商业航天', '卫星互联网', '军工电子'] },
    { id: '8', label: '低空经济', aliases: ['低空经济', '无人驾驶'] },
    { id: '9', label: '永磁稀土', aliases: ['永磁稀土', '稀土永磁', '稀土'] },
    { id: '10', label: '存储芯片', aliases: ['存储芯片'] },
    { id: '11', label: '锂矿', aliases: ['锂矿'] },
    { id: '12', label: 'MLCC', aliases: ['MLCC'] },
    { id: '13', label: '游戏', aliases: ['游戏', '传媒'] },
    { id: '14', label: '北证50', aliases: ['北证50'], nameAliases: ['北证50', '北证'] },
    { id: '15', label: '科创芯片', aliases: ['科创芯片'], nameAliases: ['科创芯片'] },
    { id: '16', label: '人工智能', aliases: ['人工智能', 'AI应用', 'AI手机', 'AI眼镜'] },
    { id: '17', label: '有色金属', aliases: ['有色金属', '工业金属', '小金属', '贵金属'], nameAliases: ['黄金'] },
    { id: '18', label: '电网设备', aliases: ['电网设备', '电力设备', '电力', '公用事业'] },
    { id: '19', label: '老登', aliases: ['银行', '保险', '金融', '非银金融', '煤炭', '农林牧渔', '证券', '城商行', '食品饮料'], nameAliases: ['红利'] },
    { id: '21', label: '微盘股', aliases: ['微盘股'] },
    { id: '22', label: '新能源', aliases: ['新能源', '光伏设备'] },
    { id: '25', label: '恒生科技', aliases: ['恒生科技'], nameAliases: ['恒生科技'] },
    { id: '26', label: '科创50', aliases: ['科创50'], nameAliases: ['科创50', '创业', '科创板'] },
    { id: '27', label: '消费电子', aliases: ['消费电子'], nameAliases: ['消费电子'] },
    { id: '28', label: '精选小盘股', aliases: ['精选小盘股'], nameAliases: ['小盘'] },
    { id: '29', label: '脑机接口', aliases: ['脑机接口'] },
    { id: '30', label: '基础化工', aliases: ['基础化工'] },
    { id: '31', label: '可控核聚变', aliases: ['可控核聚变'] },
    { id: '32', label: '算力租赁', aliases: ['算力租赁'] },
  ]);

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

  function formatMoneyShort(value) {
    if (!isNum(value)) return '—';
    const trim = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, ''));
    if (value >= 1e8) return `${trim(value / 1e8)}亿`;
    if (value >= 1e4) return `${trim(value / 1e4)}万`;
    return `${Math.round(value).toLocaleString('zh-CN')}元`;
  }

  // 基金规模（元）→ 紧凑展示，固定两位小数，便于纵向比较。
  function formatFundSize(value) {
    if (!isNum(value) || value <= 0) return '';
    if (value >= 1e8) return `${(value / 1e8).toFixed(2)}亿`;
    if (value >= 1e4) return `${(value / 1e4).toFixed(2)}万`;
    return `${Math.round(value).toLocaleString('zh-CN')}元`;
  }

  function formatValuationTime(valuation) {
    const date = String(valuation?.date || '').trim();
    const time = String(valuation?.time || '').trim();
    const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    const timeMatch = /^(\d{1,2}):(\d{2})/.exec(time);
    const hourMinute = timeMatch ? `${timeMatch[1].padStart(2, '0')}:${timeMatch[2]}` : '';
    if (dateMatch && hourMinute) return `${dateMatch[2]}-${dateMatch[3]} ${hourMinute}`;
    return hourMinute || time || date || '—';
  }

  function feePercentValues(fees) {
    if (!Array.isArray(fees)) return [];
    return fees
      .map((fee) => {
        const match = /(-?\d+(?:\.\d+)?)\s*%/.exec(String(fee?.rate || ''));
        return match ? Number(match[1]) : null;
      })
      .filter(isNum);
  }

  function redemptionFeeBadge(trade) {
    const fees = Array.isArray(trade?.redemption?.fees) ? trade.redemption.fees : [];
    const zeroFee = fees.find((fee) => {
      const values = feePercentValues([fee]);
      return values.length > 0 && values[0] === 0;
    });
    if (zeroFee) {
      const condition = String(zeroFee.condition || '');
      const dayMatches = [...condition.matchAll(/(\d+)\s*天/g)]
        .map((match) => Number(match[1]))
        .filter(isNum);
      if (dayMatches.length) return `${Math.max(...dayMatches)}天免`;
      return fees.length > 1 ? '通常免赎回费' : '免赎回费';
    }
    const values = feePercentValues(fees);
    if (!values.length) {
      return fees.length && fees[0].rate ? `卖出费 ${fees[0].rate}` : '赎回费 —';
    }
    return `最低 ${Math.min(...values).toFixed(2)}%`;
  }

  function purchaseLimitSummary(trade) {
    const purchase = trade?.purchase;
    if (!purchase) return '限购 —';
    const status = String(purchase.status || '');
    if (/暂停/.test(status)) return '暂停申购';
    if (isNum(purchase.maxDailyAmount) && purchase.maxDailyAmount > 0) {
      return `限购 ${formatMoneyShort(purchase.maxDailyAmount)}/日`;
    }
    return status || '限购 —';
  }

  // 列内只展示最低购买金额那一档的申购费；大额优惠档在弹窗/预览中完整列出。
  function purchaseFeeBadge(trade) {
    const fees = Array.isArray(trade?.purchase?.fees) ? trade.purchase.fees : [];
    const first = fees.find((fee) => fee.rate);
    if (first?.rate) return `申购 ${first.rate}`;
    const values = feePercentValues(fees);
    return values.length ? `申购 ${Math.min(...values).toFixed(2)}%` : '';
  }

  function isPurchaseRestricted(row) {
    const purchase = row?.trade?.purchase;
    if (!purchase) return false;
    const status = String(purchase.status || '');
    const notice = String(purchase.notice || '');
    if (/暂停/.test(status) || /暂停/.test(notice)) return true;
    return (
      isNum(purchase.maxDailyAmount) &&
      purchase.maxDailyAmount > 0 &&
      purchase.maxDailyAmount <= 100000
    );
  }

  function purchaseBadgeClass(trade) {
    const purchase = trade?.purchase;
    if (!purchase) return '';
    const status = String(purchase.status || '');
    if (
      (isNum(purchase.maxDailyAmount) && purchase.maxDailyAmount > 0) ||
      /限/.test(status)
    ) {
      return ' is-limited';
    }
    if (/暂停/.test(status)) return ' is-paused';
    return '';
  }

  function purchaseStatusLabel(trade) {
    if (!trade?.purchase) return '申购信息暂无';
    const summary = purchaseLimitSummary(trade);
    return summary === '限购 —' ? '申购状态未知' : summary;
  }

  function updateGrowthDialogTitle(
    name,
    { trade = null, restricted = false, showStatus = true } = {},
  ) {
    const title = els.growthDialogTitle;
    title.textContent = name;
    title.classList.toggle('is-purchase-restricted', restricted);
    title.title = restricted ? '暂停或限制申购' : '';

    const badge = els.growthDialogTitleStatus;
    badge.className = 'growth-dialog-title-status';
    if (!showStatus) {
      badge.hidden = true;
      badge.textContent = '';
      badge.removeAttribute('aria-label');
      return;
    }
    const text = purchaseStatusLabel(trade);
    const modifier = purchaseBadgeClass(trade).trim();
    badge.textContent = text;
    if (modifier) badge.classList.add(modifier);
    badge.hidden = false;
    badge.setAttribute('aria-label', `申购情况：${text}`);
  }

  function ownedEntries(row) {
    const entries = Array.isArray(row?.purchase?.entries)
      ? row.purchase.entries
      : Array.isArray(row?.purchase?.dates)
        ? row.purchase.dates
        : [];
    return entries.filter((entry) => typeof entry === 'string' && entry);
  }

  function isOwnedRow(row) {
    return Boolean(row.purchase?.active && ownedEntries(row).length);
  }

  function computePurchaseView(row, entries = ownedEntries(row)) {
    const uniqueEntries = [...new Set(entries)].sort();
    if (!purchaseCalc) {
      return { entries: uniqueEntries, active: false, lots: [], summary: null };
    }
    const lots = purchaseCalc.calculateLots(uniqueEntries, row?.trade || null, new Date());
    return {
      entries: uniqueEntries,
      active: Boolean(row?.purchase?.active && uniqueEntries.length),
      lots,
      summary: purchaseCalc.summarizeLots(lots),
    };
  }

  function feeToneClass(rate) {
    return `fee-tier--${purchaseCalc ? purchaseCalc.feeTone(rate) : 'unknown'}`;
  }

  function makeFeeChip(rate, text, extraClass = '') {
    const chip = el(
      'span',
      `fee-tier ${feeToneClass(rate)}${extraClass ? ` ${extraClass}` : ''}`,
      text,
    );
    return chip;
  }

  function currentFeeText(view) {
    const summary = view?.summary;
    if (!summary || summary.currentRate === null) return '费率未知';
    const prefix = summary.multipleRates ? '当前最高' : '当前';
    return `${prefix} ${purchaseCalc.formatRate(summary.currentRate)}`;
  }

  function nextFeeText(view) {
    const summary = view?.summary;
    if (!summary || summary.currentRate === null) return '';
    if (summary.currentRate <= 0) return '已免赎回费';
    if (summary.nextDays === null || summary.nextRate === null) return '暂无更低档位';
    const prefix = view.lots.length > 1 ? '首笔 ' : '';
    return `${summary.nextDays} 天后 ${prefix}${purchaseCalc.formatRate(summary.nextRate)}`;
  }

  function formatEffectiveDate(dateText) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateText || ''));
    if (!match) return '';
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const prefix = year === new Date().getFullYear() ? '' : `${year}年`;
    return `${prefix}${month}月${day}日`;
  }

  function effectiveText(tier) {
    if (!tier?.applyDate) return '';
    return `${formatEffectiveDate(tier.applyDate)} 15:00后`;
  }

  function formatPurchaseFull(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/.exec(
      String(value || ''),
    );
    if (!match) return String(value || '');
    return `${match[1]}/${match[2]}/${match[3]} ${match[4]}:${match[5]}:${match[6] || '00'}`;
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
    els.checkBtn.disabled = busy;
    els.checkBtn.setAttribute('aria-busy', String(busy));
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

  function getKeywordFilteredRows() {
    const tokens = filterTokens();
    if (!tokens.length) return state.rows.slice();
    return state.rows.filter((row) => {
      const haystack = [row.code, row.name, row.type, row.company, row.note]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('zh-CN');
      return tokens.every((token) => haystack.includes(token));
    });
  }

  function categoryOf(row) {
    if (typeof FundRanking === 'object' && FundRanking && typeof FundRanking.categoryOfRow === 'function') {
      return FundRanking.categoryOfRow(row);
    }
    if (row.category === 'qdii' || row.category === 'stock' || row.category === 'bond') {
      return row.category;
    }
    // 兼容旧版接口或异常行：按同一规则由类型与资产配置重新判断。
    if (/QDII/i.test(String(row.type || ''))) return 'qdii';
    const stock = row.allocation ? row.allocation.stock : null;
    return isNum(stock) && stock > 0 ? 'stock' : 'bond';
  }

  function sectorMatch(row) {
    const override = String(row.sectorOverride || '').trim();
    if (override) {
      if (override === '其他股基' || override === 'other') {
        return { id: null, by: 'manual-other' };
      }
      const overridden = SECTOR_DEFS.find(
        (theme) => theme.label === override || theme.id === override,
      );
      if (overridden) {
        return { id: overridden.id, by: 'manual', theme: overridden };
      }
    }
    const fundName = String(row.name || '');
    for (const theme of SECTOR_DEFS) {
      const matchedAlias = (theme.nameAliases || []).find((alias) =>
        fundName.includes(alias),
      );
      if (matchedAlias) {
        return {
          id: theme.id,
          by: 'name',
          theme,
          matched: matchedAlias,
        };
      }
    }
    const primary = String(row.primaryTheme || '').trim();
    if (!primary) return { id: null, by: 'empty' };
    const matched = SECTOR_DEFS.find(
      (theme) => theme.label === primary || theme.aliases.includes(primary),
    );
    if (matched) {
      return { id: matched.id, by: 'primary', theme: matched, matched: primary };
    }
    return { id: null, by: 'unmatched', primary };
  }

  function sectorId(row) {
    return sectorMatch(row).id;
  }

  function sectorAliasText(theme) {
    const aliases = Array.isArray(theme?.aliases) ? theme.aliases : [];
    const nameAliases = Array.isArray(theme?.nameAliases) ? theme.nameAliases : [];
    return `aliases：${aliases.length ? aliases.join('、') : '无'}\nnameAliases：${
      nameAliases.length ? nameAliases.join('、') : '无'
    }`;
  }

  function sectorBasisText(match) {
    switch (match.by) {
      case 'manual':
        return '在右键菜单中手动指定';
      case 'manual-other':
        return '在右键菜单中手动指定为其他股基';
      case 'name':
        return `基金名称包含「${match.matched}」`;
      case 'primary':
        return (
          match.matched === match.theme.label
            ? `primaryTheme「${match.matched}」等于主题名`
            : `primaryTheme「${match.matched}」命中 aliases`
        );
      case 'unmatched':
        return `primaryTheme「${match.primary}」未命中 aliases`;
      default:
        return 'primaryTheme 为空，名称未命中 nameAliases';
    }
  }

  function sectorTagTitle(row) {
    const match = sectorMatch(row);
    const label = match.theme?.label || '其他股基';
    const basis = sectorBasisText(match);
    const detail = match.theme ? `\n${sectorAliasText(match.theme)}` : '';
    return `板块分类：${label}\n归类依据：${basis}${detail}`;
  }

  function sectorMatches(row, id) {
    if (!id) return true;
    const matched = sectorId(row);
    return id === 'other' ? !matched : matched === id;
  }

  function sectorLabel(id) {
    if (id === 'other') return '其他股基';
    return SECTOR_DEFS.find((theme) => theme.id === id)?.label || '';
  }

  const PRIMARY_THEME_NONE = '__none__';

  function primaryThemeOf(row) {
    return String(row.primaryTheme || '').trim();
  }

  function primaryThemeFilterLabel() {
    if (!state.primaryThemeFilter) return '';
    return state.primaryThemeFilter === PRIMARY_THEME_NONE
      ? '无最相关主题'
      : `最相关主题「${state.primaryThemeFilter}」`;
  }

  function getCategoryFilteredRows() {
    const rows = getKeywordFilteredRows();
    if (state.category === 'all') return rows;
    return rows.filter((row) => categoryOf(row) === state.category);
  }

  function selectedMarkLabels() {
    return MARK_DEFS.filter((mark) => state.markFilter.has(mark.key)).map(
      (mark) => mark.emoji,
    );
  }

  function rowHoldsStock(row, code) {
    const stocks = Array.isArray(row?.holdings?.stocks)
      ? row.holdings.stocks
      : [];
    return stocks.some((stock) => String(stock?.code || '').trim() === code);
  }

  function stockHoldingFilterLabel() {
    if (!state.stockFilter) return '';
    const { code, name } = state.stockFilter;
    return `重仓股票「${name ? `${name} ${code}` : code}」`;
  }

  function getFilteredRows({ ignoreStockFilter = false } = {}) {
    const rows = getCategoryFilteredRows();
    let filtered = rows;
    if (state.ownedOnly) {
      filtered = filtered.filter(isOwnedRow);
    }
    if (state.sector) {
      filtered = filtered.filter((row) => sectorMatches(row, state.sector));
    }
    if (state.primaryThemeFilter) {
      filtered = filtered.filter((row) => {
        const theme = primaryThemeOf(row);
        return state.primaryThemeFilter === PRIMARY_THEME_NONE
          ? !theme
          : theme === state.primaryThemeFilter;
      });
    }
    if (state.stockFilter && !ignoreStockFilter) {
      filtered = filtered.filter((row) =>
        rowHoldsStock(row, state.stockFilter.code),
      );
    }
    if (state.markFilter.size) {
      filtered = filtered.filter((row) =>
        (Array.isArray(row.marks) ? row.marks : []).some((key) =>
          state.markFilter.has(key),
        ),
      );
    }
    if (state.themeFilter.size) {
      filtered = filtered.filter((row) =>
        (Array.isArray(row.relatedThemes) ? row.relatedThemes : []).some(
          (theme) => state.themeFilter.has(theme.name),
        ),
      );
    }
    return filtered;
  }

  function hasActiveFilters() {
    return (
      Boolean(filterTokens().length) ||
      state.category !== 'all' ||
      Boolean(state.sector) ||
      Boolean(state.stockFilter) ||
      Boolean(state.primaryThemeFilter) ||
      state.ownedOnly ||
      state.markFilter.size > 0 ||
      state.themeFilter.size > 0
    );
  }

  function selectedRows() {
    return state.rows.filter((row) => state.selectedCodes.has(row.code));
  }

  function updateSelectionUi() {
    const count = state.selectedCodes.size;
    els.selectionBar.hidden = count === 0;
    els.selectionSummary.textContent = count ? `已选 ${count} 只基金` : '';
    els.batchDeleteBtn.textContent = count ? `批量删除 ${count}` : '批量删除';
    els.batchDeleteBtn.disabled = count === 0;
    els.batchDeleteBtn.setAttribute(
      'aria-label',
      count ? `批量删除已选的 ${count} 只基金` : '批量删除已选基金',
    );
    const visibleRows = getFilteredRows();
    const allVisibleSelected =
      visibleRows.length > 0 &&
      visibleRows.every((row) => state.selectedCodes.has(row.code));
    els.selectAllBtn.textContent = allVisibleSelected ? '取消全选' : '全选';
    els.selectAllBtn.disabled = visibleRows.length === 0;
    const selectAllLabel = allVisibleSelected
      ? '取消全选当前筛选列表'
      : '全选当前筛选列表';
    els.selectAllBtn.title = selectAllLabel;
    els.selectAllBtn.setAttribute('aria-label', selectAllLabel);
    for (const tr of els.tbody.querySelectorAll('tr[data-fund-code]')) {
      tr.classList.toggle(
        'is-row-selected',
        state.selectedCodes.has(tr.dataset.fundCode),
      );
    }
  }

  function toggleRowSelection(code, force) {
    if (!state.rows.some((row) => row.code === code)) return;
    const selected =
      force === undefined ? !state.selectedCodes.has(code) : Boolean(force);
    if (selected) state.selectedCodes.add(code);
    else state.selectedCodes.delete(code);
    updateSelectionUi();
  }

  function clearSelection() {
    state.selectedCodes.clear();
    updateSelectionUi();
  }

  function sortValue(row, key) {
    if (key === 'code') return row.code || '';
    if (key === 'name') return row.name || '';
    if (key === 'dayGrowth') return isNum(row.dayGrowth) ? row.dayGrowth : null;
    if (key === 'valuationChangePct') {
      return isNum(row.sinaValuation?.changePct) ? row.sinaValuation.changePct : null;
    }
    if (key === 'stdDev90d') {
      return isNum(row.stdDev90d?.value) ? row.stdDev90d.value : null;
    }
    if (key === 'streak') {
      return isNum(row.streak?.totalPct) ? row.streak.totalPct : null;
    }
    if (key === 'bondInterestRate') {
      return isNum(row.bondAllocation?.interestRate)
        ? row.bondAllocation.interestRate
        : null;
    }
    if (key === 'bondCredit') {
      return isNum(row.bondAllocation?.credit) ? row.bondAllocation.credit : null;
    }
    if (key === 'bondDurationReal') {
      return isNum(row.bondDuration?.real?.value)
        ? row.bondDuration.real.value
        : null;
    }
    if (key === 'bondDurationEstimated') {
      return isNum(row.bondDuration?.estimated?.value)
        ? row.bondDuration.estimated.value
        : null;
    }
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
    for (const th of els.table.querySelectorAll('thead th')) {
      const buttons = [...th.querySelectorAll('button[data-sort]')];
      if (!buttons.length) continue;
      const activeButton = buttons.find(
        (button) => button.dataset.sort === state.sort.key,
      );
      for (const button of buttons) {
        const active = button === activeButton;
        button.classList.toggle('is-sorted', active);
        if (active) {
          button.dataset.direction =
            state.sort.direction === 1 ? 'ascending' : 'descending';
        } else {
          delete button.dataset.direction;
        }
      }
      if (activeButton) {
        th.setAttribute(
          'aria-sort',
          state.sort.direction === 1 ? 'ascending' : 'descending',
        );
      } else {
        th.removeAttribute('aria-sort');
      }
    }
  }

  function renderSortStats() {
    const rows = getFilteredRows();
    const stats = [
      {
        key: 'valuationChangePct',
        value: (row) =>
          isNum(row.sinaValuation?.changePct) ? row.sinaValuation.changePct : null,
      },
      {
        key: 'dayGrowth',
        value: (row) => (isNum(row.dayGrowth) ? row.dayGrowth : null),
      },
    ];
    for (const { key, value } of stats) {
      const chip = els.table.querySelector(`[data-sort-stat="${key}"]`);
      const label = els.table.querySelector(`[data-sort-stat-label="${key}"]`);
      if (!chip || !label) continue;
      let up = 0;
      let down = 0;
      let flat = 0;
      let missing = 0;
      for (const row of rows) {
        const current = value(row);
        if (current === null) missing += 1;
        else if (current > 0) up += 1;
        else if (current < 0) down += 1;
        else flat += 1;
      }
      if (!rows.length) {
        chip.hidden = true;
        label.textContent = '';
        continue;
      }
      chip.hidden = false;
      chip.replaceChildren(
        el('span', 'sort-stat-up', `${up} ↑`),
        el('span', 'sort-stat-down', `${down} ↓`),
      );
      const detail = `上涨 ${up} 只，下跌 ${down} 只${
        flat ? `，持平 ${flat} 只` : ''
      }${missing ? `，无数据 ${missing} 只` : ''}`;
      chip.title = detail;
      label.textContent = detail;
    }
  }

  function updateTableSub(rows) {
    const total = state.rows.length;
    const query = state.filter.trim();
    const categoryLabel = state.category === 'all' ? '' : CATEGORY_LABELS[state.category];
    const sectorLabelText = state.sector
      ? `板块分类「${sectorLabel(state.sector)}」`
      : '';
    const stockHoldingLabelText = stockHoldingFilterLabel();
    const primaryThemeLabelText = primaryThemeFilterLabel();
    const activeFilters = hasActiveFilters();
    if (!total) {
      els.tableSub.textContent = '暂无自选基金';
      return;
    }
    if (!rows.length) {
      const conditions = [
        categoryLabel ? `${categoryLabel}分类` : '',
        sectorLabelText,
        stockHoldingLabelText,
        primaryThemeLabelText,
        state.ownedOnly ? '只看持有' : '',
        query ? `搜索“${query}”` : '',
      ].filter(Boolean);
      els.tableSub.textContent = conditions.length
        ? `${conditions.join('和')}下没有匹配的基金 · 共 ${total} 只自选`
        : '暂无自选基金';
      return;
    }
    const scope = [
      categoryLabel,
      sectorLabelText,
      stockHoldingLabelText,
      primaryThemeLabelText,
      state.ownedOnly ? '只看持有' : '',
      query ? `搜索“${query}”` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    const parts = [
      activeFilters
        ? `${scope ? `${scope} · ` : ''}匹配 ${rows.length} / ${total} 只基金`
        : `共 ${total} 只基金`,
    ];
    const unavailable = rows.filter((row) => row.available === false).length;
    if (unavailable) parts.push(`${unavailable} 只数据异常`);
    const stale = rows.filter(
      (row) => Array.isArray(row.staleSources) && row.staleSources.length > 0,
    ).length;
    if (stale) parts.push(`${stale} 只部分数据未更新`);
    if (state.lastUpdated) parts.push(`数据时间 ${formatShortStamp(state.lastUpdated)}`);
    parts.push('点击带箭头的表头可排序');
    parts.push('右键基金行可添加备注或标记');
    parts.push('点击基金行可多选，右键可打开涨幅对比弹窗');
    if (els.wrapper.scrollWidth > els.wrapper.clientWidth + 1) {
      parts.push('Shift+滚轮或拖动底部滚动条可左右查看全部列');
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
        tips.push('官方区间涨幅');
      } else if (options.source === 'calc') {
        tips.push('按历史净值计算（非官方区间）');
      }
      if (options.ranking) {
        tips.push(
          `${options.ranking.categoryLabel}分类涨幅排名第 ${options.ranking.rank} 名 / 共 ${options.ranking.total} 只（当前自选内）`,
        );
      }
    } else {
      tips.push(options.emptyHint || '暂无数据');
    }
    span.title = tips.join('；');
    const wrap = el('span', 'growth-value');
    wrap.append(span);
    if (isNum(value) && options.ranking) {
      const rankEl = el('span', 'growth-rank');
      if (options.ranking.rank <= 5) {
        rankEl.append(
          el('span', 'growth-rank-top5', String(options.ranking.rank)),
          document.createTextNode(`/${options.ranking.total}`),
        );
      } else {
        rankEl.textContent = `${options.ranking.rank}/${options.ranking.total}`;
      }
      rankEl.title = `${label} · ${options.ranking.categoryLabel}分类涨幅第 ${options.ranking.rank} 名，共 ${options.ranking.total} 只基金（按当前自选计算）`;
      rankEl.setAttribute('aria-hidden', 'true');
      wrap.append(
        rankEl,
        el(
          'span',
          'visually-hidden',
          `${label}在${options.ranking.categoryLabel}分类中排名第 ${options.ranking.rank} 名，共 ${options.ranking.total} 只。`,
        ),
      );
    }
    td.append(wrap);
    return td;
  }

  function makeAllocationBar(allocation) {
    if (!allocation) {
      return null;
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
      return null;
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

    return wrap;
  }

  function makeAllocationCell(allocation) {
    const td = el('td', 'col-alloc');
    td.dataset.label = '资产配置';
    td.append(makeAllocationBar(allocation) || el('span', 'na', '暂无数据'));
    return td;
  }

  function makeValuationCell(row) {
    const td = el('td', 'col-valuation');
    td.dataset.label = '新浪估值';
    const valuation = row.sinaValuation;
    if (!valuation || !isNum(valuation.changePct)) {
      td.append(el('span', 'na', '暂无估值'));
      return td;
    }

    const button = el('button', 'valuation-summary');
    button.type = 'button';
    button.dataset.valuationCode = row.code;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'valuationDialog');
    const pctText = formatPercent(valuation.changePct);
    const timeText = formatValuationTime(valuation);
    button.setAttribute(
      'aria-label',
      `${pctText} ${timeText}，新浪估值，点击查看 ${row.name || row.code} 的新浪估值走势图`,
    );
    button.title = `新浪估值 ${pctText} · 估值时间 ${timeText}${valuation.deviation ? ` · 估值偏差 ${valuation.deviation}` : ''}`;
    button.append(
      el('span', `pct ${trend(valuation.changePct)}`, pctText),
      el('span', 'valuation-time', timeText),
    );
    td.append(button);
    return td;
  }

  function makeStdDevCell(row) {
    const td = el('td', 'num col-volatility');
    td.dataset.label = '标准差';
    const stat = row.stdDev90d;
    if (!stat || !isNum(stat.value)) {
      const empty = el('span', 'na', '—');
      empty.title = row.isMoneyFund
        ? '货币基金不适用日涨跌幅口径，暂无标准差'
        : '近 90 个交易日日涨跌幅数据不足';
      td.append(empty);
      return td;
    }
    const value = el('span', 'stddev-value', formatUnsignedPercent(stat.value));
    value.title = `近 ${stat.days} 个交易日（${stat.startDate} 至 ${stat.endDate}）日涨跌幅的样本标准差（未年化），数值越小波动越低`;
    td.append(value);
    return td;
  }

  function makeStreakCell(row) {
    const td = el('td', 'col-streak');
    td.dataset.label = '连涨连跌';
    const streak = row.streak;
    if (!streak || !isNum(streak.days) || !streak.days || !isNum(streak.totalPct)) {
      const empty = el('span', 'na', '—');
      empty.title = '最新交易日涨跌幅为 0 或历史数据不足，无法计算连续涨跌';
      td.append(empty);
      return td;
    }
    const up = streak.direction === 'up';
    td.title = `${streak.startDate} 至 ${streak.endDate} 连续${
      up ? '上涨' : '下跌'
    } ${streak.days} 天，累计${up ? '涨幅' : '跌幅'} ${formatPercent(
      streak.totalPct,
    )}（按日涨跌幅复利计算）`;
    const stack = el('div', 'streak-stack');
    stack.append(
      el(
        'span',
        `streak-count ${up ? 'up' : 'down'}`,
        `${up ? '连涨' : '连跌'} ${streak.days}天`,
      ),
      el(
        'span',
        `streak-total ${up ? 'up' : 'down'}`,
        formatPercent(streak.totalPct),
      ),
    );
    td.append(stack);
    return td;
  }

  function getBondAllocationItems(bond) {
    return bond
      ? [
          ['interestRate', '利率债'],
          ['credit', '信用债'],
          ['convertible', '可转债'],
          ['other', '其他'],
        ].filter(([key]) => isNum(bond[key]) && bond[key] > 0)
      : [];
  }

  function makeBondAllocationList(bond, items = getBondAllocationItems(bond)) {
    if (!items.length) return null;
    const list = el('div', 'kv-list');
    for (const [key, label] of items) {
      const item = el('div', 'kv-row');
      item.append(
        el('span', 'kv-key', label),
        el('span', 'kv-val', formatUnsignedPercent(bond[key])),
      );
      list.append(item);
    }
    return list;
  }

  function makeBondAllocationCell(bond, row) {
    const td = el('td', 'col-bond');
    td.dataset.label = '券种分类';
    const items = getBondAllocationItems(bond);
    const button = el('button', 'bond-summary');
    button.type = 'button';
    button.dataset.holdingsCode = row.code;
    button.title = '查看重仓股票与重仓债券';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'holdingsDialog');
    const visibleText = items.length
      ? items.map(([key, label]) => `${label} ${formatUnsignedPercent(bond[key])}`).join('，')
      : '暂无数据';
    button.setAttribute(
      'aria-label',
      `${visibleText}，查看重仓股票与重仓债券：${row.name || row.code}`,
    );

    if (items.length) {
      button.append(makeBondAllocationList(bond, items));
    } else {
      button.append(el('span', 'na', '暂无数据'));
    }
    td.append(button);
    return td;
  }

  function formatDurationYears(value) {
    if (!isNum(value)) return '—';
    return `${value.toFixed(2)}年`;
  }

  function durationReportLabel(date) {
    const month = String(date || '').slice(5, 7);
    if (month === '06') return '半年报';
    if (month === '12') return '年报';
    return '定期报告';
  }

  function makeDurationCell(row) {
    const td = el('td', 'col-duration');
    td.dataset.label = '久期';
    const duration = row.bondDuration;
    if (row.category !== 'bond' || !duration) {
      const empty = el('span', 'na', '—');
      if (row.category === 'bond') empty.title = '暂无久期数据';
      td.append(empty);
      return td;
    }

    const stack = el('div', 'duration-stack');
    const titles = [];
    if (duration.real) {
      const titleBits = [
        `真实久期 ${formatPlain(duration.real.value)} 年`,
        duration.real.date
          ? `${duration.real.date}（${durationReportLabel(duration.real.date)}）`
          : '',
        isNum(duration.real.rank) && isNum(duration.real.total)
          ? `同类排名 ${formatPlain(duration.real.rank, 0)}/${formatPlain(
              duration.real.total,
              0,
            )}`
          : '',
      ].filter(Boolean);
      const item = el('div', 'duration-row');
      item.title = titleBits.join(' · ');
      item.append(
        el('span', 'duration-key', '真实'),
        el('span', 'duration-value', formatDurationYears(duration.real.value)),
      );
      stack.append(item);
      titles.push(titleBits.join(' · '));
    }
    if (duration.estimated) {
      const titleBits = [
        `测算久期 ${formatPlain(duration.estimated.value)} 年`,
        duration.estimated.date || '',
        duration.estimated.percentile
          ? `同类百分位 ${duration.estimated.percentile}`
          : '',
      ].filter(Boolean);
      const item = el('div', 'duration-row');
      item.title = titleBits.join(' · ');
      item.append(
        el('span', 'duration-key', '测算'),
        el(
          'span',
          'duration-value',
          formatDurationYears(duration.estimated.value),
        ),
      );
      stack.append(item);
      titles.push(titleBits.join(' · '));
    }
    if (!stack.children.length) {
      td.append(el('span', 'na', '—'));
      return td;
    }
    const summary = el('button', 'duration-summary');
    summary.type = 'button';
    summary.dataset.durationCode = row.code;
    summary.setAttribute('aria-haspopup', 'dialog');
    summary.setAttribute('aria-controls', 'durationDialog');
    summary.title = `${titles.join('；')}。点击查看久期详情。`;
    summary.append(stack);
    td.append(summary);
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

  function makeAllocationFeatureCell(row) {
    const td = el('td', 'col-alloc-feature');
    td.dataset.label = '资产配置 / 特色数据';
    const allocationTd = makeAllocationCell(row.allocation);
    const featureTd = makeHighlightCell(row.highlight);
    const combined = el('div', 'alloc-feature-combined');
    const allocationBlock = el('div', 'alloc-feature-block');
    allocationBlock.append(...allocationTd.childNodes);
    const featureBlock = el('div', 'alloc-feature-block feature-block');
    featureBlock.append(...featureTd.childNodes);
    combined.append(allocationBlock, featureBlock);
    td.append(combined);
    return td;
  }

  function makeOwnedCell(row, view) {
    const td = el('td', 'col-owned');
    td.dataset.label = '持有';
    const wrap = el('div', 'owned-cell');
    const label = el('label', 'owned-toggle');
    const checkbox = el('input', 'owned-checkbox');
    checkbox.type = 'checkbox';
    checkbox.dataset.ownedCode = row.code;
    checkbox.checked = Boolean(view?.active);
    checkbox.setAttribute(
      'aria-label',
      view?.active
        ? `已持有 ${row.name || row.code}，取消勾选会清空该基金的全部购买记录`
        : `记录 ${row.name || row.code} 的购买时间并标记为持有`,
    );
    checkbox.title = view?.active
      ? '取消勾选会清空该基金的全部购买记录'
      : '勾选后可记录购买时间';
    label.append(checkbox);
    wrap.append(label);

    const count = view?.entries?.length || 0;
    if (count) {
      const countBtn = el('button', 'purchase-count', `${count} 笔`);
      countBtn.type = 'button';
      countBtn.dataset.purchaseCode = row.code;
      countBtn.setAttribute('aria-haspopup', 'dialog');
      countBtn.setAttribute('aria-controls', 'purchaseDialog');
      countBtn.setAttribute(
        'aria-label',
        `查看 ${row.name || row.code} 的 ${count} 笔购买记录`,
      );
      countBtn.title = `${count} 笔购买记录，点击管理`;
      if (!view.active) countBtn.classList.add('is-inactive');
      wrap.append(countBtn);
    }

    td.append(wrap);
    return td;
  }

  function makeTradeCell(row, view) {
    const td = el('td', 'col-trade');
    td.dataset.label = '费率 / 限购';
    if (!row.trade) {
      td.classList.add('na');
      td.textContent = '—';
      return td;
    }
    const stack = el('div', 'trade-stack');
    if (row.trade) {
      const tradeBtn = el('button', 'trade-summary');
      const feeBadge = redemptionFeeBadge(row.trade);
      const purchaseBadge = purchaseLimitSummary(row.trade);
      const buyBadge = purchaseFeeBadge(row.trade);
      tradeBtn.type = 'button';
      tradeBtn.dataset.tradeCode = row.code;
      tradeBtn.setAttribute('aria-haspopup', 'dialog');
      tradeBtn.setAttribute('aria-controls', 'tradeDialog');
      tradeBtn.setAttribute('aria-describedby', 'tradePreview');
      tradeBtn.setAttribute(
        'aria-label',
        `${feeBadge} ${purchaseBadge}${buyBadge ? ` ${buyBadge}` : ''}，点击查看完整交易规则：${row.name || row.code}`,
      );
      tradeBtn.append(
        el('span', 'trade-fee', feeBadge),
        el('span', `trade-limit${purchaseBadgeClass(row.trade)}`, purchaseBadge),
      );
      if (buyBadge) tradeBtn.append(el('span', 'trade-buy', buyBadge));
      stack.append(tradeBtn);
    }

    td.append(stack);
    return td;
  }

  function makePurchaseRecordsCell(row, view) {
    const td = el('td', 'col-purchase');
    td.dataset.label = '购买记录 / 赎回费';
    const entries = view?.entries || [];
    if (!entries.length) {
      const empty = el('button', 'purchase-records-trigger is-empty');
      empty.type = 'button';
      empty.dataset.purchaseCode = row.code;
      empty.setAttribute('aria-haspopup', 'dialog');
      empty.setAttribute('aria-controls', 'purchaseDialog');
      empty.title = '点击添加购买时间并打开购买记录';
      empty.append(
        el('span', 'na', '—'),
        el('span', 'visually-hidden', '暂无购买记录，点击添加'),
      );
      td.classList.add('na');
      td.append(empty);
      return td;
    }

    const trigger = el('button', 'purchase-records-trigger');
    trigger.type = 'button';
    trigger.dataset.purchaseCode = row.code;
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', 'purchaseDialog');
    trigger.title = `${entries.length} 笔购买记录，点击打开并管理`;

    const list = el('span', 'purchase-records');
    const lots = [...view.lots].sort((a, b) => String(b.at).localeCompare(String(a.at)));
    for (const lot of lots) {
      const item = el('span', 'purchase-record');
      if (lot.current && lot.current.rate > 0) {
        item.classList.add('is-fee-charged');
      }
      const date = el('time', 'purchase-record-date', formatPurchaseFull(lot.at));
      date.dateTime = lot.at;
      date.title = formatPurchaseFull(lot.at);
      item.append(date);

      if (lot.current) {
        if (lot.next) {
          const nextLine = el('div', 'purchase-record-tier');
          nextLine.title = effectiveText(lot.next);
          nextLine.append(
            makeFeeChip(
              lot.next.rate,
              purchaseCalc.formatRate(lot.next.rate),
              'is-inline',
            ),
            el('span', null, `，${lot.next.daysUntil}天后15:00售出`),
          );
          item.append(nextLine);
        } else {
          item.append(
            el(
              'div',
              'purchase-record-sell',
              lot.current.rate <= 0 ? '当前已免手续费' : '暂无更低档位',
            ),
          );
        }

        if (lot.current.rate > 0 && lot.free && lot.next?.rate !== 0) {
          const freeLine = el('div', 'purchase-record-tier');
          freeLine.title = effectiveText(lot.free);
          freeLine.append(
            makeFeeChip(lot.free.rate, purchaseCalc.formatRate(lot.free.rate), 'is-inline'),
            el('span', null, `，${lot.free.daysUntil}天后15:00售出`),
          );
          item.append(freeLine);
        }
      } else {
        item.append(el('div', 'purchase-record-sell', '暂无卖出规则，费率未知'));
      }

      list.append(item);
    }

    trigger.append(
      list,
      el('span', 'visually-hidden', `点击打开 ${row.name || row.code} 的购买记录`),
    );
    td.append(trigger);
    return td;
  }

  function makeThemeChips(
    themes,
    className = 'fund-themes',
    { interactive = true, primaryTheme = null } = {},
  ) {
    const wrap = el('div', className);
    wrap.setAttribute('role', 'group');
    wrap.setAttribute('aria-label', '相关主题');
    const names = themes
      .map((theme) => (typeof theme === 'string' ? theme : String(theme?.name || '').trim()))
      .filter((name, index, all) => name && all.indexOf(name) === index);
    const ordered = names;
    const primary = String(primaryTheme || '').trim();
    const allNames = primary
      ? [primary, ...ordered.filter((name) => name !== primary)]
      : ordered;
    for (const name of allNames) {
      if (!name) continue;
      const isPrimary = Boolean(primary) && name === primary;
      const chip = el(
        interactive ? 'button' : 'span',
        `fund-theme${isPrimary ? ' is-primary' : ''}`,
        name,
      );
      if (interactive) {
        chip.type = 'button';
        chip.dataset.themeName = name;
        const active = state.themeFilter.has(name);
        chip.setAttribute('aria-pressed', String(active));
        chip.classList.toggle('is-active', active);
        chip.setAttribute(
          'aria-label',
          `${active ? '取消' : '筛选'}主题：${name}${isPrimary ? '（最相关）' : ''}`,
        );
        chip.title = isPrimary
          ? `最相关主题：${name}`
          : active
            ? `取消“${name}”主题筛选`
            : `筛选包含“${name}”的基金`;
      } else {
        chip.classList.add('is-static');
      }
      wrap.append(chip);
    }
    return wrap;
  }

  function makeMarkBadges(row) {
    const marks = Array.isArray(row.marks) ? row.marks : [];
    const active = MARK_DEFS.filter((mark) => marks.includes(mark.key));
    if (!active.length) return null;
    const text = el(
      'span',
      'fund-mark-inline',
      active.map((mark) => mark.emoji).join(''),
    );
    text.title = active.map((mark) => `${mark.emoji} ${mark.name}标记`).join('、');
    return text;
  }

  function localDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  function navUpdatedToday(row, now = new Date()) {
    if (!row.navDate) return false;
    if (now.getHours() * 60 + now.getMinutes() < 15 * 60) return false;
    return row.navDate === localDateKey(now);
  }

  function makeNavFireBadge(row) {
    if (!navUpdatedToday(row)) return null;
    const fire = el('span', 'nav-fire', '🔥');
    fire.setAttribute('role', 'img');
    fire.setAttribute('aria-label', '净值日期已更新至今天');
    fire.title = `净值日期已更新至今天（${row.navDate}）`;
    return fire;
  }

  function makeNoteButton(row) {
    const note = typeof row.note === 'string' ? row.note.trim() : '';
    if (!note) return null;
    const button = el('button', `note-chip${note ? ' has-note' : ''}`);
    button.type = 'button';
    button.dataset.noteCode = row.code;
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', 'noteDialog');
    const preview = note.replace(/\s+/g, ' ');
    button.append(
      el('span', 'note-chip-label', '备注'),
      el(
        'span',
        'note-preview',
        preview.length > 60 ? `${preview.slice(0, 60)}…` : preview,
      ),
    );
    button.title = note;
    button.setAttribute(
      'aria-label',
      `编辑 ${row.name || row.code} 的备注：${preview}`,
    );
    return button;
  }

  function buildRowElement(row, ranking) {
    const tr = el('tr');
    tr.dataset.fundCode = row.code;
    if (state.selectedCodes.has(row.code)) tr.classList.add('is-row-selected');
    if (!row.available) tr.classList.add('is-unavailable');
    const purchaseView = computePurchaseView(row);

    // 持有（复选框 + 购买记录入口）
    tr.append(makeOwnedCell(row, purchaseView));

    // 代码（行表头）
    const codeTh = el('th', 'col-code');
    codeTh.scope = 'row';
    codeTh.dataset.label = '代码';
    codeTh.dataset.fundCode = row.code;
    codeTh.append(el('span', 'fund-code-text', row.code));
    if (categoryOf(row) === 'stock') {
      const themeId = sectorId(row);
      const themeLabel = themeId ? sectorLabel(themeId) : '其他股基';
      const themeTag = el('span', 'sector-cell-tag', themeLabel);
      themeTag.title = sectorTagTitle(row);
      codeTh.append(themeTag);
    }
    tr.append(codeTh);

    // 名称
    const nameTd = el('td', 'col-name');
    nameTd.dataset.label = '名称';
    const nameMain = el('button', 'fund-name fund-name-btn');
    nameMain.type = 'button';
    nameMain.dataset.fundCode = row.code;
    nameMain.setAttribute('aria-haspopup', 'dialog');
    const nameText = el(
      'span',
      'fund-name-text',
      row.name || (row.available ? '未命名基金' : '暂无基金资料'),
    );
    nameMain.append(nameText);
    if (isPurchaseRestricted(row)) {
      nameMain.classList.add('is-purchase-restricted');
      nameMain.title = '暂停或限制申购；点击查看日涨幅';
    } else {
      nameMain.title = '查看日涨幅';
    }
    const markBadges = makeMarkBadges(row);
    const navFire = makeNavFireBadge(row);
    if (navFire) nameMain.append(navFire);
    if (markBadges) nameMain.append(markBadges);
    nameTd.append(nameMain);

    const warnings = Array.isArray(row.warnings) ? row.warnings : [];
    if (warnings.length) {
      const sub = el('span', 'fund-sub');
      const stale = Array.isArray(row.staleSources) && row.staleSources.length > 0;
      const warn = el('span', 'warn-chip', stale ? '部分数据未更新' : '部分数据缺失');
      warn.title = warnings.join('\n');
      const assistive = el('span', 'visually-hidden', `（数据提示：${warnings.join('；')}）`);
      sub.append(warn, assistive);
      nameTd.append(sub);
    }
    const noteButton = makeNoteButton(row);
    if (noteButton) nameTd.append(noteButton);
    const themes = Array.isArray(row.relatedThemes) ? row.relatedThemes : [];
    const primaryTheme = typeof row.primaryTheme === 'string' ? row.primaryTheme : null;
    const extras = el('div', 'fund-extras');
    if (themes.length || primaryTheme) {
      extras.append(makeThemeChips(themes, 'fund-themes', { primaryTheme }));
    }
    // AI 摘要按需加载：没有摘要时按钮仍然显示，点击后才请求兜底接口。
    const aiBtn = el('button', 'ai-chip', 'AI 秒懂');
    aiBtn.type = 'button';
    aiBtn.dataset.aiCode = row.code;
    aiBtn.setAttribute('aria-haspopup', 'dialog');
    aiBtn.setAttribute('aria-controls', 'aiDialog');
    aiBtn.setAttribute(
      'aria-label',
      `查看 ${row.name || row.code} 的 AI 秒懂基金摘要`,
    );
    aiBtn.title = row.aiSummary?.reportDate
      ? `AI 秒懂基金（报告期 ${row.aiSummary.reportDate}）`
      : 'AI 秒懂基金（点击加载）';
    extras.append(aiBtn);
    nameTd.append(extras);
    tr.append(nameTd);
    tr.append(makeStreakCell(row));
    tr.append(makeValuationCell(row));

    const growth = row.growth || {};
    const growthSource = row.growthSource || {};
    const moneyHint = row.isMoneyFund ? '货币基金暂不展示该涨跌幅口径' : undefined;
    const metricRanks = ranking?.metrics || {};

    tr.append(
      makeGrowthCell('日涨幅', row.dayGrowth, {
        hint: '最新净值日相对上一净值日的涨跌幅',
        emptyHint: moneyHint || '暂无数据',
        ranking: metricRanks.dayGrowth,
      }),
      makeGrowthCell('近3天', growth.d3, {
        hint: '最近 3 个交易日累计涨幅（按日涨跌幅复利）',
        source: growthSource.d3,
        emptyHint: moneyHint || '历史净值不足以覆盖最近 3 个交易日',
        ranking: metricRanks.d3,
      }),
      makeGrowthCell('近1周', growth.w1, {
        hint: '最近 5 个交易日累计涨幅（按日涨跌幅复利）',
        source: growthSource.w1,
        emptyHint: moneyHint || '历史净值不足以覆盖最近 5 个交易日',
        ranking: metricRanks.w1,
      }),
      makeGrowthCell('近2周', growth.w2, {
        hint: '最近 10 个交易日累计涨幅（按日涨跌幅复利）',
        source: growthSource.w2,
        emptyHint: moneyHint || '历史净值不足以覆盖最近 10 个交易日',
        ranking: metricRanks.w2,
      }),
      makeGrowthCell('近1月', growth.m1, {
        hint: row.isMoneyFund
          ? '货币基金沿用官方近 1 月涨幅'
          : '最近 20 个交易日累计涨幅（按日涨跌幅复利）',
        source: growthSource.m1,
        emptyHint: row.isMoneyFund ? '暂无官方近 1 月数据' : '历史净值不足以覆盖最近 20 个交易日',
        ranking: metricRanks.m1,
      }),
      makeGrowthCell('近3月', growth.m3, {
        hint: '近 3 月涨幅',
        source: growthSource.m3,
        ranking: metricRanks.m3,
      }),
      makeGrowthCell('近6月', growth.m6, {
        hint: '近 6 月涨幅',
        source: growthSource.m6,
        ranking: metricRanks.m6,
      }),
      makeGrowthCell('近1年', growth.y1, {
        hint: '近 1 年涨幅',
        source: growthSource.y1,
        ranking: metricRanks.y1,
      }),
    );

    tr.append(makeStdDevCell(row));
    tr.append(makeAllocationFeatureCell(row));
    tr.append(makeBondAllocationCell(row.bondAllocation, row));
    tr.append(makeDurationCell(row));

    const navTd = el('td', 'col-navdate');
    navTd.dataset.label = '净值日期';
    const navStack = el('div', 'nav-date-stack');
    navStack.append(
      el('span', `nav-date-value${row.navDate ? '' : ' na'}`, row.navDate || '—'),
    );
    const navMeta = [row.type, row.company].filter(Boolean);
    if (navMeta.length) navStack.append(el('span', 'nav-meta', navMeta.join(' · ')));
    const sizeText = formatFundSize(row.fundSize?.value);
    if (sizeText) {
      const size = el('span', 'nav-size', `规模 ${sizeText}`);
      size.title = row.fundSize.reportDate
        ? `基金规模 ${sizeText}（${row.fundSize.reportDate} 报告期）`
        : `基金规模 ${sizeText}`;
      navStack.append(size);
    }
    navTd.append(navStack);
    tr.append(navTd);

    tr.append(makeTradeCell(row, purchaseView));
    tr.append(makePurchaseRecordsCell(row, purchaseView));

    return tr;
  }

  function makeStateRow(badge, title, description, action) {
    const tr = el('tr', 'state-row');
    const td = el('td');
    td.colSpan = fundColumnCount();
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
    hideTradePreview();
    const frag = document.createDocumentFragment();
    for (let i = 0; i < rowCount; i++) {
      const tr = el('tr', 'skeleton-row');
      const td = el('td');
      td.colSpan = fundColumnCount();
      const cells = el('div', 'skeleton-cells');
      for (let j = 0; j < 8; j++) cells.append(el('span', 'skeleton-bar'));
      td.append(cells);
      tr.append(td);
      frag.append(tr);
    }
    els.tbody.replaceChildren(frag);
  }

  function renderCategoryFilters() {
    const counts = { all: 0, qdii: 0, stock: 0, bond: 0 };
    for (const row of getKeywordFilteredRows()) {
      counts[categoryOf(row)] += 1;
      counts.all += 1;
    }
    for (const button of els.categoryFilters.querySelectorAll('button[data-category]')) {
      const category = button.dataset.category;
      const label = CATEGORY_LABELS[category];
      const count = counts[category] || 0;
      button.setAttribute('aria-pressed', String(state.category === category));
      button.setAttribute('aria-label', `${label}${count}只基金`);
      const countEl = button.querySelector('.category-count');
      if (countEl) countEl.textContent = String(count);
    }
    const ownedCount = getKeywordFilteredRows().filter(isOwnedRow).length;
    els.ownedFilter.setAttribute('aria-pressed', String(state.ownedOnly));
    els.ownedFilter.setAttribute(
      'aria-label',
      `只看持有${ownedCount}只基金${state.ownedOnly ? '，已选中' : ''}`,
    );
    els.ownedCount.textContent = String(ownedCount);
  }

  function valuationStats(rows) {
    const stats = { up: 0, down: 0, flat: 0, missing: 0 };
    for (const row of rows) {
      const value = row.sinaValuation?.changePct;
      if (!isNum(value)) stats.missing += 1;
      else if (value > 0) stats.up += 1;
      else if (value < 0) stats.down += 1;
      else stats.flat += 1;
    }
    return stats;
  }

  function valuationStatsDetail(stats) {
    return `上涨 ${stats.up} 只，下跌 ${stats.down} 只${
      stats.flat ? `，持平 ${stats.flat} 只` : ''
    }${stats.missing ? `，无估值 ${stats.missing} 只` : ''}`;
  }

  function makeValuationStatsNode(stats) {
    const statsEl = el('span', 'valuation-stats');
    statsEl.setAttribute('aria-hidden', 'true');
    statsEl.append(
      el('span', 'valuation-stat-up', `${stats.up} ↑`),
      el('span', 'valuation-stat-down', `${stats.down} ↓`),
    );
    return statsEl;
  }

  function makeSectorButton(
    value,
    label,
    rows,
    selected,
    { other = false, stats: providedStats = null } = {},
  ) {
    const button = el(
      'button',
      `sector-filter${other ? ' is-other' : ''}`,
    );
    button.type = 'button';
    button.dataset.sector = value;
    button.setAttribute('aria-pressed', String(selected));
    const accessibleName = value ? label : '全部板块分类';
    const stats = providedStats || valuationStats(rows);
    const detail = valuationStatsDetail(stats);
    button.setAttribute(
      'aria-label',
      `${accessibleName}，${detail}，共 ${rows.length} 只基金${
        selected ? '，已选中' : ''
      }`,
    );
    const actionTitle = !value
      ? selected
        ? '当前显示全部股基'
        : '清除板块分类筛选，显示全部股基'
      : selected
        ? '点击取消此筛选'
        : '点击按此板块分类筛选';
    const definition =
      value && value !== 'other'
        ? SECTOR_DEFS.find((theme) => theme.id === value)
        : null;
    const statsTitle = `新浪估值：${detail}（共 ${rows.length} 只）`;
    button.title = definition
      ? `${actionTitle}\n${statsTitle}\n${sectorAliasText(definition)}`
      : other
        ? `${actionTitle}\n${statsTitle}\n未命中任何主题定义或手动指定归入此分类`
        : `${actionTitle}\n${statsTitle}`;
    button.append(el('span', 'sector-name', label));
    button.append(makeValuationStatsNode(stats));
    return button;
  }

  function renderSectorFilter() {
    const focusedSector = els.sectorFilters.contains(document.activeElement)
      ? document.activeElement.dataset.sector
      : null;
    const eligible = state.category === 'all' || state.category === 'stock';
    els.sectorBar.hidden = !eligible;
    if (!eligible) {
      state.sector = '';
      els.sectorFilters.replaceChildren();
      return;
    }
    const stockRows = getKeywordFilteredRows().filter(
      (row) => categoryOf(row) === 'stock',
    );
    const buckets = new Map(SECTOR_DEFS.map((theme) => [theme.id, []]));
    const otherRows = [];
    for (const row of stockRows) {
      const matched = sectorId(row);
      if (!matched) otherRows.push(row);
      else if (buckets.has(matched)) buckets.get(matched).push(row);
    }
    const groups = SECTOR_DEFS.map((theme, index) => {
      const rows = buckets.get(theme.id) || [];
      return {
        ...theme,
        rows,
        stats: valuationStats(rows),
        index,
      };
    });
    groups.sort(
      (a, b) =>
        b.stats.up - a.stats.up ||
        b.rows.length - a.rows.length ||
        a.index - b.index,
    );
    const otherStats = valuationStats(otherRows);
    const active = state.sector;
    const fragment = document.createDocumentFragment();
    fragment.append(makeSectorButton('', '全部', stockRows, !active));
    for (const group of groups) {
      fragment.append(
        makeSectorButton(
          group.id,
          group.label,
          group.rows,
          active === group.id,
          { stats: group.stats },
        ),
      );
    }
    fragment.append(
      makeSectorButton(
        'other',
        '其他股基',
        otherRows,
        active === 'other',
        { other: true, stats: otherStats },
      ),
    );
    els.sectorFilters.replaceChildren(fragment);
    if (focusedSector !== null) {
      const focused = [...els.sectorFilters.querySelectorAll('button[data-sector]')].find(
        (button) => button.dataset.sector === focusedSector,
      );
      if (focused) focused.focus({ preventScroll: true });
    }
  }

  function makePrimaryThemeButton(
    value,
    label,
    rows,
    selected,
    { unclassified = false, stats: providedStats = null } = {},
  ) {
    const button = el(
      'button',
      `primary-theme-filter${unclassified ? ' is-unclassified' : ''}`,
    );
    button.type = 'button';
    button.dataset.primaryTheme = value;
    button.setAttribute('aria-pressed', String(selected));
    const name = value ? label : '全部最相关主题';
    const stats = providedStats || valuationStats(rows);
    const detail = valuationStatsDetail(stats);
    button.setAttribute(
      'aria-label',
      `${name}，${detail}，共 ${rows.length} 只基金${
        selected ? '，已选中' : ''
      }`,
    );
    const statsTitle = `新浪估值：${detail}（共 ${rows.length} 只）`;
    if (!value) {
      button.title = `${
        selected ? '当前显示全部基金' : '清除最相关主题筛选，显示全部基金'
      }\n${statsTitle}`;
    } else {
      button.title = `${
        selected ? '点击取消此筛选' : '点击按此主题筛选'
      }\n${statsTitle}`;
    }
    button.append(el('span', 'primary-theme-name', label));
    button.append(makeValuationStatsNode(stats));
    return button;
  }

  function renderPrimaryThemeFilters() {
    const focusedTheme = els.primaryThemeFilters.contains(document.activeElement)
      ? document.activeElement.dataset.primaryTheme
      : null;
    const eligible = state.category === 'all' || state.category === 'stock';
    els.primaryThemeBar.hidden = !eligible;
    if (!eligible) {
      state.primaryThemeFilter = '';
      els.primaryThemeFilters.replaceChildren();
      return;
    }
    const rows = getCategoryFilteredRows();
    const buckets = new Map();
    const untaggedRows = [];
    for (const row of rows) {
      const theme = primaryThemeOf(row);
      if (!theme) {
        untaggedRows.push(row);
      } else {
        const list = buckets.get(theme);
        if (list) list.push(row);
        else buckets.set(theme, [row]);
      }
    }
    const active = state.primaryThemeFilter;
    if (active && active !== PRIMARY_THEME_NONE && !buckets.has(active)) {
      buckets.set(active, []);
    }
    const groups = [...buckets.entries()].map(([theme, themeRows]) => ({
      value: theme,
      label: theme,
      rows: themeRows,
      stats: valuationStats(themeRows),
      unclassified: false,
    }));
    groups.sort(
      (a, b) =>
        b.stats.up - a.stats.up ||
        b.rows.length - a.rows.length ||
        a.label.localeCompare(b.label, 'zh-CN'),
    );
    const fragment = document.createDocumentFragment();
    fragment.append(makePrimaryThemeButton('', '全部', rows, !active));
    for (const group of groups) {
      fragment.append(
        makePrimaryThemeButton(
          group.value,
          group.label,
          group.rows,
          active === group.value,
          {
            unclassified: group.unclassified,
            stats: group.stats,
          },
        ),
      );
    }
    if (untaggedRows.length || active === PRIMARY_THEME_NONE) {
      const untaggedStats = valuationStats(untaggedRows);
      fragment.append(
        makePrimaryThemeButton(
          PRIMARY_THEME_NONE,
          '无最相关主题',
          untaggedRows,
          active === PRIMARY_THEME_NONE,
          { unclassified: true, stats: untaggedStats },
        ),
      );
    }
    els.primaryThemeFilters.replaceChildren(fragment);
    if (focusedTheme !== null) {
      const focused = [...els.primaryThemeFilters.querySelectorAll(
        'button[data-primary-theme]',
      )].find((button) => button.dataset.primaryTheme === focusedTheme);
      if (focused) focused.focus({ preventScroll: true });
    }
  }

  function renderMarkFilters() {
    const counts = Object.fromEntries(MARK_DEFS.map((mark) => [mark.key, 0]));
    for (const row of getCategoryFilteredRows()) {
      const rowMarks = Array.isArray(row.marks) ? row.marks : [];
      for (const key of rowMarks) {
        if (Object.prototype.hasOwnProperty.call(counts, key)) counts[key] += 1;
      }
    }
    for (const mark of MARK_DEFS) {
      const button = els.markFilters.querySelector(`button[data-mark="${mark.key}"]`);
      if (!button) continue;
      const active = state.markFilter.has(mark.key);
      button.setAttribute('aria-pressed', String(active));
      button.setAttribute(
        'aria-label',
        `${mark.emoji} ${mark.name}，${counts[mark.key]} 只基金${active ? '，已选中' : ''}`,
      );
      const countEl = button.querySelector('.mark-filter-count');
      if (countEl) countEl.textContent = String(counts[mark.key]);
    }
    els.clearMarkFilter.hidden = state.markFilter.size === 0;
  }

  function renderThemeFilterBar() {
    const active = state.themeFilter.size > 0;
    els.themeFilterBar.hidden = !active;
    if (!active) {
      els.themeFilterChips.replaceChildren();
      return;
    }
    els.themeFilterChips.replaceChildren();
    for (const name of [...state.themeFilter].sort((a, b) => a.localeCompare(b, 'zh-CN'))) {
      const chip = el('button', 'theme-filter-chip', name);
      chip.type = 'button';
      chip.dataset.themeName = name;
      chip.setAttribute('aria-label', `取消主题筛选：${name}`);
      chip.title = `取消“${name}”主题筛选`;
      els.themeFilterChips.append(chip);
    }
  }

  function setCategory(category) {
    if (!Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)) return;
    if (state.category === category) return;
    state.category = category;
    state.sector = '';
    state.stockFilter = null;
    if (category === 'bond' && state.sort.key === 'valuationChangePct') {
      state.sort = { key: null, direction: 1 };
    }
    renderTable();
    renderSummary();
    const activeButton = els.categoryFilters.querySelector(`button[data-category="${category}"]`);
    if (activeButton) activeButton.focus();
  }

  function applyFilter(value) {
    state.filter = value;
    state.stockFilter = null;
    els.clearFilter.hidden = !String(value).trim();
    renderTable();
    renderSummary();
  }

  function clearFilter() {
    els.filterInput.value = '';
    applyFilter('');
    els.filterInput.focus();
  }

  function toggleMarkFilter(key) {
    if (!MARK_DEFS.some((mark) => mark.key === key)) return;
    state.stockFilter = null;
    if (state.markFilter.has(key)) state.markFilter.delete(key);
    else state.markFilter.add(key);
    renderTable();
    renderSummary();
  }

  function clearMarkFilter() {
    state.stockFilter = null;
    state.markFilter.clear();
    renderTable();
    renderSummary();
    const first = els.markFilters.querySelector('button[data-mark]');
    if (first) first.focus();
  }

  function toggleThemeFilter(name) {
    const theme = String(name || '').trim();
    if (!theme) return;
    state.stockFilter = null;
    if (state.themeFilter.has(theme)) state.themeFilter.delete(theme);
    else state.themeFilter.add(theme);
    renderTable();
    renderSummary();
    const target = [...els.tbody.querySelectorAll('button[data-theme-name]')].find(
      (button) => button.dataset.themeName === theme,
    );
    if (target) target.focus();
    else {
      const chip = [...els.themeFilterChips.querySelectorAll('button')].find(
        (button) => button.dataset.themeName === theme,
      );
      if (chip) chip.focus();
    }
  }

  function clearThemeFilter() {
    state.stockFilter = null;
    state.themeFilter.clear();
    renderTable();
    renderSummary();
    const first = els.tbody.querySelector('button[data-theme-name]');
    if (first) first.focus();
  }

  function toggleSectorFilter(value) {
    const next = String(value || '');
    state.stockFilter = null;
    if (!next || state.sector === next) {
      state.sector = '';
    } else {
      state.sector = next;
      state.category = 'stock';
    }
    renderTable();
    renderSummary();
    const target = [...els.sectorFilters.querySelectorAll('button[data-sector]')].find(
      (button) => button.dataset.sector === next,
    );
    if (target) target.focus({ preventScroll: true });
  }

  function clearSectorFilter() {
    state.stockFilter = null;
    state.sector = '';
    renderTable();
    renderSummary();
    const allButton = els.sectorFilters.querySelector('button[data-sector=""]');
    if (allButton) allButton.focus();
  }

  function renderStockHoldingFilterBar() {
    const active =
      Boolean(state.stockFilter) &&
      (state.category === 'all' || state.category === 'stock');
    els.stockHoldingFilterBar.hidden = !active;
    if (!active) {
      els.stockHoldingFilterValue.textContent = '';
      return;
    }
    const { code, name } = state.stockFilter;
    els.stockHoldingFilterValue.textContent = name
      ? `${name} ${code}`
      : code;
  }

  function toggleStockHoldingFilter(code, name) {
    const next = String(code || '').trim();
    if (!next) return;
    if (state.stockFilter?.code === next) {
      state.stockFilter = null;
    } else {
      state.stockFilter = { code: next, name: String(name || '').trim() };
    }
    renderTable();
    renderSummary();
    const target = [...els.topStocksList.querySelectorAll(
      'button[data-top-stock-code]',
    )].find((button) => button.dataset.topStockCode === next);
    if (target) target.focus({ preventScroll: true });
    else if (state.stockFilter) els.clearStockHoldingFilter.focus();
  }

  function clearStockHoldingFilter() {
    state.stockFilter = null;
    renderTable();
    renderSummary();
    const first = els.topStocksList.querySelector('button[data-top-stock-code]');
    if (first) {
      first.focus();
      return;
    }
    const activeButton =
      els.categoryFilters.querySelector('button[data-category="stock"]') ||
      els.categoryFilters.querySelector('button[data-category="all"]');
    if (activeButton) activeButton.focus();
  }

  function togglePrimaryThemeFilter(value) {
    const next = String(value || '');
    state.stockFilter = null;
    if (!next || state.primaryThemeFilter === next) {
      state.primaryThemeFilter = '';
    } else {
      state.primaryThemeFilter = next;
    }
    renderTable();
    renderSummary();
    const target = [...els.primaryThemeFilters.querySelectorAll('button[data-primary-theme]')].find(
      (button) => button.dataset.primaryTheme === next,
    );
    if (target) target.focus({ preventScroll: true });
  }

  function clearPrimaryThemeFilter() {
    state.stockFilter = null;
    state.primaryThemeFilter = '';
    renderTable();
    renderSummary();
    const allButton = els.primaryThemeFilters.querySelector('button[data-primary-theme=""]');
    if (allButton) allButton.focus();
  }

  function clearAllFilters() {
    els.filterInput.value = '';
    state.filter = '';
    state.category = 'all';
    state.sector = '';
    state.stockFilter = null;
    state.primaryThemeFilter = '';
    state.markFilter.clear();
    state.themeFilter.clear();
    els.clearFilter.hidden = true;
    renderTable();
    renderSummary();
    els.filterInput.focus();
  }

  function fundColumnCount() {
    return state.category === 'bond' ? 19 : 20;
  }

  function updateCategoryColumns() {
    els.table.classList.toggle('is-valuation-hidden', state.category === 'bond');
  }

  function renderTable() {
    hideTradePreview();
    closeRowMenu();
    updateCategoryColumns();
    renderCategoryFilters();
    renderSectorFilter();
    renderPrimaryThemeFilters();
    renderMarkFilters();
    renderThemeFilterBar();
    renderStockHoldingFilterBar();
    renderSortStats();
    const rows = getSortedRows();
    els.tbody.replaceChildren();
    updateSortIndicators();
    if (!rows.length) {
      const query = state.filter.trim();
      const categoryLabel = state.category === 'all' ? '' : CATEGORY_LABELS[state.category];
      const markLabel = selectedMarkLabels().join(' ');
      const themeLabel = [...state.themeFilter].join('、');
      const primaryLabel = primaryThemeFilterLabel();
      const sectorLabelText = state.sector
        ? `板块分类「${sectorLabel(state.sector)}」`
        : '';
      const stockLabel = stockHoldingFilterLabel();
      if (state.rows.length && state.stockFilter) {
        const conditions = [
          query ? `搜索“${query}”` : '',
          categoryLabel ? `“${categoryLabel}”分类` : '',
          sectorLabelText,
          primaryLabel,
          markLabel ? `标记 ${markLabel}` : '',
          themeLabel ? `主题“${themeLabel}”` : '',
          stockLabel,
        ].filter(Boolean);
        els.tbody.append(
          makeStateRow(
            '◎',
            '没有持有该重仓股票的基金',
            `当前没有同时符合${conditions.join('、')}的自选基金，可以取消重仓股票筛选或调整搜索/分类/标记。`,
            { label: '取消重仓股票筛选', onClick: clearStockHoldingFilter },
          ),
        );
      } else if (state.rows.length && state.themeFilter.size) {
        const conditions = [
          query ? `搜索“${query}”` : '',
          categoryLabel ? `“${categoryLabel}”分类` : '',
          sectorLabelText,
          primaryLabel,
          markLabel ? `标记 ${markLabel}` : '',
          `主题“${themeLabel}”`,
          stockLabel,
        ].filter(Boolean);
        els.tbody.append(
          makeStateRow(
            '◎',
            '没有匹配的主题',
            `当前没有同时符合${conditions.join('、')}的自选基金，可以清除主题筛选或调整搜索/分类/标记。`,
            { label: '清除主题筛选', onClick: clearThemeFilter },
          ),
        );
      } else if (state.rows.length && state.markFilter.size) {
        const conditions = [
          query ? `搜索“${query}”` : '',
          categoryLabel ? `“${categoryLabel}”分类` : '',
          sectorLabelText,
          primaryLabel,
          `标记 ${markLabel}`,
          stockLabel,
        ].filter(Boolean);
        els.tbody.append(
          makeStateRow(
            '◎',
            '没有匹配的标记',
            `当前没有同时符合${conditions.join('、')}的自选基金，可以清除标记筛选或调整搜索/分类。`,
            { label: '清除标记筛选', onClick: clearMarkFilter },
          ),
        );
      } else if (state.rows.length && state.primaryThemeFilter) {
        const conditions = [
          query ? `搜索“${query}”` : '',
          categoryLabel ? `“${categoryLabel}”分类` : '',
          sectorLabelText,
          state.ownedOnly ? '只看持有' : '',
          primaryLabel,
          stockLabel,
        ].filter(Boolean);
        els.tbody.append(
          makeStateRow(
            '◎',
            '没有匹配的最相关主题',
            `当前没有同时符合${conditions.join('、')}的自选基金，可以清除最相关主题筛选或调整搜索、分类及其他筛选。`,
            { label: '清除最相关主题筛选', onClick: clearPrimaryThemeFilter },
          ),
        );
      } else if (state.rows.length && state.sector) {
        const conditions = [
          query ? `搜索“${query}”` : '',
          categoryLabel ? `“${categoryLabel}”分类` : '',
          sectorLabelText,
          state.ownedOnly ? '只看持有' : '',
          stockLabel,
        ].filter(Boolean);
        els.tbody.append(
          makeStateRow(
            '◎',
            '没有匹配的板块分类',
            `当前没有同时符合${conditions.join('、')}的自选基金，可以清除板块分类筛选或调整搜索、分类及其他筛选。`,
            { label: '清除板块分类筛选', onClick: clearSectorFilter },
          ),
        );
      } else if (state.rows.length && query && categoryLabel) {
        els.tbody.append(
          makeStateRow(
            '⌕',
            '没有匹配的基金',
            `没有找到同时属于“${categoryLabel}”分类且匹配搜索“${query}”的自选基金，可以更换分类或修改搜索内容。`,
            { label: '清除搜索和分类', onClick: clearAllFilters },
          ),
        );
      } else if (state.rows.length && query) {
        els.tbody.append(
          makeStateRow(
            '⌕',
            '没有匹配的基金',
            `没有找到与“${query}”匹配的自选基金，可以尝试代码、名称、类型或基金公司。`,
            { label: '清除搜索', onClick: clearFilter },
          ),
        );
      } else if (state.rows.length && categoryLabel) {
        els.tbody.append(
          makeStateRow(
            '⌕',
            `“${categoryLabel}”分类下暂无基金`,
            '当前分类下没有自选基金，可以切换到“全部”查看其他基金或继续添加。',
            { label: '查看全部基金', onClick: () => setCategory('all') },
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
      const rankings =
        typeof FundRanking === 'object' && FundRanking
          ? FundRanking.computeGrowthRanks(state.rows)
          : new Map();
      for (const row of rows) frag.append(buildRowElement(row, rankings.get(row.code)));
      els.tbody.append(frag);
    }
    updateSelectionUi();
    updateTableSub(rows);
    renderTopStocks();
    scheduleFundStickyHeaderUpdate();
  }

  let fundStickyHeaderFrame = 0;

  function updateFundStickyHeader() {
    fundStickyHeaderFrame = 0;
    const table = els.table;
    const wrapper = els.wrapper;
    if (!table?.tHead || !wrapper) return;
    if (window.getComputedStyle(table.tHead).display === 'none') {
      table.style.removeProperty('--fund-sticky-top');
      table.classList.remove('has-sticky-header');
      return;
    }
    const headHeight = table.tHead.getBoundingClientRect().height;
    const wrapperTop = wrapper.getBoundingClientRect().top;
    const limit = Math.max(0, wrapper.clientHeight - headHeight);
    const offset = Math.max(0, Math.min(-wrapperTop, limit));
    table.style.setProperty('--fund-sticky-top', `${offset}px`);
    table.classList.toggle('has-sticky-header', offset > 0.5);
  }

  function scheduleFundStickyHeaderUpdate() {
    if (fundStickyHeaderFrame) return;
    fundStickyHeaderFrame = window.requestAnimationFrame(updateFundStickyHeader);
  }

  function renderSummary() {
    els.summaryChips.replaceChildren();
    const rows = getFilteredRows();
    const total = state.rows.length;
    if (!rows.length) {
      if (total && hasActiveFilters()) {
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

  function makeMonthlyGrowthRow(point) {
    const tr = el('tr');
    const pct = el(
      'td',
      'growth-pct',
    );
    pct.append(el('span', `pct ${trend(point.pct)}`, formatPercent(point.pct)));
    tr.append(
      el('td', 'growth-date', point.month),
      pct,
    );
    return tr;
  }

  function renderMonthlyGrowthTable(row) {
    const points = (Array.isArray(row.monthlyGrowth) ? row.monthlyGrowth : [])
      .slice()
      .sort((a, b) => String(b.month).localeCompare(String(a.month)));
    if (!points.length) {
      const tr = el('tr');
      const td = el('td', 'na', '暂无月度涨跌幅');
      td.colSpan = 2;
      tr.append(td);
      els.growthMonthlyBody.replaceChildren(tr);
      return;
    }
    els.growthMonthlyBody.replaceChildren(
      ...points.map((point) => makeMonthlyGrowthRow(point)),
    );
  }

  function renderPeriodComparison(row) {
    const comparison =
      row.periodComparison && typeof row.periodComparison === 'object'
        ? row.periodComparison
        : {};
    const entries = OFFICIAL_PERIODS.map(({ title, label }) => ({
      label,
      data: comparison[title] || null,
    })).filter(
      ({ data }) => data && Object.values(data).some((value) => isNum(value)),
    );

    if (!entries.length) {
      const tr = el('tr');
      const td = el('td', 'period-empty', '暂无官方阶段对比数据');
      td.colSpan = 6;
      tr.append(td);
      els.growthPeriodBody.replaceChildren(tr);
      return;
    }

    const rows = entries.map(({ label, data }) => {
      const tr = el('tr');
      const periodTh = el('th', 'growth-date', label);
      periodTh.scope = 'row';
      tr.append(periodTh);

      for (const [index, key] of ['growth', 'avg', 'hs300', 'benchmark'].entries()) {
        const value = data[key];
        const td = el('td', 'growth-pct');
        td.append(
          el(
            'span',
            `pct${index === 0 ? ' period-own' : ''} ${trend(value)}`,
            formatPercent(value),
          ),
        );
        tr.append(td);
      }

      const rankTd = el('td', 'growth-pct period-rank');
      if (isNum(data.rank)) {
        rankTd.textContent = isNum(data.total)
          ? `${formatPlain(data.rank, 0)}/${formatPlain(data.total, 0)}`
          : formatPlain(data.rank, 0);
        rankTd.title = isNum(data.total)
          ? `同类排名第 ${formatPlain(data.rank, 0)} 名，共 ${formatPlain(data.total, 0)} 只基金`
          : `同类排名第 ${formatPlain(data.rank, 0)} 名`;
      } else {
        rankTd.append(el('span', 'na', '—'));
      }
      tr.append(rankTd);
      return tr;
    });
    els.growthPeriodBody.replaceChildren(...rows);
  }

  function makeGrowthHoldingCard(title, titleId, metaText) {
    const card = el('section', 'growth-holding-card');
    card.setAttribute('aria-labelledby', titleId);
    const head = el('div', 'growth-holding-card-head');
    const heading = el('h2', null, title);
    heading.id = titleId;
    head.append(heading);
    if (metaText) {
      head.append(el('span', 'growth-holding-card-meta', metaText));
    }
    card.append(head);
    return card;
  }

  function renderGrowthHoldingInfo(row) {
    els.growthHoldingsContent.replaceChildren();

    const allocation = row.allocation;
    const allocationCard = makeGrowthHoldingCard(
      '资产配置',
      'growthHoldingAllocationTitle',
      allocation?.date ? `报告期 ${allocation.date}` : '',
    );
    allocationCard.append(
      makeAllocationBar(allocation) || el('p', 'growth-holding-empty', '暂无资产配置数据。'),
    );

    const bond = row.bondAllocation;
    const bondCard = makeGrowthHoldingCard(
      '券种分类',
      'growthHoldingBondTitle',
      bond?.date ? `报告期 ${bond.date}` : '',
    );
    bondCard.append(
      makeBondAllocationList(bond) || el('p', 'growth-holding-empty', '暂无券种分类数据。'),
    );

    const durationCard = makeGrowthHoldingCard(
      '久期',
      'growthHoldingDurationTitle',
      '',
    );
    durationCard.classList.add('growth-holding-card--duration');
    if (row.category !== 'bond') {
      durationCard.append(el('p', 'growth-holding-empty', '非债券类基金暂无久期数据。'));
    } else {
      const duration = row.bondDuration;
      const cards = el('div', 'duration-cards growth-holding-duration');
      if (duration?.real && isNum(duration.real.value)) {
        cards.append(
          makeDurationCard(
            {
              label: '真实久期',
              value: duration.real.value,
              date: duration.real.date,
              extraText:
                isNum(duration.real.rank) && isNum(duration.real.total)
                  ? `同类排名 ${formatPlain(duration.real.rank, 0)}/${formatPlain(
                      duration.real.total,
                      0,
                    )}`
                  : '',
            },
            'h3',
          ),
        );
      }
      if (duration?.estimated && isNum(duration.estimated.value)) {
        cards.append(
          makeDurationCard(
            {
              label: '测算久期',
              value: duration.estimated.value,
              date: duration.estimated.date,
              extraText: duration.estimated.percentile
                ? `同类百分位 ${duration.estimated.percentile}`
                : '',
            },
            'h3',
          ),
        );
      }
      durationCard.append(
        cards.children.length
          ? cards
          : el('p', 'growth-holding-empty', '暂无久期数据。'),
      );
    }

    els.growthHoldingsContent.append(allocationCard, bondCard, durationCard);
  }

  function renderGrowthTradeInfo(row) {
    els.growthTradeContent.replaceChildren();
    if (!row.trade) {
      els.growthTradeContent.append(
        el('p', 'trade-empty', '暂无该基金的交易规则数据。'),
      );
      return;
    }
    els.growthTradeContent.append(makeTradeDialogGrid(row.trade));
  }

  const PERFORMANCE_RANGES = Object.freeze(['1m', '3m', '6m', '1y', '3y', 'all']);
  const PERFORMANCE_CACHE_TTL_MS = 5 * 60 * 1000;
  const PERFORMANCE_CACHE_MAX = 60;
  let performanceChartResizeFrame = 0;

  function isPerformanceRange(value) {
    return PERFORMANCE_RANGES.includes(value);
  }

  function updatePerformanceRangeButtons(range) {
    for (const button of els.growthPerformanceRanges.querySelectorAll(
      'button[data-performance-range]',
    )) {
      button.setAttribute(
        'aria-pressed',
        String(button.dataset.performanceRange === range),
      );
    }
  }

  function clearPerformanceView() {
    els.growthPerformanceChart.replaceChildren();
    els.growthPerformanceLegend.replaceChildren();
    els.growthPerformanceLegend.hidden = true;
    els.growthPerformanceWarning.hidden = true;
    els.growthPerformanceWarning.textContent = '';
    els.growthPerformanceCaption.textContent = '';
    els.growthPerformanceTable.replaceChildren();
    els.growthPerformanceDetails.open = false;
    els.growthPerformanceDetails.hidden = true;
    els.growthPerformanceChart.removeAttribute('data-chart-width');
  }

  function setPerformanceStatus(message, kind = '') {
    const status = els.growthPerformanceStatus;
    status.className = `growth-performance-status${kind ? ` is-${kind}` : ''}`;
    status.replaceChildren();
    if (message) status.append(document.createTextNode(message));
    status.hidden = !message;
  }

  function showPerformanceError(message) {
    setPerformanceStatus('');
    els.growthPerformanceStatus.hidden = false;
    els.growthPerformanceStatus.className = 'growth-performance-status is-error';
    els.growthPerformanceStatus.append(document.createTextNode(`${message} `));
    const retry = el('button', 'btn growth-performance-retry', '重试');
    retry.type = 'button';
    retry.addEventListener('click', () => {
      void loadGrowthPerformance(state.performance.range, { force: true });
    });
    els.growthPerformanceStatus.append(retry);
  }

  function resetGrowthPerformance(code) {
    const perf = state.performance;
    perf.seq += 1;
    perf.controller?.abort();
    perf.controller = null;
    perf.code = code;
    perf.data = null;
    perf.loading = false;
    perf.error = null;
    updatePerformanceRangeButtons(perf.range);
    clearPerformanceView();
    setPerformanceStatus(
      code ? '切换到“阶段与走势”时加载走势数据。' : '',
    );
  }

  function performanceCacheKey(code, range) {
    return `${code}|${range}`;
  }

  function getCachedPerformance(code, range) {
    const key = performanceCacheKey(code, range);
    const hit = state.performance.cache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.at > PERFORMANCE_CACHE_TTL_MS) {
      state.performance.cache.delete(key);
      return null;
    }
    return hit.data;
  }

  function setCachedPerformance(code, range, data) {
    const cache = state.performance.cache;
    cache.set(performanceCacheKey(code, range), { at: Date.now(), data });
    while (cache.size > PERFORMANCE_CACHE_MAX) {
      cache.delete(cache.keys().next().value);
    }
  }

  function performanceSeriesClass(key) {
    return `chart-series-${key}`;
  }

  function performanceAxisLabel(value) {
    const absolute = Math.abs(value);
    const digits = absolute >= 10 ? 0 : 1;
    return `${value > 0 ? '+' : ''}${value.toFixed(digits)}%`;
  }

  function performanceDateTick(ms, spanDays) {
    const date = new Date(ms);
    const month = String(date.getUTCMonth() + 1).padStart(2, '0');
    const day = String(date.getUTCDate()).padStart(2, '0');
    if (spanDays <= 120) return `${month}-${day}`;
    return `${date.getUTCFullYear()}-${month}`;
  }

  function performancePeak(data, key) {
    const provided = data?.peaks?.[key];
    if (provided && isNum(provided.value) && provided.date) return provided;
    const series = data?.series?.find((entry) => entry.key === key);
    if (!series || !Array.isArray(series.points)) return null;
    let best = null;
    for (const [date, value] of series.points) {
      if (!isNum(value)) continue;
      if (!best || value > best.value) best = { date, value };
    }
    return best;
  }

  function performanceDisplayData(data) {
    if (!data || !Array.isArray(data.series)) return data;
    const row = findGrowthRow(state.growth.code);
    if (row?.category !== 'bond') return data;
    const series = data.series.filter((entry) => entry.key !== 'index');
    const allowed = new Set(series.map((entry) => entry.key));
    const peaks = data.peaks
      ? Object.fromEntries(
          Object.entries(data.peaks).filter(([key]) => allowed.has(key)),
        )
      : data.peaks;
    const latest = data.latest
      ? {
          ...data.latest,
          values: Object.fromEntries(
            Object.entries(data.latest.values || {}).filter(([key]) =>
              allowed.has(key),
            ),
          ),
        }
      : data.latest;
    return { ...data, series, peaks, latest };
  }

  function performanceDescription(data) {
    const parts = data.series.map(
      (series) =>
        `${series.name} ${isNum(data.latest?.values?.[series.key])
          ? formatPercent(data.latest.values[series.key])
          : '暂无数据'}`,
    );
    const fundPeak = performancePeak(data, 'fund');
    const peakText = fundPeak
      ? `本基金最高 ${formatPercent(fundPeak.value)}（${fundPeak.date}）。`
      : '';
    const warning = data.warnings?.length ? ` ${data.warnings.join(' ')}` : '';
    return `${data.from || '—'} 至 ${data.to || '—'}，区间起点归零。${parts.join('，')}。${peakText}数据来源天天基金，历史业绩不代表未来表现。${warning}`;
  }

  function buildPerformanceChart(width, data) {
    if (!data || !Array.isArray(data.series) || !data.series.length) return null;
    const compact = width < 560;
    const height = compact ? 220 : 280;
    const margin = {
      top: 18,
      right: compact ? 14 : 18,
      bottom: 28,
      left: compact ? 44 : 50,
    };
    const innerWidth = Math.max(120, width - margin.left - margin.right);
    const innerHeight = height - margin.top - margin.bottom;
    const parseTime = (date) => Date.parse(date);
    const allPoints = data.series.flatMap((series) => series.points);
    const times = allPoints
      .map(([date]) => parseTime(date))
      .filter((value) => Number.isFinite(value));
    const values = allPoints
      .map(([, value]) => value)
      .filter((value) => isNum(value));
    if (!times.length || !values.length) return null;

    let timeMin = Math.min(...times);
    let timeMax = Math.max(...times);
    if (timeMax === timeMin) {
      timeMin -= 24 * 60 * 60 * 1000;
      timeMax += 24 * 60 * 60 * 1000;
    }
    let valueMin = Math.min(0, ...values);
    let valueMax = Math.max(0, ...values);
    if (valueMax === valueMin) {
      valueMin -= 1;
      valueMax += 1;
    }
    const valuePadding = (valueMax - valueMin) * 0.08;
    valueMin -= valuePadding;
    valueMax += valuePadding;
    const spanDays = (timeMax - timeMin) / (24 * 60 * 60 * 1000);

    const x = (time) =>
      margin.left + ((time - timeMin) / (timeMax - timeMin)) * innerWidth;
    const y = (value) =>
      margin.top + ((valueMax - value) / (valueMax - valueMin)) * innerHeight;

    const svgNs = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNs, 'svg');
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-labelledby', 'growthPerformanceSvgTitle growthPerformanceSvgDesc');
    svg.setAttribute('focusable', 'false');
    const title = document.createElementNS(svgNs, 'title');
    title.id = 'growthPerformanceSvgTitle';
    title.textContent = `${data.fundName || data.code || '基金'} 累计收益走势图`;
    const desc = document.createElementNS(svgNs, 'desc');
    desc.id = 'growthPerformanceSvgDesc';
    desc.textContent = performanceDescription(data);
    svg.append(title, desc);

    const grid = document.createElementNS(svgNs, 'g');
    grid.setAttribute('aria-hidden', 'true');
    const gridCount = compact ? 3 : 4;
    for (let index = 0; index <= gridCount; index += 1) {
      const value = valueMax - ((valueMax - valueMin) * index) / gridCount;
      const py = y(value);
      const line = document.createElementNS(svgNs, 'line');
      line.setAttribute('x1', String(margin.left));
      line.setAttribute('x2', String(width - margin.right));
      line.setAttribute('y1', py.toFixed(2));
      line.setAttribute('y2', py.toFixed(2));
      line.setAttribute('class', 'chart-grid-line');
      grid.append(line);
      const label = document.createElementNS(svgNs, 'text');
      label.setAttribute('x', String(margin.left - 8));
      label.setAttribute('y', (py + 3).toFixed(2));
      label.setAttribute('text-anchor', 'end');
      label.setAttribute('class', 'chart-axis-label');
      label.textContent = performanceAxisLabel(value);
      grid.append(label);
    }

    const xTickCount = compact ? 3 : 5;
    for (let index = 0; index < xTickCount; index += 1) {
      const time = timeMin + ((timeMax - timeMin) * index) / (xTickCount - 1);
      const px = x(time);
      const label = document.createElementNS(svgNs, 'text');
      label.setAttribute('x', px.toFixed(2));
      label.setAttribute('y', String(height - 8));
      label.setAttribute(
        'text-anchor',
        index === 0 ? 'start' : index === xTickCount - 1 ? 'end' : 'middle',
      );
      label.setAttribute('class', 'chart-axis-label');
      label.textContent = performanceDateTick(time, spanDays);
      grid.append(label);
      if (index > 0) {
        const vertical = document.createElementNS(svgNs, 'line');
        vertical.setAttribute('x1', px.toFixed(2));
        vertical.setAttribute('x2', px.toFixed(2));
        vertical.setAttribute('y1', String(margin.top));
        vertical.setAttribute('y2', String(height - margin.bottom));
        vertical.setAttribute('class', 'chart-grid-line chart-grid-line--vertical');
        grid.append(vertical);
      }
    }
    if (valueMin <= 0 && valueMax >= 0) {
      const zero = document.createElementNS(svgNs, 'line');
      zero.setAttribute('x1', String(margin.left));
      zero.setAttribute('x2', String(width - margin.right));
      zero.setAttribute('y1', y(0).toFixed(2));
      zero.setAttribute('y2', y(0).toFixed(2));
      zero.setAttribute('class', 'chart-zero-line');
      grid.append(zero);
    }
    svg.append(grid);

    const breaks = new Set((data.anomalies || []).map((item) => item.date));
    for (const anomaly of data.anomalies || []) {
      const px = x(parseTime(anomaly.date));
      const line = document.createElementNS(svgNs, 'line');
      line.setAttribute('x1', px.toFixed(2));
      line.setAttribute('x2', px.toFixed(2));
      line.setAttribute('y1', String(margin.top));
      line.setAttribute('y2', String(height - margin.bottom));
      line.setAttribute('class', 'chart-anomaly-line');
      line.setAttribute('aria-hidden', 'true');
      svg.append(line);
    }

    for (const series of data.series) {
      const points = Array.isArray(series.points) ? series.points : [];
      let pathData = '';
      let segmentStarted = false;
      let lastPoint = null;
      for (const [date, value] of points) {
        if (!isNum(value)) {
          segmentStarted = false;
          continue;
        }
        const time = parseTime(date);
        if (!Number.isFinite(time)) {
          segmentStarted = false;
          continue;
        }
        const px = x(time).toFixed(2);
        const py = y(value).toFixed(2);
        if (!segmentStarted || breaks.has(date)) {
          pathData += `M${px} ${py}`;
        } else {
          pathData += `L${px} ${py}`;
        }
        segmentStarted = true;
        lastPoint = [date, value];
      }
      if (pathData) {
        const path = document.createElementNS(svgNs, 'path');
        path.setAttribute('d', pathData);
        path.setAttribute(
          'class',
          `chart-line ${performanceSeriesClass(series.key)}`,
        );
        path.setAttribute('fill', 'none');
        path.setAttribute('stroke-linecap', 'round');
        path.setAttribute('stroke-linejoin', 'round');
        path.setAttribute('aria-hidden', 'true');
        svg.append(path);
      }
      if (lastPoint) {
        const point = document.createElementNS(svgNs, 'circle');
        point.setAttribute('cx', x(parseTime(lastPoint[0])).toFixed(2));
        point.setAttribute('cy', y(lastPoint[1]).toFixed(2));
        point.setAttribute('r', '3');
        point.setAttribute(
          'class',
          `chart-point chart-last-point ${performanceSeriesClass(series.key)}`,
        );
        point.setAttribute('aria-hidden', 'true');
        svg.append(point);
      }
    }

    for (const series of data.series) {
      if (series.key === 'fund') continue;
      const peak = performancePeak(data, series.key);
      if (!peak) continue;
      const peakTime = parseTime(peak.date);
      if (!Number.isFinite(peakTime)) continue;
      const peakDot = document.createElementNS(svgNs, 'circle');
      peakDot.setAttribute('cx', x(peakTime).toFixed(2));
      peakDot.setAttribute('cy', y(peak.value).toFixed(2));
      peakDot.setAttribute('r', '3.5');
      peakDot.setAttribute(
        'class',
        `chart-point chart-peak-dot ${performanceSeriesClass(series.key)}`,
      );
      peakDot.setAttribute('aria-hidden', 'true');
      const peakTitle = document.createElementNS(svgNs, 'title');
      peakTitle.textContent = `${series.name}最高点：${peak.date}，${formatPercent(peak.value)}`;
      peakDot.append(peakTitle);
      svg.append(peakDot);
    }

    const fundPeak = performancePeak(data, 'fund');
    if (fundPeak) {
      const peakTime = parseTime(fundPeak.date);
      if (Number.isFinite(peakTime)) {
        const peakX = x(peakTime);
        const peakY = y(fundPeak.value);
        const ring = document.createElementNS(svgNs, 'circle');
        ring.setAttribute('cx', peakX.toFixed(2));
        ring.setAttribute('cy', peakY.toFixed(2));
        ring.setAttribute('r', '8');
        ring.setAttribute('class', 'chart-fund-peak-ring');
        ring.setAttribute('aria-hidden', 'true');
        svg.append(ring);
        const dot = document.createElementNS(svgNs, 'circle');
        dot.setAttribute('cx', peakX.toFixed(2));
        dot.setAttribute('cy', peakY.toFixed(2));
        dot.setAttribute('r', '4.5');
        dot.setAttribute('class', 'chart-fund-peak-dot');
        dot.setAttribute('aria-hidden', 'true');
        const dotTitle = document.createElementNS(svgNs, 'title');
        dotTitle.textContent = `本基金最高点：${fundPeak.date}，${formatPercent(fundPeak.value)}`;
        dot.append(dotTitle);
        svg.append(dot);

        const anchor =
          peakX < margin.left + innerWidth * 0.25
            ? 'start'
            : peakX > margin.left + innerWidth * 0.75
              ? 'end'
              : 'middle';
        let labelX = peakX;
        if (anchor === 'start') {
          labelX = Math.min(peakX + 10, width - margin.right - 90);
        } else if (anchor === 'end') {
          labelX = Math.max(peakX - 10, margin.left + 90);
        } else {
          labelX = Math.min(
            width - margin.right - 70,
            Math.max(margin.left + 70, peakX),
          );
        }
        let labelY = peakY - 20;
        let dateY = peakY - 8;
        if (labelY < margin.top + 10) {
          labelY = peakY + 22;
          dateY = peakY + 34;
        }
        const label = document.createElementNS(svgNs, 'text');
        label.setAttribute('x', labelX.toFixed(2));
        label.setAttribute('y', labelY.toFixed(2));
        label.setAttribute('text-anchor', anchor);
        label.setAttribute('class', 'chart-peak-label');
        label.setAttribute('aria-hidden', 'true');
        label.textContent = `本基金最高 ${formatPercent(fundPeak.value)}`;
        const dateLabel = document.createElementNS(svgNs, 'text');
        dateLabel.setAttribute('x', labelX.toFixed(2));
        dateLabel.setAttribute('y', dateY.toFixed(2));
        dateLabel.setAttribute('text-anchor', anchor);
        dateLabel.setAttribute('class', 'chart-peak-date');
        dateLabel.setAttribute('aria-hidden', 'true');
        dateLabel.textContent = fundPeak.date;
        svg.append(label, dateLabel);
      }
    }

    for (const anomaly of data.anomalies || []) {
      const time = parseTime(anomaly.date);
      if (!Number.isFinite(time) || !isNum(anomaly.to)) continue;
      const dot = document.createElementNS(svgNs, 'circle');
      dot.setAttribute('cx', x(time).toFixed(2));
      dot.setAttribute('cy', y(anomaly.to).toFixed(2));
      dot.setAttribute('r', '4');
      dot.setAttribute('class', 'chart-anomaly-dot');
      dot.setAttribute('aria-hidden', 'true');
      svg.append(dot);
    }
    return svg;
  }

  function renderPerformanceChart(data) {
    const container = els.growthPerformanceChart;
    container.replaceChildren();
    if (!data || !Array.isArray(data.series) || !data.series.length) {
      container.removeAttribute('data-chart-width');
      return;
    }
    const width = Math.max(260, Math.round(container.clientWidth || 640));
    const svg = buildPerformanceChart(width, data);
    if (!svg) {
      container.removeAttribute('data-chart-width');
      return;
    }
    container.dataset.chartWidth = String(width);
    container.append(svg);
  }

  function renderPerformanceLegend(data) {
    const legend = els.growthPerformanceLegend;
    legend.replaceChildren();
    if (!data?.series?.length) {
      legend.hidden = true;
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const series of data.series) {
      const latest = data.latest?.values?.[series.key];
      const item = el('li', 'growth-performance-legend-item');
      const swatch = el(
        'span',
        `growth-performance-swatch ${performanceSeriesClass(series.key)}`,
      );
      swatch.setAttribute('aria-hidden', 'true');
      const label = el('span', 'growth-performance-legend-label', series.name);
      const value = el(
        'strong',
        `growth-performance-legend-value ${trend(latest)}`,
        isNum(latest) ? formatPercent(latest) : '—',
      );
      item.append(swatch, label, value);
      fragment.append(item);
    }
    legend.append(fragment);
    legend.hidden = false;
  }

  function renderPerformanceCaption(data) {
    if (!data?.series?.length) {
      els.growthPerformanceCaption.textContent = '';
      return;
    }
    const parts = data.series.map(
      (series) =>
        `${series.name} ${formatPercent(data.latest?.values?.[series.key])}`,
    );
    const fundPeak = performancePeak(data, 'fund');
    const peakText = fundPeak
      ? `本基金区间最高 ${formatPercent(fundPeak.value)}（${fundPeak.date}）。`
      : '';
    els.growthPerformanceCaption.textContent =
      `${data.from || '—'} 至 ${data.to || '—'}，区间起点归零：${parts.join('，')}。${peakText}数据来源：天天基金，历史业绩不代表未来表现。`;
  }

  function renderPerformanceTable(data) {
    const wrap = els.growthPerformanceTable;
    wrap.replaceChildren();
    if (!data?.series?.length) return;
    const table = el('table', 'growth-performance-table');
    const caption = el(
      'caption',
      'visually-hidden',
      `${data.fundName || data.code || '基金'} 累计收益走势数据，${data.from || '—'} 至 ${data.to || '—'}`,
    );
    table.append(caption);
    const head = el('thead');
    const headRow = el('tr');
    const dateHead = el('th', null, '日期');
    dateHead.scope = 'col';
    headRow.append(dateHead);
    for (const series of data.series) {
      const th = el('th', null, series.name);
      th.scope = 'col';
      headRow.append(th);
    }
    head.append(headRow);
    table.append(head);

    const body = el('tbody');
    const fragment = document.createDocumentFragment();
    const dates = data.series[0].points.map(([date]) => date);
    for (let index = 0; index < dates.length; index += 1) {
      const row = el('tr');
      const dateCell = el('th', null, dates[index]);
      dateCell.scope = 'row';
      row.append(dateCell);
      let hasValue = false;
      for (const series of data.series) {
        const value = series.points[index]?.[1];
        if (isNum(value)) hasValue = true;
        row.append(el('td', null, isNum(value) ? formatPercent(value) : '—'));
      }
      if (hasValue) fragment.append(row);
    }
    body.append(fragment);
    table.append(body);
    wrap.append(table);
  }

  function renderGrowthPerformance(data) {
    updatePerformanceRangeButtons(state.performance.range);
    if (!data || !Array.isArray(data.series) || !data.series.length) {
      clearPerformanceView();
      setPerformanceStatus('暂无累计收益走势数据。', 'empty');
      return;
    }
    const displayData = performanceDisplayData(data);
    if (!displayData.series.length) {
      clearPerformanceView();
      setPerformanceStatus('暂无累计收益走势数据。', 'empty');
      return;
    }
    setPerformanceStatus('');
    els.growthPerformanceLegend.hidden = false;
    els.growthPerformanceDetails.hidden = false;
    renderPerformanceLegend(displayData);
    renderPerformanceCaption(displayData);
    renderPerformanceChart(displayData);
    if (displayData.warnings?.length) {
      els.growthPerformanceWarning.textContent = displayData.warnings.join(' ');
      els.growthPerformanceWarning.hidden = false;
    } else {
      els.growthPerformanceWarning.textContent = '';
      els.growthPerformanceWarning.hidden = true;
    }
    if (els.growthPerformanceDetails.open) renderPerformanceTable(displayData);
  }

  async function loadGrowthPerformance(range, { force = false } = {}) {
    const perf = state.performance;
    const code = state.growth.code;
    if (!code || !isPerformanceRange(range)) return;

    perf.range = range;
    updatePerformanceRangeButtons(range);
    if (!force) {
      const cached = getCachedPerformance(code, range);
      if (cached) {
        perf.seq += 1;
        perf.controller?.abort();
        perf.controller = null;
        perf.loading = false;
        perf.error = null;
        perf.data = cached;
        renderGrowthPerformance(cached);
        return;
      }
    }

    perf.seq += 1;
    const seq = perf.seq;
    perf.controller?.abort();
    const controller = new AbortController();
    perf.controller = controller;
    perf.loading = true;
    perf.error = null;
    perf.data = null;
    clearPerformanceView();
    setPerformanceStatus('正在加载累计收益走势…');

    try {
      const response = await fetch(
        `/api/funds/${encodeURIComponent(code)}/performance?range=${encodeURIComponent(range)}`,
        {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal: controller.signal,
        },
      );
      let payload = null;
      try {
        payload = await response.json();
      } catch {
        /* 非 JSON 响应在下面统一报错 */
      }
      if (!response.ok) {
        throw new Error(payload?.error || `加载失败（HTTP ${response.status}）`);
      }
      if (!payload || !Array.isArray(payload.series)) {
        throw new Error('走势接口返回格式异常');
      }
      if (seq !== perf.seq || perf.code !== code) return;
      perf.loading = false;
      perf.error = null;
      perf.data = payload;
      setCachedPerformance(code, range, payload);
      renderGrowthPerformance(payload);
    } catch (error) {
      if (error?.name === 'AbortError' || seq !== perf.seq || perf.code !== code) {
        return;
      }
      perf.loading = false;
      perf.error = error?.message || '网络错误';
      clearPerformanceView();
      showPerformanceError(
        `加载累计收益走势失败：${perf.error}，请稍后重试。`,
      );
    } finally {
      if (perf.controller === controller) perf.controller = null;
    }
  }

  function ensureGrowthPerformance() {
    const perf = state.performance;
    if (!state.growth.code) return;
    if (perf.code !== state.growth.code) {
      resetGrowthPerformance(state.growth.code);
    }
    if (perf.loading && perf.data) return;
    if (perf.data) {
      renderGrowthPerformance(perf.data);
      return;
    }
    if (!perf.loading) void loadGrowthPerformance(perf.range);
  }

  function schedulePerformanceChartRender() {
    if (els.growthPeriodSection.hidden || !state.performance.data) return;
    cancelAnimationFrame(performanceChartResizeFrame);
    performanceChartResizeFrame = requestAnimationFrame(() => {
      if (els.growthPeriodSection.hidden || !state.performance.data) return;
      const width = Math.round(els.growthPerformanceChart.clientWidth);
      if (
        width &&
        String(width) !== els.growthPerformanceChart.dataset.chartWidth
      ) {
        renderPerformanceChart(performanceDisplayData(state.performance.data));
      }
    });
  }

  function growthTabKey(button) {
    if (button === els.growthTabMonthly) return 'monthly';
    if (button === els.growthTabPeriod) return 'period';
    if (button === els.growthTabHoldings) return 'holdings';
    if (button === els.growthTabTrade) return 'trade';
    return 'daily';
  }

  function updateGrowthDialogNote(tab) {
    const row = findGrowthRow(state.growth.code);
    if (!row) {
      els.growthDialogNote.textContent = '';
      return;
    }
    if (tab === 'holdings') {
      els.growthDialogNote.textContent =
        '资产配置与券种分类取自基金最近一期定期报告，仅反映报告期末的资产结构；久期仅对债券类基金（含部分货币基金）展示，真实久期来自基金半年报或年报，测算久期通过净值走势拟合。数据可能滞后，请以基金定期报告为准。';
      return;
    }
    if (tab === 'trade') {
      els.growthDialogNote.textContent =
        '费率与限购数据来自天天基金公开接口，申购费为销售平台折扣后的费率，限购金额通常按单个销售账户单日累计计算；数据可能滞后，具体以基金合同、招募说明书和销售平台页面为准。';
      return;
    }
    if (tab === 'period') {
      els.growthDialogNote.textContent =
        '累计收益走势按天天基金公开接口返回的基金、同类平均、沪深300 与业绩基准累计收益率绘制，区间起点归零；异常跳变会断开曲线，数据可能滞后。阶段对比表为官方区间数据：同类排名为全市场同类排名，“7/1117”表示同类 1117 只基金中排第 7；同类平均、沪深300 和业绩基准均为同区间涨跌幅（%），缺失显示“—”。历史业绩不代表未来表现。';
      return;
    }
    if (row.isMoneyFund) {
      els.growthDialogNote.textContent =
        '货币基金通常以万份收益和七日年化收益率展示，不适用普通基金的日涨跌幅口径；月涨幅仍按历史净值数据展示。';
      return;
    }
    if (growthSeriesNewestFirst(row.dailyGrowth).length) {
      els.growthDialogNote.textContent =
        '日涨幅表逐日列出历史净值涨跌幅，点击“加载更多”可拉取更早交易日；月涨幅表按自然月将日涨跌幅复利，展示最近 12 个月。历史业绩不代表未来表现。';
    } else {
      els.growthDialogNote.textContent =
        '没有可用的历史净值日涨跌幅数据；月涨幅表按已有历史净值展示。';
    }
  }

  function setGrowthTab(tab, { focus = false } = {}) {
    const target =
      tab === 'daily'
        ? els.growthTabDaily.disabled
          ? 'monthly'
          : 'daily'
        : ['monthly', 'period', 'holdings', 'trade'].includes(tab)
          ? tab
          : 'monthly';
    const tabByKey = {
      daily: els.growthTabDaily,
      monthly: els.growthTabMonthly,
      period: els.growthTabPeriod,
      holdings: els.growthTabHoldings,
      trade: els.growthTabTrade,
    };
    for (const [key, button] of Object.entries(tabByKey)) {
      const active = key === target;
      button.setAttribute('aria-selected', String(active));
      button.setAttribute('tabindex', active ? '0' : '-1');
      button.classList.toggle('is-active', active);
    }
    els.growthTableSection.hidden = target !== 'daily';
    els.growthMonthlySection.hidden = target !== 'monthly';
    els.growthPeriodSection.hidden = target !== 'period';
    els.growthHoldingsSection.hidden = target !== 'holdings';
    els.growthTradeSection.hidden = target !== 'trade';
    updateGrowthDialogNote(target);
    if (focus) {
      tabByKey[target].focus();
    }
    if (els.growthDialog.open) {
      tabByKey[target].scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
        container: 'nearest',
      });
    }
    if (target === 'period') ensureGrowthPerformance();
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
      const row = findGrowthRow(g.code);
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

  function addTradeFact(list, label, value) {
    const item = el('div', 'trade-fact');
    item.append(el('dt', null, label), el('dd', null, value));
    list.append(item);
  }

  function makeTradeDialogGrid(trade) {
    const grid = el('div', 'trade-dialog-grid');

    const redemption = el('section', 'trade-section');
    const redemptionHead = el('div', 'trade-section-head');
    redemptionHead.append(
      el('h3', null, '卖出赎回费'),
      el('span', 'trade-status', trade.redemption?.status || '状态未知'),
    );
    redemption.append(
      redemptionHead,
      el('p', 'trade-section-sub', '按持有期限分档，卖出时从赎回金额中扣除。'),
    );

    const fees = Array.isArray(trade.redemption?.fees) ? trade.redemption.fees : [];
    const normalFees = fees.filter((fee) => String(fee.condition || '').length <= 60);
    const specialFees = fees.filter((fee) => String(fee.condition || '').length > 60);
    if (normalFees.length) {
      const list = el('dl', 'fee-list');
      for (const fee of normalFees) {
        const item = el('div', 'fee-row');
        item.append(
          el('dt', null, fee.condition || '赎回费率'),
          el('dd', null, fee.rate || '—'),
        );
        list.append(item);
      }
      redemption.append(list);
    }
    for (const fee of specialFees) {
      const box = el('div', 'fee-special');
      const head = el('div', 'fee-special-head');
      head.append(el('span', null, '特殊情形'), el('strong', null, fee.rate || '—'));
      box.append(head, el('p', null, fee.condition));
      redemption.append(box);
    }
    if (!fees.length) {
      redemption.append(el('p', 'trade-empty', '暂无赎回费档位数据。'));
    }
    grid.append(redemption);

    const purchase = trade.purchase;
    const purchaseSection = el('section', 'trade-section');
    const purchaseHead = el('div', 'trade-section-head');
    const purchaseStatus = purchase?.status || '状态未知';
    purchaseHead.append(
      el('h3', null, '申购费 / 限购'),
      el('span', 'trade-status', purchaseStatus),
    );
    purchaseSection.append(
      purchaseHead,
      el(
        'p',
        'trade-section-sub',
        '申购费按购买金额分档，费率为销售平台折扣后的价格；限购金额通常按单个销售账户单日累计计算。',
      ),
    );

    const purchaseFees = Array.isArray(purchase?.fees) ? purchase.fees : [];
    if (purchaseFees.length) {
      const list = el('dl', 'fee-list');
      for (const fee of purchaseFees) {
        const item = el('div', 'fee-row');
        const amount = el('dd', null, fee.rate || '—');
        if (fee.source) amount.append(el('span', 'fee-source', `原 ${fee.source}`));
        item.append(el('dt', null, fee.condition || '申购费率'), amount);
        list.append(item);
      }
      purchaseSection.append(list);
    } else {
      purchaseSection.append(el('p', 'trade-empty', '暂无申购费档位数据。'));
    }

    const facts = el('dl', 'trade-facts');
    addTradeFact(facts, '申购状态', purchaseStatus);
    addTradeFact(
      facts,
      '单日累计上限',
      isNum(purchase?.maxDailyAmount) && purchase.maxDailyAmount > 0
        ? formatMoneyShort(purchase.maxDailyAmount)
        : '未提供',
    );
    purchaseSection.append(facts);
    if (purchase?.notice) {
      purchaseSection.append(el('p', 'trade-purchase-note', purchase.notice));
    }
    grid.append(purchaseSection);

    return grid;
  }

  function renderTradeDialog(row) {
    const body = els.tradeDialogBody;
    body.replaceChildren();
    if (!row.trade) {
      body.append(el('p', 'trade-empty', '暂无该基金的交易规则数据。'));
      return;
    }
    body.append(makeTradeDialogGrid(row.trade));
  }

  let previewAnchor = null;
  let previewHideTimer = null;
  let previewSuppressed = null;
  let touchPreviewSuppressed = false;
  let stockQuoteSeq = 0;
  let stockQuoteController = null;
  let topStocksQuoteSeq = 0;
  let topStocksQuoteController = null;
  let topStocksQuoteTimer = null;
  let topStocksQuoteCodes = [];
  let topStocksQuoteCache = {
    key: '',
    at: 0,
    quotes: new Map(),
    time: null,
    missing: 0,
  };

  function cancelTradePreviewHide() {
    if (previewHideTimer !== null) {
      window.clearTimeout(previewHideTimer);
      previewHideTimer = null;
    }
  }

  function hideTradePreview() {
    cancelTradePreviewHide();
    previewAnchor = null;
    if (!els.tradePreview) return;
    els.tradePreview.hidden = true;
    els.tradePreview.style.visibility = '';
    els.tradePreview.style.left = '';
    els.tradePreview.style.top = '';
  }

  function renderTradePreview(row) {
    const trade = row.trade;
    const preview = els.tradePreview;
    preview.replaceChildren();
    if (!trade) {
      preview.append(el('p', 'trade-preview-empty', '暂无该基金的交易规则数据。'));
      return;
    }

    const head = el('div', 'trade-preview-head');
    head.append(
      el('span', 'trade-preview-title', '卖出赎回费'),
      el('span', 'trade-preview-status', trade.redemption?.status || '状态未知'),
    );
    preview.append(head);

    const fees = Array.isArray(trade.redemption?.fees) ? trade.redemption.fees : [];
    const normalFees = fees.filter((fee) => String(fee.condition || '').length <= 60);
    const specialFees = fees.filter((fee) => String(fee.condition || '').length > 60);
    if (normalFees.length) {
      const list = el('dl', 'trade-preview-fees');
      for (const fee of normalFees) {
        const item = el('div', 'trade-preview-row');
        item.append(
          el('dt', null, fee.condition || '赎回费率'),
          el('dd', null, fee.rate || '—'),
        );
        list.append(item);
      }
      preview.append(list);
    } else if (!specialFees.length) {
      preview.append(el('p', 'trade-preview-empty', '暂无赎回费档位数据。'));
    }
    if (specialFees.length) {
      const rates = specialFees.map((fee) => fee.rate).filter(Boolean).join(' / ') || '—';
      preview.append(
        el(
          'p',
          'trade-preview-special',
          `特殊情形另有 ${rates} 强制赎回费，点击标签查看完整条款。`,
        ),
      );
    }

    const purchase = trade.purchase;
    const previewPurchaseFees = Array.isArray(purchase?.fees) ? purchase.fees : [];
    if (previewPurchaseFees.length) {
      const buyHead = el('div', 'trade-preview-head');
      buyHead.append(el('span', 'trade-preview-title', '申购买入费'));
      preview.append(buyHead);
      const buyList = el('dl', 'trade-preview-fees');
      for (const fee of previewPurchaseFees) {
        const item = el('div', 'trade-preview-row');
        const amount = el('dd', null, fee.rate || '—');
        if (fee.source) amount.append(el('span', 'fee-source', `原 ${fee.source}`));
        item.append(el('dt', null, fee.condition || '申购费率'), amount);
        buyList.append(item);
      }
      preview.append(buyList);
    }

    const bits = [];
    if (purchase?.status) bits.push(purchase.status);
    if (isNum(purchase?.maxDailyAmount) && purchase.maxDailyAmount > 0) {
      bits.push(`单日累计上限 ${formatMoneyShort(purchase.maxDailyAmount)}`);
    }
    const purchaseRow = el('div', 'trade-preview-purchase');
    purchaseRow.append(
      el('span', 'trade-preview-purchase-label', '申购'),
      el('span', null, bits.join(' · ') || '状态未提供'),
    );
    preview.append(
      purchaseRow,
      el('p', 'trade-preview-hint', '点击标签查看完整交易规则与公告'),
    );
  }

  function positionTradePreview(button) {
    const preview = els.tradePreview;
    const trigger = button.getBoundingClientRect();
    const margin = 8;
    const gap = 8;
    preview.style.visibility = 'hidden';
    preview.style.left = '0px';
    preview.style.top = '0px';
    const box = preview.getBoundingClientRect();
    let top = trigger.top + trigger.height / 2 - box.height / 2;
    let left = trigger.left - box.width - gap;
    if (left < margin) {
      const rightSide = trigger.right + gap;
      if (rightSide + box.width <= window.innerWidth - margin) {
        left = rightSide;
      } else {
        left = trigger.left + trigger.width / 2 - box.width / 2;
        top = trigger.bottom + gap;
        if (top + box.height > window.innerHeight - margin) {
          top = trigger.top - box.height - gap;
        }
      }
    }
    left = Math.min(
      Math.max(margin, left),
      Math.max(margin, window.innerWidth - box.width - margin),
    );
    top = Math.min(
      Math.max(margin, top),
      Math.max(margin, window.innerHeight - box.height - margin),
    );
    preview.style.left = `${Math.round(left)}px`;
    preview.style.top = `${Math.round(top)}px`;
    preview.style.visibility = 'visible';
  }

  function showTradePreview(button) {
    if (!button || els.tradeDialog.open || previewSuppressed === button) return;
    const row = state.rows.find((item) => item.code === button.dataset.tradeCode);
    if (!row || !row.trade) return;
    cancelTradePreviewHide();
    if (previewAnchor === button && !els.tradePreview.hidden) return;
    previewSuppressed = null;
    renderTradePreview(row);
    previewAnchor = button;
    els.tradePreview.hidden = false;
    positionTradePreview(button);
  }

  function scheduleTradePreviewHide() {
    cancelTradePreviewHide();
    previewHideTimer = window.setTimeout(() => {
      previewHideTimer = null;
      const overButton = Boolean(previewAnchor && previewAnchor.matches(':hover'));
      const overPreview = els.tradePreview.matches(':hover');
      const focused = Boolean(previewAnchor && previewAnchor.matches(':focus-visible'));
      if (!overButton && !overPreview && !focused) hideTradePreview();
    }, 180);
  }

  function dismissTradePreview() {
    if (!previewAnchor) return;
    previewSuppressed = previewAnchor;
    hideTradePreview();
  }

  function handleTradePreviewScroll() {
    if (!previewAnchor) return;
    if (previewAnchor.matches(':hover') || previewAnchor.matches(':focus-visible')) {
      const rect = previewAnchor.getBoundingClientRect();
      if (
        rect.bottom > 0 &&
        rect.top < window.innerHeight &&
        rect.right > 0 &&
        rect.left < window.innerWidth
      ) {
        positionTradePreview(previewAnchor);
        return;
      }
    }
    hideTradePreview();
  }

  function showTradeDialog(code) {
    hideTradePreview();
    const row = state.rows.find((item) => item.code === code);
    if (!row || !row.trade) return;
    els.tradeDialogTitle.textContent = row.name || `基金 ${row.code}`;
    els.tradeDialogMeta.textContent = [row.code, row.type, row.company]
      .filter(Boolean)
      .join(' · ');
    renderTradeDialog(row);
    if (!els.tradeDialog.open) els.tradeDialog.showModal();
  }

  function setPurchaseFormMessage(text, kind = 'error') {
    els.purchaseFormMessage.textContent = text;
    els.purchaseFormMessage.className = text ? `form-message ${kind}` : 'form-message';
  }

  function purchaseRow() {
    return state.rows.find((row) => row.code === state.purchaseDialog.code) || null;
  }

  function renderPurchaseDialog() {
    const dialogState = state.purchaseDialog;
    const row = purchaseRow();
    if (!row || !purchaseCalc) return;
    const view = computePurchaseView(row, dialogState.entries);
    const now = purchaseCalc.localDateTimeString();
    els.purchaseAt.max = now;

    els.purchaseStatus.replaceChildren();
    els.purchaseStatus.className = 'purchase-status';
    const title = el(
      'strong',
      'purchase-status-title',
      view.entries.length
        ? `${row.purchase?.active ? '持有中' : '保存后标记为持有'} · 已记录 ${view.entries.length} 笔`
        : '尚未记录购买时间',
    );
    els.purchaseStatus.append(title);

    if (view.entries.length) {
      const fees = el('div', 'purchase-status-fees');
      fees.append(makeFeeChip(view.summary?.currentRate, currentFeeText(view)));
      const nextText = nextFeeText(view);
      if (nextText) {
        fees.append(
          view.summary?.nextRate === null || view.summary?.nextRate === undefined
            ? el('span', 'purchase-next', nextText)
            : makeFeeChip(view.summary.nextRate, nextText, 'is-next'),
        );
      }
      els.purchaseStatus.append(fees);
      const detail = view.summary?.currentCondition
        ? `${view.summary.multipleRates ? '当前费率按最高档位显示；' : ''}${view.summary.currentCondition}`
        : '各笔购买记录分别按购买时间、确认日和持有天数计算当前档位与下一档。';
      els.purchaseStatus.append(el('p', 'purchase-status-sub', detail));
      const nextDateText = effectiveText(view.summary?.next);
      if (nextDateText) {
        els.purchaseStatus.append(
          el('p', 'purchase-status-effective', `下一档生效：${nextDateText}`),
        );
      }
      if (view.summary?.currentRate > 0 && view.summary.freeDays !== null) {
        els.purchaseStatus.append(
          el(
            'p',
            'purchase-status-free',
            `${view.lots.length > 1 ? '全部份额' : '本笔'}免手续费：${view.summary.freeDays} 天后${
              view.summary.freeApplyDate
                ? `（${formatEffectiveDate(view.summary.freeApplyDate)} 15:00后）`
                : ''
            }`,
          ),
        );
      } else if (view.summary?.currentRate > 0 && view.summary.hasFreeTier === false) {
        els.purchaseStatus.append(
          el('p', 'purchase-status-free', '该基金赎回费档位中没有 0% 档位。'),
        );
      }
    } else {
      els.purchaseStatus.classList.add('is-empty');
      els.purchaseStatus.append(
        el('p', 'purchase-status-sub', '添加购买时间后才能计算确认日、持有天数和当前赎回费档位。'),
      );
    }
    if (!row.trade) {
      els.purchaseStatus.append(
        el('p', 'purchase-status-warning', '该基金暂无卖出规则数据，购买时间仍会保存，但无法计算费率档位。'),
      );
    }

    els.purchaseList.replaceChildren();
    if (!view.lots.length) {
      els.purchaseList.append(
        el('li', 'purchase-lot-empty', '还没有购买时间。选择日期和时分并点击“添加时间”，可以记录多笔购买。'),
      );
    } else {
      const lots = [...view.lots].sort((a, b) => String(b.at).localeCompare(String(a.at)));
      for (const lot of lots) {
        const item = el('li', 'purchase-lot');
        const info = el('div', 'purchase-lot-info');
        info.append(
          el('strong', 'purchase-lot-date', formatPurchaseFull(lot.at)),
          el(
            'span',
            'purchase-lot-days',
            lot.holdingDays === null ? '时间无效' : `持有 ${lot.holdingDays} 天`,
          ),
        );
        if (lot.confirmationDate) {
          const hints = [];
          if (lot.cutoffApplied) hints.push('15:00 后顺延');
          if (lot.weekendShifted) hints.push('周末顺延');
          info.append(
            el(
              'span',
              'purchase-lot-confirm',
              `确认日 ${lot.confirmationDate.slice(5)}${hints.length ? `（${hints.join('，')}）` : '（15:00 前当日确认）'}`,
            ),
          );
        }

        const fees = el('div', 'purchase-lot-fees');
        if (lot.current) {
          const currentChip = makeFeeChip(
            lot.current.rate,
            `当前 ${purchaseCalc.formatRate(lot.current.rate)}`,
          );
          currentChip.title = lot.current.condition || '当前赎回费档位';
          fees.append(currentChip);
          if (lot.next) {
            fees.append(el('span', 'purchase-lot-arrow', '→'));
            const nextChip = makeFeeChip(
              lot.next.rate,
              `${lot.next.daysUntil} 天后 ${purchaseCalc.formatRate(lot.next.rate)}`,
            );
            nextChip.title = lot.next.condition || '下一赎回费档位';
            fees.append(nextChip);
            if (lot.next.applyDate) {
              fees.append(
                el(
                  'span',
                  'purchase-lot-effective',
                  `${formatEffectiveDate(lot.next.applyDate)} 15:00后`,
                ),
              );
            }
          } else {
            fees.append(
              el(
                'span',
                'purchase-lot-no-next',
                lot.current.rate <= 0 ? '已免赎回费' : '暂无更低档位',
              ),
            );
          }
          if (lot.current.rate > 0 && lot.free) {
            if (lot.free.daysUntil > 0 && lot.next?.rate !== 0) {
              fees.append(
                el('span', 'purchase-lot-free', `${lot.free.daysUntil} 天后免手续费`),
              );
              if (lot.free.applyDate) {
                fees.append(
                  el(
                    'span',
                    'purchase-lot-effective is-free',
                    `${formatEffectiveDate(lot.free.applyDate)} 15:00后`,
                  ),
                );
              }
            }
          } else if (lot.current.rate > 0 && !lot.free) {
            fees.append(el('span', 'purchase-lot-free', '无免手续费档位'));
          }
        } else {
          fees.append(el('span', 'purchase-lot-no-next', '费率未知'));
        }

        const remove = el('button', 'purchase-lot-remove', '移除');
        remove.type = 'button';
        remove.dataset.removePurchase = lot.at;
        remove.setAttribute(
          'aria-label',
          `移除 ${formatPurchaseFull(lot.at)} 的购买记录`,
        );
        item.append(info, fees, remove);
        els.purchaseList.append(item);
      }
    }

    const hasEntries = view.entries.length > 0;
    els.purchaseSave.disabled = dialogState.saving || (!hasEntries && !dialogState.stored);
    els.purchaseSave.textContent = dialogState.saving
      ? '保存中…'
      : hasEntries
        ? '保存记录'
        : '清空记录并取消持有';
  }

  function openPurchaseDialog(code) {
    hideTradePreview();
    if (!purchaseCalc) {
      showMessage('购买记录计算模块加载失败，请刷新页面后重试。', 'error');
      return;
    }
    const row = state.rows.find((item) => item.code === code);
    if (!row) return;
    const entries = ownedEntries(row);
    state.purchaseDialog = {
      code,
      entries: [...entries].sort(),
      stored: entries.length > 0,
      saving: false,
      saved: false,
    };
    els.purchaseDialogTitle.textContent = row.name || `基金 ${row.code}`;
    els.purchaseDialogMeta.textContent = [row.code, row.type, row.company]
      .filter(Boolean)
      .join(' · ');
    const now = purchaseCalc.localDateTimeString();
    els.purchaseAt.min = '1900-01-01T00:00';
    els.purchaseAt.max = now;
    els.purchaseAt.value = now;
    setPurchaseFormMessage('');
    renderPurchaseDialog();
    if (!els.purchaseDialog.open) {
      els.purchaseDialog.showModal();
      state.purchaseDialog.suspended = false;
    }
    window.setTimeout(() => {
      if (els.purchaseDialog.open) els.purchaseAt.focus();
    }, 0);
  }

  function validatePurchaseTime(value) {
    const dialogState = state.purchaseDialog;
    if (!value) return { error: '请选择购买日期和时分。' };
    const parsed = purchaseCalc.parsePurchaseDateTime(value);
    if (!parsed) return { error: '购买时间格式不正确，请重新选择。' };
    const now = purchaseCalc.localDateTimeString();
    if (parsed.text > now) return { error: '购买时间不能晚于当前时间。' };
    if (dialogState.entries.includes(parsed.text)) {
      return { error: '该时间已在记录中；同一秒的多笔按一笔记录。' };
    }
    if (dialogState.entries.length >= 100) {
      return { error: '每只基金最多记录 100 笔购买时间。' };
    }
    return { value: parsed.text };
  }

  function addPurchaseTime() {
    const value = els.purchaseAt.value;
    const result = validatePurchaseTime(value);
    if (result.error) {
      setPurchaseFormMessage(result.error);
      els.purchaseAt.focus();
      return;
    }
    state.purchaseDialog.entries = [...state.purchaseDialog.entries, result.value].sort();
    setPurchaseFormMessage('');
    renderPurchaseDialog();
    els.purchaseAt.value = purchaseCalc.localDateTimeString();
    els.purchaseAt.focus();
  }

  async function savePurchaseRecords({ removalConfirmed = false } = {}) {
    const dialogState = state.purchaseDialog;
    if (!dialogState.code || dialogState.saving) return;
    if (!dialogState.entries.length && !dialogState.stored) return;
    if (!dialogState.entries.length && !removalConfirmed) {
      showOwnedRemovalDialog(dialogState.code, 'purchase');
      return;
    }
    dialogState.saving = true;
    els.purchaseSave.disabled = true;
    els.purchaseSave.textContent = '保存中…';
    try {
      const response = await fetch(`/api/purchases/${encodeURIComponent(dialogState.code)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          active: dialogState.entries.length > 0,
          entries: dialogState.entries,
        }),
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* ignore */
      }
      if (!response.ok) throw new Error(data?.error || `保存失败（HTTP ${response.status}）`);

      const row = purchaseRow();
      if (row) row.purchase = data?.purchase || null;
      dialogState.saved = true;
      els.purchaseDialog.close();
      renderTable();
      renderSummary();
      if (data?.purchase) {
        showMessage(
          `已保存 ${dialogState.code} 的 ${data.purchase.entries.length} 笔购买记录。`,
          'success',
        );
      } else {
        showMessage(`已清空 ${dialogState.code} 的购买记录并取消持有。`, 'info');
      }
    } catch (err) {
      dialogState.saving = false;
      renderPurchaseDialog();
      setPurchaseFormMessage(err.message || '保存失败，请稍后重试。');
    }
  }

  function resetOwnedRemovalDialog() {
    els.ownedRemoveCancel.disabled = false;
    els.ownedRemoveDialogClose.disabled = false;
    els.ownedRemoveConfirm.disabled = false;
    els.ownedRemoveConfirm.textContent = '确认取消持有';
  }

  function showOwnedRemovalDialog(code, source) {
    const row = state.rows.find((item) => item.code === code);
    const entries = ownedEntries(row);
    if (!entries.length) return;
    const name = row.name || code;
    state.ownedRemoval = { code, entryCount: entries.length, source, approved: false };
    els.ownedRemoveDialogTitle.textContent = `取消持有“${name}”？`;
    els.ownedRemoveDialogBody.textContent = `取消后将清空“${name}”（${code}）的全部 ${entries.length} 笔购买记录，且不可恢复。基金仍会保留在自选列表中。`;
    resetOwnedRemovalDialog();
    if (source === 'purchase' && els.purchaseDialog.open) {
      // Chromium 的 Esc 关闭请求会同时传到下层模态框；先暂时关闭下层，取消后恢复其草稿。
      state.purchaseDialog.suspended = true;
      els.purchaseDialog.close();
    }
    if (!els.ownedRemoveDialog.open) els.ownedRemoveDialog.showModal();
  }

  async function confirmOwnedRemoval() {
    const target = state.ownedRemoval;
    if (!target || ownedRemovalBusy) return;
    if (target.source === 'purchase') {
      state.ownedRemoval = null;
      els.ownedRemoveDialog.close();
      await savePurchaseRecords({ removalConfirmed: true });
      return;
    }
    const row = state.rows.find((item) => item.code === target.code);
    if (!row) {
      els.ownedRemoveDialog.close();
      return;
    }
    ownedRemovalBusy = true;
    els.ownedRemoveCancel.disabled = true;
    els.ownedRemoveDialogClose.disabled = true;
    els.ownedRemoveConfirm.disabled = true;
    els.ownedRemoveConfirm.textContent = '正在取消…';
    try {
      const response = await fetch(`/api/purchases/${encodeURIComponent(target.code)}`, {
        method: 'DELETE',
        headers: { Accept: 'application/json' },
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* ignore */
      }
      if (!response.ok) throw new Error(data?.error || `更新失败（HTTP ${response.status}）`);
      target.approved = true;
      state.ownedRemoval = null;
      row.purchase = null;
      els.ownedRemoveDialog.close();
      renderTable();
      renderSummary();
      const checkbox = els.tbody.querySelector(
        `input[data-owned-code="${CSS.escape(target.code)}"]`,
      );
      if (checkbox) checkbox.focus();
      showMessage(`已取消 ${target.code} 的持有，并清空 ${target.entryCount} 笔购买记录。`, 'info');
    } catch (err) {
      showMessage(`更新持有状态失败：${err.message || '网络错误'}`, 'error');
    } finally {
      ownedRemovalBusy = false;
      resetOwnedRemovalDialog();
    }
  }

  let ownedRemovalBusy = false;

  function setOwnedActive(code, active, checkbox) {
    const row = state.rows.find((item) => item.code === code);
    if (!row) return;
    if (active) {
      openPurchaseDialog(code);
      return;
    }
    if (!ownedEntries(row).length) {
      checkbox.checked = false;
      return;
    }
    checkbox.checked = false;
    showOwnedRemovalDialog(code, 'checkbox');
  }

  function closeRowMenu({ restoreFocus = false } = {}) {
    const code = els.rowMenu.dataset.code;
    if (els.rowMenu.hidden) return;
    els.rowMenu.hidden = true;
    els.rowMenu.replaceChildren();
    delete els.rowMenu.dataset.code;
    if (restoreFocus && code) {
      const nameButton = els.tbody.querySelector(`button[data-fund-code="${code}"]`);
      if (nameButton) nameButton.focus();
    }
  }

  function openRowMenu(code, x, y, anchor) {
    const row = state.rows.find((item) => item.code === code);
    if (!row) return;
    closeRowMenu();
    els.rowMenu.dataset.code = code;

    const selected = state.selectedCodes.has(code);
    const selectItem = el(
      'button',
      'row-menu-item',
      selected ? '取消选中此基金' : '选中此基金',
    );
    selectItem.type = 'button';
    selectItem.setAttribute('role', 'menuitem');
    selectItem.dataset.rowAction = 'select';
    els.rowMenu.append(selectItem, el('div', 'row-menu-sep'));

    const noteItem = el(
      'button',
      'row-menu-item',
      row.note ? '编辑备注' : '添加备注',
    );
    noteItem.type = 'button';
    noteItem.setAttribute('role', 'menuitem');
    noteItem.dataset.rowAction = 'note';
    els.rowMenu.append(noteItem);
    if (categoryOf(row) === 'stock') {
      const themeId = sectorId(row);
      const currentTheme = themeId ? sectorLabel(themeId) : '其他股基';
      const themeItem = el(
        'button',
        'row-menu-item',
        `设置板块分类：${currentTheme}`,
      );
      themeItem.type = 'button';
      themeItem.setAttribute('role', 'menuitem');
      themeItem.dataset.rowAction = 'sector';
      themeItem.title = '手动指定该基金的板块分类，或恢复自动归类';
      els.rowMenu.append(themeItem);
    }
    els.rowMenu.append(el('div', 'row-menu-sep'));

    for (const mark of MARK_DEFS) {
      const active = Array.isArray(row.marks) && row.marks.includes(mark.key);
      const item = el('button', 'row-menu-item');
      item.type = 'button';
      item.setAttribute('role', 'menuitemcheckbox');
      item.setAttribute('aria-checked', String(active));
      item.dataset.rowMark = mark.key;
      item.append(
        el('span', 'row-menu-emoji', mark.emoji),
        el('span', 'row-menu-label', `${mark.name}标记`),
      );
      if (active) item.append(el('span', 'row-menu-check', '✓'));
      els.rowMenu.append(item);
    }

    els.rowMenu.append(el('div', 'row-menu-sep'));
    const count = selectedRows().length;
    const compareItem = el(
      'button',
      'row-menu-item',
      count >= 2 ? `对比涨幅（${count}只）` : '对比涨幅（至少选 2 只）',
    );
    compareItem.type = 'button';
    compareItem.setAttribute('role', 'menuitem');
    compareItem.dataset.rowAction = 'compare';
    compareItem.disabled = count < 2;
    compareItem.title =
      count >= 2
        ? '打开日涨幅/月涨幅对比弹窗'
        : '请先点击基金行选择至少 2 只基金';
    els.rowMenu.append(compareItem);

    els.rowMenu.append(el('div', 'row-menu-sep'));
    const refreshGroup = [
      {
        action: 'refresh-selected',
        label: '检查刷新',
        refresh: false,
        title: '只检查已选基金的净值更新；净值日期变化时同步刷新概况和持仓',
      },
      {
        action: 'force-refresh-selected',
        label: '强制刷新',
        refresh: true,
        title: '只对已选基金绕过缓存，重新请求全部上游数据',
      },
    ];
    for (const itemDef of refreshGroup) {
      const refreshItem = el(
        'button',
        'row-menu-item',
        count
          ? `${itemDef.label}已选基金（${count}只）`
          : `${itemDef.label}（先选择基金）`,
      );
      refreshItem.type = 'button';
      refreshItem.setAttribute('role', 'menuitem');
      refreshItem.dataset.rowAction = itemDef.action;
      refreshItem.disabled = count === 0 || state.loading;
      refreshItem.title =
        count === 0
          ? '请先点击基金行选择要刷新的基金'
          : state.loading
            ? '正在刷新，请稍候'
            : itemDef.title;
      els.rowMenu.append(refreshItem);
    }

    els.rowMenu.append(el('div', 'row-menu-sep'));
    const deleteItem = el(
      'button',
      'row-menu-item row-menu-item-danger',
      count ? `批量删除已选基金（${count}只）` : '批量删除（先选择基金）',
    );
    deleteItem.type = 'button';
    deleteItem.setAttribute('role', 'menuitem');
    deleteItem.dataset.rowAction = 'batch-delete';
    deleteItem.disabled = count === 0;
    deleteItem.title = count
      ? `删除已选的 ${count} 只基金并清理关联数据`
      : '请先点击基金行选择要删除的基金';
    els.rowMenu.append(deleteItem);

    els.rowMenu.hidden = false;
    els.rowMenu.style.left = '0px';
    els.rowMenu.style.top = '0px';
    const menuRect = els.rowMenu.getBoundingClientRect();
    const anchorRect = anchor?.getBoundingClientRect?.();
    const margin = 8;
    let left = x || anchorRect?.left || 0;
    let top = y || (anchorRect ? anchorRect.bottom + 4 : 0);
    left = Math.min(
      Math.max(margin, left),
      Math.max(margin, window.innerWidth - menuRect.width - margin),
    );
    top = Math.min(
      Math.max(margin, top),
      Math.max(margin, window.innerHeight - menuRect.height - margin),
    );
    els.rowMenu.style.left = `${Math.round(left)}px`;
    els.rowMenu.style.top = `${Math.round(top)}px`;
    const first = els.rowMenu.querySelector('button');
    if (first) first.focus();
  }

  async function toggleFundMark(code, key) {
    const row = state.rows.find((item) => item.code === code);
    const mark = MARK_DEFS.find((item) => item.key === key);
    if (!row || !mark) return;
    const marks = new Set(Array.isArray(row.marks) ? row.marks : []);
    const wasActive = marks.has(key);
    if (wasActive) marks.delete(key);
    else marks.add(key);
    const ordered = MARK_DEFS.filter((item) => marks.has(item.key)).map(
      (item) => item.key,
    );

    try {
      const response = await fetch(`/api/marks/${encodeURIComponent(code)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ marks: ordered }),
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* ignore */
      }
      if (!response.ok) throw new Error(data?.error || `保存标记失败（HTTP ${response.status}）`);
      row.marks = Array.isArray(data?.marks) ? data.marks : ordered;
      renderTable();
      renderSummary();
      const nameButton = els.tbody.querySelector(`button[data-fund-code="${code}"]`);
      if (nameButton) nameButton.focus();
    } catch (err) {
      showMessage(`保存标记失败：${err.message || '网络错误'}`, 'error');
    }
  }

  function syncOwnedCheckbox(code) {
    const row = state.rows.find((item) => item.code === code);
    const checkbox = els.tbody.querySelector(`input[data-owned-code="${code}"]`);
    if (checkbox) checkbox.checked = Boolean(row?.purchase?.active && ownedEntries(row).length);
  }

  function formatHoldingChange(item) {
    const type = item.changeType || '';
    if (isNum(item.change)) {
      const value = `${item.change > 0 ? '+' : ''}${item.change.toFixed(2)}`;
      return type ? `${type} ${value}` : value;
    }
    return type || '—';
  }

  function makeHoldingsList(items, kind) {
    const list = el('ul', 'holdings-list');
    const showRating = kind === 'bonds' && items.some((item) => item.rating);
    items.forEach((item, index) => {
      const entry = el('li', 'holding-item');
      const head = el('div', 'holding-head');
      const name = el('strong', 'holding-name', item.name || item.code || '未知');
      head.append(el('span', 'holding-rank', String(index + 1)), name);
      if (item.name && item.code) head.append(el('span', 'holding-code', item.code));
      const tag = kind === 'stocks' ? item.industry : item.type;
      if (tag) head.append(el('span', 'holding-tag', tag));
      if (kind === 'stocks') {
        const quote = el(
          'span',
          item.code ? 'holding-quote is-loading' : 'holding-quote is-missing',
          item.code ? '…' : '—',
        );
        quote.title = '实时涨跌';
        if (item.code) quote.dataset.stockQuoteCode = item.code;
        head.append(quote);
      }

      const metrics = el('dl', 'holding-metrics');
      const addMetric = (label, value) => {
        const metric = el('div', 'holding-metric');
        metric.append(el('dt', null, label), el('dd', null, value));
        metrics.append(metric);
      };
      addMetric('占净值比', formatUnsignedPercent(item.pct));
      addMetric('较上期', formatHoldingChange(item));
      if (kind === 'stocks') {
        addMetric('持股数', isNum(item.shares) ? `${formatPlain(item.shares)} 万股` : '—');
      } else if (showRating) {
        addMetric('评级', item.rating || '—');
      }
      entry.append(head, metrics);
      list.append(entry);
    });
    return list;
  }

  function makeHoldingsSection({ id, title, items, kind, totalPct, empty }) {
    const section = el('section', 'holdings-section');
    section.setAttribute('aria-labelledby', id);
    const heading = el('h2', null, title);
    heading.id = id;
    const head = el('div', 'holdings-section-head');
    const meta = el('div', 'holdings-section-meta');
    if (items.length) {
      meta.append(
        el(
          'span',
          'holdings-total',
          `合计占净值 ${isNum(totalPct) ? formatUnsignedPercent(totalPct) : '—'}`,
        ),
      );
    }
    meta.append(el('span', 'holdings-count', `${items.length} 只`));
    head.append(heading, meta);
    section.append(head);
    if (kind === 'stocks' && items.length) {
      const status = el('p', 'holdings-quote-status', '正在获取实时涨跌…');
      status.dataset.holdingsQuoteStatus = '';
      status.setAttribute('role', 'status');
      status.setAttribute('aria-live', 'polite');
      section.append(status);
    }
    if (items.length) section.append(makeHoldingsList(items, kind));
    else section.append(el('p', 'holdings-empty', empty));
    return section;
  }

  function setStockQuoteStatus(text, state) {
    const status = els.holdingsDialogBody.querySelector('[data-holdings-quote-status]');
    if (!status) return;
    status.textContent = text;
    status.classList.toggle('is-error', state === 'error');
    status.classList.toggle('is-ready', state === 'ready');
  }

  function applyStockQuotes(quotes) {
    const cells = els.holdingsDialogBody.querySelectorAll('[data-stock-quote-code]');
    let missing = 0;
    let time = null;
    for (const cell of cells) {
      const quote = quotes.get(cell.dataset.stockQuoteCode);
      const rawPct = quote?.changePct;
      const pct =
        rawPct === null || rawPct === undefined || rawPct === '' ? NaN : Number(rawPct);
      if (Number.isFinite(pct)) {
        cell.textContent = formatPercent(pct);
        cell.className = `holding-quote ${pct > 0 ? 'up' : pct < 0 ? 'down' : 'flat'}`;
        cell.title = [quote.time, quote.name].filter(Boolean).join(' · ') || '实时涨跌';
        if (!time && quote.time) time = quote.time;
      } else {
        missing += 1;
        cell.textContent = '—';
        cell.className = 'holding-quote is-missing';
        cell.title = '暂无实时行情';
      }
    }
    return { missing, time };
  }

  async function loadStockQuotes(row) {
    stockQuoteSeq += 1;
    const seq = stockQuoteSeq;
    if (stockQuoteController) stockQuoteController.abort();
    stockQuoteController = null;

    const stocks = Array.isArray(row?.holdings?.stocks) ? row.holdings.stocks : [];
    const codes = [
      ...new Set(stocks.map((stock) => stock.code).filter((code) => /^\d{5,6}$/.test(code || ''))),
    ];
    if (!codes.length) return;

    const status = els.holdingsDialogBody.querySelector('[data-holdings-quote-status]');
    if (status) setStockQuoteStatus('正在获取实时涨跌…', 'loading');
    const controller = new AbortController();
    stockQuoteController = controller;
    const signal =
      typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
        : controller.signal;
    const query = new URLSearchParams({ codes: codes.join(',') }).toString();

    try {
      const response = await fetch(
        `/api/stocks?${query}`,
        {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
          signal,
        },
      );
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* 非 JSON 响应在下面统一报错 */
      }
      if (seq !== stockQuoteSeq || !els.holdingsDialog.open) return;
      if (!response.ok) throw new Error(data?.error || `加载失败（HTTP ${response.status}）`);

      const quotes = new Map();
      for (const quote of Array.isArray(data?.quotes) ? data.quotes : []) {
        if (quote && quote.code) quotes.set(String(quote.code), quote);
      }
      const info = applyStockQuotes(quotes);
      if (info.missing) {
        setStockQuoteStatus(
          `实时涨跌已更新${info.time ? ` · ${info.time}` : ''}，${info.missing} 只股票暂无行情`,
          'ready',
        );
      } else {
        setStockQuoteStatus(
          `实时涨跌已更新${info.time ? ` · ${info.time}` : ''}`,
          'ready',
        );
      }
    } catch (err) {
      if (seq !== stockQuoteSeq || err?.name === 'AbortError') return;
      applyStockQuotes(new Map());
      setStockQuoteStatus('实时涨跌获取失败，请稍后重试', 'error');
    } finally {
      if (stockQuoteController === controller) stockQuoteController = null;
    }
  }

  function renderHoldingsDialog(row) {
    const body = els.holdingsDialogBody;
    body.replaceChildren();
    const holdings = row.holdings;
    if (!holdings) {
      body.append(el('p', 'holdings-empty', '暂无重仓股票与重仓债券数据。'));
      return;
    }
    const stocks = Array.isArray(holdings.stocks) ? holdings.stocks : [];
    const bonds = Array.isArray(holdings.bonds) ? holdings.bonds : [];
    body.append(
      makeHoldingsSection({
        id: 'holdingsStocksTitle',
        title: '重仓股票',
        items: stocks,
        kind: 'stocks',
        totalPct: holdings.stockTotalPct,
        empty: '暂无重仓股票数据。',
      }),
      makeHoldingsSection({
        id: 'holdingsBondsTitle',
        title: '重仓债券',
        items: bonds,
        kind: 'bonds',
        totalPct: holdings.bondTotalPct,
        empty: '暂无重仓债券数据。',
      }),
    );
  }

  function showHoldingsDialog(code) {
    hideTradePreview();
    const row = state.rows.find((item) => item.code === code);
    if (!row) return;
    els.holdingsDialogTitle.textContent = row.name || `基金 ${row.code}`;
    els.holdingsDialogMeta.textContent = [
      row.code,
      row.holdings?.reportDate ? `${row.holdings.reportDate} 报告期` : null,
      row.type,
      row.company,
    ]
      .filter(Boolean)
      .join(' · ');
    renderHoldingsDialog(row);
    if (!els.holdingsDialog.open) els.holdingsDialog.showModal();
    loadStockQuotes(row);
  }

  function makeDurationCard({ label, value, date, extraText }, headingTag = 'h2') {
    const card = el('article', 'duration-card');
    card.append(
      el(headingTag, 'duration-card-title', label),
      el('p', 'duration-card-value', formatDurationYears(value)),
      el(
        'p',
        'duration-card-update',
        date
          ? `更新时间 ${date}${label === '真实久期' ? `(${durationReportLabel(date)})` : ''}`
          : '更新时间 —',
      ),
    );
    if (extraText) card.append(el('p', 'duration-card-extra', extraText));
    return card;
  }

  let durationDialogTrigger = null;

  function showDurationDialog(code, trigger = null) {
    hideTradePreview();
    const row = state.rows.find((item) => item.code === code);
    const duration = row?.bondDuration;
    if (!row || !duration) return;
    durationDialogTrigger = trigger;
    els.durationDialogMeta.textContent = [row.name || row.code, row.code]
      .filter(Boolean)
      .join(' · ');
    const cards = document.createDocumentFragment();
    if (duration.real) {
      const extraText =
        isNum(duration.real.rank) && isNum(duration.real.total)
          ? `同类排名 ${formatPlain(duration.real.rank, 0)}/${formatPlain(
              duration.real.total,
              0,
            )}`
          : '';
      cards.append(
        makeDurationCard({
          label: '真实久期',
          value: duration.real.value,
          date: duration.real.date,
          extraText,
        }),
      );
    }
    if (duration.estimated) {
      cards.append(
        makeDurationCard({
          label: '测算久期',
          value: duration.estimated.value,
          date: duration.estimated.date,
          extraText: duration.estimated.percentile
            ? `同类百分位 ${duration.estimated.percentile}`
            : '',
        }),
      );
    }
    els.durationDialogCards.replaceChildren(cards);
    const history = Array.isArray(duration.history) ? duration.history : [];
    els.durationHistorySection.hidden = history.length === 0;
    els.durationHistoryList.replaceChildren();
    if (history.length) {
      const fragment = document.createDocumentFragment();
      for (const item of history) {
        const li = el('li', 'duration-history-item');
        li.append(
          el('span', 'duration-history-date', item.date),
          el('span', 'duration-history-value', formatDurationYears(item.value)),
        );
        if (isNum(item.rank) && isNum(item.total)) {
          li.append(
            el(
              'span',
              'duration-history-rank',
              `同类排名 ${formatPlain(item.rank, 0)}/${formatPlain(item.total, 0)}`,
            ),
          );
        }
        fragment.append(li);
      }
      els.durationHistoryList.replaceChildren(fragment);
    }
    if (!els.durationDialog.open) els.durationDialog.showModal();
  }

  function formatStockQuoteTime(value) {
    const text = String(value || '').trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(text);
    return match ? `${match[2]}-${match[3]} ${match[4]}:${match[5]}` : text;
  }

  function setTopStocksQuoteStatus(text, state) {
    els.topStocksStatus.textContent = text || '';
    els.topStocksStatus.classList.toggle('is-error', state === 'error');
    els.topStocksStatus.classList.toggle('is-ready', state === 'ready');
  }

  function stopTopStocksQuotes({ clearStatus = false } = {}) {
    topStocksQuoteSeq += 1;
    if (topStocksQuoteController) {
      topStocksQuoteController.abort();
      topStocksQuoteController = null;
    }
    if (topStocksQuoteTimer !== null) {
      window.clearTimeout(topStocksQuoteTimer);
      topStocksQuoteTimer = null;
    }
    els.topStocksList.setAttribute('aria-busy', 'false');
    if (clearStatus) setTopStocksQuoteStatus('');
  }

  function applyTopStockQuotes(quotes) {
    let missing = 0;
    let time = null;
    for (const cell of els.topStocksList.querySelectorAll('[data-top-stock-quote]')) {
      const quote = quotes.get(cell.dataset.topStockQuote);
      const rawPct = quote?.changePct;
      const pct =
        rawPct === null || rawPct === undefined || rawPct === ''
          ? NaN
          : Number(rawPct);
      if (Number.isFinite(pct)) {
        cell.textContent = formatPercent(pct);
        cell.className = `top-stock-quote ${trend(pct)}`;
        cell.title = [quote.time, quote.name].filter(Boolean).join(' · ') || '实时涨跌';
        if (!time && quote.time) time = quote.time;
      } else {
        missing += 1;
        cell.textContent = '—';
        cell.className = 'top-stock-quote is-missing';
        cell.title = '暂无实时行情';
      }
    }
    return { missing, time };
  }

  function describeTopStockQuotes(info) {
    const updated = info.time
      ? `实时涨跌已更新 · ${formatStockQuoteTime(info.time)}`
      : '暂无实时行情';
    if (!info.missing) return updated;
    if (!info.time) return `${info.missing} 只股票暂无实时行情`;
    return `${updated}，${info.missing} 只暂无行情`;
  }

  async function fetchTopStockQuotes(codes, seq) {
    const validCodes = codes.filter((code) => /^\d{5,6}$/.test(code));
    if (!validCodes.length) {
      const info = applyTopStockQuotes(new Map());
      setTopStocksQuoteStatus(describeTopStockQuotes(info), 'ready');
      els.topStocksList.setAttribute('aria-busy', 'false');
      return;
    }
    const controller = new AbortController();
    topStocksQuoteController = controller;
    const signal =
      typeof AbortSignal.any === 'function' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.any([controller.signal, AbortSignal.timeout(15000)])
        : controller.signal;
    const query = new URLSearchParams({ codes: validCodes.join(',') }).toString();
    try {
      const response = await fetch(`/api/stocks?${query}`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
        signal,
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* 非 JSON 响应在下面统一报错 */
      }
      if (seq !== topStocksQuoteSeq || els.topStocks.hidden) return;
      if (!response.ok) {
        throw new Error(data?.error || `实时涨跌加载失败（HTTP ${response.status}）`);
      }
      const quotes = new Map();
      for (const quote of Array.isArray(data?.quotes) ? data.quotes : []) {
        if (quote && quote.code) quotes.set(String(quote.code), quote);
      }
      const info = applyTopStockQuotes(quotes);
      topStocksQuoteCache = {
        key: topStocksQuoteCodes.slice().sort().join(','),
        at: Date.now(),
        quotes,
        time: info.time,
        missing: info.missing,
      };
      setTopStocksQuoteStatus(describeTopStockQuotes(info), 'ready');
    } catch (err) {
      if (seq !== topStocksQuoteSeq || err?.name === 'AbortError') return;
      applyTopStockQuotes(new Map());
      setTopStocksQuoteStatus('实时涨跌获取失败，请稍后重试', 'error');
    } finally {
      if (topStocksQuoteController === controller) topStocksQuoteController = null;
      if (seq === topStocksQuoteSeq) {
        els.topStocksList.setAttribute('aria-busy', 'false');
      }
    }
  }

  function scheduleTopStocksQuotes(codes, { force = false } = {}) {
    stopTopStocksQuotes();
    topStocksQuoteCodes = codes.slice();
    const key = topStocksQuoteCodes.slice().sort().join(',');
    if (
      !force &&
      topStocksQuoteCache.key === key &&
      Date.now() - topStocksQuoteCache.at < 30 * 1000
    ) {
      const info = applyTopStockQuotes(topStocksQuoteCache.quotes);
      setTopStocksQuoteStatus(
        describeTopStockQuotes({
          missing: info.missing,
          time: topStocksQuoteCache.time,
        }),
        'ready',
      );
      return;
    }
    setTopStocksQuoteStatus('正在获取实时涨跌…', 'loading');
    els.topStocksList.setAttribute('aria-busy', 'true');
    const seq = topStocksQuoteSeq;
    topStocksQuoteTimer = window.setTimeout(() => {
      topStocksQuoteTimer = null;
      void fetchTopStockQuotes(topStocksQuoteCodes.slice(), seq);
    }, 140);
  }

  function refreshTopStocksQuotes({ force = false } = {}) {
    if (els.topStocks.hidden || !topStocksQuoteCodes.length) return;
    scheduleTopStocksQuotes(topStocksQuoteCodes, { force });
  }

  function makeTopStockItem(item, index) {
    const li = el('li', 'top-stock-entry');
    const card = el('button', 'top-stock-item');
    card.type = 'button';
    card.dataset.topStockCode = item.code;
    card.dataset.topStockName = item.name || item.code;
    const selected = state.stockFilter?.code === item.code;
    card.setAttribute('aria-pressed', String(selected));
    card.title = selected
      ? '再次点击取消按该重仓股票筛选'
      : '点击筛选持有该重仓股票的基金';
    const line = el('div', 'top-stock-line');
    const rank = el('span', 'top-stock-rank', String(index + 1));
    rank.setAttribute('aria-hidden', 'true');
    line.append(
      rank,
      el('strong', 'top-stock-name', item.name || item.code),
    );
    const quote = /^\d{5,6}$/.test(item.code)
      ? el('span', 'top-stock-quote is-loading', '…')
      : el('span', 'top-stock-quote is-missing', '—');
    if (/^\d{5,6}$/.test(item.code)) quote.dataset.topStockQuote = item.code;
    quote.title = /^\d{5,6}$/.test(item.code) ? '实时涨跌' : '暂无实时行情';
    line.append(quote);
    const sub = el('div', 'top-stock-sub');
    const codeText = item.industry ? `${item.code} · ${item.industry}` : item.code;
    sub.append(el('span', 'top-stock-code', codeText));
    const weight = el(
      'span',
      'top-stock-weight',
      `合计 ${formatUnsignedPercent(item.weight)}`,
    );
    weight.title = `${item.funds} 只基金重仓该股，合计占净值比 ${formatUnsignedPercent(
      item.weight,
    )}`;
    sub.append(weight, el('span', 'top-stock-funds', `${item.funds} 只`));
    card.append(line, sub);
    li.append(card);
    return li;
  }

  function hideTopStocks() {
    els.topStocks.hidden = true;
    els.topStocksMeta.textContent = '';
    els.topStocksList.replaceChildren();
    els.topStocksEmpty.hidden = true;
    stopTopStocksQuotes({ clearStatus: true });
  }

  function renderTopStocks() {
    const stockRows = getFilteredRows({ ignoreStockFilter: true }).filter(
      (row) => categoryOf(row) === 'stock',
    );
    const aggregator =
      typeof FundTopStocks === 'object' && FundTopStocks ? FundTopStocks : null;
    const scoped = state.category === 'stock' || hasActiveFilters();
    if (!aggregator || !scoped || !stockRows.length) {
      hideTopStocks();
      return;
    }
    const result = aggregator.aggregateTopStocks(stockRows, 10);
    const matchedStockRows = state.stockFilter
      ? getFilteredRows().filter((row) => categoryOf(row) === 'stock')
      : stockRows;
    stopTopStocksQuotes({ clearStatus: true });
    els.topStocks.hidden = false;
    const meta = [
      state.stockFilter
        ? `来源 ${stockRows.length} 只股基`
        : `当前筛选 ${stockRows.length} 只股基`,
      `${result.fundsWithHoldings} 只有重仓数据`,
    ];
    if (state.stockFilter) {
      meta.push(`其中 ${matchedStockRows.length} 只持有该股`);
    }
    if (result.uniqueCount) meta.push(`共 ${result.uniqueCount} 只重仓股票`);
    if (result.reportDates.length === 1) {
      meta.push(`报告期 ${result.reportDates[0]}`);
    } else if (result.reportDates.length > 1) {
      meta.push(
        `报告期 ${result.reportDates[0]} 至 ${
          result.reportDates[result.reportDates.length - 1]
        }`,
      );
    }
    meta.push('按合计占净值比排序');
    meta.push('点击股票可筛选持有基金');
    els.topStocksMeta.textContent = meta.join(' · ');
    els.topStocksList.replaceChildren();
    if (!result.items.length) {
      els.topStocksEmpty.hidden = false;
      els.topStocksEmpty.textContent = '当前筛选的股基暂无重仓股票数据。';
      setTopStocksQuoteStatus('');
      return;
    }
    els.topStocksEmpty.hidden = true;
    const fragment = document.createDocumentFragment();
    for (const [index, item] of result.items.entries()) {
      fragment.append(makeTopStockItem(item, index));
    }
    els.topStocksList.replaceChildren(fragment);
    scheduleTopStocksQuotes(result.items.map((item) => item.code));
  }

  function compareSeries(row, mode) {
    const series = mode === 'daily' ? row.dailyGrowth : row.monthlyGrowth;
    return Array.isArray(series) ? series : [];
  }

  function compareValue(row, key, mode) {
    const item = compareSeries(row, mode).find((entry) =>
      mode === 'daily' ? entry.date === key : entry.month === key,
    );
    return item && isNum(item.pct) ? item.pct : null;
  }

  function compareTabFor(mode) {
    return mode === 'daily' ? els.compareTabDaily : els.compareTabMonthly;
  }

  function setCompareTab(mode, { focus = false } = {}) {
    const dailyActive = mode === 'daily';
    for (const [button, active] of [
      [els.compareTabDaily, dailyActive],
      [els.compareTabMonthly, !dailyActive],
    ]) {
      button.setAttribute('aria-selected', String(active));
      button.tabIndex = active ? 0 : -1;
    }
    els.comparePanels.daily.panel.hidden = !dailyActive;
    els.comparePanels.monthly.panel.hidden = dailyActive;
    if (focus) compareTabFor(mode).focus();
  }

  function applyCompareMode(mode, { focus = false } = {}) {
    const rows = selectedRows();
    const columns = new Set();
    for (const row of rows) {
      for (const item of compareSeries(row, mode)) {
        const key = mode === 'daily' ? item.date : item.month;
        if (key) columns.add(key);
      }
    }
    state.compare = {
      mode,
      columns: [...columns].sort().reverse(),
      fundOrder: rows.map((row) => row.code),
      sortKey: null,
      direction: -1,
    };
    for (const table of els.compareDialog.querySelectorAll('.compare-table')) {
      table.style.minInlineSize = `${78 + rows.length * 120}px`;
    }
    const desiredWidth = 78 + rows.length * 138 + 48;
    els.compareDialog.style.inlineSize = `min(${Math.min(
      1180,
      Math.max(400, desiredWidth),
    )}px, calc(100vw - 28px))`;
    els.compareDialogMeta.textContent = `已选 ${rows.length} 只基金 · 点击左侧${
      mode === 'daily' ? '日期' : '月份'
    }排列基金`;
    setCompareTab(mode);
    renderCompareDialog();
    if (focus) compareTabFor(mode).focus();
  }

  function openCompareDialog(mode) {
    const rows = selectedRows();
    if (rows.length < 2) {
      showMessage('请先点击基金行选择至少 2 只基金，再进行对比。', 'info');
      return;
    }
    const nextMode = mode === 'monthly' ? 'monthly' : 'daily';
    applyCompareMode(nextMode);
    if (!els.compareDialog.open) els.compareDialog.showModal();
    compareTabFor(nextMode).focus();
  }

  function renderCompareDialog() {
    const { mode, columns, fundOrder, sortKey, direction } = state.compare;
    const ui = els.comparePanels[mode];
    const rowsByCode = new Map(selectedRows().map((row) => [row.code, row]));
    const funds = fundOrder
      .map((code) => rowsByCode.get(code))
      .filter(Boolean);

    ui.empty.hidden = true;
    ui.wrap.hidden = columns.length === 0 || funds.length === 0;
    if (!columns.length || !funds.length) {
      ui.empty.hidden = false;
      ui.empty.textContent = '所选基金没有可对比的历史涨跌幅数据。';
      ui.head.replaceChildren();
      ui.body.replaceChildren();
      ui.panel.tabIndex = 0;
      return;
    }
    ui.panel.removeAttribute('tabindex');

    const headRow = el('tr');
    const corner = el('th', 'compare-date-head compare-corner', '日期');
    corner.scope = 'col';
    headRow.append(corner);
    for (const fund of funds) {
      const th = el('th', 'compare-fund-head');
      th.scope = 'col';
      th.dataset.compareFund = fund.code;
      th.append(
        el('strong', null, fund.name || fund.code),
        el('span', 'compare-fund-code', fund.code),
      );
      headRow.append(th);
    }
    ui.head.replaceChildren(headRow);

    const body = document.createDocumentFragment();
    for (const key of columns) {
      const tr = el('tr');
      tr.dataset.compareDate = key;
      const dateCell = el('th', 'compare-date-head');
      dateCell.scope = 'row';
      const active = sortKey === key;
      const button = el(
        'button',
        `sort-btn compare-sort-btn${active ? ' is-sorted' : ''}`,
        mode === 'daily' ? key.slice(5) : key,
      );
      button.type = 'button';
      button.dataset.compareSortDate = key;
      button.setAttribute('aria-pressed', String(active));
      if (active) {
        button.dataset.direction = direction === 1 ? 'ascending' : 'descending';
      }
      button.title =
        mode === 'daily'
          ? `按 ${key} 日涨跌幅排列基金`
          : `按 ${key} 月度涨跌幅排列基金`;
      dateCell.append(button);
      tr.append(dateCell);

      for (const fund of funds) {
        const value = compareValue(fund, key, mode);
        const td = el(
          'td',
          `compare-value ${trend(value)}`,
          value === null ? '—' : formatPercent(value),
        );
        td.dataset.compareFund = fund.code;
        td.title =
          value === null ? `${key} 无数据` : `${key} ${formatPercent(value)}`;
        tr.append(td);
      }
      body.append(tr);
    }
    ui.body.replaceChildren(body);
  }

  function reorderCompareColumns(key, direction) {
    const { mode } = state.compare;
    const ui = els.comparePanels[mode];
    const rows = selectedRows().slice().sort((a, b) => {
      const va = compareValue(a, key, mode);
      const vb = compareValue(b, key, mode);
      if (va === null && vb === null) return a.code.localeCompare(b.code);
      if (va === null) return 1;
      if (vb === null) return -1;
      return (va - vb) * direction;
    });
    const order = rows.map((row) => row.code);
    state.compare.fundOrder = order;

    const headerRow = ui.head.querySelector('tr');
    const headerCells = new Map(
      [...headerRow.querySelectorAll('th[data-compare-fund]')].map((th) => [
        th.dataset.compareFund,
        th,
      ]),
    );
    const headFragment = document.createDocumentFragment();
    for (const code of order) {
      const th = headerCells.get(code);
      if (th) headFragment.append(th);
    }
    headerRow.append(headFragment);

    for (const tr of ui.body.querySelectorAll('tr[data-compare-date]')) {
      const cells = new Map(
        [...tr.querySelectorAll('td[data-compare-fund]')].map((td) => [
          td.dataset.compareFund,
          td,
        ]),
      );
      const rowFragment = document.createDocumentFragment();
      for (const code of order) {
        const td = cells.get(code);
        if (td) rowFragment.append(td);
      }
      tr.append(rowFragment);
    }

    for (const button of ui.body.querySelectorAll(
      'button[data-compare-sort-date]',
    )) {
      const active = button.dataset.compareSortDate === key;
      button.classList.toggle('is-sorted', active);
      button.setAttribute('aria-pressed', String(active));
      if (active) {
        button.dataset.direction = direction === 1 ? 'ascending' : 'descending';
      } else {
        delete button.dataset.direction;
      }
    }
    const label = mode === 'daily' ? key.slice(5) : key;
    els.compareDialogMeta.textContent = `已选 ${rows.length} 只基金 · 按 ${label} ${
      direction === 1 ? '升序' : '降序'
    }排列`;
  }

  function noteDialogRow() {
    return state.rows.find((row) => row.code === els.noteDialog.dataset.code) || null;
  }

  function updateNoteCount() {
    els.noteCount.textContent = `${els.noteText.value.length} / 1000`;
  }

  function showNoteDialog(code) {
    hideTradePreview();
    const row = state.rows.find((item) => item.code === code);
    if (!row) return;
    els.noteDialog.dataset.code = code;
    els.noteDialogTitle.textContent = row.name || `基金 ${row.code}`;
    els.noteDialogMeta.textContent = [row.code, row.type, row.company]
      .filter(Boolean)
      .join(' · ');
    els.noteText.value = typeof row.note === 'string' ? row.note : '';
    els.noteDelete.hidden = !els.noteText.value;
    els.noteDelete.disabled = false;
    els.noteSave.disabled = false;
    els.noteSave.textContent = '保存备注';
    els.noteMessage.textContent = '';
    updateNoteCount();
    if (!els.noteDialog.open) els.noteDialog.showModal();
    window.setTimeout(() => {
      if (!els.noteDialog.open) return;
      els.noteText.focus();
      els.noteText.setSelectionRange(els.noteText.value.length, els.noteText.value.length);
    }, 0);
  }

  async function saveNote({ remove = false } = {}) {
    const row = noteDialogRow();
    if (!row || els.noteSave.disabled) return;
    const note = remove ? '' : els.noteText.value.trim();
    els.noteSave.disabled = true;
    els.noteDelete.disabled = true;
    const label = els.noteSave.textContent;
    els.noteSave.textContent = '保存中…';
    els.noteMessage.textContent = '';
    try {
      const response = await fetch(`/api/notes/${encodeURIComponent(row.code)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ note }),
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* ignore */
      }
      if (!response.ok) throw new Error(data?.error || `保存备注失败（HTTP ${response.status}）`);
      row.note = data?.note || null;
      els.noteDialog.close();
      renderTable();
      renderSummary();
      showMessage(row.note ? '备注已保存。' : '备注已删除。', 'success');
    } catch (err) {
      els.noteMessage.textContent = err.message || '保存备注失败，请稍后重试。';
      els.noteSave.disabled = false;
      els.noteDelete.disabled = false;
      els.noteSave.textContent = label;
    }
  }

  function sectorDialogRow() {
    return (
      state.rows.find(
        (row) => row.code === els.sectorDialog.dataset.code,
      ) || null
    );
  }

  function showSectorDialog(code) {
    hideTradePreview();
    const row = state.rows.find((item) => item.code === code);
    if (!row || categoryOf(row) !== 'stock') return;
    els.sectorDialog.dataset.code = code;
    els.sectorDialogTitle.textContent = row.name || `基金 ${row.code}`;
    els.sectorDialogMeta.textContent = [row.code, row.type, row.company]
      .filter(Boolean)
      .join(' · ');

    const autoMatch = sectorMatch({ ...row, sectorOverride: null });
    const autoLabel = autoMatch.theme?.label || '其他股基';
    const autoBasis = sectorBasisText(autoMatch);
    const manual = String(row.sectorOverride || '').trim();
    let selected = '';
    let manualLabel = '';
    if (manual === 'other' || manual === '其他股基') {
      selected = 'other';
      manualLabel = '其他股基';
    } else if (manual) {
      const manualTheme = SECTOR_DEFS.find(
        (theme) => theme.id === manual || theme.label === manual,
      );
      if (manualTheme) {
        selected = manualTheme.id;
        manualLabel = manualTheme.label;
      }
    }

    const options = document.createDocumentFragment();
    const autoOption = el('option', null, `自动归类（${autoLabel}）`);
    autoOption.value = '';
    options.append(autoOption);
    for (const theme of SECTOR_DEFS) {
      const option = el('option', null, theme.label);
      option.value = theme.id;
      options.append(option);
    }
    const otherOption = el('option', null, '其他股基（强制兜底）');
    otherOption.value = 'other';
    options.append(otherOption);
    els.sectorSelect.replaceChildren(options);
    els.sectorSelect.value = selected;

    if (manualLabel) {
      els.sectorDialogHint.textContent = `当前手动指定为「${manualLabel}」。自动规则会归为「${autoLabel}」（${autoBasis}）；选择“自动归类”可恢复。`;
    } else if (manual) {
      els.sectorDialogHint.textContent = `当前手动值「${manual}」无法识别，已回退到自动规则「${autoLabel}」（${autoBasis}）。`;
    } else {
      els.sectorDialogHint.textContent = `当前为自动归类「${autoLabel}」（${autoBasis}）。手动选择后将优先于自动规则。`;
    }
    els.sectorMessage.textContent = '';
    els.sectorSave.disabled = false;
    els.sectorSave.textContent = '保存设置';
    els.sectorSelect.disabled = false;
    els.sectorCancel.disabled = false;
    els.sectorDialogClose.disabled = false;
    if (!els.sectorDialog.open) els.sectorDialog.showModal();
    window.setTimeout(() => {
      if (els.sectorDialog.open) els.sectorSelect.focus();
    }, 0);
  }

  async function saveSector() {
    const row = sectorDialogRow();
    if (!row || els.sectorSave.disabled) return;
    const sector = els.sectorSelect.value;
    const label = els.sectorSave.textContent;
    els.sectorSave.disabled = true;
    els.sectorSelect.disabled = true;
    els.sectorCancel.disabled = true;
    els.sectorDialogClose.disabled = true;
    els.sectorSave.textContent = '保存中…';
    els.sectorMessage.textContent = '';
    try {
      const response = await fetch(
        `/api/sectors/${encodeURIComponent(row.code)}`,
        {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({ sector }),
        },
      );
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* ignore */
      }
      if (!response.ok) {
        throw new Error(data?.error || `保存板块分类失败（HTTP ${response.status}）`);
      }
      row.sectorOverride = data?.sector || null;
      const savedLabel =
        row.sectorOverride === 'other' || row.sectorOverride === '其他股基'
          ? '其他股基'
          : sectorLabel(row.sectorOverride) || row.sectorOverride;
      els.sectorDialog.close();
      renderTable();
      renderSummary();
      showMessage(
        row.sectorOverride
          ? `已将板块分类设为「${savedLabel}」。`
          : '已恢复板块分类自动归类。',
        'success',
      );
    } catch (err) {
      els.sectorMessage.textContent =
        err.message || '保存板块分类失败，请稍后重试。';
    } finally {
      els.sectorSave.disabled = false;
      els.sectorSelect.disabled = false;
      els.sectorCancel.disabled = false;
      els.sectorDialogClose.disabled = false;
      els.sectorSave.textContent = label;
    }
  }

  function updateAiDialogMeta(row) {
    els.aiDialogMeta.textContent = [
      row.code,
      row.type,
      row.company,
      row.aiSummary?.reportDate ? `报告期 ${row.aiSummary.reportDate}` : 'AI 基金解读',
    ]
      .filter(Boolean)
      .join(' · ');
  }

  function renderAiDialogBody(row, { loading = false, error = '' } = {}) {
    const body = els.aiDialogBody;
    body.replaceChildren();
    if (loading) {
      body.append(el('p', 'ai-summary-loading', '正在加载 AI 基金解读…'));
      return;
    }
    if (row.aiSummary?.text) {
      body.append(el('p', 'ai-summary-text', row.aiSummary.text));
      return;
    }
    body.append(el('p', 'ai-summary-empty', error || '暂无该基金的 AI 摘要。'));
  }

  function renderAiDialogThemes(row) {
    const themes = Array.isArray(row.relatedThemes) ? row.relatedThemes : [];
    els.aiDialogThemes.replaceChildren();
    if (!themes.length) {
      els.aiDialogThemes.hidden = true;
      return;
    }
    const chips = makeThemeChips(themes, 'ai-theme-chips', { interactive: false });
    els.aiDialogThemes.replaceChildren(...chips.children);
    els.aiDialogThemes.hidden = false;
  }

  let aiDialogCode = null;

  async function showAiDialog(code) {
    hideTradePreview();
    const row = state.rows.find((item) => item.code === code);
    if (!row) return;
    aiDialogCode = code;
    els.aiDialogTitle.textContent = row.name || `基金 ${row.code}`;
    updateAiDialogMeta(row);
    renderAiDialogThemes(row);
    renderAiDialogBody(row);
    if (!els.aiDialog.open) els.aiDialog.showModal();

    // 已有摘要或正在加载时不重复请求。
    if (row.aiSummary?.text || row.aiLoading) return;
    row.aiLoading = true;
    renderAiDialogBody(row, { loading: true });
    try {
      const response = await fetch(`/api/funds/${encodeURIComponent(code)}/ai`, {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      let data = null;
      try {
        data = await response.json();
      } catch {
        /* 非 JSON 响应在下面统一报错 */
      }
      if (!response.ok) {
        throw new Error(data?.error || `AI 摘要加载失败（HTTP ${response.status}）`);
      }
      row.aiSummary = data?.aiSummary || null;
      if (aiDialogCode === code) {
        updateAiDialogMeta(row);
        renderAiDialogBody(row);
      }
      const button = els.tbody.querySelector(`button[data-ai-code="${CSS.escape(code)}"]`);
      if (button) {
        button.title = row.aiSummary?.reportDate
          ? `AI 秒懂基金（报告期 ${row.aiSummary.reportDate}）`
          : 'AI 秒懂基金';
      }
    } catch (err) {
      if (aiDialogCode === code) {
        renderAiDialogBody(row, {
          error: `${err.message || '网络错误'}，可关闭后重试。`,
        });
      }
    } finally {
      row.aiLoading = false;
    }
  }

  function showValuationDialog(code) {
    hideTradePreview();
    const row = state.rows.find((item) => item.code === code);
    if (!row) return;
    const valuation = row.sinaValuation;
    els.valuationDialogTitle.textContent = row.name || `基金 ${row.code}`;
    els.valuationDialogMeta.textContent = [
      row.code,
      valuation ? `${formatValuationTime(valuation)} 估值` : null,
      isNum(valuation?.changePct) ? `估值涨跌 ${formatPercent(valuation.changePct)}` : null,
    ]
      .filter(Boolean)
      .join(' · ');

    const chart = els.valuationChart;
    chart.hidden = true;
    chart.alt = `${row.name || row.code} 新浪基金估值分时走势图`;
    els.valuationChartStatus.textContent = '正在加载新浪估值走势图…';
    els.valuationChartStatus.className = 'valuation-chart-status';
    chart.src = `https://image.sinajs.cn/newchart/v5/fundpre/min_s/${encodeURIComponent(row.code)}.gif?t=${Date.now()}`;
    if (!els.valuationDialog.open) els.valuationDialog.showModal();
  }

  function showGrowthDialog(code) {
    const row = findGrowthRow(code);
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
    resetGrowthPerformance(row.code);

    updateGrowthDialogTitle(row.name || `基金 ${row.code}`, {
      trade: row.trade,
      restricted: isPurchaseRestricted(row),
    });
    els.growthDialogMeta.textContent = [row.code, row.type, row.company]
      .filter(Boolean)
      .join(' · ');
    renderGrowthSummary(row);
    renderMonthlyGrowthTable(row);
    renderPeriodComparison(row);
    renderGrowthHoldingInfo(row);
    renderGrowthTradeInfo(row);
    hideGrowthLoadMessage();
    els.growthTabDaily.disabled = Boolean(row.isMoneyFund);
    els.growthTabMonthly.disabled = false;
    els.growthTabPeriod.disabled = false;
    els.growthTabHoldings.disabled = false;
    els.growthTabTrade.disabled = false;
    els.growthTabs.hidden = false;

    if (row.isMoneyFund) {
      els.growthTableBody.replaceChildren();
      els.growthTableTitle.textContent = '每日涨跌幅';
      els.growthCount.textContent = '货币基金不适用日涨跌幅口径';
      els.growthLoadMore.hidden = true;
    } else {
      els.growthTableTitle.textContent = '每日涨跌幅';
      if (rows.length) {
        renderGrowthTable();
      } else {
        els.growthTableBody.replaceChildren();
        els.growthTableTitle.textContent = '每日涨跌幅';
        els.growthCount.textContent = '暂无历史日涨跌幅数据';
        els.growthLoadMore.hidden = true;
      }
    }

    setGrowthTab(row.isMoneyFund ? 'monthly' : 'daily');
    if (!els.growthDialog.open) els.growthDialog.showModal();
  }

  function findGrowthRow(code) {
    return (
      state.rows.find((item) => item.code === code) ||
      state.growthDetailRows.get(code) ||
      null
    );
  }

  function showGrowthDetailPending(detail) {
    const growth = {
      code: detail.code,
      pageSize: 30,
      page: 1,
      totalCount: 0,
      hasMore: false,
      loading: false,
      rows: [],
    };
    state.growth = growth;
    resetGrowthPerformance(detail.code);

    updateGrowthDialogTitle(detail.name || `基金 ${detail.code}`, {
      showStatus: false,
    });
    els.growthDialogMeta.textContent = [detail.code, detail.type, detail.company]
      .filter(Boolean)
      .join(' · ');
    const status = el('p', 'growth-detail-status', '正在加载涨幅、持仓与交易信息…');
    status.setAttribute('role', 'status');
    els.growthDialogSummary.replaceChildren(status);
    els.growthTabs.hidden = true;
    for (const tab of [
      els.growthTabDaily,
      els.growthTabMonthly,
      els.growthTabPeriod,
      els.growthTabHoldings,
      els.growthTabTrade,
    ]) {
      tab.disabled = true;
      tab.setAttribute('aria-selected', 'false');
      tab.setAttribute('tabindex', '-1');
      tab.classList.remove('is-active');
    }
    els.growthTableSection.hidden = true;
    els.growthMonthlySection.hidden = true;
    els.growthPeriodSection.hidden = true;
    els.growthHoldingsSection.hidden = true;
    els.growthTradeSection.hidden = true;
    els.growthTableTitle.textContent = '每日涨跌幅';
    els.growthTableBody.replaceChildren();
    els.growthMonthlyBody.replaceChildren();
    els.growthPeriodBody.replaceChildren();
    els.growthHoldingsContent.replaceChildren();
    els.growthTradeContent.replaceChildren();
    els.growthCount.textContent = '';
    els.growthLoadMore.hidden = true;
    els.growthLoadMore.disabled = true;
    hideGrowthLoadMessage();
    els.growthDialogNote.textContent = '';
    if (!els.growthDialog.open) els.growthDialog.showModal();
    return growth;
  }

  function showGrowthDetailError(growth, detail, message) {
    if (!els.growthDialog.open || state.growth !== growth) return;
    const status = el('p', 'growth-detail-status is-error', message);
    status.setAttribute('role', 'alert');
    const retry = el('button', 'btn growth-detail-retry', '重试');
    retry.type = 'button';
    retry.addEventListener('click', () => {
      void loadGrowthDetail(detail);
    });
    els.growthDialogSummary.replaceChildren(status, retry);
  }

  async function loadGrowthDetail(detail) {
    const code = detail.code;
    const growth = showGrowthDetailPending(detail);
    let request = growthDetailRequests.get(code);
    if (!request) {
      request = (async () => {
        const response = await fetch(`/api/funds?codes=${encodeURIComponent(code)}`, {
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        let data = null;
        try {
          data = await response.json();
        } catch {
          /* 非 JSON 响应在下面统一报错 */
        }
        if (!response.ok) {
          throw new Error(data?.error || `加载失败（HTTP ${response.status}）`);
        }
        const row = Array.isArray(data?.rows)
          ? data.rows.find((item) => item && item.code === code)
          : null;
        if (!row) throw new Error('未找到该基金的涨幅数据');
        return row;
      })();
      growthDetailRequests.set(code, request);
      request
        .finally(() => {
          if (growthDetailRequests.get(code) === request) growthDetailRequests.delete(code);
        })
        .catch(() => {});
    }

    try {
      const row = await request;
      const merged = {
        ...row,
        name: row.name || detail.name || null,
        type: row.type || detail.type || null,
        company: row.company || detail.company || null,
      };
      state.growthDetailRows.set(code, merged);
      if (state.growth === growth && els.growthDialog.open) {
        showGrowthDialog(code);
      }
    } catch (err) {
      const reason = err instanceof TypeError ? '网络错误，请稍后重试' : err?.message;
      showGrowthDetailError(growth, detail, `加载失败：${reason || '网络错误，请稍后重试'}`);
    }
  }

  function openRankFundGrowth(detail) {
    const code = typeof detail?.code === 'string' ? detail.code.trim() : '';
    if (!/^\d{6}$/.test(code)) return;
    const fallback = {
      code,
      name: typeof detail.name === 'string' ? detail.name.trim() : '',
      type: typeof detail.type === 'string' ? detail.type.trim() : '',
      company: typeof detail.company === 'string' ? detail.company.trim() : '',
    };
    const existing =
      state.rows.find((item) => item.code === code) || state.growthDetailRows.get(code);
    if (existing) {
      showGrowthDialog(code);
      return;
    }
    void loadGrowthDetail(fallback);
  }

  // ---------------------------------------------------------------------------
  // 加载与刷新
  // ---------------------------------------------------------------------------

  async function loadFunds({ refresh = false, check = false, silent = false } = {}) {
    if (state.loading) return;
    if (
      silent &&
      (document.visibilityState !== 'visible' ||
        document.querySelector('dialog[open]') ||
        !els.rowMenu.hidden ||
        els.table.contains(document.activeElement) ||
        !state.rows.length)
    ) {
      return;
    }
    state.loading = true;
    if (!silent) {
      setLoadingUi(true);
      setStatus(
        refresh
          ? '正在强制刷新全部数据…'
          : check
            ? '正在检查净值更新…'
            : '正在加载基金数据…',
        'loading',
      );
    }
    if (!state.rows.length && !silent) {
      els.tableSub.textContent = '正在加载基金数据…';
      renderSkeleton();
    }

    try {
      const query = refresh ? '?refresh=1' : check ? '?check=1' : '';
      const response = await fetch(`/api/funds${query}`, {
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
      const availableCodes = new Set(state.rows.map((row) => row.code));
      for (const code of [...state.selectedCodes]) {
        if (!availableCodes.has(code)) state.selectedCodes.delete(code);
      }
      state.lastUpdated = data.generatedAt ? new Date(data.generatedAt) : new Date();
      renderTable();
      renderSummary();
      const meta = data.meta || {};
      const checked = Number(meta.checked || state.rows.length);
      const errors = Array.isArray(meta.errors) ? meta.errors.length : 0;
      const partialCount = Array.isArray(meta.partial) ? meta.partial.length : 0;
      const incomplete = Math.max(errors, partialCount);
      const finalized =
        checked > 0 &&
        (Number(meta.fromCache || 0) >= checked ||
          (Array.isArray(meta.fullyRefreshed) && meta.fullyRefreshed.length >= checked));
      scheduleNavAutoRefresh({ finalized });
      if (silent) {
        setStatus(
          incomplete
            ? `自动更新 ${formatStamp(state.lastUpdated)}，${incomplete} 只部分数据未更新`
            : `自动更新 ${formatStamp(state.lastUpdated)}`,
          incomplete ? 'error' : 'ok',
        );
      } else if (check) {
        const updated = Array.isArray(meta.navUpdated) ? meta.navUpdated.length : 0;
        const fromCache = Number(meta.fromCache || 0);
        if (updated) {
          showMessage(
            `已检查 ${checked} 只基金，${updated} 只净值有更新，已同步刷新${incomplete ? `；${incomplete} 只部分数据未更新，已保留可用数据` : ''}。`,
            incomplete ? 'error' : 'info',
          );
          setStatus(
            `检查完成，${updated} 只基金有更新${incomplete ? `，${incomplete} 只部分数据未更新` : ''}`,
            incomplete ? 'error' : 'ok',
          );
        } else {
          showMessage(
            fromCache === checked
              ? `已检查 ${checked} 只基金，全部已是最新缓存，未重新请求上游。`
              : `已检查 ${checked} 只基金，暂无净值更新（${Math.max(
                  0,
                  checked - fromCache,
                )} 只检查了上游）${incomplete ? `；${incomplete} 只部分数据未更新` : ''}。`,
            incomplete ? 'error' : 'info',
          );
          setStatus(
            fromCache === checked
              ? '全部已是最新缓存'
              : `检查完成，暂无净值更新${incomplete ? `，${incomplete} 只部分数据未更新` : ''}`,
            incomplete ? 'error' : 'ok',
          );
        }
      } else {
        if (refresh) {
          showMessage(
            incomplete
              ? `已强制刷新 ${checked} 只基金，其中 ${incomplete} 只部分数据未更新，已保留可用数据。`
              : `已强制刷新 ${checked} 只基金的全部上游数据。`,
            incomplete ? 'error' : 'info',
          );
        }
        setStatus(
          `已${refresh ? '强制刷新' : '更新'} ${formatStamp(state.lastUpdated)}${
            incomplete ? `，${incomplete} 只部分数据未更新` : ''
          }`,
          incomplete ? 'error' : 'ok',
        );
      }
    } catch (err) {
      if (!silent) {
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
          showMessage(
            `${check ? '检查更新' : '刷新数据'}失败：${err.message || '网络错误'}`,
            'error',
          );
        }
      }
      scheduleNavAutoRefresh({ finalized: false });
      if (!silent) setStatus('加载失败', 'error');
    } finally {
      state.loading = false;
      if (!silent) setLoadingUi(false);
      flushPendingExternalWatchlistReload();
    }
  }

  function flushPendingExternalWatchlistReload() {
    if (!pendingExternalWatchlistReload) return;
    pendingExternalWatchlistReload = false;
    loadFunds({ check: true });
  }

  async function refreshSelectedFunds({ refresh = false } = {}) {
    if (state.loading) return;
    const codes = selectedRows().map((row) => row.code);
    if (!codes.length) return;
    const requestedCodes = new Set(codes);
    const label = refresh ? '强制刷新' : '检查刷新';
    state.loading = true;
    setLoadingUi(true);
    setStatus(`正在${label} ${codes.length} 只已选基金…`, 'loading');

    try {
      const query = new URLSearchParams({ codes: codes.join(',') });
      query.set(refresh ? 'refresh' : 'check', '1');
      const response = await fetch(`/api/funds?${query.toString()}`, {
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

      const updatedByCode = new Map(
        data.rows
          .filter((row) => requestedCodes.has(row?.code))
          .map((row) => [row.code, row]),
      );
      state.rows = state.rows.map((row) => updatedByCode.get(row.code) || row);
      const activeCode =
        document.activeElement?.dataset?.fundCode || null;
      renderTable();
      renderSummary();
      if (activeCode) {
        els.tbody.querySelector(`button[data-fund-code="${activeCode}"]`)?.focus();
      }

      const meta = data.meta || {};
      const checked = Number(meta.checked || codes.length);
      const errors = Array.isArray(meta.errors) ? meta.errors.length : 0;
      const partialCount = Array.isArray(meta.partial) ? meta.partial.length : 0;
      const incomplete = Math.max(errors, partialCount);
      const updated = Array.isArray(meta.navUpdated) ? meta.navUpdated.length : 0;
      const fromCache = Number(meta.fromCache || 0);
      if (refresh) {
        showMessage(
          incomplete
            ? `已强制刷新 ${checked} 只已选基金，其中 ${incomplete} 只部分数据未更新，已保留可用数据。`
            : `已强制刷新 ${checked} 只已选基金的全部上游数据。`,
          incomplete ? 'error' : 'info',
        );
        setStatus(
          `已强制刷新 ${checked} 只已选基金${incomplete ? `，${incomplete} 只部分数据未更新` : ''}`,
          incomplete ? 'error' : 'ok',
        );
      } else if (updated) {
        showMessage(
          `已检查刷新 ${checked} 只已选基金，${updated} 只净值有更新${incomplete ? `，${incomplete} 只部分数据未更新` : ''}。`,
          incomplete ? 'error' : 'info',
        );
        setStatus(
          `已检查刷新 ${checked} 只已选基金，${updated} 只有更新${incomplete ? `，${incomplete} 只部分数据未更新` : ''}`,
          incomplete ? 'error' : 'ok',
        );
      } else {
        showMessage(
          fromCache === checked
            ? `已检查刷新 ${checked} 只已选基金，全部已是最新缓存。`
            : `已检查刷新 ${checked} 只已选基金，暂无净值更新（${Math.max(
                0,
                checked - fromCache,
              )} 只检查了上游）${incomplete ? `；${incomplete} 只部分数据未更新` : ''}。`,
          incomplete ? 'error' : 'info',
        );
        setStatus(
          fromCache === checked
            ? `已选的 ${checked} 只基金已是最新缓存`
            : `检查刷新完成，暂无净值更新${incomplete ? `，${incomplete} 只部分数据未更新` : ''}`,
          incomplete ? 'error' : 'ok',
        );
      }
    } catch (err) {
      showMessage(`${label}已选基金失败：${err.message || '网络错误'}`, 'error');
      setStatus(`${label}失败`, 'error');
    } finally {
      state.loading = false;
      setLoadingUi(false);
      scheduleNavAutoRefresh({ finalized: navFinalized });
      flushPendingExternalWatchlistReload();
    }
  }

  function showRemoveDialog(code, button) {
    const row = state.rows.find((item) => item.code === code);
    if (!row) return;
    state.removeTarget = { code, button };
    els.removeDialogTitle.textContent = `移除 ${row.name || code}？`;
    els.removeDialogBody.textContent = `确定从自选中移除“${row.name || code}”（${code}）吗？该基金的购买记录、emoji 标记和备注也会一并删除，且不可恢复。`;
    if (!els.removeDialog.open) els.removeDialog.showModal();
  }

  let batchDeleteBusy = false;

  function showBatchDeleteDialog() {
    const rows = selectedRows();
    if (!rows.length) return;
    const preview = rows
      .slice(0, 4)
      .map((row) => `“${row.name || row.code}”`)
      .join('、');
    const suffix = rows.length > 4 ? ` 等 ${rows.length} 只基金` : '';
    els.batchDeleteTitle.textContent = `批量移除 ${rows.length} 只基金？`;
    els.batchDeleteBody.textContent = `确定从自选中移除${preview}${suffix}吗？这些基金的购买记录、emoji 标记和备注也会一并删除，且不可恢复。`;
    if (!els.batchDeleteDialog.open) els.batchDeleteDialog.showModal();
  }

  async function confirmBatchDelete() {
    if (batchDeleteBusy) return;
    const codes = [...state.selectedCodes];
    if (!codes.length) {
      els.batchDeleteDialog.close();
      return;
    }
    batchDeleteBusy = true;
    els.batchDeleteConfirm.disabled = true;
    els.batchDeleteCancel.disabled = true;
    els.batchDeleteDialogClose.disabled = true;
    els.batchDeleteConfirm.textContent = '正在删除…';
    try {
      const response = await fetch('/api/watchlist/batch-remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ codes }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(data?.error || `批量删除失败（HTTP ${response.status}）`);
      }
      // 以提交的代码为准清理界面：即使上次请求已部分成功、重试时 removed 为空，也不会留下过期行。
      const removedSet = new Set(codes);
      state.rows = state.rows.filter((row) => !removedSet.has(row.code));
      state.selectedCodes.clear();
      els.batchDeleteDialog.close();
      renderTable();
      renderSummary();
      showMessage(
        `已批量移除 ${codes.length} 只基金，并清理关联的购买记录、标记、备注和板块分类设置。`,
        'info',
      );
    } catch (err) {
      showMessage(`批量删除失败：${err.message || '网络错误'}`, 'error');
    } finally {
      batchDeleteBusy = false;
      els.batchDeleteConfirm.disabled = false;
      els.batchDeleteCancel.disabled = false;
      els.batchDeleteDialogClose.disabled = false;
      els.batchDeleteConfirm.textContent = '确认删除';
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
      state.selectedCodes.delete(code);
      renderTable();
      renderSummary();
      const cleared = data?.cleared || {};
      const clearedBits = [
        cleared.purchases ? '购买记录' : '',
        cleared.marks ? '标记' : '',
        cleared.note ? '备注' : '',
        cleared.sector ? '板块分类设置' : '',
      ].filter(Boolean);
      showMessage(
        `已从自选中移除 ${code}${clearedBits.length ? `，并清理${clearedBits.join('、')}` : ''}。`,
        'info',
      );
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

  // 顶部按钮始终作用于自选基金；排行列表由排行页自己的“刷新排行”按钮刷新。
  els.refreshBtn.addEventListener('click', () => loadFunds({ refresh: true }));
  els.checkBtn.addEventListener('click', () => loadFunds({ check: true }));

  els.filterInput.addEventListener('input', () => applyFilter(els.filterInput.value));

  els.categoryFilters.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-category]');
    if (!button || !els.categoryFilters.contains(button)) return;
    setCategory(button.dataset.category);
  });

  els.sectorFilters.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-sector]');
    if (!button || !els.sectorFilters.contains(button)) return;
    toggleSectorFilter(button.dataset.sector);
  });

  els.primaryThemeFilters.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-primary-theme]');
    if (!button || !els.primaryThemeFilters.contains(button)) return;
    togglePrimaryThemeFilter(button.dataset.primaryTheme);
  });

  els.topStocksList.addEventListener('click', (event) => {
    const card = event.target.closest('button[data-top-stock-code]');
    if (!card || !els.topStocksList.contains(card)) return;
    toggleStockHoldingFilter(
      card.dataset.topStockCode,
      card.dataset.topStockName,
    );
  });
  els.clearStockHoldingFilter.addEventListener('click', clearStockHoldingFilter);

  els.ownedFilter.addEventListener('click', () => {
    state.ownedOnly = !state.ownedOnly;
    state.stockFilter = null;
    renderTable();
    renderSummary();
  });

  els.markFilters.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-mark]');
    if (!button || !els.markFilters.contains(button)) return;
    toggleMarkFilter(button.dataset.mark);
  });

  els.clearMarkFilter.addEventListener('click', clearMarkFilter);

  els.themeFilterChips.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-theme-name]');
    if (!button || !els.themeFilterChips.contains(button)) return;
    toggleThemeFilter(button.dataset.themeName);
  });

  els.clearThemeFilter.addEventListener('click', clearThemeFilter);
  els.clearSelection.addEventListener('click', clearSelection);
  els.selectAllBtn.addEventListener('click', () => {
    const visibleRows = getFilteredRows();
    if (!visibleRows.length) return;
    const allVisibleSelected = visibleRows.every((row) =>
      state.selectedCodes.has(row.code),
    );
    for (const row of visibleRows) {
      if (allVisibleSelected) state.selectedCodes.delete(row.code);
      else state.selectedCodes.add(row.code);
    }
    updateSelectionUi();
  });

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

  els.tbody.addEventListener('contextmenu', (event) => {
    const row = event.target.closest('#fundBody tr');
    if (!row || !els.tbody.contains(row)) return;
    const code = row.querySelector('th.col-code')?.dataset.fundCode || '';
    if (!/^\d{6}$/.test(code || '')) return;
    event.preventDefault();
    hideTradePreview();
    openRowMenu(
      code,
      event.clientX,
      event.clientY,
      event.target.closest('button[data-fund-code]') || row,
    );
  });

  els.tbody.addEventListener('keydown', (event) => {
    if (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10')) {
      return;
    }
    const nameButton = event.target.closest('button[data-fund-code]');
    if (!nameButton) return;
    event.preventDefault();
    openRowMenu(nameButton.dataset.fundCode, 0, 0, nameButton);
  });

  els.rowMenu.addEventListener('click', (event) => {
    const code = els.rowMenu.dataset.code;
    if (!code) return;
    const selectAction = event.target.closest('button[data-row-action="select"]');
    if (selectAction) {
      closeRowMenu();
      toggleRowSelection(code);
      return;
    }
    const compareAction = event.target.closest('button[data-row-action="compare"]');
    if (compareAction) {
      closeRowMenu({ restoreFocus: true });
      openCompareDialog(state.compare.mode === 'monthly' ? 'monthly' : 'daily');
      return;
    }
    const refreshAction = event.target.closest(
      'button[data-row-action="refresh-selected"], button[data-row-action="force-refresh-selected"]',
    );
    if (refreshAction) {
      if (refreshAction.disabled) return;
      const refresh = refreshAction.dataset.rowAction === 'force-refresh-selected';
      closeRowMenu({ restoreFocus: true });
      void refreshSelectedFunds({ refresh });
      return;
    }
    const batchDeleteAction = event.target.closest(
      'button[data-row-action="batch-delete"]',
    );
    if (batchDeleteAction) {
      closeRowMenu({ restoreFocus: true });
      showBatchDeleteDialog();
      return;
    }
    const sectorAction = event.target.closest(
      'button[data-row-action="sector"]',
    );
    if (sectorAction) {
      closeRowMenu({ restoreFocus: true });
      showSectorDialog(code);
      return;
    }
    const noteAction = event.target.closest('button[data-row-action="note"]');
    if (noteAction) {
      closeRowMenu();
      showNoteDialog(code);
      return;
    }
    const markAction = event.target.closest('button[data-row-mark]');
    if (markAction) {
      const key = markAction.dataset.rowMark;
      closeRowMenu();
      toggleFundMark(code, key);
    }
  });

  els.tbody.addEventListener('click', (event) => {
    if (!event.target.closest('button, input, label, a, select, textarea')) {
      const row = event.target.closest('tr[data-fund-code]');
      if (row && els.tbody.contains(row)) {
        toggleRowSelection(row.dataset.fundCode);
        return;
      }
    }
    const noteButton = event.target.closest('button[data-note-code]');
    if (noteButton && els.tbody.contains(noteButton)) {
      showNoteDialog(noteButton.dataset.noteCode);
      return;
    }
    const themeButton = event.target.closest('button[data-theme-name]');
    if (themeButton && els.tbody.contains(themeButton)) {
      toggleThemeFilter(themeButton.dataset.themeName);
      return;
    }
    const nameButton = event.target.closest('button[data-fund-code]');
    if (nameButton && els.tbody.contains(nameButton)) {
      showGrowthDialog(nameButton.dataset.fundCode);
      return;
    }
    const holdingsButton = event.target.closest('button[data-holdings-code]');
    if (holdingsButton && els.tbody.contains(holdingsButton)) {
      showHoldingsDialog(holdingsButton.dataset.holdingsCode);
      return;
    }
    const durationButton = event.target.closest('button[data-duration-code]');
    if (durationButton && els.tbody.contains(durationButton)) {
      showDurationDialog(durationButton.dataset.durationCode, durationButton);
      return;
    }
    const valuationButton = event.target.closest('button[data-valuation-code]');
    if (valuationButton && els.tbody.contains(valuationButton)) {
      showValuationDialog(valuationButton.dataset.valuationCode);
      return;
    }
    const tradeButton = event.target.closest('button[data-trade-code]');
    if (tradeButton && els.tbody.contains(tradeButton)) {
      showTradeDialog(tradeButton.dataset.tradeCode);
      return;
    }
    const purchaseButton = event.target.closest('button[data-purchase-code]');
    if (purchaseButton && els.tbody.contains(purchaseButton)) {
      openPurchaseDialog(purchaseButton.dataset.purchaseCode);
      return;
    }
    const aiButton = event.target.closest('button[data-ai-code]');
    if (aiButton && els.tbody.contains(aiButton)) {
      showAiDialog(aiButton.dataset.aiCode);
      return;
    }
    const button = event.target.closest('button[data-remove-code]');
    if (!button || !els.tbody.contains(button)) return;
    showRemoveDialog(button.dataset.removeCode, button);
  });

  els.tbody.addEventListener('change', (event) => {
    const checkbox = event.target.closest('input[data-owned-code]');
    if (!checkbox || !els.tbody.contains(checkbox)) return;
    setOwnedActive(checkbox.dataset.ownedCode, checkbox.checked, checkbox);
  });

  const tradeButtonAt = (target) => {
    if (!target || typeof target.closest !== 'function') return null;
    const button = target.closest('button[data-trade-code]');
    return button && els.tbody.contains(button) ? button : null;
  };

  els.tbody.addEventListener('pointerover', (event) => {
    if (event.pointerType === 'touch') return;
    touchPreviewSuppressed = false;
    const button = tradeButtonAt(event.target);
    if (button) showTradePreview(button);
  });

  els.tbody.addEventListener('pointerdown', (event) => {
    touchPreviewSuppressed = event.pointerType === 'touch';
  });

  els.tbody.addEventListener('pointerout', (event) => {
    const button = tradeButtonAt(event.target);
    if (!button) return;
    const next = event.relatedTarget;
    if (next && (button.contains(next) || els.tradePreview.contains(next))) {
      if (els.tradePreview.contains(next)) cancelTradePreviewHide();
      return;
    }
    if (previewAnchor === button) scheduleTradePreviewHide();
    if (previewSuppressed === button) previewSuppressed = null;
  });

  els.tbody.addEventListener('pointercancel', () => {
    hideTradePreview();
  });

  els.tbody.addEventListener('focusin', (event) => {
    const button = tradeButtonAt(event.target);
    if (button && button.matches(':focus-visible') && !touchPreviewSuppressed) {
      showTradePreview(button);
    }
  });

  els.tbody.addEventListener('focusout', (event) => {
    const button = tradeButtonAt(event.target);
    if (!button) return;
    if (previewAnchor === button) scheduleTradePreviewHide();
    if (previewSuppressed === button) previewSuppressed = null;
  });

  els.tradePreview.addEventListener('pointerenter', cancelTradePreviewHide);
  els.tradePreview.addEventListener('pointerleave', () => {
    if (previewAnchor) scheduleTradePreviewHide();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Tab') touchPreviewSuppressed = false;
    if (event.key === 'Escape') {
      if (!els.rowMenu.hidden) {
        closeRowMenu({ restoreFocus: true });
        return;
      }
      dismissTradePreview();
    }
  });
  window.addEventListener('scroll', handleTradePreviewScroll, { capture: true, passive: true });
  window.addEventListener('resize', hideTradePreview);
  window.addEventListener('blur', hideTradePreview);
  window.addEventListener('scroll', scheduleFundStickyHeaderUpdate, { passive: true });
  window.addEventListener('resize', scheduleFundStickyHeaderUpdate);

  document.addEventListener('pointerdown', (event) => {
    if (!els.rowMenu.hidden && !els.rowMenu.contains(event.target)) {
      closeRowMenu();
    }
  });
  window.addEventListener(
    'scroll',
    () => {
      if (!els.rowMenu.hidden) closeRowMenu();
    },
    { capture: true, passive: true },
  );
  window.addEventListener('resize', () => closeRowMenu());
  window.addEventListener('blur', () => closeRowMenu());

  els.wrapper.addEventListener(
    'wheel',
    (event) => {
      if (event.ctrlKey) return;
      const pixels = (value, mode) => {
        if (mode === 1) return value * 16;
        if (mode === 2) return value * window.innerHeight;
        return value;
      };
      const deltaX = pixels(event.deltaX, event.deltaMode);
      const deltaY = pixels(event.deltaY, event.deltaMode);
      const canScrollX = els.wrapper.scrollWidth > els.wrapper.clientWidth + 1;

      if (canScrollX && event.shiftKey && deltaY !== 0) {
        event.preventDefault();
        els.wrapper.scrollLeft += deltaY;
        return;
      }
      if (canScrollX && Math.abs(deltaX) > Math.abs(deltaY)) {
        event.preventDefault();
        els.wrapper.scrollLeft += deltaX;
        return;
      }
      if (deltaY !== 0) {
        event.preventDefault();
        window.scrollBy(0, deltaY);
      }
    },
    { passive: false },
  );

  els.growthDialogClose.addEventListener('click', () => els.growthDialog.close());
  els.growthTabs.addEventListener('click', (event) => {
    const tab = event.target.closest('button[role="tab"]');
    if (!tab || tab.disabled) return;
    setGrowthTab(growthTabKey(tab));
  });
  els.growthTabs.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = [
      els.growthTabDaily,
      els.growthTabMonthly,
      els.growthTabPeriod,
      els.growthTabHoldings,
      els.growthTabTrade,
    ].filter((tab) => !tab.disabled);
    if (!tabs.length) return;
    event.preventDefault();
    const currentIndex = tabs.indexOf(document.activeElement);
    let nextIndex = currentIndex;
    if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    else if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    setGrowthTab(growthTabKey(tabs[nextIndex]), { focus: true });
  });
  els.growthLoadMore.addEventListener('click', loadMoreGrowth);
  els.growthPerformanceRanges.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-performance-range]');
    if (!button || !els.growthPerformanceRanges.contains(button)) return;
    const range = button.dataset.performanceRange;
    if (!isPerformanceRange(range)) return;
    if (range === state.performance.range && state.performance.loading) return;
    if (range === state.performance.range && state.performance.data) return;
    void loadGrowthPerformance(range);
  });
  els.growthPerformanceDetails.addEventListener('toggle', () => {
    if (els.growthPerformanceDetails.open && state.performance.data) {
      renderPerformanceTable(performanceDisplayData(state.performance.data));
    }
  });
  els.growthDialog.addEventListener('close', () => {
    state.performance.seq += 1;
    state.performance.controller?.abort();
    state.performance.controller = null;
    state.performance.loading = false;
  });
  window.addEventListener('resize', schedulePerformanceChartRender);

  els.tradeDialogClose.addEventListener('click', () => els.tradeDialog.close());
  els.purchaseDialogClose.addEventListener('click', () => els.purchaseDialog.close());
  els.purchaseCancel.addEventListener('click', () => els.purchaseDialog.close());
  els.purchaseAddForm.addEventListener('submit', (event) => {
    event.preventDefault();
    addPurchaseTime();
  });
  els.purchaseAt.addEventListener('input', () => {
    if (els.purchaseFormMessage.textContent) setPurchaseFormMessage('');
  });
  els.purchaseList.addEventListener('click', (event) => {
    const button = event.target.closest('button[data-remove-purchase]');
    if (!button || !els.purchaseList.contains(button)) return;
    const entry = button.dataset.removePurchase;
    state.purchaseDialog.entries = state.purchaseDialog.entries.filter((item) => item !== entry);
    setPurchaseFormMessage('');
    renderPurchaseDialog();
    els.purchaseAt.focus();
  });
  els.purchaseSave.addEventListener('click', () => savePurchaseRecords());
  els.purchaseDialog.addEventListener('close', () => {
    const dialogState = state.purchaseDialog;
    if (dialogState.suspended) return;
    if (dialogState.code && !dialogState.saved) syncOwnedCheckbox(dialogState.code);
    state.purchaseDialog = {
      code: null,
      entries: [],
      stored: false,
      saving: false,
      saved: false,
      suspended: false,
    };
  });
  els.noteDialogClose.addEventListener('click', () => els.noteDialog.close());
  els.noteCancel.addEventListener('click', () => els.noteDialog.close());
  els.noteForm.addEventListener('submit', (event) => {
    event.preventDefault();
    saveNote();
  });
  els.noteText.addEventListener('input', () => {
    updateNoteCount();
    if (els.noteMessage.textContent) els.noteMessage.textContent = '';
  });
  els.noteDelete.addEventListener('click', () => saveNote({ remove: true }));
  els.sectorDialogClose.addEventListener('click', () =>
    els.sectorDialog.close(),
  );
  els.sectorCancel.addEventListener('click', () =>
    els.sectorDialog.close(),
  );
  els.sectorForm.addEventListener('submit', (event) => {
    event.preventDefault();
    saveSector();
  });
  els.sectorSelect.addEventListener('change', () => {
    if (els.sectorMessage.textContent) els.sectorMessage.textContent = '';
  });
  els.removeDialogClose.addEventListener('click', () => els.removeDialog.close());
  els.removeCancel.addEventListener('click', () => els.removeDialog.close());
  els.removeConfirm.addEventListener('click', () => {
    const target = state.removeTarget;
    if (!target) return;
    state.removeTarget = null;
    els.removeDialog.close();
    removeCode(target.code, target.button);
  });
  els.removeDialog.addEventListener('close', () => {
    state.removeTarget = null;
  });
  els.ownedRemoveDialogClose.addEventListener('click', () => els.ownedRemoveDialog.close());
  els.ownedRemoveCancel.addEventListener('click', () => els.ownedRemoveDialog.close());
  els.ownedRemoveConfirm.addEventListener('click', confirmOwnedRemoval);
  els.ownedRemoveDialog.addEventListener('close', () => {
    const target = state.ownedRemoval;
    state.ownedRemoval = null;
    resetOwnedRemovalDialog();
    const purchase = state.purchaseDialog;
    if (purchase.suspended) {
      purchase.suspended = false;
      if (purchase.code && !purchase.saved && els.purchaseDialog.isConnected) {
        renderPurchaseDialog();
        els.purchaseDialog.showModal();
        els.purchaseAt.focus();
      }
    }
    if (!target || target.approved) return;
    if (target.source === 'checkbox') {
      const row = state.rows.find((item) => item.code === target.code);
      const checkbox = els.tbody.querySelector(
        `input[data-owned-code="${CSS.escape(target.code)}"]`,
      );
      if (checkbox) checkbox.checked = Boolean(row?.purchase?.active && ownedEntries(row).length);
    }
  });
  els.batchDeleteBtn.addEventListener('click', showBatchDeleteDialog);
  els.batchDeleteDialogClose.addEventListener('click', () => els.batchDeleteDialog.close());
  els.batchDeleteCancel.addEventListener('click', () => els.batchDeleteDialog.close());
  els.batchDeleteConfirm.addEventListener('click', confirmBatchDelete);
  // 这些弹窗只负责清空草稿/关闭自身，不触发删除接口；取消后可以恢复购买记录编辑。
  els.compareDialogClose.addEventListener('click', () => els.compareDialog.close());
  els.compareTabs.addEventListener('click', (event) => {
    const tab = event.target.closest('button[role="tab"]');
    if (!tab || !els.compareTabs.contains(tab)) return;
    const mode = tab === els.compareTabMonthly ? 'monthly' : 'daily';
    if (state.compare.mode !== mode) applyCompareMode(mode, { focus: true });
    else tab.focus();
  });
  els.compareTabs.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const tabs = [els.compareTabDaily, els.compareTabMonthly];
    event.preventDefault();
    const currentIndex = tabs.indexOf(document.activeElement);
    let nextIndex = currentIndex;
    if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    else if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
    else nextIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    const mode = tabs[nextIndex] === els.compareTabMonthly ? 'monthly' : 'daily';
    if (state.compare.mode !== mode) applyCompareMode(mode, { focus: true });
    else tabs[nextIndex].focus();
  });
  const handleCompareSortClick = (event) => {
    const button = event.target.closest('button[data-compare-sort-date]');
    if (!button) return;
    const key = button.dataset.compareSortDate;
    if (state.compare.sortKey === key) {
      state.compare.direction *= -1;
    } else {
      state.compare.sortKey = key;
      state.compare.direction = -1;
    }
    reorderCompareColumns(key, state.compare.direction);
  };
  els.compareDialog.addEventListener('click', handleCompareSortClick);
  els.aiDialogClose.addEventListener('click', () => els.aiDialog.close());
  els.aiDialog.addEventListener('close', () => {
    aiDialogCode = null;
  });
  els.holdingsDialogClose.addEventListener('click', () => els.holdingsDialog.close());
  els.durationDialogClose.addEventListener('click', () => els.durationDialog.close());
  els.durationDialog.addEventListener('close', () => {
    const trigger = durationDialogTrigger;
    durationDialogTrigger = null;
    if (trigger && trigger.isConnected) trigger.focus();
  });
  els.holdingsDialog.addEventListener('close', () => {
    stockQuoteSeq += 1;
    if (stockQuoteController) {
      stockQuoteController.abort();
      stockQuoteController = null;
    }
  });
  els.valuationDialogClose.addEventListener('click', () => els.valuationDialog.close());
  els.valuationChart.addEventListener('load', () => {
    if (!els.valuationDialog.open) return;
    els.valuationChart.hidden = false;
    els.valuationChartStatus.textContent = '';
  });
  els.valuationChart.addEventListener('error', () => {
    if (!els.valuationDialog.open) return;
    els.valuationChart.hidden = true;
    els.valuationChartStatus.textContent = '暂无该基金的新浪估值走势图。';
    els.valuationChartStatus.className = 'valuation-chart-status is-error';
  });
  els.valuationDialog.addEventListener('close', () => {
    els.valuationChart.removeAttribute('src');
    els.valuationChart.hidden = true;
    els.valuationChartStatus.textContent = '';
  });

  // closedby="any" 原生支持点击遮罩关闭；旧浏览器按指针位置补一个渐进增强兜底。
  if (!('closedBy' in HTMLDialogElement.prototype)) {
    const isOutside = (event, dialog) => {
      const rect = dialog.getBoundingClientRect();
      return (
        event.clientX < rect.left ||
        event.clientX > rect.right ||
        event.clientY < rect.top ||
        event.clientY > rect.bottom
      );
    };
    for (const dialog of [
      els.growthDialog,
      els.tradeDialog,
      els.purchaseDialog,
      els.noteDialog,
      els.aiDialog,
      els.removeDialog,
      els.ownedRemoveDialog,
      els.batchDeleteDialog,
      els.compareDialog,
      els.holdingsDialog,
      els.durationDialog,
      els.valuationDialog,
      els.sectorDialog,
    ]) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (event) => {
        pressedOutside = isOutside(event, dialog);
      });
      dialog.addEventListener('pointerup', (event) => {
        if (pressedOutside && isOutside(event, dialog)) dialog.close();
        pressedOutside = false;
      });
      dialog.addEventListener('pointercancel', () => {
        pressedOutside = false;
      });
    }
  }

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

  let navAutoTimer = null;
  let navFinalized = false;
  let navFinalizedDate = null;

  function inNavAutoWindow(now = new Date()) {
    const weekday = now.getDay();
    if (weekday === 0 || weekday === 6) return false;
    const minutes = now.getHours() * 60 + now.getMinutes();
    return minutes >= 19 * 60 + 30 && minutes <= 23 * 60 + 30;
  }

  function delayUntilNextNavWindow(now = new Date()) {
    const target = new Date(now);
    target.setHours(19, 30, 0, 0);
    if (now.getTime() >= target.getTime()) target.setDate(target.getDate() + 1);
    while (target.getDay() === 0 || target.getDay() === 6) {
      target.setDate(target.getDate() + 1);
    }
    return target.getTime() - now.getTime();
  }

  function scheduleNavAutoRefresh({ finalized = false } = {}) {
    const now = new Date();
    const inWindow = inNavAutoWindow(now);
    navFinalized = Boolean(finalized && inWindow);
    navFinalizedDate = navFinalized ? localDateKey(now) : null;
    window.clearTimeout(navAutoTimer);
    const delay = navFinalized
      ? delayUntilNextNavWindow(now)
      : inWindow
        ? 2 * 60 * 1000
        : delayUntilNextNavWindow(now);
    navAutoTimer = window.setTimeout(maybeAutoRefresh, Math.max(1000, delay));
  }

  function maybeAutoRefresh() {
    if (navFinalized && navFinalizedDate !== localDateKey(new Date())) {
      navFinalized = false;
      navFinalizedDate = null;
    }
    if (
      !navFinalized &&
      document.visibilityState === 'visible' &&
      !document.querySelector('dialog[open]') &&
      els.rowMenu.hidden &&
      !els.table.contains(document.activeElement) &&
      inNavAutoWindow()
    ) {
      void loadFunds({ silent: true });
      return;
    }
    scheduleNavAutoRefresh({ finalized: navFinalized });
  }

  function isTradingSession(now = new Date()) {
    const weekday = now.getDay();
    if (weekday === 0 || weekday === 6) return false;
    const minutes = now.getHours() * 60 + now.getMinutes();
    return (
      (minutes >= 9 * 60 + 30 && minutes <= 11 * 60 + 30) ||
      (minutes >= 13 * 60 && minutes <= 15 * 60)
    );
  }

  let lastValuationRefreshAt = 0;
  async function refreshSinaValuations() {
    const codes = state.rows
      .filter((row) => row.category !== 'bond' && row.available !== false)
      .map((row) => row.code);
    if (!codes.length) return;
    const response = await fetch(
      `/api/valuation?codes=${encodeURIComponent(codes.join(','))}`,
      {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      },
    );
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || `估值接口 HTTP ${response.status}`);
    const byCode = new Map(
      (Array.isArray(data?.valuations) ? data.valuations : []).map((item) => [
        item.code,
        item,
      ]),
    );
    for (const row of state.rows) {
      if (row.category === 'bond' || row.available === false) continue;
      row.sinaValuation = byCode.get(row.code) || null;
    }
    if (state.sort.key === 'valuationChangePct') {
      renderTable();
    } else {
      for (const row of state.rows) {
        const tr = els.tbody.querySelector(`tr[data-fund-code="${row.code}"]`);
        const oldCell = tr?.querySelector('td.col-valuation');
        if (oldCell) oldCell.replaceWith(makeValuationCell(row));
      }
      renderSortStats();
      renderSectorFilter();
      renderPrimaryThemeFilters();
    }
    if (!els.topStocks.hidden) refreshTopStocksQuotes({ force: true });
    renderSummary();
  }

  function maybeAutoRefreshValuations() {
    if (
      state.loading ||
      !state.rows.length ||
      document.visibilityState !== 'visible' ||
      document.querySelector('dialog[open]') ||
      !els.rowMenu.hidden ||
      els.table.contains(document.activeElement) ||
      !isTradingSession()
    ) {
      return;
    }
    if (Date.now() - lastValuationRefreshAt < 55 * 1000) return;
    lastValuationRefreshAt = Date.now();
    void refreshSinaValuations().catch(() => {
      /* 静默更新失败时保留下一次轮询 */
    });
  }

  window.setInterval(maybeAutoRefreshValuations, 30 * 1000);

  window.addEventListener('fund-dashboard:watchlist-changed', () => {
    if (state.loading) {
      pendingExternalWatchlistReload = true;
      return;
    }
    loadFunds({ check: true });
  });

  // 排行页的基金名称按钮请求打开同一个涨幅详情弹窗；非自选基金按需加载。
  window.addEventListener('fund-dashboard:open-fund-growth', (event) => {
    openRankFundGrowth(event.detail);
  });

  // 返回顶部：显隐由 styles.css 的 @container scroll-state() 纯 CSS 控制，这里只负责行为。
  if (els.backToTop && els.wrapper) {
    els.backToTop.addEventListener('click', () => {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      // 焦点随滚动回到表格区域；preventScroll 避免与平滑滚动冲突。
      const rankFocusTarget = window.fundRankPage?.isActive()
        ? window.fundRankPage.focusTarget()
        : null;
      (rankFocusTarget || els.wrapper).focus({ preventScroll: true });
    });
    // 聚焦的按钮被 CSS 隐藏（如用 Home 键滚回页顶）时 Chrome 不触发任何事件直接丢焦点；
    // 在到达顶部的滚动事件里把焦点转移到表格区域（早于 0.25s 的 visibility 过渡生效）。
    window.addEventListener(
      'scroll',
      () => {
        if (document.activeElement === els.backToTop && !window.scrollY) {
          const rankFocusTarget = window.fundRankPage?.isActive()
            ? window.fundRankPage.focusTarget()
            : null;
          (rankFocusTarget || els.wrapper).focus({ preventScroll: true });
        }
      },
      { passive: true },
    );
  }

  // 决定本地日期/时间的格式化；从这里启动
  loadFunds();
})();
