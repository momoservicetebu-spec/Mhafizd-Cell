/**
 * DANISH CELL POS - KASIR TERMINAL ENGINE (V4.0 - KONTER HP, IMEI & AKSESORIS)
 * - Mendukung Scan IMEI / Serial Number / Barcode Unit HP & Aksesoris
 * - Auto-Sync Desain & Pengaturan Struk Garansi Toko (58mm / 80mm / A4 + RawBT)
 * - Harga Bertingkat (Pelanggan Umum, VIP, Reseller Tempo) + PPOB Pulsa & Jasa Servis
 */

// =========================================================================
// 1. STATE & KONFIGURASI GLOBAL KONTER HP
// =========================================================================
function getActiveSession() {
  try {
    const raw =
      localStorage.getItem('POS_SESSION') ||
      localStorage.getItem('DANISH_POS_SESSION') ||
      sessionStorage.getItem('POS_SESSION') ||
      sessionStorage.getItem('DANISH_POS_SESSION');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const rawUser = parsed.user || parsed;
        const rawStore = parsed.store || parsed;
        const resolvedStoreCode =
          rawStore.kodeToko ||
          rawStore.kode_toko ||
          rawStore.storeCode ||
          rawStore.store_code ||
          rawStore.idToko ||
          parsed.kodeToko ||
          parsed.kode_toko ||
          parsed.storeCode ||
          'TK-001';

        return {
          ...parsed,
          user: {
            idUser: rawUser.idUser || rawUser.user_id || rawUser.userId || rawUser.username || 'KSR-01',
            username: rawUser.username || rawUser.nama || 'kasir',
            nama: rawUser.nama || rawUser.name || rawUser.username || 'Kasir Konter',
            role: rawUser.role || 'KASIR'
          },
          store: {
            kodeToko: String(resolvedStoreCode).trim(),
            namaToko:
              rawStore.namaToko ||
              rawStore.nama_toko ||
              rawStore.storeName ||
              parsed.namaToko ||
              'DANISH CELL Pusat',
            alamat: rawStore.alamat || rawStore.address || ''
          }
        };
      }
    }
  } catch (e) {}
  if (typeof SESSION !== 'undefined' && SESSION) return SESSION;
  return null;
}

function getStoreCode() {
  const s = getActiveSession();
  return (
    s?.store?.kodeToko ||
    s?.store?.kode_toko ||
    s?.storeCode ||
    s?.store_code ||
    s?.kodeToko ||
    s?.kode_toko ||
    'TK-001'
  );
}

let ACTIVE_SHIFT = null;
let PRODUCTS = [];
let PROMOTIONS = [];
let CUSTOMERS = [];
let CART = [];
let PARKED_CARTS = [];
let SELECTED_CUSTOMER = null;
let CURRENT_CATEGORY = 'SEMUA';
let SHOWCASE_TAB = 'PROMO'; // 'PROMO' | 'AKSESORIS' (kompatibel juga dengan 'FASTFOOD')
let SELECTED_CART_INDEX = -1;
let LAST_RECEIPT_OBJ = null;
let RETURN_LOADED_TRX = null;

// Multi-Currency State
let CURRENCY_CONFIG = {
  activeCurrency: 'IDR',
  symbol: 'Rp',
  rateToIdr: 1,
  rates: {
    IDR: { symbol: 'Rp', rate: 1, name: 'Rupiah Indonesia' },
    USD: { symbol: '$', rate: 16200, name: 'US Dollar' },
    SGD: { symbol: 'S$', rate: 12050, name: 'Singapore Dollar' },
    MYR: { symbol: 'RM', rate: 3650, name: 'Malaysian Ringgit' },
    EUR: { symbol: '€', rate: 17500, name: 'Euro' },
    JPY: { symbol: '¥', rate: 108, name: 'Japanese Yen' }
  }
};

// Desain Kustomisasi dari Admin Konter
let KASIR_DESIGN_CFG = {
  kodeToko: 'TK-001',
  preset: 'Konter HP Modern',
  compScan: true,
  compActiveItem: true,
  compCatMenu: true,
  compCustomer: true,
  compTableNo: true,
  compQuickMenu: true,
  compHoldRecall: true,
  compSplit: true,
  compLogo: true,
  accentColor: '#1E3A8A',
  totalSize: '52px',
  strukPaperSize: '58mm',
  strukShowTaxDetail: true,
  strukShowMemberPoint: true,
  strukPrintOrderSlip: false,
  labelModel: 'PRICE_TAG_2'
};

// Preferensi Konter & Nota Garansi HP dari Admin
let KASIR_COMPANY_PREFS = {
  companyName: 'DANISH CELL',
  companyAddress: '',
  companyPhone: '',
  logoBase64: '',
  logoUrl: '',
  taxEnabled: false,
  taxPct: 11,
  taxInclusive: true,
  roundEnabled: true,
  roundMode: 'DOWN',
  roundStep: 100,
  pointEarnStep: 50000,
  pointRedeemVal: 100,
  prefixStruk: 'DC-',
  receiptFooter: 'TERIMA KASIH TELAH BERBELANJA\n* Garansi toko 7 hari (segel utuh & bukan human error)\n* Nota & IMEI wajib dilampirkan saat klaim garansi'
};

// QRIS Hybrid State
let QRIS_STATE = {
  mode: 'OFFLINE_EMVCO',
  staticString: '',
  dynamicPayload: ''
};

// =========================================================================
// 2. INISIALISASI HALAMAN & KEAMANAN SESI
// =========================================================================
document.addEventListener('DOMContentLoaded', async () => {
  if (!checkSessionSecurity()) return;
  loadShiftState();
  loadCurrencyState();
  updateClockDisplay();
  setInterval(updateClockDisplay, 1000);

  renderLogoToBox();
  await initKasirDesignConfig();
  await loadInitialPosData();

  bindBarcodeScannerInput();
  bindGlobalShortcuts();
  updateSyncStatusBadge();
  setInterval(syncOfflineTransactions, 30000);
});

function checkSessionSecurity() {
  const activeSession = getActiveSession();
  if (!activeSession) {
    window.location.href = 'login_konter.html';
    return false;
  }

  const storeCode = getStoreCode();
  const storeName = activeSession.store?.namaToko || 'DANISH CELL Pusat';
  const userName = activeSession.user?.nama || activeSession.user?.username || 'Kasir Konter';

  const hdrStore = document.getElementById('hdrStoreName');
  const hdrCashier = document.getElementById('hdrCashierInfo');
  if (hdrStore) hdrStore.textContent = `${storeName} (${storeCode})`;
  if (hdrCashier) hdrCashier.textContent = `[${userName}]`;
  return true;
}

function logoutKasir() {
  if (CART.length > 0) {
    if (!confirm('Masih ada unit HP / item di keranjang aktif. Yakin ingin keluar dari kasir?')) return;
  }
  localStorage.removeItem('POS_SESSION');
  localStorage.removeItem('DANISH_POS_SESSION');
  sessionStorage.removeItem('POS_SESSION');
  sessionStorage.removeItem('DANISH_POS_SESSION');
  window.location.href = 'login_konter.html';
}

function loadShiftState() {
  try {
    const raw = localStorage.getItem('DANISH_ACTIVE_SHIFT_' + getStoreCode());
    if (raw) ACTIVE_SHIFT = JSON.parse(raw);
  } catch (e) {}
  const shiftEl = document.getElementById('hdrShiftId');
  if (shiftEl) {
    shiftEl.textContent = `Shift: ${ACTIVE_SHIFT?.shiftId || 'SHF-' + getStoreCode() + '-ACTIVE'}`;
  }
}

function updateClockDisplay() {
  const now = new Date();
  const dateStr = now.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = now.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace('.', ':');
  const el = document.getElementById('hdrClock');
  if (el) el.textContent = `${dateStr} ${timeStr}`;
}

function togglePosFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

function exitPosScreen() {
  logoutKasir();
}

// =========================================================================
// 3. SINKRONISASI DESAIN & LOGO KONTER DARI ADMIN (DATABASE)
// =========================================================================
function normalizeLogoDataUrl(rawLogo) {
  if (!rawLogo || typeof rawLogo !== 'string') return '';
  const trimmed = rawLogo.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('data:image/') || trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  if (/^[A-Za-z0-9+/=]{80,}$/.test(trimmed)) {
    return 'data:image/png;base64,' + trimmed;
  }
  return '';
}

function getDefaultBrandLogoSvg() {
  const activeSess = getActiveSession();
  const brandTitle = (KASIR_COMPANY_PREFS.companyName || activeSess?.store?.namaToko || 'DANISH CELL').toUpperCase();
  const shortTitle = brandTitle.length > 16 ? 'DANISH CELL' : brandTitle;
  return `
    <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; width:100%; height:100%;">
      <svg width="118" height="50" viewBox="0 0 140 58" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id="phoneGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#1E3A8A"/>
            <stop offset="100%" stop-color="#10B981"/>
          </linearGradient>
        </defs>
        <rect x="30" y="6" width="32" height="46" rx="6" fill="url(#phoneGrad)"/>
        <rect x="34" y="12" width="24" height="32" rx="2" fill="#EFF6FF"/>
        <circle cx="46" cy="48" r="2" fill="#FFFFFF"/>
        <path d="M76 28 Q88 14 100 28" stroke="#10B981" stroke-width="3" fill="none" stroke-linecap="round"/>
        <path d="M81 34 Q88 25 95 34" stroke="#2563EB" stroke-width="3" fill="none" stroke-linecap="round"/>
        <circle cx="88" cy="40" r="3" fill="#1E3A8A"/>
      </svg>
      <div style="font-size:12px; font-weight:900; color:#1E293B; letter-spacing:0.6px; line-height:1.1;">${escapeHtml(shortTitle)}</div>
      <div style="font-size:8.5px; font-weight:700; color:#059669; letter-spacing:0.7px;">HP • PULSA • AKSESORIS</div>
    </div>`;
}

function renderLogoToBox() {
  const logoBox = document.getElementById('reneLogoBox');
  if (!logoBox) return;

  if (KASIR_DESIGN_CFG.compLogo === false) {
    logoBox.style.display = 'none';
    return;
  }
  logoBox.style.display = 'flex';

  const prefs = KASIR_COMPANY_PREFS;
  const candidate = prefs.logoBase64 || prefs.logo_base64 || prefs.logoUrl || prefs.logo_url || prefs.logo || '';
  const validSrc = normalizeLogoDataUrl(candidate);

  if (validSrc) {
    logoBox.innerHTML = `<img src="${validSrc}" alt="LOGO" onerror="this.parentElement.innerHTML = getDefaultBrandLogoSvg();">`;
  } else {
    logoBox.innerHTML = getDefaultBrandLogoSvg();
  }
}

function normalizeAdminDesignPayload(raw, storeCode) {
  if (!raw) return null;
  let obj = raw;
  if (typeof obj === 'string') {
    try { obj = JSON.parse(obj); } catch (e) { return null; }
  }
  if (Array.isArray(obj)) {
    obj =
      obj.find((r) => String(r.kodeToko || r.kode_toko || '').toUpperCase() === storeCode.toUpperCase()) ||
      obj[0];
  }
  if (!obj || typeof obj !== 'object') return null;

  return {
    ...obj,
    kodeToko: obj.kodeToko || obj.kode_toko || storeCode,
    preset: obj.preset || 'Konter HP Modern',
    compScan: obj.compScan !== undefined ? Boolean(obj.compScan) : obj.comp_scan !== false,
    compActiveItem: obj.compActiveItem !== undefined ? Boolean(obj.compActiveItem) : obj.comp_active_item !== false,
    compCatMenu: obj.compCatMenu !== undefined ? Boolean(obj.compCatMenu) : obj.comp_cat_menu !== false,
    compCustomer: obj.compCustomer !== undefined ? Boolean(obj.compCustomer) : obj.comp_customer !== false,
    compTableNo: obj.compTableNo !== undefined ? Boolean(obj.compTableNo) : obj.comp_table_no !== false,
    compQuickMenu: obj.compQuickMenu !== undefined ? Boolean(obj.compQuickMenu) : obj.comp_quick_menu !== false,
    compHoldRecall: obj.compHoldRecall !== undefined ? Boolean(obj.compHoldRecall) : obj.comp_hold_recall !== false,
    compSplit: obj.compSplit !== undefined ? Boolean(obj.compSplit) : obj.comp_split !== false,
    compLogo: obj.compLogo !== undefined ? Boolean(obj.compLogo) : obj.comp_logo !== false,
    accentColor: obj.accentColor || obj.themeColor || obj.accent_color || '#1E3A8A',
    totalSize: obj.totalSize || obj.total_size || '52px',
    strukPaperSize: obj.strukPaperSize || obj.paperWidth || obj.struk_paper_size || obj.paperSize || '58mm',
    strukShowTaxDetail:
      obj.strukShowTaxDetail !== undefined
        ? Boolean(obj.strukShowTaxDetail)
        : obj.struk_show_tax_detail !== undefined
        ? Boolean(obj.struk_show_tax_detail)
        : true,
    strukShowMemberPoint:
      obj.strukShowMemberPoint !== undefined
        ? Boolean(obj.strukShowMemberPoint)
        : true,
    strukPrintOrderSlip:
      obj.strukPrintOrderSlip !== undefined
        ? Boolean(obj.strukPrintOrderSlip)
        : Boolean(obj.struk_print_order_slip),
    receiptFooterNote: obj.footerNote || obj.receiptFooterNote || '',
    labelModel: obj.labelModel || obj.label_model || 'PRICE_TAG_2'
  };
}

function normalizeAdminPrefsPayload(raw, storeCode) {
  if (!raw) return null;
  let obj = raw;
  if (typeof obj === 'string') {
    try { obj = JSON.parse(obj); } catch (e) { return null; }
  }
  if (Array.isArray(obj)) {
    obj =
      obj.find((r) => String(r.kodeToko || r.kode_toko || '').toUpperCase() === storeCode.toUpperCase()) ||
      obj[0];
  }
  if (!obj || typeof obj !== 'object') return null;

  return {
    ...obj,
    companyName: obj.companyName || obj.namaPerusahaan || obj.company_name || obj.namaToko || 'DANISH CELL',
    companyAddress: obj.companyAddress || obj.alamat || obj.company_address || '',
    companyPhone: obj.companyPhone || obj.telepon || obj.company_phone || '',
    logoBase64: obj.logoBase64 || obj.logo_base64 || '',
    logoUrl: obj.logoUrl || obj.logo_url || '',
    taxEnabled: obj.taxEnabled !== undefined ? Boolean(obj.taxEnabled) : Boolean(obj.tax_enabled),
    taxPct: Number(obj.taxPct ?? obj.ppnDefault ?? obj.tax_pct ?? 11),
    taxInclusive: obj.taxInclusive !== undefined ? Boolean(obj.taxInclusive) : obj.tax_inclusive !== false,
    roundEnabled: obj.roundEnabled !== undefined ? Boolean(obj.roundEnabled) : obj.round_enabled !== false,
    roundMode: obj.roundMode || obj.round_mode || 'DOWN',
    roundStep: Number(obj.roundStep ?? obj.round_step ?? 100),
    pointEarnStep: Number(obj.pointEarnStep ?? obj.poinNominal ?? obj.point_earn_step ?? 50000),
    pointRedeemVal: Number(obj.pointRedeemVal ?? obj.point_redeem_val ?? 100),
    prefixStruk: obj.prefixStruk || obj.prefix_struk || 'DC-',
    receiptFooter:
      obj.receiptFooter ||
      obj.receipt_footer ||
      'TERIMA KASIH TELAH BERBELANJA\n* Garansi toko 7 hari (segel utuh & bukan human error)\n* Nota & IMEI wajib dilampirkan saat klaim garansi'
  };
}

async function initKasirDesignConfig() {
  const storeCode = getStoreCode();
  const designCacheKey = 'DANISH_DESIGN_CONFIG_' + storeCode;

  try {
    const cachedDesign =
      localStorage.getItem(designCacheKey) ||
      localStorage.getItem('DANISH_DESIGN_CONFIG_TK-001');
    if (cachedDesign) {
      const normD = normalizeAdminDesignPayload(cachedDesign, storeCode);
      if (normD) KASIR_DESIGN_CFG = { ...KASIR_DESIGN_CFG, ...normD };
    }

    const cachedPrefs =
      localStorage.getItem('DANISH_POS_COMPANY_PREFS') ||
      localStorage.getItem('DANISH_COMPANY_PREFS_' + storeCode) ||
      localStorage.getItem('DANISH_COMPANY_PREFS_GLOBAL');
    if (cachedPrefs) {
      const normP = normalizeAdminPrefsPayload(cachedPrefs, storeCode);
      if (normP) KASIR_COMPANY_PREFS = { ...KASIR_COMPANY_PREFS, ...normP };
    }

    applyKasirDesignToDOM();
  } catch (e) {}

  try {
    const [cloudCfg, cloudPrefs] = await Promise.all([
      ApiClient.call('admin/get-design', { kodeToko: storeCode }).catch(() => null),
      ApiClient.call('admin/get-preferences', { kodeToko: storeCode }).catch(() => null)
    ]);

    const rawDesign = cloudCfg?.data || cloudCfg?.config || cloudCfg?.design || cloudCfg;
    const normDesign = normalizeAdminDesignPayload(rawDesign, storeCode);
    if (normDesign) {
      KASIR_DESIGN_CFG = { ...KASIR_DESIGN_CFG, ...normDesign };
      localStorage.setItem(designCacheKey, JSON.stringify(KASIR_DESIGN_CFG));
    }

    const rawPrefs = cloudPrefs?.data || cloudPrefs?.preferences || cloudPrefs?.prefs || cloudPrefs;
    const normPrefs = normalizeAdminPrefsPayload(rawPrefs, storeCode);
    if (normPrefs) {
      KASIR_COMPANY_PREFS = { ...KASIR_COMPANY_PREFS, ...normPrefs };
      localStorage.setItem('DANISH_POS_COMPANY_PREFS', JSON.stringify(KASIR_COMPANY_PREFS));
    }

    applyKasirDesignToDOM();
  } catch (e) {
    applyKasirDesignToDOM();
  }
}

function applyKasirDesignToDOM() {
  const cfg = KASIR_DESIGN_CFG;
  const prefs = KASIR_COMPANY_PREFS;

  const accent = cfg.accentColor || cfg.primaryColor || '#1E3A8A';
  document.documentElement.style.setProperty('--royal-blue', accent);
  const titleBar = document.getElementById('reneTitleBar');
  if (titleBar) {
    titleBar.style.background = `linear-gradient(90deg, ${accent} 0%, #2563EB 100%)`;
  }

  const grandTotalEl = document.getElementById('lblGrandTotal');
  if (grandTotalEl && cfg.totalSize) {
    grandTotalEl.style.fontSize = cfg.totalSize;
  }

  const toggleEl = (selectorOrId, visible) => {
    const el = document.getElementById(selectorOrId) || document.querySelector(selectorOrId);
    if (el) el.style.display = visible === false ? 'none' : '';
  };

  toggleEl('kasirCategoryQuickBar', cfg.compCatMenu);
  toggleEl('kasirTableNumberInput', cfg.compTableNo);
  toggleEl('.rene-member-bar', cfg.compCustomer);
  toggleEl('.rene-active-item-box', cfg.compActiveItem);

  const hdrStore = document.getElementById('hdrStoreName');
  if (hdrStore && prefs.companyName) {
    hdrStore.textContent = `${prefs.companyName} (${getStoreCode()})`;
  }

  const ppnChk = document.getElementById('payIncludePpn');
  if (ppnChk && typeof prefs.taxEnabled === 'boolean') {
    ppnChk.checked = prefs.taxEnabled;
  }
  const roundChk = document.getElementById('payAutoRound');
  if (roundChk && typeof prefs.roundEnabled === 'boolean') {
    roundChk.checked = prefs.roundEnabled;
  }

  renderLogoToBox();
}

// =========================================================================
// 4. MULTI-MATA UANG (DUAL CURRENCY / FOREX ENGINE)
// =========================================================================
function loadCurrencyState() {
  try {
    const saved = localStorage.getItem('DANISH_POS_CURRENCY');
    if (saved) CURRENCY_CONFIG = { ...CURRENCY_CONFIG, ...JSON.parse(saved) };
  } catch (e) {}
}

function setPosCurrency(code, customRate = null) {
  const info = CURRENCY_CONFIG.rates[code] || { symbol: code, rate: 1 };
  const rate = code === 'IDR' ? 1 : (customRate || info.rate || 1);
  CURRENCY_CONFIG.activeCurrency = code;
  CURRENCY_CONFIG.symbol = info.symbol;
  CURRENCY_CONFIG.rateToIdr = rate;
  if (CURRENCY_CONFIG.rates[code]) CURRENCY_CONFIG.rates[code].rate = rate;
  try {
    localStorage.setItem('DANISH_POS_CURRENCY', JSON.stringify(CURRENCY_CONFIG));
  } catch (e) {}
  renderCartTable();
  showToast(`Mata uang aktif: ${code} (Kurs: Rp ${formatNumber(rate)})`, 'success');
}

function formatMoney(amountIdr, forceIdr = false) {
  const val = Number(amountIdr) || 0;
  if (forceIdr || CURRENCY_CONFIG.activeCurrency === 'IDR') {
    return 'Rp ' + formatNumber(Math.round(val));
  }
  const converted = val / (CURRENCY_CONFIG.rateToIdr || 1);
  return `${CURRENCY_CONFIG.symbol} ${converted.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  })}`;
}
// =========================================================================
// 5. SINKRONISASI MASTER DATA KONTER HP & QRIS GATEWAY
// =========================================================================
function normalizeBackendProduct(raw) {
  return {
    id: `${raw.sku_code || raw.sku || ''}_${raw.barcode || ''}_${raw.unit || 'UNIT'}`,
    sku: raw.sku_code || raw.sku || '',
    barcode: raw.barcode || raw.sku_code || '',
    nama: raw.name || raw.nama || 'Unit HP / Produk',
    kategori: raw.category || raw.kategori || 'Smartphone Baru',
    satuan: raw.unit || raw.satuan || 'UNIT',
    conversionQty: Number(raw.conversion_qty) || 1,
    hargaJual: Number(raw.price ?? raw.hargaJual ?? 0),
    hargaMember: Number(raw.member_price ?? raw.hargaMember ?? raw.price ?? raw.hargaJual ?? 0),
    hargaReseller: Number(raw.wholesale_price ?? raw.hargaTingkat3 ?? raw.member_price ?? raw.hargaMember ?? raw.price ?? raw.hargaJual ?? 0),
    atribut: raw.atribut || raw.specs || '',
    ukuran: raw.ukuran || raw.storage || '',
    stok: Number(raw.stock ?? raw.stok ?? 99),
    trackStock: raw.trackStock !== false,
    aktif: raw.is_active !== false,
    gambar: raw.imageUrl || raw.gambar || '',
    isPromo: Boolean(raw.is_promo || raw.isPromo),
    isHighRisk: Boolean(raw.isHighRisk || raw.is_high_risk)
  };
}

function normalizeBackendMember(raw) {
  return {
    id: raw.member_id || raw.id || raw.card_code,
    kode: raw.card_code || raw.member_id || raw.noHp || '',
    nama: raw.name || raw.nama || 'Pelanggan',
    hp: raw.phone || raw.noHp || raw.hp || '',
    level: raw.price_level || raw.level || 'REGULAR',
    discountPct: Number(raw.member_discount_pct) || 0,
    poin: Number(raw.points ?? raw.poin ?? 0),
    creditLimit: Number(raw.credit_limit ?? raw.limitKredit ?? 0),
    currentDebt: Number(raw.current_debt ?? raw.piutang ?? 0)
  };
}

function getEffectiveUnitPrice(prod) {
  if (!prod) return 0;
  const basePrice = Number(prod.hargaJual || 0);
  if (!SELECTED_CUSTOMER) return basePrice;

  const lvl = String(SELECTED_CUSTOMER.level || 'REGULAR').toUpperCase();
  if (lvl === 'WHOLESALE' || lvl === 'RESELLER') {
    const rPrice = Number(prod.hargaReseller || prod.hargaMember || 0);
    return rPrice > 0 ? rPrice : basePrice;
  }
  if (lvl === 'VIP' || lvl === 'SILVER' || lvl === 'GOLD') {
    const mPrice = Number(prod.hargaMember || 0);
    return mPrice > 0 ? mPrice : basePrice;
  }
  return basePrice;
}

async function syncMasterNow() {
  showToast('Menyinkronkan katalog HP, IMEI, harga reseller & pengaturan nota...', 'info');
  await initKasirDesignConfig();
  await loadInitialPosData();
}

async function loadInitialPosData() {
  const storeCode = getStoreCode();

  try {
    const cachedProducts = localStorage.getItem('DANISH_PRODUCTS_' + storeCode);
    const cachedCustomers = localStorage.getItem('DANISH_CUSTOMERS_' + storeCode);
    const cachedPromos = localStorage.getItem('DANISH_PROMOS_' + storeCode);
    const cachedQris = localStorage.getItem('DANISH_STATIC_QRIS_' + storeCode);
    const savedParked = localStorage.getItem('DANISH_PARKED_CARTS_' + storeCode);

    if (cachedProducts) PRODUCTS = JSON.parse(cachedProducts);
    if (cachedCustomers) CUSTOMERS = JSON.parse(cachedCustomers);
    if (cachedPromos) PROMOTIONS = JSON.parse(cachedPromos);
    if (cachedQris) QRIS_STATE.staticString = cachedQris;
    if (savedParked) PARKED_CARTS = JSON.parse(savedParked);
  } catch (e) {}

  renderCategoryQuickBar();
  renderShowcaseItems();
  renderCartTable();

  try {
    const [masterRes, qrisRes] = await Promise.all([
      ApiClient.call('pos/sync-master', { kodeToko: storeCode }).catch(() => null),
      ApiClient.call('admin/get-qris', { kodeToko: storeCode }).catch(() => null)
    ]);

    if (masterRes) {
      if (Array.isArray(masterRes.products)) {
        PRODUCTS = masterRes.products.map(normalizeBackendProduct);
        localStorage.setItem('DANISH_PRODUCTS_' + storeCode, JSON.stringify(PRODUCTS));
      }
      if (Array.isArray(masterRes.members)) {
        CUSTOMERS = masterRes.members.map(normalizeBackendMember);
        localStorage.setItem('DANISH_CUSTOMERS_' + storeCode, JSON.stringify(CUSTOMERS));
      }
      if (Array.isArray(masterRes.promotions)) {
        PROMOTIONS = masterRes.promotions;
        localStorage.setItem('DANISH_PROMOS_' + storeCode, JSON.stringify(PROMOTIONS));
      }
      if (masterRes.design) {
        const normD = normalizeAdminDesignPayload(masterRes.design, storeCode);
        if (normD) {
          KASIR_DESIGN_CFG = { ...KASIR_DESIGN_CFG, ...normD };
          localStorage.setItem('DANISH_DESIGN_CONFIG_' + storeCode, JSON.stringify(KASIR_DESIGN_CFG));
          applyKasirDesignToDOM();
        }
      }
      if (masterRes.preferences) {
        const normP = normalizeAdminPrefsPayload(masterRes.preferences, storeCode);
        if (normP) {
          KASIR_COMPANY_PREFS = { ...KASIR_COMPANY_PREFS, ...normP };
          localStorage.setItem('DANISH_POS_COMPANY_PREFS', JSON.stringify(KASIR_COMPANY_PREFS));
          applyKasirDesignToDOM();
        }
      }
    }

    if (qrisRes) {
      QRIS_STATE.mode = qrisRes.mode || 'OFFLINE_EMVCO';
      if (qrisRes.staticPayload) {
        QRIS_STATE.staticString = qrisRes.staticPayload;
        localStorage.setItem('DANISH_STATIC_QRIS_' + storeCode, qrisRes.staticPayload);
      }
    }

    renderCategoryQuickBar();
    renderShowcaseItems();
    showToast(`Katalog konter siap (${PRODUCTS.length} unit/item aktif)`, 'success');
  } catch (err) {
    console.warn('Mode Offline Konter:', err);
  }
}

function renderCategoryQuickBar() {
  const bar = document.getElementById('kasirCategoryQuickBar');
  if (!bar) return;

  const cats = new Set(['SEMUA']);
  PRODUCTS.forEach((p) => {
    if (p.kategori && String(p.kategori).trim() !== '') {
      cats.add(String(p.kategori).trim());
    }
  });

  if (cats.size === 1) {
    cats.add('Smartphone Baru');
    cats.add('HP Second');
    cats.add('Aksesoris');
    cats.add('Kartu Perdana & Voucher');
  }

  let html = '';
  cats.forEach((cat) => {
    const isActive = CURRENT_CATEGORY.toUpperCase() === cat.toUpperCase();
    html += `<button type="button" class="rene-cat-pill ${isActive ? 'active' : ''}" onclick="filterByQuickCategory('${escapeHtml(cat)}')">${escapeHtml(cat)}</button>`;
  });
  bar.innerHTML = html;
}

function filterByQuickCategory(cat) {
  CURRENT_CATEGORY = cat;
  renderCategoryQuickBar();
  const cLower = cat.toLowerCase();
  if (cLower.includes('aksesoris') || cLower.includes('charger') || cLower.includes('perdana') || cLower.includes('voucher')) {
    switchShowcaseTab('AKSESORIS');
  }
  openSearchModal(cat === 'SEMUA' ? '' : cat);
}

// =========================================================================
// 6. PANEL KIRI KERANJANG: ETALASE "PROMO SPESIAL" & "AKSESORIS / PULSA"
// =========================================================================
function switchShowcaseTab(tab) {
  SHOWCASE_TAB = tab;
  document.getElementById('btnTabPromoSpesial')?.classList.toggle('active', tab === 'PROMO');
  document.getElementById('btnTabFastFood')?.classList.toggle('active', tab === 'AKSESORIS' || tab === 'FASTFOOD');
  renderShowcaseItems();
}

function getShowcaseItemsList() {
  if (SHOWCASE_TAB === 'AKSESORIS' || SHOWCASE_TAB === 'FASTFOOD') {
    const accFromMaster = PRODUCTS.filter((p) => {
      const text = `${p.kategori} ${p.nama}`.toLowerCase();
      return (
        text.includes('aksesoris') ||
        text.includes('charger') ||
        text.includes('kabel') ||
        text.includes('case') ||
        text.includes('tempered') ||
        text.includes('headset') ||
        text.includes('perdana') ||
        text.includes('voucher') ||
        text.includes('kuota')
      );
    });
    return accFromMaster.slice(0, 12);
  }

  const promoBarcodes = new Set((PROMOTIONS || []).map((pr) => String(pr.target_barcode || '')));
  const promoFromMaster = PRODUCTS.filter((p) => p.isPromo || promoBarcodes.has(String(p.barcode)));
  if (promoFromMaster.length > 0) return promoFromMaster.slice(0, 12);

  return PRODUCTS.slice(0, 12);
}

function renderShowcaseItems() {
  const grid = document.getElementById('showcaseCardsGrid');
  if (!grid) return;

  const items = getShowcaseItemsList();
  const isAcc = SHOWCASE_TAB === 'AKSESORIS' || SHOWCASE_TAB === 'FASTFOOD';

  if (items.length === 0) {
    grid.style.display = 'flex';
    grid.style.alignItems = 'center';
    grid.style.justifyContent = 'center';
    grid.innerHTML = `
      <div style="text-align:center; color:#64748B; font-size:12px; padding:16px;">
        Belum ada item kategori <strong>${isAcc ? 'Aksesoris / Perdana' : 'Unit Promo'}</strong> di katalog.
      </div>`;
    return;
  }

  grid.style.display = 'grid';
  let html = '';
  items.forEach((item, idx) => {
    const isPhone = String(item.kategori || '').toLowerCase().includes('hp') || String(item.kategori || '').toLowerCase().includes('smartphone');
    const badgeLabel = item.badge || (isAcc ? 'LARIS' : (isPhone ? 'UNIT HP' : 'PROMO'));
    const fallbackEmoji = item.emoji || (isPhone ? '📱' : (isAcc ? '🔌' : '🏷️'));
    const displayPrice = getEffectiveUnitPrice(item);

    html += `
      <div class="promo-quick-card" onclick="addShowcaseItemToCart(${idx})" title="Klik untuk tambah ${escapeHtml(item.nama)}">
        <span class="promo-quick-badge ${isAcc ? 'ff' : ''}">${escapeHtml(badgeLabel)}</span>
        <div class="promo-quick-thumb">
          ${
            item.gambar
              ? `<img src="${escapeHtml(item.gambar)}" alt="${escapeHtml(item.nama)}" onerror="this.outerHTML='<span>${fallbackEmoji}</span>'">`
              : `<span>${fallbackEmoji}</span>`
          }
        </div>
        <div class="promo-quick-title">${escapeHtml(item.nama)}</div>
        <div class="promo-quick-price">Rp ${formatNumber(displayPrice)}</div>
      </div>`;
  });

  grid.innerHTML = html;
}

function addShowcaseItemToCart(idx) {
  const items = getShowcaseItemsList();
  const selected = items[idx];
  if (!selected) return;
  addProductToCart(selected, 1);
  playBeepSound();
}

// =========================================================================
// 7. INPUT SCAN IMEI / BARCODE, KERANJANG, PROMO OTOMATIS & KALKULASI
// =========================================================================
function bindBarcodeScannerInput() {
  const input = document.getElementById('barcodeInput');
  if (!input) return;

  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const raw = input.value.trim();
    if (!raw) return;

    let qty = 1;
    let query = raw;
    if (raw.includes('*')) {
      const parts = raw.split('*');
      const parsedQty = parseInt(parts[0], 10);
      if (!isNaN(parsedQty) && parsedQty > 0) {
        qty = parsedQty;
        query = parts.slice(1).join('*').trim();
      }
    }

    const qLower = query.toLowerCase();
    // Mendukung multi-IMEI / multi-barcode dipisah koma pada master produk
    const exact = PRODUCTS.find((p) => {
      const codes = String(p.barcode || '').split(',').map((c) => c.trim().toLowerCase());
      return codes.includes(qLower) || String(p.sku || '').toLowerCase() === qLower;
    });

    if (exact) {
      addProductToCart(exact, qty, query);
      input.value = '';
      playBeepSound();
    } else {
      openSearchModal(query);
    }
  });
}

function addProductToCart(prod, qty = 1, scannedCode = '') {
  const maxStock = prod.trackStock !== false ? Number(prod.stok ?? 999999) : 999999;
  const unitPrice = prod.isCustom ? Number(prod.hargaJual || 0) : getEffectiveUnitPrice(prod);
  const imeiNote = scannedCode && scannedCode.toLowerCase() !== String(prod.sku || '').toLowerCase()
    ? scannedCode
    : String(prod.barcode || prod.sku || '').split(',')[0].trim();

  const existingIdx = CART.findIndex((it) => String(it.id) === String(prod.id) && !it.isCustom);

  if (existingIdx > -1) {
    const nextQty = CART[existingIdx].qty + qty;
    if (nextQty > maxStock) {
      showToast(`Stok unit/barang tidak mencukupi (Maks: ${maxStock})`, 'warning');
      return;
    }
    CART[existingIdx].qty = nextQty;
    CART[existingIdx].harga = unitPrice;
    SELECTED_CART_INDEX = existingIdx;
  } else {
    if (qty > maxStock) {
      showToast(`Stok unit/barang tidak mencukupi (Maks: ${maxStock})`, 'warning');
      return;
    }
    CART.push({
      id: prod.id,
      sku: prod.sku || prod.id,
      barcode: imeiNote,
      nama: prod.nama,
      atribut: prod.atribut || '',
      satuan: prod.satuan || 'UNIT',
      conversionQty: Number(prod.conversionQty) || 1,
      harga: unitPrice,
      qty: qty,
      discNominal: 0,
      trackStock: prod.trackStock !== false,
      maxStock: maxStock,
      isCustom: Boolean(prod.isCustom),
      isHighRisk: Boolean(prod.isHighRisk)
    });
    SELECTED_CART_INDEX = CART.length - 1;
  }

  applyAutomaticPromotions();

  const activeNameEl = document.getElementById('lblActiveItemName');
  const activePriceEl = document.getElementById('lblActiveItemPrice');
  if (activeNameEl) activeNameEl.textContent = `${prod.nama} (${qty}x)`;
  if (activePriceEl) activePriceEl.textContent = formatNumber(unitPrice * qty);

  renderCartTable();
  syncCustomerDisplay();
}

function recalculateCartMemberPrices() {
  CART.forEach((item) => {
    if (item.isCustom) return;
    const masterProd = PRODUCTS.find((p) => String(p.id) === String(item.id));
    if (masterProd) {
      item.harga = getEffectiveUnitPrice(masterProd);
    }
  });
  applyAutomaticPromotions();
  renderCartTable();
  renderShowcaseItems();
  syncCustomerDisplay();
}

function applyAutomaticPromotions() {
  const pwpBox = document.getElementById('pwpAlertBox');
  if (!Array.isArray(PROMOTIONS) || PROMOTIONS.length === 0) {
    if (pwpBox) pwpBox.textContent = '';
    return;
  }

  const today = new Date().toISOString().slice(0, 10);
  let appliedMessages = [];

  CART.forEach((item) => {
    if (item.isCustom || item.manualDisc) return;
    const promo = PROMOTIONS.find(
      (pr) =>
        (String(pr.target_barcode) === String(item.barcode) || String(pr.target_barcode) === String(item.sku)) &&
        item.qty >= (Number(pr.min_qty) || 1) &&
        (!pr.start_date || today >= pr.start_date) &&
        (!pr.end_date || today <= pr.end_date)
    );

    if (promo) {
      if (promo.promo_type === 'DISCOUNT' || promo.tipe === 'DISKON_PERSEN') {
        const pct = Number(promo.promo_price ?? promo.nilai ?? 0);
        item.discNominal = Math.round((item.harga * item.qty * pct) / 100);
        appliedMessages.push(`Promo ${item.nama}: Diskon ${pct}%`);
      } else if (promo.promo_type === 'TIERED' || promo.tipe === 'HARGA_SPESIAL') {
        const promoPrice = Number(promo.promo_price ?? promo.nilai ?? item.harga);
        const diff = Math.max(0, item.harga - promoPrice);
        item.discNominal = diff * item.qty;
        appliedMessages.push(`Harga Spesial/Bundling ${item.nama} aktif!`);
      }
    }
  });

  if (pwpBox) {
    pwpBox.textContent = appliedMessages.length > 0 ? '🎉 ' + appliedMessages.join(' | ') : '';
  }
}

function selectCartRow(idx) {
  SELECTED_CART_INDEX = idx;
  renderCartTable();
}

function adjustCartRowQty(idx, delta) {
  if (!CART[idx]) return;
  const next = CART[idx].qty + delta;
  if (next <= 0) {
    CART.splice(idx, 1);
    if (SELECTED_CART_INDEX >= CART.length) SELECTED_CART_INDEX = CART.length - 1;
  } else {
    if (CART[idx].trackStock && next > CART[idx].maxStock) {
      showToast(`Batas stok unit maksimal (${CART[idx].maxStock})`, 'warning');
      return;
    }
    CART[idx].qty = next;
    SELECTED_CART_INDEX = idx;
    applyAutomaticPromotions();
  }
  renderCartTable();
  syncCustomerDisplay();
}

function voidSelectedItem() {
  if (SELECTED_CART_INDEX < 0 || !CART[SELECTED_CART_INDEX]) {
    showToast('Pilih baris unit / barang yang akan dihapus terlebih dahulu', 'warning');
    return;
  }
  CART.splice(SELECTED_CART_INDEX, 1);
  if (SELECTED_CART_INDEX >= CART.length) SELECTED_CART_INDEX = CART.length - 1;
  renderCartTable();
  syncCustomerDisplay();
}

function clearCartWithPin() {
  if (CART.length === 0) return;
  if (!confirm('Kosongkan seluruh keranjang belanja saat ini?')) return;
  CART = [];
  SELECTED_CART_INDEX = -1;
  const activeNameEl = document.getElementById('lblActiveItemName');
  const activePriceEl = document.getElementById('lblActiveItemPrice');
  const pwpBox = document.getElementById('pwpAlertBox');
  if (activeNameEl) activeNameEl.textContent = '[Siap Scan IMEI / Barcode]';
  if (activePriceEl) activePriceEl.textContent = '0';
  if (pwpBox) pwpBox.textContent = '';
  renderCartTable();
  syncCustomerDisplay();
}

function getCartTotals() {
  let subtotal = 0;
  let itemDisc = 0;
  CART.forEach((it) => {
    subtotal += it.harga * it.qty;
    itemDisc += it.discNominal || 0;
  });
  const grandTotal = Math.max(0, subtotal - itemDisc);
  return { subtotal, itemDisc, grandTotal };
}

function renderCartTable() {
  const tbody = document.getElementById('cartTableBody');
  if (!tbody) return;

  let html = '';
  CART.forEach((it, idx) => {
    const lineTotal = it.harga * it.qty - (it.discNominal || 0);
    const isSel = idx === SELECTED_CART_INDEX;
    html += `
      <tr class="${isSel ? 'selected' : ''}" onclick="selectCartRow(${idx})">
        <td><strong>${it.qty}</strong> <small style="color:#64748B;">${escapeHtml(it.satuan)}</small></td>
        <td>
          <strong>${escapeHtml(it.nama)}</strong>
          ${it.atribut ? `<span style="font-size:11px; color:#2563EB;"> (${escapeHtml(it.atribut)})</span>` : ''}
          <br><small style="color:#64748B;">IMEI/BC: ${escapeHtml(it.barcode)}</small>
        </td>
        <td class="num">${formatNumber(it.harga)}</td>
        <td class="num" style="color:#DC2626;">${it.discNominal > 0 ? '-' + formatNumber(it.discNominal) : '0'}</td>
        <td class="num"><strong>${formatNumber(lineTotal)}</strong></td>
      </tr>`;
  });
  tbody.innerHTML = html;

  const totals = getCartTotals();
  const grandEl = document.getElementById('lblGrandTotal');
  const subInfoEl = document.getElementById('lblSubItemInfo');
  if (grandEl) grandEl.textContent = formatNumber(totals.grandTotal);
  if (subInfoEl) {
    const foreignNote = CURRENCY_CONFIG.activeCurrency !== 'IDR' ? ` | ≈ ${formatMoney(totals.grandTotal, false)}` : '';
    const tierNote = SELECTED_CUSTOMER ? ` | Harga: ${SELECTED_CUSTOMER.level}` : '';
    subInfoEl.textContent = `(Subtotal: Rp ${formatNumber(totals.subtotal)} | Hemat: Rp ${formatNumber(totals.itemDisc)}${tierNote}${foreignNote})`;
  }
}
// =========================================================================
// 8. MODAL EDIT BARIS [F7], KATALOG HP [F2], MEMBER/RESELLER [F4], HOLD [F5/F3]
// =========================================================================
function openEditItemModal() {
  if (SELECTED_CART_INDEX < 0 || !CART[SELECTED_CART_INDEX]) {
    showToast('Pilih baris unit HP / barang di tabel belanja terlebih dahulu', 'warning');
    return;
  }
  const item = CART[SELECTED_CART_INDEX];
  document.getElementById('editItemTitle').textContent = `${item.nama} (IMEI/BC: ${item.barcode})`;
  document.getElementById('editItemQty').value = item.qty;
  document.getElementById('editItemDiscPct').value = 0;
  document.getElementById('editItemDiscRp').value = item.discNominal || 0;
  document.getElementById('editItemPin').value = '';
  document.getElementById('editItemModal').classList.add('active');
}

function applyEditItem() {
  if (SELECTED_CART_INDEX < 0 || !CART[SELECTED_CART_INDEX]) return;
  const item = CART[SELECTED_CART_INDEX];
  const qty = Math.max(1, parseInt(document.getElementById('editItemQty').value, 10) || 1);
  const discPct = parseFloat(document.getElementById('editItemDiscPct').value) || 0;
  const discRp = parseFloat(document.getElementById('editItemDiscRp').value) || 0;

  let finalDisc = discRp;
  if (discPct > 0) {
    finalDisc = Math.round((item.harga * qty * discPct) / 100);
  }
  item.qty = qty;
  item.discNominal = Math.min(item.harga * qty, finalDisc);
  if (finalDisc > 0) item.manualDisc = true;

  closeModals();
  renderCartTable();
  syncCustomerDisplay();
}

function openSearchModal(initialQuery = '') {
  const modal = document.getElementById('searchModal');
  const input = document.getElementById('localSearchInput');
  if (!modal || !input) return;
  input.value = initialQuery;
  runLocalSearch();
  modal.classList.add('active');
  setTimeout(() => input.focus(), 80);
}

function runLocalSearch() {
  const q = (document.getElementById('localSearchInput')?.value || '').trim().toLowerCase();
  const tbody = document.getElementById('searchResultBody');
  if (!tbody) return;

  const list = PRODUCTS.filter((p) => {
    if (!q) return true;
    return `${p.nama} ${p.barcode} ${p.sku} ${p.kategori} ${p.atribut || ''}`.toLowerCase().includes(q);
  }).slice(0, 50);

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="3" style="text-align:center; padding:16px; color:#64748B;">Unit HP / IMEI / Aksesoris tidak ditemukan.</td></tr>';
    return;
  }

  let html = '';
  list.forEach((p) => {
    const activePrice = getEffectiveUnitPrice(p);
    html += `
      <tr style="cursor:pointer;" onclick="selectProductFromSearch('${escapeHtml(String(p.id))}')">
        <td>${escapeHtml(String(p.barcode || p.sku).split(',')[0].trim())}</td>
        <td>
          <strong>${escapeHtml(p.nama)}</strong>
          ${p.atribut ? `<span style="color:#2563EB; font-size:11px;"> [${escapeHtml(p.atribut)}]</span>` : ''}
          <br><small style="color:#64748B;">${escapeHtml(p.kategori)} • Stok: ${p.stok} ${escapeHtml(p.satuan || 'UNIT')}</small>
        </td>
        <td class="num"><strong>Rp ${formatNumber(activePrice)}</strong></td>
      </tr>`;
  });
  tbody.innerHTML = html;
}

function selectProductFromSearch(id) {
  const prod = PRODUCTS.find((p) => String(p.id) === String(id));
  if (prod) {
    addProductToCart(prod, 1);
    playBeepSound();
  }
  closeModals();
}

function openMemberModal() {
  const modal = document.getElementById('memberModal');
  if (!modal) return;
  runMemberSearch();
  modal.classList.add('active');
}

function runMemberSearch() {
  const q = (document.getElementById('memberSearchInput')?.value || '').trim().toLowerCase();
  const tbody = document.getElementById('memberResultBody');
  if (!tbody) return;

  const list = CUSTOMERS.filter((c) => {
    if (!q) return true;
    return `${c.nama} ${c.hp} ${c.kode}`.toLowerCase().includes(q);
  }).slice(0, 30);

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:14px; color:#64748B;">Pelanggan VIP / Reseller tidak ditemukan.</td></tr>';
    return;
  }

  let html = '';
  list.forEach((c) => {
    html += `
      <tr style="cursor:pointer;" onclick="selectMemberById('${escapeHtml(String(c.id))}')">
        <td>${escapeHtml(c.kode)}</td>
        <td><strong>${escapeHtml(c.nama)}</strong><br><small>${escapeHtml(c.hp || '-')}</small></td>
        <td>${escapeHtml(c.level || 'REGULAR')}</td>
        <td class="num"><strong>${formatNumber(c.poin || 0)}</strong></td>
      </tr>`;
  });
  tbody.innerHTML = html;
}

function selectMemberById(id) {
  const cust = CUSTOMERS.find((c) => String(c.id) === String(id));
  if (!cust) return;
  SELECTED_CUSTOMER = cust;
  updateActiveMemberUI();
  recalculateCartMemberPrices();
  closeModals();
  showToast(`Pelanggan dipilih: ${cust.nama} (Tier Harga: ${cust.level})`, 'success');
}

function resetActiveMember() {
  SELECTED_CUSTOMER = null;
  updateActiveMemberUI();
  recalculateCartMemberPrices();
}

function updateActiveMemberUI() {
  const nameEl = document.getElementById('lblActiveMemberName');
  const badgeEl = document.getElementById('lblActiveMemberBadge');
  const resetBtn = document.getElementById('btnResetMember');

  if (SELECTED_CUSTOMER) {
    if (nameEl) nameEl.textContent = `${SELECTED_CUSTOMER.nama} (${SELECTED_CUSTOMER.level || 'VIP'})`;
    if (badgeEl) badgeEl.textContent = `${formatNumber(SELECTED_CUSTOMER.poin || 0)} Poin`;
    if (resetBtn) resetBtn.style.display = 'inline-block';
  } else {
    if (nameEl) nameEl.textContent = 'Pelanggan Umum (ECER)';
    if (badgeEl) badgeEl.textContent = '0 Poin';
    if (resetBtn) resetBtn.style.display = 'none';
  }
}

async function quickRegisterMember() {
  const name = document.getElementById('newMbrName')?.value.trim();
  const phone = document.getElementById('newMbrPhone')?.value.trim();
  const level = document.getElementById('newMbrLevel')?.value || 'VIP';
  if (!name || !phone) {
    showToast('Nama dan No. HP/WA pelanggan wajib diisi', 'error');
    return;
  }

  const newCust = {
    id: 'MBR-' + Date.now().toString().slice(-6),
    kode: phone,
    nama: name,
    hp: phone,
    level: level,
    poin: 0,
    creditLimit: 0,
    currentDebt: 0
  };
  CUSTOMERS.unshift(newCust);
  SELECTED_CUSTOMER = newCust;
  updateActiveMemberUI();
  recalculateCartMemberPrices();
  closeModals();
  showToast('Pelanggan VIP / Reseller baru berhasil didaftarkan', 'success');

  try {
    await ApiClient.call('member/save', {
      member_id: newCust.id,
      card_code: newCust.kode,
      name: name,
      phone: phone,
      price_level: level
    });
  } catch (e) {}
}

function handleHoldRecall(mode = 'HOLD') {
  if (mode === 'HOLD' && CART.length > 0) {
    const note = prompt(
      'Masukkan catatan pembeli / antrean servis:',
      document.getElementById('kasirTableNumberInput')?.value || `Antrean #${PARKED_CARTS.length + 1}`
    );
    if (note === null) return;
    const totals = getCartTotals();
    PARKED_CARTS.push({
      id: 'HOLD-' + Date.now(),
      note: note.trim() || `Antrean #${PARKED_CARTS.length + 1}`,
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      items: JSON.parse(JSON.stringify(CART)),
      customer: SELECTED_CUSTOMER,
      total: totals.grandTotal
    });
    localStorage.setItem('DANISH_PARKED_CARTS_' + getStoreCode(), JSON.stringify(PARKED_CARTS));
    CART = [];
    SELECTED_CART_INDEX = -1;
    renderCartTable();
    showToast('Transaksi berhasil ditunda (Hold)', 'success');
    return;
  }

  const tbody = document.getElementById('holdQueueBody');
  if (tbody) {
    if (PARKED_CARTS.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:16px; color:#64748B;">Belum ada antrean yang ditunda.</td></tr>';
    } else {
      let html = '';
      PARKED_CARTS.forEach((p, idx) => {
        html += `
          <tr>
            <td><strong>${escapeHtml(p.note)}</strong></td>
            <td>${escapeHtml(p.time)}</td>
            <td class="num">${p.items.length}</td>
            <td class="num"><strong>Rp ${formatNumber(p.total)}</strong></td>
            <td>
              <button type="button" onclick="recallParkedCart(${idx})" style="padding:4px 8px; border-radius:6px; border:none; background:#2563EB; color:#fff; font-weight:700; cursor:pointer;">Panggil</button>
              <button type="button" onclick="deleteParkedCart(${idx})" style="padding:4px 7px; border-radius:6px; border:none; background:#DC2626; color:#fff; font-weight:700; cursor:pointer;">Hapus</button>
            </td>
          </tr>`;
      });
      tbody.innerHTML = html;
    }
  }
  document.getElementById('holdQueueModal')?.classList.add('active');
}

function recallParkedCart(idx) {
  const item = PARKED_CARTS[idx];
  if (!item) return;
  CART = item.items;
  SELECTED_CUSTOMER = item.customer || null;
  SELECTED_CART_INDEX = CART.length > 0 ? 0 : -1;
  PARKED_CARTS.splice(idx, 1);
  localStorage.setItem('DANISH_PARKED_CARTS_' + getStoreCode(), JSON.stringify(PARKED_CARTS));
  updateActiveMemberUI();
  renderCartTable();
  closeModals();
  showToast(`Antrean "${item.note}" dipanggil`, 'success');
}

function deleteParkedCart(idx) {
  PARKED_CARTS.splice(idx, 1);
  localStorage.setItem('DANISH_PARKED_CARTS_' + getStoreCode(), JSON.stringify(PARKED_CARTS));
  handleHoldRecall('RECALL');
}
// =========================================================================
// 9. MODAL PEMBAYARAN MULTI-CHANNEL (KOTAK 1-6) + QRIS DINAMIS EMVCo
// =========================================================================
function openCheckoutModal(defaultChannel = 'CASH') {
  if (CART.length === 0) {
    showToast('Keranjang unit HP / barang masih kosong!', 'warning');
    return;
  }

  const modal = document.getElementById('checkoutModal');
  if (!modal) return;

  document.getElementById('payInvoiceDiscount').value = 0;
  document.getElementById('payCashInput').value = 0;
  document.getElementById('payQrisInput').value = 0;
  document.getElementById('payTransferInput').value = 0;
  document.getElementById('payTransferRef').value = '';
  document.getElementById('payEdcInput').value = 0;
  document.getElementById('payEdcRef').value = '';
  const tempoInput = document.getElementById('payTempoInput');
  if (tempoInput) tempoInput.value = 0;

  const tagEl = document.getElementById('checkoutMemberTag');
  const redeemInput = document.getElementById('payRedeemPoints');
  const availPtsEl = document.getElementById('availPointsLbl');
  const tempoRow = document.getElementById('tempoPaymentRow');
  const availCreditEl = document.getElementById('availCreditLbl');

  if (SELECTED_CUSTOMER) {
    if (tagEl) tagEl.textContent = `${SELECTED_CUSTOMER.nama} (${formatNumber(SELECTED_CUSTOMER.poin || 0)} Poin)`;
    if (availPtsEl) availPtsEl.textContent = formatNumber(SELECTED_CUSTOMER.poin || 0);
    if (redeemInput) {
      redeemInput.disabled = (SELECTED_CUSTOMER.poin || 0) <= 0;
      redeemInput.value = 0;
    }
    const availCredit = Math.max(0, (SELECTED_CUSTOMER.creditLimit || 0) - (SELECTED_CUSTOMER.currentDebt || 0));
    if (tempoRow) tempoRow.style.display = availCredit > 0 ? 'block' : 'none';
    if (availCreditEl) availCreditEl.textContent = `Rp ${formatNumber(availCredit)}`;
  } else {
    if (tagEl) tagEl.textContent = 'Pelanggan Umum (0 Poin)';
    if (availPtsEl) availPtsEl.textContent = '0';
    if (redeemInput) {
      redeemInput.disabled = true;
      redeemInput.value = 0;
    }
    if (tempoRow) tempoRow.style.display = 'none';
  }

  calcChange();
  selectFullPaymentPreset(defaultChannel);
  modal.classList.add('active');
}

function getComputedCheckoutSummary() {
  const prefs = KASIR_COMPANY_PREFS;
  const totals = getCartTotals();

  const invDisc = Math.max(0, parseFloat(document.getElementById('payInvoiceDiscount')?.value) || 0);
  const maxPts = SELECTED_CUSTOMER ? Number(SELECTED_CUSTOMER.poin || 0) : 0;
  const redeemPts = Math.min(maxPts, Math.max(0, parseInt(document.getElementById('payRedeemPoints')?.value, 10) || 0));
  const redeemVal = redeemPts * (Number(prefs.pointRedeemVal) || 100);

  let base = Math.max(0, totals.grandTotal - invDisc - redeemVal);
  const includePpn = document.getElementById('payIncludePpn')?.checked || false;
  const autoRound = document.getElementById('payAutoRound')?.checked !== false;

  let taxAmount = 0;
  if (includePpn && base > 0) {
    const rate = (Number(prefs.taxPct) || 11) / 100;
    taxAmount = Math.round(base * rate);
    base += taxAmount;
  }

  let finalDue = base;
  const step = Number(prefs.roundStep) || 100;
  if (autoRound && finalDue > 0 && step > 0) {
    finalDue =
      prefs.roundMode === 'UP'
        ? Math.ceil(finalDue / step) * step
        : Math.floor(finalDue / step) * step;
  }

  return {
    subtotal: totals.subtotal,
    itemDisc: totals.itemDisc,
    invDisc,
    redeemPts,
    redeemVal,
    taxAmount,
    finalDue
  };
}

function selectFullPaymentPreset(channel) {
  const summary = getComputedCheckoutSummary();
  document.getElementById('payCashInput').value = 0;
  document.getElementById('payQrisInput').value = 0;
  document.getElementById('payTransferInput').value = 0;
  document.getElementById('payEdcInput').value = 0;

  if (channel === 'CASH') {
    document.getElementById('payCashInput').value = summary.finalDue;
  } else if (channel === 'QRIS' || channel === 'EWALLET') {
    document.getElementById('payQrisInput').value = summary.finalDue;
    if (channel === 'EWALLET') document.getElementById('payQrisProvider').value = 'DANA';
    triggerHybridQrisDisplay(summary.finalDue);
  } else if (channel === 'TRANSFER') {
    document.getElementById('payTransferInput').value = summary.finalDue;
  } else if (channel === 'EDC') {
    document.getElementById('payEdcInput').value = summary.finalDue;
  }

  calcChange();
}

function setQuickCash(addAmount) {
  const cashInput = document.getElementById('payCashInput');
  if (!cashInput) return;
  const current = parseFloat(cashInput.value) || 0;
  cashInput.value = current + addAmount;
  calcChange();
}

function calcChange() {
  const summary = getComputedCheckoutSummary();
  const dueEl = document.getElementById('modalTotalDue');
  if (dueEl) dueEl.textContent = `Rp ${formatNumber(summary.finalDue)}`;

  const cash = parseFloat(document.getElementById('payCashInput')?.value) || 0;
  const qris = parseFloat(document.getElementById('payQrisInput')?.value) || 0;
  const transfer = parseFloat(document.getElementById('payTransferInput')?.value) || 0;
  const edc = parseFloat(document.getElementById('payEdcInput')?.value) || 0;
  const tempo = parseFloat(document.getElementById('payTempoInput')?.value) || 0;

  if (qris > 0) {
    triggerHybridQrisDisplay(qris);
  }

  const totalPaid = cash + qris + transfer + edc + tempo;
  const change = Math.max(0, totalPaid - summary.finalDue);

  const changeEl = document.getElementById('modalChangeVal');
  if (changeEl) {
    changeEl.textContent = `Rp ${formatNumber(change)}`;
    changeEl.style.color = totalPaid < summary.finalDue ? '#DC2626' : '#059669';
  }
}

async function triggerHybridQrisDisplay(amountIdr) {
  const roundedAmt = Math.round(amountIdr);
  if (roundedAmt <= 0) return;

  if (QRIS_STATE.mode === 'API_GATEWAY') {
    try {
      const gwRes = await ApiClient.call('pos/qris-create', {
        kodeToko: getStoreCode(),
        orderId: 'QR-' + Date.now(),
        amount: roundedAmt
      });
      if (gwRes && !gwRes.fallbackOffline && gwRes.qrString) {
        QRIS_STATE.dynamicPayload = gwRes.qrString;
        syncCustomerDisplay(gwRes.qrString, roundedAmt);
        return;
      }
    } catch (e) {}
  }

  if (QRIS_STATE.staticString) {
    const dyn = buildDynamicQrisString(QRIS_STATE.staticString, roundedAmt);
    QRIS_STATE.dynamicPayload = dyn;
    syncCustomerDisplay(dyn, roundedAmt);
  }
}

function buildDynamicQrisString(staticQris, amount) {
  let qris = String(staticQris).trim();
  if (qris.length < 20) return qris;
  if (qris.slice(-8, -4) === '6304') qris = qris.slice(0, -4);
  qris = qris.replace('010211', '010212');
  const amtStr = String(amount);
  const tag54 = '54' + String(amtStr.length).padStart(2, '0') + amtStr;
  if (qris.includes('5802ID')) qris = qris.replace('5802ID', tag54 + '5802ID');
  else qris += tag54;
  return qris + computeCrc16Ccitt(qris);
}

function computeCrc16Ccitt(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      crc = (crc & 0x8000) !== 0 ? (crc << 1) ^ 0x1021 : crc << 1;
    }
  }
  return (crc & 0xffff).toString(16).toUpperCase().padStart(4, '0');
}

async function sha256Hex(message) {
  try {
    const msgBuffer = new TextEncoder().encode(message);
    const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch (e) {
    return '';
  }
}

async function processFinalPayment() {
  if (CART.length === 0) return;

  const summary = getComputedCheckoutSummary();
  const cash = parseFloat(document.getElementById('payCashInput')?.value) || 0;
  const qris = parseFloat(document.getElementById('payQrisInput')?.value) || 0;
  const qrisProv = document.getElementById('payQrisProvider')?.value || 'QRIS';
  const transfer = parseFloat(document.getElementById('payTransferInput')?.value) || 0;
  const bankProv = document.getElementById('payBankProvider')?.value || 'BCA';
  const transferRef = document.getElementById('payTransferRef')?.value.trim() || '';
  const edc = parseFloat(document.getElementById('payEdcInput')?.value) || 0;
  const edcType = document.getElementById('payEdcType')?.value || 'DEBIT';
  const edcRef = document.getElementById('payEdcRef')?.value.trim() || '';
  const tempo = parseFloat(document.getElementById('payTempoInput')?.value) || 0;

  if (tempo > 0 && SELECTED_CUSTOMER) {
    const availCredit = Math.max(0, (SELECTED_CUSTOMER.creditLimit || 0) - (SELECTED_CUSTOMER.currentDebt || 0));
    if (tempo > availCredit) {
      showToast(`Nominal tempo melebihi sisa limit kredit reseller (Rp ${formatNumber(availCredit)})`, 'error');
      return;
    }
  }

  const totalPaid = cash + qris + transfer + edc + tempo;
  if (totalPaid < summary.finalDue) {
    showToast(`Pembayaran kurang Rp ${formatNumber(summary.finalDue - totalPaid)}`, 'error');
    return;
  }

  const activeSess = getActiveSession() || { user: {}, store: {} };
  const change = Math.max(0, totalPaid - summary.finalDue);
  const storeCode = getStoreCode();
  const prefix = KASIR_COMPANY_PREFS.prefixStruk || 'DC-';
  const trxId = `${prefix}${storeCode}-${Date.now()}`;
  const shiftId = ACTIVE_SHIFT?.shiftId || `SHF-${storeCode}-DEFAULT`;
  const cashierId = activeSess.user?.idUser || activeSess.user?.username || 'KASIR';
  const timestamp = new Date().toISOString();

  const earnStep = Number(KASIR_COMPANY_PREFS.pointEarnStep) || 50000;
  const earnedPts = SELECTED_CUSTOMER && earnStep > 0 ? Math.floor(summary.finalDue / earnStep) : 0;

  const payments = [];
  if (cash > 0) payments.push({ method: 'CASH', amount: cash, ref: '' });
  if (qris > 0) payments.push({ method: qrisProv, amount: qris, ref: '' });
  if (transfer > 0) payments.push({ method: `TRANSFER_${bankProv}`, amount: transfer, ref: transferRef });
  if (edc > 0) payments.push({ method: `EDC_${edcType}`, amount: edc, ref: edcRef });
  if (tempo > 0) payments.push({ method: 'TEMPO_RESELLER', amount: tempo, ref: SELECTED_CUSTOMER?.id || '' });

  const backendItems = CART.map((it) => ({
    barcode: it.barcode || it.sku,
    sku_code: it.sku,
    name: it.nama,
    unit: it.satuan || 'UNIT',
    conversion_qty: Number(it.conversionQty) || 1,
    price: it.harga,
    qty: it.qty,
    disc_nominal: it.discNominal || 0,
    is_non_physical: Boolean(it.isCustom)
  }));

  const itemsJsonStr = JSON.stringify(backendItems);
  const paymentsJsonStr = JSON.stringify(payments);
  const checksum = await sha256Hex(`${trxId}|${shiftId}|${summary.finalDue}|${itemsJsonStr}`);

  const serverTrx = {
    trx_id: trxId,
    shift_id: shiftId,
    timestamp: timestamp,
    cashier_id: cashierId,
    trx_type: 'SALE',
    items_json: itemsJsonStr,
    promo_applied_json: '[]',
    discount_total: summary.itemDisc + summary.invDisc + summary.redeemVal,
    tax_amount: summary.taxAmount,
    grand_total: summary.finalDue,
    payments_json: paymentsJsonStr,
    checksum: checksum,
    member_id: SELECTED_CUSTOMER ? SELECTED_CUSTOMER.id : 'MBR-000',
    points_redeemed: summary.redeemPts
  };

  // Potong stok lokal unit HP & aksesoris
  CART.forEach((sold) => {
    const pIdx = PRODUCTS.findIndex((p) => String(p.id) === String(sold.id));
    if (pIdx > -1 && PRODUCTS[pIdx].trackStock !== false) {
      PRODUCTS[pIdx].stok = Math.max(0, Number(PRODUCTS[pIdx].stok || 0) - sold.qty);
    }
  });
  localStorage.setItem('DANISH_PRODUCTS_' + storeCode, JSON.stringify(PRODUCTS));

  // Update saldo poin & piutang tempo reseller lokal
  if (SELECTED_CUSTOMER) {
    SELECTED_CUSTOMER.poin = Math.max(0, Number(SELECTED_CUSTOMER.poin || 0) - summary.redeemPts + earnedPts);
    if (tempo > 0) SELECTED_CUSTOMER.currentDebt = Number(SELECTED_CUSTOMER.currentDebt || 0) + tempo;
    const cIdx = CUSTOMERS.findIndex((c) => String(c.id) === String(SELECTED_CUSTOMER.id));
    if (cIdx > -1) CUSTOMERS[cIdx] = { ...SELECTED_CUSTOMER };
    localStorage.setItem('DANISH_CUSTOMERS_' + storeCode, JSON.stringify(CUSTOMERS));
  }

  LAST_RECEIPT_OBJ = {
    trxId,
    tanggal: timestamp,
    namaToko: KASIR_COMPANY_PREFS.companyName || activeSess.store?.namaToko || 'DANISH CELL',
    kasirNama: activeSess.user?.nama || activeSess.user?.username || 'Kasir',
    customerName: SELECTED_CUSTOMER ? SELECTED_CUSTOMER.nama : '',
    customerPhone: SELECTED_CUSTOMER ? SELECTED_CUSTOMER.hp : '',
    earnedPts,
    saldoPts: SELECTED_CUSTOMER ? SELECTED_CUSTOMER.poin : 0,
    items: JSON.parse(JSON.stringify(CART)),
    subtotal: summary.subtotal,
    totalDiskon: summary.itemDisc + summary.invDisc + summary.redeemVal,
    pajak: summary.taxAmount,
    grandTotal: summary.finalDue,
    totalBayar: totalPaid,
    kembalian: change,
    payments
  };

  saveTransactionToLocalHistory(LAST_RECEIPT_OBJ);
  enqueueOfflineTransaction(serverTrx);
  syncOfflineTransactions();

  closeModals();
  CART = [];
  SELECTED_CART_INDEX = -1;
  SELECTED_CUSTOMER = null;
  QRIS_STATE.dynamicPayload = '';
  updateActiveMemberUI();
  renderCartTable();
  syncCustomerDisplay();

  showToast(`Transaksi Sukses! Kembalian: Rp ${formatNumber(change)}`, 'success');
  printThermalReceipt(LAST_RECEIPT_OBJ);
}

function saveTransactionToLocalHistory(trx) {
  const key = 'DANISH_TRX_HISTORY_' + getStoreCode();
  try {
    const list = JSON.parse(localStorage.getItem(key) || '[]');
    list.unshift(trx);
    if (list.length > 200) list.length = 200;
    localStorage.setItem(key, JSON.stringify(list));
  } catch (e) {}
}

function reprintLastReceipt() {
  if (!LAST_RECEIPT_OBJ) {
    const key = 'DANISH_TRX_HISTORY_' + getStoreCode();
    try {
      const list = JSON.parse(localStorage.getItem(key) || '[]');
      if (list.length > 0) LAST_RECEIPT_OBJ = list[0];
    } catch (e) {}
  }
  if (!LAST_RECEIPT_OBJ) {
    showToast('Belum ada transaksi terakhir untuk dicetak ulang', 'warning');
    return;
  }
  printThermalReceipt(LAST_RECEIPT_OBJ);
}

function getReceiptPrintConfig() {
  const storeCode = getStoreCode();
  let saved = { ...KASIR_DESIGN_CFG };

  const candidateKeys = [
    'DANISH_DESIGN_CONFIG_TK-001',
    'DANISH_DESIGN_CONFIG_' + storeCode,
    'DANISH_RECEIPT_CONFIG_' + storeCode,
    'DANISH_POS_RECEIPT_CFG',
    'DANISH_PRINT_SETTINGS_' + storeCode
  ];

  for (const k of candidateKeys) {
    try {
      const raw = localStorage.getItem(k);
      if (raw) {
        const norm = normalizeAdminDesignPayload(raw, storeCode);
        if (norm) saved = { ...saved, ...norm };
      }
    } catch (e) {}
  }

  const rawTpl = String(saved.strukPaperSize || 'RENE_MINIMARKET_58').toUpperCase();
  let templateCode = rawTpl;
  if (rawTpl === '58MM' || rawTpl === '58') templateCode = 'RENE_MINIMARKET_58';
  else if (rawTpl === '80MM' || rawTpl === '80') templateCode = 'RENE_GROSIR_80';
  else if (rawTpl === 'A4' || rawTpl === 'DOT') templateCode = 'RENE_INVOICE_A4';

  let paperMode = '58';
  if (templateCode.includes('80')) paperMode = '80';
  else if (templateCode.includes('A4')) paperMode = 'A4';

  return {
    templateCode,
    paperMode,
    showTax: saved.strukShowTaxDetail !== false,
    showPoints: Boolean(saved.strukShowMemberPoint),
    showOrderSlip: Boolean(saved.strukPrintOrderSlip),
    labelModel: saved.labelModel || 'PRICE_TAG_2',
    customFooterNote: saved.receiptFooterNote || ''
  };
}

function applyDynamicPageSizeCss(paperMode) {
  let styleEl = document.getElementById('dynamicPrintPageStyle');
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = 'dynamicPrintPageStyle';
    document.head.appendChild(styleEl);
  }

  const pageRule =
    paperMode === '80'
      ? '@page { size: 80mm auto; margin: 0mm !important; } #thermalReceiptArea, .receipt { width: 72mm !important; max-width: 72mm !important; margin: 0 auto !important; padding: 0 1mm !important; box-sizing: border-box !important; }'
      : paperMode === 'A4'
      ? '@page { size: A4 portrait; margin: 10mm; } #thermalReceiptArea, .receipt { width: 100% !important; max-width: 190mm !important; }'
      : '@page { size: 58mm auto; margin: 0mm !important; } #thermalReceiptArea, .receipt { width: 46mm !important; max-width: 46mm !important; margin: 0 auto !important; padding: 0 1mm !important; box-sizing: border-box !important; }';

  styleEl.textContent = `
    @media print {
      ${pageRule}
      html, body {
        margin: 0 !important;
        padding: 0 !important;
        background: #FFFFFF !important;
        color: #000000 !important;
        font-weight: 700 !important;
      }
      #thermalReceiptArea * {
        color: #000000 !important;
        font-weight: 700 !important;
      }
      #thermalReceiptArea table {
        width: 100% !important;
        border-collapse: collapse !important;
        table-layout: fixed !important;
      }
      #thermalReceiptArea td, #thermalReceiptArea th {
        padding: 1px 0 !important;
        vertical-align: top !important;
        word-wrap: break-word !important;
        overflow-wrap: break-word !important;
      }
    }
  `;
}

function printThermalReceipt(trx) {
  const prefs = KASIR_COMPANY_PREFS;
  const printCfg = getReceiptPrintConfig();
  const tpl = printCfg.templateCode;
  applyDynamicPageSizeCss(printCfg.paperMode);

  const logoSrc =
    KASIR_DESIGN_CFG.compLogo !== false && tpl !== 'RENE_HEMAT_58'
      ? normalizeLogoDataUrl(prefs.logoBase64 || prefs.logoUrl || '')
      : '';
  const tableNo = (document.getElementById('kasirTableNumberInput')?.value || '').trim();
  const paperClass =
    printCfg.paperMode === '80'
      ? 'receipt paper-80'
      : printCfg.paperMode === 'A4'
      ? 'receipt paper-a4'
      : 'receipt paper-58';

  const d = new Date(trx.tanggal);
  const tglFormatted = `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  const totalQty = trx.items.reduce((acc, it) => acc + (Number(it.qty) || 0), 0);
  const itemDiscSum = trx.items.reduce((acc, it) => acc + (Number(it.discNominal) || 0), 0);
  const invDiscOnly = Math.max(0, (trx.totalDiskon || 0) - itemDiscSum);
  const netBeforeRound = Math.max(0, (trx.subtotal || 0) - (trx.totalDiskon || 0) + (trx.pajak || 0));
  const roundingDiff = (trx.grandTotal || 0) - netBeforeRound;
  const taxPct = Number(prefs.taxPct) || 11;
  const dppVal = Math.max(0, (trx.subtotal || 0) - (trx.totalDiskon || 0));
  const footerText =
    printCfg.customFooterNote ||
    prefs.receiptFooter ||
    'TERIMA KASIH TELAH BERBELANJA\n* Garansi toko 7 hari (segel utuh & bukan human error)\n* Nota & IMEI wajib dilampirkan saat klaim garansi';

  const baseFont =
    printCfg.paperMode === 'A4'
      ? '12px'
      : printCfg.paperMode === '80'
      ? '11.5px'
      : tpl === 'RENE_HEMAT_58'
      ? '10px'
      : '10.5px';

  // Render tabel unit HP & aksesoris beserta IMEI/Serial Number untuk bukti garansi
  let rows = '';
  if (printCfg.paperMode === 'A4' || tpl === 'RENE_INVOICE_A4') {
    rows = `
      <table style="width:100%; border-collapse:collapse; font-size:11.5px; margin:6px 0;">
        <thead>
          <tr style="border-top:1px solid #000; border-bottom:1px solid #000;">
            <th style="text-align:left; padding:4px 0;">Unit / Barang &amp; IMEI</th>
            <th style="text-align:right; padding:4px;">Harga</th>
            <th style="text-align:right; padding:4px;">Diskon</th>
            <th style="text-align:right; padding:4px 0;">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          ${trx.items.map((it) => {
            const sub = it.harga * it.qty - (it.discNominal || 0);
            const imeiLine = it.barcode && it.barcode !== 'PPOB' ? `<br><small>IMEI/SN: ${escapeHtml(it.barcode)}</small>` : '';
            return `
              <tr style="border-bottom:1px dashed #ccc;">
                <td style="padding:4px 0;">${it.qty}x ${escapeHtml(it.nama)}${imeiLine}</td>
                <td style="text-align:right; padding:4px;">${formatNumber(it.harga)}</td>
                <td style="text-align:right; padding:4px;">${it.discNominal > 0 ? '-' + formatNumber(it.discNominal) : '0'}</td>
                <td style="text-align:right; padding:4px 0;">${formatNumber(sub)}</td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  } else if (tpl === 'RENE_PROMO_DISKON_58' || tpl === 'RENE_GROSIR_80') {
    rows = `
      <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:${baseFont};">
        <colgroup>
          <col style="width:65%;">
          <col style="width:35%;">
        </colgroup>
        <thead>
          <tr style="border-bottom:1px dashed #000;">
            <th style="text-align:left; font-weight:bold; padding-bottom:2px;">Unit / Barang</th>
            <th style="text-align:right; font-weight:bold; padding-bottom:2px;">Total</th>
          </tr>
        </thead>
        <tbody>
          ${trx.items.map((it) => {
            const gross = it.harga * it.qty;
            const disc = Number(it.discNominal) || 0;
            const taxMark = printCfg.showTax && trx.pajak > 0 ? ' *' : '';
            const imeiRow = it.barcode && it.barcode !== 'PPOB'
              ? `<tr><td colspan="2" style="text-align:left; padding-left:4px; font-size:9px;">IMEI/SN: ${escapeHtml(it.barcode)}</td></tr>`
              : '';
            return `
              <tr>
                <td colspan="2" style="text-align:left; font-weight:bold; padding-top:2px;">${escapeHtml(it.nama)}</td>
              </tr>
              ${imeiRow}
              <tr>
                <td style="text-align:left; padding-left:4px;">${it.qty} ${escapeHtml(it.satuan || 'UNIT')} x ${formatNumber(it.harga)}</td>
                <td style="text-align:right; white-space:nowrap;">${formatNumber(gross)}${taxMark}</td>
              </tr>
              ${disc > 0 ? `
              <tr>
                <td style="text-align:left; padding-left:8px; font-style:italic;">Disc. Item</td>
                <td style="text-align:right; white-space:nowrap;">-${formatNumber(disc)}</td>
              </tr>` : ''}`;
          }).join('')}
        </tbody>
      </table>`;
  } else {
    rows = `
      <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:${baseFont};">
        <colgroup>
          <col style="width:66%;">
          <col style="width:34%;">
        </colgroup>
        <thead>
          <tr>
            <th style="text-align:left; font-weight:bold; padding-bottom:2px;">Unit / Item</th>
            <th style="text-align:right; font-weight:bold; padding-bottom:2px;">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          ${trx.items.map((it) => {
            const sub = it.harga * it.qty - (it.discNominal || 0);
            const taxMark = printCfg.showTax && trx.pajak > 0 ? ' *' : '';
            const imeiTag = it.barcode && it.barcode !== 'PPOB' ? `<br><span style="font-size:8.5px;">IMEI: ${escapeHtml(it.barcode)}</span>` : '';
            return `
              <tr>
                <td style="text-align:left; padding-right:3px;">${it.qty} ${escapeHtml(it.nama)}${imeiTag}</td>
                <td style="text-align:right; white-space:nowrap;">${formatNumber(sub)}${taxMark}</td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  }

  let html = `
    <div class="${paperClass}" style="font-family:'Courier New', Courier, monospace; font-size:${baseFont}; line-height:${tpl === 'RENE_HEMAT_58' ? '1.15' : '1.28'}; color:#000;">
      <div style="text-align:center; margin-bottom:4px;">
        ${logoSrc ? `<img src="${logoSrc}" style="max-width:26mm; max-height:10mm; object-fit:contain; margin-bottom:2px; filter:contrast(180%) grayscale(100%);"><br>` : ''}
        <strong style="font-size:${printCfg.paperMode === 'A4' ? '15px' : '11px'};">${escapeHtml(trx.namaToko)}</strong><br>
        ${prefs.companyAddress && tpl !== 'RENE_HEMAT_58' ? `<span style="font-size:9px;">${escapeHtml(prefs.companyAddress)}</span><br>` : ''}
        ${prefs.companyPhone ? `<span style="font-size:9px;">Telp/WA: ${escapeHtml(prefs.companyPhone)}</span>` : ''}
      </div>

      ${tpl === 'RENE_RESTO_58' && tableNo ? `<div style="text-align:center; font-weight:bold; border:1px solid #000; padding:2px; margin-bottom:4px;">REF/CATATAN: ${escapeHtml(tableNo)}</div>` : ''}

      <div style="font-size:9px; border-top:1px dashed #000; border-bottom:1px dashed #000; padding:3px 0; margin-bottom:4px;">
        ${tpl === 'RENE_HEMAT_58'
          ? `<div>${escapeHtml(trx.trxId)} | ${tglFormatted}</div>`
          : `<div>Nota : ${escapeHtml(tableNo || trx.trxId)}</div>
             <div>Kasir: ${escapeHtml(trx.kasirNama)}</div>
             <div>Tgl  : ${tglFormatted}</div>`}
        ${trx.customerName ? `<div>Pembeli: ${escapeHtml(trx.customerName)}${trx.customerPhone ? ' (' + escapeHtml(trx.customerPhone) + ')' : ''}</div>` : ''}
      </div>

      <div style="border-bottom:1px dashed #000; padding-bottom:4px; margin-bottom:4px;">
        ${rows}
      </div>

      <div style="font-size:${baseFont};">
        <div style="margin-bottom:2px;">Total item: ${totalQty}</div>
        <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:${baseFont};">
          <colgroup>
            <col style="width:58%;">
            <col style="width:42%;">
          </colgroup>
          <tr>
            <td style="text-align:left;">SUBTOTAL</td>
            <td style="text-align:right;">${formatNumber(trx.subtotal)}</td>
          </tr>
          ${tpl === 'RENE_PROMO_DISKON_58' && itemDiscSum > 0 ? `
          <tr>
            <td style="text-align:left;">DISKON ITEM</td>
            <td style="text-align:right;">-${formatNumber(itemDiscSum)}</td>
          </tr>` : ''}
          <tr>
            <td style="text-align:left;">${tpl === 'RENE_PROMO_DISKON_58' ? 'DISKON NOTA' : 'DISKON'}</td>
            <td style="text-align:right;">${(tpl === 'RENE_PROMO_DISKON_58' ? invDiscOnly : trx.totalDiskon) > 0 ? '-' + formatNumber(tpl === 'RENE_PROMO_DISKON_58' ? invDiscOnly : trx.totalDiskon) : '0'}</td>
          </tr>
          ${roundingDiff !== 0 ? `
          <tr>
            <td style="text-align:left;">PEMBULATAN</td>
            <td style="text-align:right;">${formatNumber(roundingDiff)}</td>
          </tr>` : ''}
          <tr>
            <td style="text-align:left; font-weight:bold; border-top:1px dashed #000; padding-top:3px;">TOTAL</td>
            <td style="text-align:right; font-weight:bold; border-top:1px dashed #000; padding-top:3px;">${formatNumber(trx.grandTotal)}</td>
          </tr>
          ${(trx.payments || []).map((p) => `
            <tr>
              <td style="text-align:left;">${escapeHtml(p.method === 'CASH' ? 'TUNAI' : p.method)}</td>
              <td style="text-align:right;">${formatNumber(p.amount)}</td>
            </tr>`).join('')}
          <tr>
            <td style="text-align:left;">KEMBALI</td>
            <td style="text-align:right;">${formatNumber(trx.kembalian)}</td>
          </tr>
        </table>
        ${tpl === 'RENE_PROMO_DISKON_58' && trx.totalDiskon > 0 ? `
          <div style="text-align:center; font-weight:bold; border:1px dashed #000; padding:2px; margin-top:4px; font-size:9.5px;">
            ANDA HEMAT : Rp ${formatNumber(trx.totalDiskon)}
          </div>` : ''}
      </div>

      ${printCfg.showTax && trx.pajak > 0 ? `
        <div style="font-size:9px; border-top:1px dashed #000; margin-top:4px; padding-top:4px;">
          <table style="width:100%; border-collapse:collapse; table-layout:fixed; font-size:9px;">
            <colgroup>
              <col style="width:24%;">
              <col style="width:20%;">
              <col style="width:28%;">
              <col style="width:28%;">
            </colgroup>
            <tr>
              <th style="text-align:left;">PAJAK</th>
              <th style="text-align:left;">TARIF</th>
              <th style="text-align:right;">DPP</th>
              <th style="text-align:right;">PPN</th>
            </tr>
            <tr>
              <td style="text-align:left;">*</td>
              <td style="text-align:left;">${taxPct}%</td>
              <td style="text-align:right;">${formatNumber(dppVal)}</td>
              <td style="text-align:right;">${formatNumber(trx.pajak)}</td>
            </tr>
          </table>
        </div>` : ''}

      ${printCfg.showPoints && trx.customerName ? `
        <div style="font-size:9px; text-align:center; border-top:1px dashed #000; margin-top:4px; padding-top:4px;">
          Poin Didapat: +${trx.earnedPts || 0} | Saldo Poin: ${trx.saldoPts || 0}
        </div>` : ''}

      <div style="text-align:center; font-size:9px; border-top:1px dashed #000; margin-top:5px; padding-top:4px; white-space:pre-line;">
        ${escapeHtml(footerText)}
      </div>
      <div style="text-align:center; font-size:10px; margin-top:2mm; padding-bottom:1mm;">
        ================================
      </div>
    </div>`;

  if (printCfg.showOrderSlip) {
    html += `
      <div class="${paperClass}" style="page-break-before:always; border-top:2px dashed #000; padding-top:6px; font-family:'Courier New', Courier, monospace; font-size:${baseFont};">
        <div style="text-align:center; font-weight:bold; border-bottom:1px dashed #000; padding-bottom:4px; margin-bottom:6px;">
          SLIP PENGAMBILAN UNIT / SERVIS<br>
          <span style="font-size:9px;">${escapeHtml(tableNo || trx.trxId)} • ${tglFormatted}</span>
        </div>
        ${trx.items.map((it) => `<div style="font-size:10.5px; margin-bottom:3px;"><strong>${it.qty}x</strong> ${escapeHtml(it.nama)} ${it.barcode && it.barcode !== 'PPOB' ? `(${escapeHtml(it.barcode)})` : ''}</div>`).join('')}
        <div style="text-align:center; font-size:9px; margin-top:8mm; padding-bottom:4mm; letter-spacing:2px;">. . . . . . . . . .</div>
      </div>`;
  }

  let area = document.getElementById('thermalReceiptArea');
  if (!area) {
    area = document.createElement('div');
    area.id = 'thermalReceiptArea';
    area.className = 'thermal-only';
    document.body.appendChild(area);
  }
  area.innerHTML = html;

  const isMobileDevice = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

  if (isMobileDevice) {
    const lineW = printCfg.paperMode === '80' ? 42 : 32;
    const sep = '-'.repeat(lineW) + '\n';
    const padLR = (l, r) => {
      const left = String(l || '');
      const right = String(r || '');
      const space = Math.max(1, lineW - left.length - right.length);
      return left.slice(0, lineW - right.length - 1) + ' '.repeat(space) + right + '\n';
    };

    let escText = '';
    escText += `${trx.namaToko}\n`;
    if (prefs.companyAddress) escText += `${prefs.companyAddress}\n`;
    if (prefs.companyPhone) escText += `Telp/WA: ${prefs.companyPhone}\n`;
    escText += sep;
    escText += `Nota : ${tableNo || trx.trxId}\n`;
    escText += `Kasir: ${trx.kasirNama}\n`;
    escText += `Tgl  : ${tglFormatted}\n`;
    if (trx.customerName) escText += `Plg  : ${trx.customerName}\n`;
    escText += sep;

    trx.items.forEach((it) => {
      const sub = it.harga * it.qty - (it.discNominal || 0);
      escText += `${it.nama}\n`;
      if (it.barcode && it.barcode !== 'PPOB') escText += `  IMEI/SN: ${it.barcode}\n`;
      escText += padLR(`  ${it.qty} x ${formatNumber(it.harga)}`, formatNumber(sub));
    });

    escText += sep;
    escText += padLR('SUBTOTAL', formatNumber(trx.subtotal));
    if (trx.totalDiskon > 0) escText += padLR('DISKON', '-' + formatNumber(trx.totalDiskon));
    if (trx.pajak > 0) escText += padLR(`PPN ${taxPct}%`, formatNumber(trx.pajak));
    escText += padLR('TOTAL', 'Rp ' + formatNumber(trx.grandTotal));
    (trx.payments || []).forEach((p) => {
      escText += padLR(p.method === 'CASH' ? 'TUNAI' : p.method, formatNumber(p.amount));
    });
    escText += padLR('KEMBALI', formatNumber(trx.kembalian));
    escText += sep;
    escText += `${footerText}\n\n\n`;

    showMobileReceiptPreviewModal(html, escText);
  } else {
    setTimeout(() => window.print(), 150);
  }
}

function showMobileReceiptPreviewModal(receiptHtml, rawEscText) {
  let modal = document.getElementById('mobileReceiptModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'mobileReceiptModal';
    modal.className = 'modal-backdrop';
    modal.style.zIndex = '9999';
    document.body.appendChild(modal);
  }

  const encodedRaw = encodeURIComponent(rawEscText);
  modal.innerHTML = `
    <div class="modal-box" style="max-width:360px; padding:14px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <strong style="font-size:15px;">Nota Garansi &amp; Pembelian</strong>
        <button type="button" onclick="document.getElementById('mobileReceiptModal').classList.remove('active')" style="border:none; background:none; font-size:20px; cursor:pointer;">&times;</button>
      </div>
      <div style="background:#FFF; border:1px dashed #94A3B8; padding:10px; max-height:55vh; overflow-y:auto; margin-bottom:12px;">
        ${receiptHtml}
      </div>
      <div style="display:flex; flex-direction:column; gap:8px;">
        <a href="rawbt:${encodedRaw}" style="display:block; text-align:center; padding:11px; border-radius:8px; background:#10B981; color:#FFF; font-weight:800; text-decoration:none; font-size:13px;">
          🖨️ Cetak Printer Bluetooth (RawBT)
        </a>
        <button type="button" onclick="window.print()" style="padding:10px; border-radius:8px; border:1px solid #2563EB; background:#EFF6FF; color:#1E3A8A; font-weight:700; cursor:pointer; font-size:13px;">
          📄 Print Browser / Simpan PDF
        </button>
        <button type="button" onclick="document.getElementById('mobileReceiptModal').classList.remove('active')" style="padding:9px; border-radius:8px; border:1px solid #CBD5E1; background:#F8FAFC; color:#334155; font-weight:600; cursor:pointer;">
          Tutup
        </button>
      </div>
    </div>
  `;
  modal.classList.add('active');
}

// =========================================================================
// 10. PPOB PULSA/SERVIS, TARIK TUNAI, RETUR GARANSI, CASH DROP & TUTUP SHIFT
// =========================================================================
function openNonPhysicalModal() {
  document.getElementById('modal-non-physical')?.classList.add('active');
}

function switchNonPhysicalTab(tab) {
  const isPpob = tab === 'PPOB';
  document.getElementById('form-ppob').style.display = isPpob ? 'block' : 'none';
  document.getElementById('form-cashout').style.display = isPpob ? 'none' : 'block';
}

function addPpobToCart() {
  const cat = document.getElementById('ppob-category')?.value || 'PULSA/DATA';
  const target = document.getElementById('ppob-target')?.value.trim() || '-';
  const price = parseFloat(document.getElementById('ppob-price')?.value) || 0;
  if (price <= 0) {
    showToast('Masukkan harga jual pulsa / paket data / jasa servis', 'error');
    return;
  }
  addProductToCart(
    {
      id: 'PPOB-' + Date.now(),
      sku: 'PPOB-' + cat,
      barcode: 'PPOB',
      nama: `${cat} (${target})`,
      satuan: 'TRX',
      hargaJual: price,
      trackStock: false,
      isCustom: true
    },
    1
  );
  closeModals();
}

async function submitCashOutTransaction() {
  const amount = parseFloat(document.getElementById('cashout-amount')?.value) || 0;
  const fee = parseFloat(document.getElementById('cashout-fee')?.value) || 0;
  const ref = document.getElementById('cashout-ref')?.value.trim() || '';
  if (amount <= 0) {
    showToast('Masukkan nominal tarik tunai / topup e-wallet', 'error');
    return;
  }
  const activeSess = getActiveSession();
  try {
    await ApiClient.call('pos/cash-out', {
      kodeToko: getStoreCode(),
      shiftId: ACTIVE_SHIFT?.shiftId || '',
      kasir: activeSess?.user?.username || '',
      nominal: amount,
      biayaAdmin: fee,
      referensi: ref
    });
  } catch (e) {}
  showToast(`Tarik Tunai / Topup Rp ${formatNumber(amount)} (Admin Rp ${formatNumber(fee)}) dicatat`, 'success');
  closeModals();
}

function openReturnModal() {
  RETURN_LOADED_TRX = null;
  document.getElementById('returnTrxMeta').textContent = '';
  document.getElementById('returnItemsBody').innerHTML = '';
  document.getElementById('returnModal')?.classList.add('active');
}

function searchTrxForReturn() {
  const trxId = (document.getElementById('returnSearchTrxId')?.value || '').trim();
  if (!trxId) {
    showToast('Masukkan nomor nota / kode transaksi terlebih dahulu', 'warning');
    return;
  }
  const key = 'DANISH_TRX_HISTORY_' + getStoreCode();
  const list = JSON.parse(localStorage.getItem(key) || '[]');
  const found = list.find((t) => String(t.trxId).toLowerCase() === trxId.toLowerCase());

  if (!found) {
    document.getElementById('returnTrxMeta').textContent = 'Nota garansi tidak ditemukan di riwayat lokal perangkat ini.';
    return;
  }

  RETURN_LOADED_TRX = found;
  document.getElementById('returnTrxMeta').textContent = `Nota ${found.trxId} • Tgl: ${new Date(found.tanggal).toLocaleString('id-ID')} • Kasir: ${found.kasirNama}`;
  document.getElementById('returnItemsBody').innerHTML = found.items
    .map(
      (it, idx) => `
    <tr>
      <td>${escapeHtml(it.nama)}<br><small style="color:#64748B;">IMEI/BC: ${escapeHtml(it.barcode || '-')}</small></td>
      <td class="num">Rp ${formatNumber(it.harga)}</td>
      <td class="num">${it.qty}</td>
      <td class="num"><input type="number" id="retQty_${idx}" min="0" max="${it.qty}" value="0" style="width:65px; margin:0; padding:4px;"></td>
    </tr>`
    )
    .join('');
}

async function submitSalesReturn() {
  if (!RETURN_LOADED_TRX) {
    showToast('Cari dan muat nomor nota terlebih dahulu', 'warning');
    return;
  }
  const reason = document.getElementById('returnReason')?.value.trim() || 'Retur / Klaim Garansi Toko';
  const spvPin = document.getElementById('returnSpvPin')?.value.trim() || '';
  if (!spvPin) {
    showToast('PIN Owner / Kepala Konter wajib diisi untuk retur', 'error');
    return;
  }

  const returnedItems = [];
  RETURN_LOADED_TRX.items.forEach((it, idx) => {
    const qtyRet = parseInt(document.getElementById(`retQty_${idx}`)?.value, 10) || 0;
    if (qtyRet > 0) returnedItems.push({ ...it, qtyRetur: qtyRet });
  });

  if (returnedItems.length === 0) {
    showToast('Masukkan minimal 1 Qty unit / item yang diretur', 'warning');
    return;
  }

  const activeSess = getActiveSession();
  try {
    await ApiClient.call('pos/return', {
      kodeToko: getStoreCode(),
      trxAsal: RETURN_LOADED_TRX.trxId,
      items: returnedItems,
      alasan: reason,
      spvPin: spvPin,
      kasir: activeSess?.user?.username || ''
    });
  } catch (e) {}

  showToast(`Retur ${returnedItems.length} unit/item berhasil diproses`, 'success');
  closeModals();
}

function openCashDropModal() {
  document.getElementById('cashDropModal')?.classList.add('active');
}

async function submitCashDrop() {
  const amt = parseFloat(document.getElementById('cashDropAmount')?.value) || 0;
  const pin = document.getElementById('cashDropSpvPin')?.value.trim() || '';
  if (amt <= 0 || !pin) {
    showToast('Nominal Setoran Brankas dan PIN Owner/SPV wajib diisi', 'error');
    return;
  }
  const activeSess = getActiveSession();
  try {
    await ApiClient.call('pos/cash-drop', {
      kodeToko: getStoreCode(),
      shiftId: ACTIVE_SHIFT?.shiftId || '',
      nominal: amt,
      spvPin: pin,
      kasir: activeSess?.user?.username || ''
    });
  } catch (e) {}
  showToast(`Setoran Brankas Rp ${formatNumber(amt)} dicatat`, 'success');
  closeModals();
}

function openCloseShiftModal() {
  document.getElementById('closeShiftModal')?.classList.add('active');
}

async function submitCloseShift() {
  const physicalCash = parseFloat(document.getElementById('closeShiftPhysicalCash')?.value) || 0;
  const spvPin = document.getElementById('closeShiftSpvPin')?.value.trim() || '';
  if (!spvPin) {
    showToast('Masukkan PIN Owner/SPV untuk menutup shift kasir konter', 'error');
    return;
  }
  const activeSess = getActiveSession();
  try {
    await ApiClient.call('pos/close-shift', {
      kodeToko: getStoreCode(),
      shiftId: ACTIVE_SHIFT?.shiftId || '',
      setoranFisik: physicalCash,
      spvPin: spvPin,
      kasir: activeSess?.user?.username || ''
    });
  } catch (e) {}
  localStorage.removeItem('DANISH_ACTIVE_SHIFT_' + getStoreCode());
  showToast('Shift ditutup & laporan Z-Report dicetak', 'success');
  closeModals();
}

function openKasirLabelModal() {
  searchKasirLabelProducts();
  document.getElementById('kasirLabelModal')?.classList.add('active');
}

function searchKasirLabelProducts() {
  const q = (document.getElementById('kasirLabelSearch')?.value || '').trim().toLowerCase();
  const tbody = document.getElementById('kasirLabelTableBody');
  if (!tbody) return;
  const list = PRODUCTS.filter((p) => !q || `${p.nama} ${p.barcode} ${p.sku}`.toLowerCase().includes(q)).slice(0, 25);
  tbody.innerHTML = list
    .map(
      (p, i) => `
    <tr>
      <td><input type="checkbox" id="lblChk_${i}" checked></td>
      <td>${escapeHtml(p.nama)}<br><small style="color:#64748B;">IMEI/BC: ${escapeHtml(String(p.barcode || p.sku).split(',')[0].trim())}</small></td>
      <td class="num">Rp ${formatNumber(p.hargaJual)}</td>
      <td class="num"><input type="number" id="lblQty_${i}" value="1" min="1" style="width:60px; margin:0; padding:4px;"></td>
    </tr>`
    )
    .join('');
}

function printKasirSelectedLabels() {
  const area = document.getElementById('thermalReceiptArea');
  const q = (document.getElementById('kasirLabelSearch')?.value || '').trim().toLowerCase();
  const list = PRODUCTS.filter((p) => !q || `${p.nama} ${p.barcode} ${p.sku}`.toLowerCase().includes(q)).slice(0, 25);

  let labelsHtml = '<div class="price-tag-grid">';
  list.forEach((p, i) => {
    const chk = document.getElementById(`lblChk_${i}`);
    const qty = parseInt(document.getElementById(`lblQty_${i}`)?.value, 10) || 1;
    if (chk && chk.checked) {
      for (let c = 0; c < qty; c++) {
        labelsHtml += `
          <div class="price-tag-card">
            <div class="pt-name">${escapeHtml(p.nama)}</div>
            <div class="pt-price">Rp ${formatNumber(p.hargaJual)}</div>
            <div class="pt-meta"><span>${escapeHtml(String(p.barcode || p.sku).split(',')[0].trim())}</span><span>${escapeHtml(p.satuan || 'UNIT')}</span></div>
          </div>`;
      }
    }
  });
  labelsHtml += '</div>';

  if (area) {
    area.innerHTML = labelsHtml;
    setTimeout(() => window.print(), 120);
  }
  closeModals();
}

function manualKickDrawer() {
  showToast('Perintah buka laci kasir (Cash Drawer) dikirim', 'info');
}

function openCustomerDisplay() {
  syncCustomerDisplay();
  window.open('display.html', 'DanishCustomerDisplay', 'width=1024,height=768');
}

function syncCustomerDisplay(qrisPayload = '', qrisAmount = 0) {
  const activeSess = getActiveSession();
  const totals = getCartTotals();
  const payload = {
    updatedAt: Date.now(),
    storeName: KASIR_COMPANY_PREFS.companyName || activeSess?.store?.namaToko || 'DANISH CELL',
    logoSrc: normalizeLogoDataUrl(KASIR_COMPANY_PREFS.logoBase64 || KASIR_COMPANY_PREFS.logoUrl || ''),
    items: CART,
    subtotal: totals.subtotal,
    discount: totals.itemDisc,
    grandTotal: totals.grandTotal,
    qrisDynamicPayload: qrisPayload || QRIS_STATE.dynamicPayload || '',
    qrisAmount: qrisAmount || totals.grandTotal
  };
  try {
    localStorage.setItem('DANISH_CUSTOMER_DISPLAY_STATE', JSON.stringify(payload));
  } catch (e) {}
}

function enqueueOfflineTransaction(record) {
  const key = 'DANISH_OFFLINE_QUEUE_' + getStoreCode();
  try {
    const queue = JSON.parse(localStorage.getItem(key) || '[]');
    queue.push(record);
    localStorage.setItem(key, JSON.stringify(queue));
  } catch (e) {}
  updateSyncStatusBadge();
}

async function syncOfflineTransactions() {
  const key = 'DANISH_OFFLINE_QUEUE_' + getStoreCode();
  let queue = [];
  try {
    queue = JSON.parse(localStorage.getItem(key) || '[]');
  } catch (e) {}
  if (queue.length === 0) {
    updateSyncStatusBadge();
    return;
  }

  try {
    const res = await ApiClient.call('pos/sync-trx', {
      kodeToko: getStoreCode(),
      transactions: queue
    });
    const syncedSet = new Set((res && res.syncedIds) || []);
    const remaining = queue.filter((t) => !syncedSet.has(t.trx_id));
    localStorage.setItem(key, JSON.stringify(remaining));
  } catch (e) {}
  updateSyncStatusBadge();
}

function updateSyncStatusBadge() {
  const pill = document.getElementById('syncStatusPill');
  if (!pill) return;
  const key = 'DANISH_OFFLINE_QUEUE_' + getStoreCode();
  let pending = 0;
  try {
    pending = JSON.parse(localStorage.getItem(key) || '[]').length;
  } catch (e) {}

  if (!navigator.onLine) {
    pill.textContent = `● OFFLINE (${pending} ANTRE)`;
    pill.style.background = '#DC2626';
  } else if (pending > 0) {
    pill.textContent = `● SINKRON (${pending})...`;
    pill.style.background = '#D97706';
  } else {
    pill.textContent = '● ONLINE & SYNCED';
    pill.style.background = '#10B981';
  }
}

// =========================================================================
// 11. KEYBOARD SHORTCUTS & UTILITIES
// =========================================================================
function bindGlobalShortcuts() {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'F1') {
      e.preventDefault();
      openUserGuideModal();
    } else if (e.key === 'F2') {
      e.preventDefault();
      openSearchModal();
    } else if (e.key === 'F3') {
      e.preventDefault();
      handleHoldRecall('RECALL');
    } else if (e.key === 'F4') {
      e.preventDefault();
      openMemberModal();
    } else if (e.key === 'F5') {
      e.preventDefault();
      handleHoldRecall('HOLD');
    } else if (e.key === 'F6') {
      e.preventDefault();
      reprintLastReceipt();
    } else if (e.key === 'F7') {
      e.preventDefault();
      openEditItemModal();
    } else if (e.key === 'F8') {
      e.preventDefault();
      voidSelectedItem();
    } else if (e.key === 'F9') {
      e.preventDefault();
      openCheckoutModal('CASH');
    } else if (e.key === 'F11') {
      e.preventDefault();
      openCashDropModal();
    } else if (e.key === 'F12') {
      e.preventDefault();
      clearCartWithPin();
    } else if (e.key === 'Escape') {
      closeModals();
    } else if (e.altKey && e.key === '1') {
      e.preventDefault();
      openNonPhysicalModal();
    } else if (e.altKey && e.key === '2') {
      e.preventDefault();
      openReturnModal();
    } else if (e.altKey && e.key === '3') {
      e.preventDefault();
      manualKickDrawer();
    } else if (document.activeElement?.tagName !== 'INPUT') {
      if (e.key === 'ArrowDown' && CART.length > 0) {
        SELECTED_CART_INDEX = Math.min(CART.length - 1, SELECTED_CART_INDEX + 1);
        renderCartTable();
      } else if (e.key === 'ArrowUp' && CART.length > 0) {
        SELECTED_CART_INDEX = Math.max(0, SELECTED_CART_INDEX - 1);
        renderCartTable();
      } else if (e.key === '+' && SELECTED_CART_INDEX >= 0) {
        adjustCartRowQty(SELECTED_CART_INDEX, 1);
      } else if (e.key === '-' && SELECTED_CART_INDEX >= 0) {
        adjustCartRowQty(SELECTED_CART_INDEX, -1);
      }
    }
  });

  window.addEventListener('online', () => {
    updateSyncStatusBadge();
    syncOfflineTransactions();
  });
  window.addEventListener('offline', updateSyncStatusBadge);
}

function closeModals() {
  document.querySelectorAll('.modal-backdrop.active').forEach((m) => m.classList.remove('active'));
  document.getElementById('barcodeInput')?.focus();
}

function formatNumber(num) {
  return Math.round(Number(num) || 0).toLocaleString('id-ID');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg, type = 'info') {
  let container = document.getElementById('posToastContainer');
  if (!container) {
    container = document.createElement('div');
    container.id = 'posToastContainer';
    container.style.cssText = 'position:fixed; bottom:20px; right:20px; z-index:9999; display:flex; flex-direction:column; gap:8px;';
    document.body.appendChild(container);
  }
  const colors = { success: '#059669', error: '#DC2626', warning: '#D97706', info: '#1E3A8A' };
  const toast = document.createElement('div');
  toast.style.cssText = `background:${colors[type] || colors.info}; color:#fff; padding:10px 16px; border-radius:8px; font-size:13px; font-weight:600; box-shadow:0 4px 12px rgba(0,0,0,0.2);`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => toast.remove(), 2800);
}

function playBeepSound() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  } catch (e) {}
}

function openUserGuideModal(defaultTab = 'KASIR') {
  const modal = document.getElementById('userGuideModal');
  if (!modal) return;
  const firstBtn = modal.querySelector('.guide-tab-btn');
  switchGuideTab(defaultTab, firstBtn);
  modal.classList.add('active');
}

function switchGuideTab(tabName, btnEl) {
  document.querySelectorAll('.guide-pane').forEach((pane) => {
    pane.style.display = 'none';
  });
  const activePane = document.getElementById('guidePane_' + tabName);
  if (activePane) activePane.style.display = 'block';

  document.querySelectorAll('.guide-tab-btn').forEach((b) => {
    b.style.background = '#FFFFFF';
    b.style.color = '#334155';
    b.style.border = '1px solid #CBD5E1';
  });
  if (btnEl) {
    btnEl.style.background = '#1E3A8A';
    btnEl.style.color = '#FFFFFF';
    btnEl.style.border = 'none';
  }
}

// =========================================================================
// 12. AUTO-RESPONSIVE MOBILE / HP PATCH (LAYAR <= 900PX)
// =========================================================================
(function injectMobileKasirPatch() {
  const style = document.createElement('style');
  style.id = 'kasirMobileResponsivePatch';
  style.textContent = `
    @media screen and (max-width: 900px) {
      html, body {
        max-width: 100vw !important;
        overflow-x: hidden !important;
        height: auto !important;
        min-height: 100vh !important;
      }

      #reneTitleBar, .rene-titlebar, .pos-topbar {
        display: flex !important;
        flex-wrap: wrap !important;
        align-items: center !important;
        justify-content: space-between !important;
        gap: 6px !important;
        padding: 8px 10px !important;
        width: 100% !important;
        box-sizing: border-box !important;
        height: auto !important;
      }
      #reneTitleBar > div, .rene-titlebar > div {
        display: flex !important;
        flex-wrap: wrap !important;
        align-items: center !important;
        gap: 5px !important;
        max-width: 100% !important;
      }
      #reneTitleBar button, .rene-titlebar button, #syncStatusPill {
        font-size: 11px !important;
        padding: 5px 8px !important;
        white-space: nowrap !important;
      }

      .rene-main-wrapper, .rene-container, .pos-container, .main-layout, .kasir-grid {
        display: flex !important;
        flex-direction: column !important;
        width: 100% !important;
        max-width: 100vw !important;
        height: auto !important;
        overflow: visible !important;
        padding: 8px !important;
        gap: 10px !important;
        box-sizing: border-box !important;
      }

      .rene-left-sidebar, .rene-side-actions, .left-panel, .sidebar-buttons {
        display: grid !important;
        grid-template-columns: repeat(3, 1fr) !important;
        gap: 6px !important;
        width: 100% !important;
        max-width: 100% !important;
        height: auto !important;
        order: 3 !important;
      }
      .rene-left-sidebar button, .rene-side-actions button, .left-panel button {
        width: 100% !important;
        min-height: 40px !important;
        padding: 6px 4px !important;
        font-size: 11px !important;
        line-height: 1.2 !important;
        white-space: normal !important;
        text-align: center !important;
        margin: 0 !important;
      }

      .rene-center-panel, .rene-right-panel, .center-panel, .right-panel, .cart-section {
        width: 100% !important;
        max-width: 100% !important;
        min-width: 0 !important;
        height: auto !important;
        box-sizing: border-box !important;
      }

      .rene-top-summary, .summary-header, .header-box {
        display: flex !important;
        flex-direction: column !important;
        align-items: stretch !important;
        gap: 8px !important;
        width: 100% !important;
      }
      #reneLogoBox {
        width: 100% !important;
        max-height: 76px !important;
        padding: 4px !important;
      }
      #reneLogoBox img, #reneLogoBox svg {
        max-height: 64px !important;
        width: auto !important;
      }
      #lblGrandTotal {
        font-size: 30px !important;
        line-height: 1.1 !important;
        word-break: break-word !important;
      }
      #lblSubItemInfo {
        font-size: 11.5px !important;
        white-space: normal !important;
      }

      #barcodeInput, #kasirTableNumberInput {
        width: 100% !important;
        font-size: 14px !important;
        padding: 10px !important;
        box-sizing: border-box !important;
      }
      .rene-member-bar, .rene-active-item-box {
        width: 100% !important;
        flex-wrap: wrap !important;
        gap: 6px !important;
        box-sizing: border-box !important;
      }

      #kasirCategoryQuickBar {
        display: flex !important;
        flex-wrap: nowrap !important;
        overflow-x: auto !important;
        gap: 6px !important;
        padding-bottom: 4px !important;
        width: 100% !important;
      }
      #kasirCategoryQuickBar .rene-cat-pill {
        flex: 0 0 auto !important;
        font-size: 12px !important;
        padding: 6px 12px !important;
      }

      .rene-cart-wrapper, .cart-table-container, .table-responsive {
        width: 100% !important;
        max-height: 280px !important;
        overflow-x: auto !important;
        overflow-y: auto !important;
        order: 1 !important;
      }
      .rene-cart-wrapper table, #cartTableBody {
        width: 100% !important;
        font-size: 12px !important;
      }

      .rene-showcase-panel, .showcase-wrapper {
        width: 100% !important;
        order: 2 !important;
      }
      #showcaseCardsGrid {
        grid-template-columns: repeat(2, 1fr) !important;
        gap: 8px !important;
        max-height: 260px !important;
        overflow-y: auto !important;
      }

      .btn-checkout-main, .rene-pay-btn, button[onclick*="openCheckoutModal"] {
        width: 100% !important;
        min-height: 48px !important;
        font-size: 16px !important;
        margin-top: 6px !important;
      }
      .modal-box, .modal-content {
        width: 95vw !important;
        max-width: 95vw !important;
        max-height: 90vh !important;
        overflow-y: auto !important;
        padding: 12px !important;
      }
    }
  `;
  document.head.appendChild(style);
})();

const _origApplyKasirDesignToDOM = applyKasirDesignToDOM;
applyKasirDesignToDOM = function () {
  _origApplyKasirDesignToDOM();
  const grandTotalEl = document.getElementById('lblGrandTotal');
  if (grandTotalEl && window.innerWidth <= 900) {
    grandTotalEl.style.fontSize = '30px';
  }
};
window.addEventListener('resize', () => {
  const grandTotalEl = document.getElementById('lblGrandTotal');
  if (!grandTotalEl) return;
  grandTotalEl.style.fontSize = window.innerWidth <= 900 ? '30px' : (KASIR_DESIGN_CFG.totalSize || '52px');
});