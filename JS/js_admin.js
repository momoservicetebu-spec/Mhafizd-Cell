// JS/js_admin.js - Logika Backoffice & Admin Konter HP (DANISH CELL POS & SIS v1.0)
let PENDING_TAGS_CACHE = [];
let MASTER_PRODUCTS_CACHE = [];
let SELECTED_BARCODE_SKUS = new Set();
let cachedCategories = [];

// State untuk Modal Penyesuaian Stok, Set Harga, Komisi & Kulakan
let STOCK_ADJ_ROWS = [];
let SET_HARGA_ROWS = [];
let MEMBERS_CACHE = [];
let KOMISI_ROWS = [];
let GUDANG_SUPPLIERS_CACHE = [];
let PENERIMAAN_ROWS = [];
let CSV_PARSED_ITEMS = [];

function getActiveTokoCode() {
  return (typeof SESSION !== 'undefined' && SESSION && SESSION.store && SESSION.store.kodeToko)
    ? SESSION.store.kodeToko
    : 'GLOBAL';
}

if (typeof SESSION !== 'undefined' && SESSION) {
  const storeEl = document.getElementById('storeTitle');
  const userEl = document.getElementById('userBadge');
  if (storeEl) storeEl.textContent = `${SESSION.store.namaToko} (${SESSION.store.kodeToko})`;
  if (userEl) userEl.textContent = `${SESSION.user.nama} [${SESSION.user.role}]`;
}

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatIndoDate(isoStr) {
  if (!isoStr) return '-';
  const parts = isoStr.split('-');
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

// === KONTROL SIDEBAR RESPONSIF ===
function toggleAdminSidebar() {
  const sidebar = document.getElementById('adminSidebar');
  const overlay = document.getElementById('sidebarOverlay');
  if (!sidebar) return;

  if (window.innerWidth <= 1100) {
    sidebar.classList.toggle('mobile-open');
    if (overlay) overlay.classList.toggle('open');
  } else {
    sidebar.classList.toggle('collapsed');
  }
}

function closeMobileSidebar() {
  if (window.innerWidth <= 1100) {
    const sidebar = document.getElementById('adminSidebar');
    const overlay = document.getElementById('sidebarOverlay');
    if (sidebar) sidebar.classList.remove('mobile-open');
    if (overlay) overlay.classList.remove('open');
  }
}

document.querySelectorAll('table').forEach(tbl => {
  if (tbl.parentElement && !tbl.parentElement.classList.contains('table-responsive')) {
    const wrap = document.createElement('div');
    wrap.className = 'table-responsive';
    tbl.parentNode.insertBefore(wrap, tbl);
    wrap.appendChild(tbl);
  }
});

// === GLOBAL LOADING SCREEN & INSTANT CACHE ===
const ADMIN_CACHE_PREFIX = 'DANISH_CELL_CACHE_';

function getAdminCache(key) {
  try {
    const storeCode = getActiveTokoCode();
    const raw = localStorage.getItem(ADMIN_CACHE_PREFIX + storeCode + '_' + key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function setAdminCache(key, data) {
  try {
    const storeCode = getActiveTokoCode();
    localStorage.setItem(ADMIN_CACHE_PREFIX + storeCode + '_' + key, JSON.stringify(data));
  } catch (e) { /* abaikan jika kuota penuh */ }
}

function setLoadingScreen(isShow, titleText, subText) {
  const overlay = document.getElementById('globalLoadingOverlay');
  const titleEl = document.getElementById('globalLoadingTitle');
  const subEl = document.getElementById('globalLoadingSub');
  if (!overlay) return;

  if (isShow) {
    if (titleEl) titleEl.textContent = titleText || 'Memproses Data Konter...';
    if (subEl) subEl.textContent = subText || 'Mohon tunggu, menyinkronkan ke server...';
    overlay.classList.add('active');
    document.querySelectorAll('.btn').forEach(b => { b.disabled = true; });
  } else {
    overlay.classList.remove('active');
    document.querySelectorAll('.btn').forEach(b => { b.disabled = false; });
  }
}

async function callAdminApi(endpoint, payload, onSuccess, loadingLabel, silent = false) {
  const isWriteAction = !endpoint.includes('dashboard') && !endpoint.includes('products') &&
                        !endpoint.includes('categories') && !endpoint.includes('list') &&
                        !endpoint.includes('report') && !endpoint.includes('stok-toko') &&
                        !endpoint.includes('stock-card') && !endpoint.includes('users') &&
                        !endpoint.includes('get-preferences') && !endpoint.includes('get-design');
  const title = loadingLabel || (isWriteAction ? 'Menyimpan Data Konter...' : 'Memuat Data Konter...');

  if (!silent) {
    setLoadingScreen(true, title, 'Mohon tunggu, menghubungi server cloud...');
  }
  try {
    const data = await ApiClient.call(endpoint, payload || {});
    if (!silent) setLoadingScreen(false);
    if (typeof onSuccess === 'function') onSuccess(data);
    return data;
  } catch (err) {
    if (!silent) {
      setLoadingScreen(false);
      alert('Error: ' + err.message);
    }
    return null;
  }
}

function closeModal(modalId) {
  const el = document.getElementById(modalId);
  if (el) el.classList.remove('open');
}

function switchTab(tabName, btn) {
  document.querySelectorAll('.section').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
  const targetSection = document.getElementById('tab-' + tabName);
  if (targetSection) targetSection.classList.add('active');
  if (btn) btn.classList.add('active');
  closeMobileSidebar();

  if (tabName === 'dashboard') loadDashboard();
  if (tabName === 'master') {
    loadCategoriesAdmin();
    loadMasterCatalog();
  }
  if (tabName === 'members') loadMembersTable();
  if (tabName === 'gudang') loadGudangOverview();
  if (tabName === 'suppliers') loadSuppliersTable();
  if (tabName === 'reports') initAndLoadReport();
  if (tabName === 'so') loadBlindSOItems();
  if (tabName === 'brankas') loadBrankasHistory();
  if (tabName === 'users') loadUsersTable();
  if (tabName === 'company') loadCompanyPreferences();
  if (tabName === 'design') loadDesignSettings();
}

// =========================================================
// DASHBOARD KPI & ANALITIK KONTER HP
// =========================================================
function renderDashboardData(data) {
  if (!data) return;
  const elOmzet = document.getElementById('kpiOmzet');
  const elStruk = document.getElementById('kpiStruk');
  const elLow = document.getElementById('kpiLowStock');
  const elFraud = document.getElementById('kpiFraud');

  if (elOmzet) elOmzet.textContent = 'Rp ' + (data.omzetHariIni || 0).toLocaleString('id-ID');
  if (elStruk) elStruk.textContent = (data.jumlahStruk || 0) + ' Nota';
  if (elLow) elLow.textContent = (data.lowStockCount || 0) + ' SKU';
  if (elFraud) elFraud.textContent = data.flaggedFraudCount || 0;

  renderDashboardAnalytics(data);

  const auditBody = document.getElementById('auditTableBody');
  if (auditBody) {
    auditBody.innerHTML = (data.recentLogs || []).map(l => `
      <tr>
        <td>${l.waktu}</td><td>${l.toko}</td><td>${l.user}</td>
        <td><span class="badge ${l.aktivitas.includes('FAIL') || l.aktivitas.includes('BLOCK') || l.aktivitas.includes('FRAUD') ? 'badge-danger' : 'badge-ok'}">${l.aktivitas}</span></td>
        <td>${l.keterangan}</td>
      </tr>
    `).join('');
  }

  // Hapus duplikat antrean label harga etalase berdasarkan SKU
  const rawTags = data.pendingPriceTags || [];
  const uniqueTagMap = new Map();
  rawTags.forEach(t => {
    if (t && t.sku) uniqueTagMap.set(String(t.sku).trim(), t);
  });
  PENDING_TAGS_CACHE = Array.from(uniqueTagMap.values());

  const tagBadge = document.getElementById('priceTagCountBadge');
  if (tagBadge) tagBadge.textContent = PENDING_TAGS_CACHE.length + ' Unit/Item';

  const tagBody = document.getElementById('priceTagBody');
  if (tagBody) {
    tagBody.innerHTML = PENDING_TAGS_CACHE.map(t => `
      <tr>
        <td><strong>${t.sku}</strong> - ${t.nama}</td>
        <td><strong>Rp ${Number(t.hargaBaru).toLocaleString('id-ID')}</strong></td>
      </tr>
    `).join('') || '<tr><td colspan="2">Semua label harga etalase sudah terbaru.</td></tr>';
  }

  const lowStockBody = document.getElementById('lowStockTableBody');
  if (lowStockBody) {
    lowStockBody.innerHTML = (data.lowStockItems || []).map(item => `
      <tr>
        <td><strong>${item.sku}</strong> - ${item.nama}</td>
        <td><span class="badge badge-danger">${item.stokGood} Unit</span></td>
        <td>
          <button class="btn btn-blue btn-sm" onclick="quickReorderPO('${item.sku}', ${item.hpp || 0})">Kulakan (PO)</button>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="3">Seluruh stok HP & aksesoris dalam kondisi aman.</td></tr>';
  }

  const fefoBody = document.getElementById('fefoTableBody');
  if (fefoBody) {
    fefoBody.innerHTML = (data.expiringItems || []).map(item => {
      const isExpired = item.daysLeft <= 0;
      const statusBadge = isExpired
        ? `<span class="badge badge-danger">HANGUS (${Math.abs(item.daysLeft)} hr lalu)</span>`
        : `<span class="badge badge-warn">Sisa ${item.daysLeft} Hari</span>`;
      return `
        <tr>
          <td><strong>${item.sku}</strong> - ${item.nama} (${item.stokGood} Pcs)</td>
          <td><strong>${item.expiredDate}</strong></td>
          <td>${statusBadge}</td>
        </tr>
      `;
    }).join('') || '<tr><td colspan="3">Tidak ada kartu perdana/voucher mendekati masa hangus.</td></tr>';
  }

  const fraudBody = document.getElementById('fraudTableBody');
  if (fraudBody) {
    fraudBody.innerHTML = (data.flaggedTransactions || []).map(f => `
      <tr>
        <td><strong>${f.trxId}</strong></td>
        <td>${f.toko}</td>
        <td>${f.waktu}</td>
        <td>${f.kasir}</td>
        <td><strong>Rp ${Number(f.total).toLocaleString('id-ID')}</strong></td>
        <td style="display:flex; gap:6px;">
          <button class="btn btn-green btn-sm" onclick="resolveFraudItem('${f.trxId}', 'VERIFIED_OK')">Tandai Wajar (OK)</button>
          <button class="btn btn-red btn-sm" onclick="resolveFraudItem('${f.trxId}', 'CONFIRMED_FRAUD')">Konfirmasi Fraud</button>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="6">Tidak ada transaksi anomali (FLAGGED_FRAUD) yang tertunda.</td></tr>';
  }
}

function loadDashboard() {
  if (typeof SESSION !== 'undefined' && SESSION && (SESSION.user.role === 'Pramuniaga' || SESSION.user.role === 'Sales HP')) {
    const elOmzet = document.getElementById('kpiOmzet');
    if (elOmzet) elOmzet.textContent = 'RESTRICTED';
    return;
  }

  const cachedDash = getAdminCache('DASHBOARD');
  if (cachedDash) {
    renderDashboardData(cachedDash);
  }

  callAdminApi('finance/dashboard', {}, data => {
    setAdminCache('DASHBOARD', data);
    renderDashboardData(data);
  }, 'Memuat Dashboard Konter HP...', Boolean(cachedDash));
}

function renderDashboardAnalytics(data) {
  const chartBox = document.getElementById('salesOverviewChart');
  const trend = data.dailyTrend || [];
  if (chartBox && trend.length > 0) {
    const maxVal = Math.max(10000, ...trend.map(t => Math.max(t.sales, t.profit)));
    const w = 360, h = 175, padX = 24, padY = 22;
    const stepX = (w - padX * 2) / Math.max(1, trend.length - 1);
    const getY = v => h - padY - ((v / maxVal) * (h - padY * 2));

    const salesPts = trend.map((t, idx) => `${padX + idx * stepX},${getY(t.sales)}`).join(' ');
    const profitPts = trend.map((t, idx) => `${padX + idx * stepX},${getY(t.profit)}`).join(' ');
    const areaPts = `${padX},${h - padY} ${salesPts} ${padX + (trend.length - 1) * stepX},${h - padY}`;

    chartBox.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" style="width:100%; height:100%; overflow:visible;">
        <defs>
          <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#3B82F6" stop-opacity="0.28"/>
            <stop offset="100%" stop-color="#3B82F6" stop-opacity="0.0"/>
          </linearGradient>
        </defs>
        <polygon points="${areaPts}" fill="url(#salesGrad)"/>
        <polyline fill="none" stroke="#2563EB" stroke-width="2.5" points="${salesPts}"/>
        <polyline fill="none" stroke="#10B981" stroke-width="2.5" points="${profitPts}"/>
        ${trend.map((t, idx) => {
          const x = padX + idx * stepX;
          return `
            <circle cx="${x}" cy="${getY(t.sales)}" r="3.5" fill="#fff" stroke="#2563EB" stroke-width="2"/>
            <circle cx="${x}" cy="${getY(t.profit)}" r="3.5" fill="#fff" stroke="#10B981" stroke-width="2"/>
            <text x="${x}" y="${h - 4}" font-size="9" fill="#64748B" text-anchor="middle">${t.label}</text>
          `;
        }).join('')}
      </svg>`;
  }

  const catBox = document.getElementById('categoryDonutBox');
  const cats = data.categorySales || [];
  const catColors = ['#F59E0B', '#2563EB', '#10B981', '#7C3AED'];
  if (catBox) {
    const totalCat = cats.reduce((s, c) => s + c.total, 0) || 1;
    let offset = 0;
    const circles = cats.map((c, idx) => {
      const pct = (c.total / totalCat) * 100;
      const el = `<circle r="15.9" cx="21" cy="21" fill="transparent" stroke="${catColors[idx % 4]}" stroke-width="6.5" stroke-dasharray="${pct} ${100 - pct}" stroke-dashoffset="${-offset}"/>`;
      offset += pct;
      return el;
    }).join('');

    catBox.innerHTML = cats.length === 0
      ? '<small style="color:var(--text-muted);">Belum ada data penjualan unit/aksesoris bulan ini.</small>'
      : `
        <svg viewBox="0 0 42 42" style="width:110px; height:110px; transform:rotate(-90deg); flex-shrink:0;">
          <circle r="15.9" cx="21" cy="21" fill="transparent" stroke="#F1F5F9" stroke-width="6.5"/>
          ${circles}
        </svg>
        <div style="flex:1; display:flex; flex-direction:column; gap:8px; font-size:12px;">
          ${cats.map((c, idx) => `
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <div>
                <span style="color:${catColors[idx % 4]};">&#9679;</span> <strong>${c.kategori}</strong>
                <div style="color:var(--text-muted); font-size:11px;">Rp ${c.total.toLocaleString('id-ID')}</div>
              </div>
              <strong>${Math.round((c.total / totalCat) * 100)}%</strong>
            </div>
          `).join('')}
        </div>`;
  }

  const colBox = document.getElementById('collectionSummaryBox');
  const col = data.collection || { CASH: 0, QRIS: 0, EDC: 0, TEMPO: 0 };
  if (colBox) {
    const totalCol = (col.CASH + col.QRIS + col.EDC + col.TEMPO) || 0;
    const divTotal = totalCol || 1;
    const rows = [
      { label: 'Tunai (Cash Laci)', val: col.CASH, bg: '#ECFDF5', color: '#10B981', icon: '&#128181;' },
      { label: 'QRIS / Transfer Bank', val: col.QRIS, bg: '#EFF6FF', color: '#2563EB', icon: '&#128241;' },
      { label: 'Mesin EDC / Kartu', val: col.EDC, bg: '#FFFBEB', color: '#F59E0B', icon: '&#128179;' },
      { label: 'Tempo Reseller / Kredit', val: col.TEMPO, bg: '#F5F3FF', color: '#7C3AED', icon: '&#127974;' }
    ];
    colBox.innerHTML = rows.map(r => `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:6px 8px; border-radius:10px; background:#F8FAFC;">
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="width:28px; height:28px; border-radius:8px; background:${r.bg}; color:${r.color}; display:flex; align-items:center; justify-content:center;">${r.icon}</span>
          <span style="font-size:12px; font-weight:600;">${r.label}</span>
        </div>
        <div style="text-align:right; font-size:12px;">
          <strong>Rp ${r.val.toLocaleString('id-ID')}</strong>
          <span style="color:var(--text-muted); margin-left:6px;">${totalCol ? Math.round((r.val / divTotal) * 100) : 0}%</span>
        </div>
      </div>
    `).join('') + `
      <div style="display:flex; justify-content:space-between; padding-top:6px; border-top:1px dashed var(--border); font-size:13px;">
        <strong>Total Penerimaan</strong>
        <strong style="color:var(--primary);">Rp ${totalCol.toLocaleString('id-ID')}</strong>
      </div>`;
  }

  const topBody = document.getElementById('topSellingBody');
  if (topBody) {
    topBody.innerHTML = (data.topSellingItems || []).map((it, i) => `
      <tr>
        <td><strong>${i + 1}</strong></td>
        <td>${it.nama}</td>
        <td>${it.qty.toLocaleString('id-ID')} Unit</td>
        <td><strong>Rp ${it.total.toLocaleString('id-ID')}</strong></td>
      </tr>
    `).join('') || '<tr><td colspan="4">Belum ada data penjualan bulan ini.</td></tr>';
  }

  const stkBox = document.getElementById('stockSummaryBox');
  const stk = data.stockSummary || { totalSkuCount: 0, totalStockQty: 0, totalStockValue: 0 };
  if (stkBox) {
    stkBox.innerHTML = `
      <div style="display:flex; justify-content:space-between; padding:10px; background:#EFF6FF; border-radius:10px;">
        <span style="font-size:12px; font-weight:600; color:#1E40AF;">&#128241; Total Tipe HP / SKU</span>
        <strong>${stk.totalSkuCount.toLocaleString('id-ID')} SKU</strong>
      </div>
      <div style="display:flex; justify-content:space-between; padding:10px; background:#ECFDF5; border-radius:10px;">
        <span style="font-size:12px; font-weight:600; color:#065F46;">&#128230; Total Unit Etalase &amp; Gudang</span>
        <strong>${stk.totalStockQty.toLocaleString('id-ID')} Unit</strong>
      </div>
      <div style="display:flex; justify-content:space-between; padding:10px; background:#FFFBEB; border-radius:10px;">
        <span style="font-size:12px; font-weight:600; color:#92400E;">&#128176; Valuasi Modal Unit (HPP)</span>
        <strong>Rp ${stk.totalStockValue.toLocaleString('id-ID')}</strong>
      </div>`;
  }

  const mChart = document.getElementById('monthlyProfitChart');
  const mArr = data.monthlyProfitArr || [];
  if (mChart && mArr.length === 12) {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const maxM = Math.max(10000, ...mArr);
    mChart.innerHTML = `
      <div style="display:flex; align-items:flex-end; justify-content:space-between; height:175px; padding-top:16px; gap:6px;">
        ${mArr.map((val, idx) => {
          const pct = Math.max(6, Math.round((val / maxM) * 100));
          return `
            <div style="flex:1; display:flex; flex-direction:column; align-items:center; height:100%; justify-content:flex-end;">
              <div title="${months[idx]}: Rp ${val.toLocaleString('id-ID')}" style="width:100%; max-width:18px; height:${pct}%; background:linear-gradient(180deg, #10B981, #059669); border-radius:6px 6px 2px 2px;"></div>
              <span style="font-size:9px; color:var(--text-muted); margin-top:4px;">${months[idx]}</span>
            </div>`;
        }).join('')}
      </div>`;
  }

  const rFeed = document.getElementById('recentTrxFeed');
  if (rFeed) {
    rFeed.innerHTML = (data.recentTransactions || []).map(t => `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; border:1px solid var(--border); border-radius:10px;">
        <div>
          <strong style="font-size:12px; color:var(--blue);">${t.trxId}</strong>
          <div style="font-size:11px; color:var(--text-muted);">Kasir: ${t.kasir} • ${t.tipe}</div>
        </div>
        <div style="text-align:right;">
          <strong style="font-size:12px;">Rp ${t.total.toLocaleString('id-ID')}</strong>
          <div style="font-size:10px; color:var(--text-muted);">${t.waktu}</div>
        </div>
      </div>
    `).join('') || '<small style="color:var(--text-muted);">Belum ada nota penjualan terbaru.</small>';
  }

  const bBox = document.getElementById('branchSalesChart');
  const branches = data.branchSales || [];
  const bColors = ['#2563EB', '#10B981', '#F59E0B', '#7C3AED', '#E11D48'];
  if (bBox) {
    const maxB = Math.max(10000, ...branches.map(b => b.total));
    bBox.innerHTML = branches.length === 0
      ? '<small style="color:var(--text-muted);">Belum ada data penjualan cabang konter bulan ini.</small>'
      : branches.map((b, idx) => `
          <div>
            <div style="display:flex; justify-content:space-between; font-size:12px; margin-bottom:4px;">
              <strong>${b.toko}</strong>
              <span>Rp ${b.total.toLocaleString('id-ID')}</span>
            </div>
            <div style="width:100%; height:10px; background:#F1F5F9; border-radius:99px; overflow:hidden;">
              <div style="width:${Math.max(8, Math.round((b.total / maxB) * 100))}%; height:100%; background:${bColors[idx % 5]}; border-radius:99px;"></div>
            </div>
          </div>
        `).join('');
  }
}

function quickReorderPO(sku, lastHpp) {
  const supplierTabBtn = Array.from(document.querySelectorAll('.tab-btn'))
    .find(b => b.getAttribute('onclick') && b.getAttribute('onclick').includes("'suppliers'"));
  if (supplierTabBtn) switchTab('suppliers', supplierTabBtn);
  const skuInp = document.getElementById('purSku');
  const priceInp = document.getElementById('purBuyPrice');
  const qtyInp = document.getElementById('purQty');
  if (skuInp) skuInp.value = sku;
  if (priceInp && lastHpp > 0) priceInp.value = lastHpp;
  if (qtyInp) {
    qtyInp.value = 5;
    qtyInp.focus();
    qtyInp.select();
  }
}

function resolveFraudItem(trxId, resolution) {
  const label = resolution === 'VERIFIED_OK' ? 'WAJAR / AMAN (VERIFIED_OK)' : 'PELANGGARAN / FRAUD (CONFIRMED_FRAUD)';
  const note = prompt(`INVESTIGASI AUDIT NOTA KONTER: ${trxId}\nStatus Baru: ${label}\n\nMasukkan catatan hasil pemeriksaan:`, '');
  if (note === null) return;

  callAdminApi('security/resolve-fraud', { trxId, resolution, note: note || '-' }, res => {
    alert(res.message);
    loadDashboard();
  }, 'Menyimpan Hasil Audit...');
}

function printPendingPriceTags() {
  if (!PENDING_TAGS_CACHE || PENDING_TAGS_CACHE.length === 0) {
    return alert('Tidak ada antrean label harga etalase baru untuk dicetak.');
  }
  const today = new Date().toLocaleDateString('id-ID');
  const storeName = (typeof SESSION !== 'undefined' && SESSION) ? SESSION.store.namaToko : 'DANISH CELL';
  const area = document.getElementById('priceTagPrintArea');
  area.innerHTML = PENDING_TAGS_CACHE.map(t => `
    <div style="border:2px solid #000; padding:10px; border-radius:6px; font-family:sans-serif; background:#fff; break-inside:avoid;">
      <div style="font-size:11px; font-weight:700; border-bottom:1px solid #000; padding-bottom:4px;">${storeName}</div>
      <div style="font-size:13px; font-weight:700; margin:6px 0; min-height:32px;">${t.nama}</div>
      <div style="font-size:22px; font-weight:900; text-align:right;">Rp ${Number(t.hargaBaru).toLocaleString('id-ID')}</div>
      <div style="display:flex; justify-content:space-between; font-size:10px; margin-top:6px; color:#333;">
        <span>SKU/IMEI: ${t.sku}</span>
        <span>Upd: ${today}</span>
      </div>
    </div>
  `).join('');

  area.classList.add('printing');
  window.print();
  area.classList.remove('printing');

  if (confirm('Tandai semua label harga etalase ini sudah dicetak (hapus dari antrean)?')) {
    callAdminApi('admin/mark-tags-printed', {}, res => {
      alert(res.message);
      loadDashboard();
    }, 'Memperbarui Status Label...');
  }
}
// =========================================================
// HELPER PENCARIAN UNIT HP, IMEI & AKSESORIS DI KATALOG CACHE
// =========================================================
function populateCatalogDataList() {
  const dl = document.getElementById('catalogDataList');
  if (!dl) return;
  dl.innerHTML = MASTER_PRODUCTS_CACHE.map(p => {
    const primaryBc = String(p.barcode || p.sku).split(',')[0].trim();
    const stok = p.stokTerkini != null ? p.stokTerkini : (p.saldoAwal || 0);
    return `<option value="${p.sku}">${p.nama} (IMEI/BC: ${primaryBc} | Stok: ${stok})</option>`;
  }).join('');
}

function findCatalogProduct(query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return null;
  return MASTER_PRODUCTS_CACHE.find(p => {
    const barcodes = String(p.barcode || '').split(',').map(b => b.trim().toLowerCase());
    return p.sku.toLowerCase() === q ||
           barcodes.includes(q) ||
           p.nama.toLowerCase() === q ||
           p.nama.toLowerCase().includes(q);
  }) || null;
}

// =========================================================
// MODAL & LOGIKA MASTER KATEGORI / MEREK HP
// =========================================================
function openCategoryModal() {
  resetCategoryForm();
  const modal = document.getElementById('categoryModal');
  if (modal) modal.classList.add('open');
  setTimeout(() => {
    const inp = document.getElementById('catNama');
    if (inp) inp.focus();
  }, 100);
}

function loadCategoriesAdmin() {
  const cachedCat = getAdminCache('CATEGORIES');
  if (cachedCat && Array.isArray(cachedCat)) {
    cachedCategories = cachedCat;
    renderCategoryTable();
    populateCategoryDropdown();
  }

  callAdminApi('admin/categories', {}, data => {
    cachedCategories = (data && data.categories)
      ? data.categories
      : [{ id: 'CAT-01', nama: 'Smartphone Baru', lokasi: 'Etalase Utama' }];
    setAdminCache('CATEGORIES', cachedCategories);
    renderCategoryTable();
    populateCategoryDropdown();
  }, 'Memuat Kategori & Merek Konter...', Boolean(cachedCat));
}

function renderCategoryTable() {
  const tbody = document.getElementById('categoryTableBody');
  const badge = document.getElementById('totalKategoriBadge');
  if (badge) badge.textContent = cachedCategories.length;
  if (!tbody) return;

  if (cachedCategories.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">Belum ada kategori / merek produk konter.</td></tr>';
    return;
  }

  tbody.innerHTML = cachedCategories.map(c => `
    <tr>
      <td><strong>${c.id}</strong></td>
      <td>${c.nama}</td>
      <td><span class="badge ${c.lokasi === '- Tidak Pakai -' ? 'badge-warn' : 'badge-ok'}">${c.lokasi}</span></td>
      <td style="white-space:nowrap;">
        <button type="button" class="btn btn-blue btn-sm" onclick="editCategoryForm('${c.id}')">Edit</button>
        ${c.nama.toLowerCase() !== 'umum' ? `<button type="button" class="btn btn-red btn-sm" onclick="deleteCategoryAdmin('${c.id}', '${c.nama.replace(/'/g, "\\'")}')">Hapus</button>` : ''}
      </td>
    </tr>
  `).join('');
}

function populateCategoryDropdown() {
  const select = document.getElementById('prdKategori');
  if (select) {
    const currentVal = select.value;
    select.innerHTML = cachedCategories.map(c => `<option value="${c.nama}">${c.nama}</option>`).join('');
    if (currentVal && cachedCategories.some(c => c.nama === currentVal)) {
      select.value = currentVal;
    }
  }

  const filterSel = document.getElementById('masterCategoryFilter');
  if (filterSel) {
    const curFilter = filterSel.value;
    filterSel.innerHTML = '<option value="">Semua Kategori / Merek</option>' +
      cachedCategories.map(c => `<option value="${c.nama}">${c.nama}</option>`).join('');
    filterSel.value = curFilter;
  }
}

function editCategoryForm(id) {
  const item = cachedCategories.find(c => c.id === id);
  if (!item) return;
  document.getElementById('catId').value = item.id;
  document.getElementById('catNama').value = item.nama;
  document.getElementById('catLokasi').value = item.lokasi || '- Tidak Pakai -';
  document.getElementById('catNama').focus();
}

function resetCategoryForm() {
  if (document.getElementById('catId')) document.getElementById('catId').value = '';
  if (document.getElementById('catNama')) document.getElementById('catNama').value = '';
  if (document.getElementById('catLokasi')) document.getElementById('catLokasi').value = '- Tidak Pakai -';
}

function submitCategory(isSaveAndNew) {
  const id = document.getElementById('catId').value.trim();
  const nama = document.getElementById('catNama').value.trim();
  const lokasi = document.getElementById('catLokasi').value;

  if (!nama) {
    alert('Nama Kategori / Merek HP wajib diisi!');
    document.getElementById('catNama').focus();
    return;
  }

  callAdminApi('admin/save-category', { id, nama, lokasi }, res => {
    loadCategoriesAdmin();
    resetCategoryForm();
    if (isSaveAndNew) {
      document.getElementById('catNama').focus();
    } else {
      alert(res.message || 'Kategori / Merek konter berhasil disimpan.');
    }
  }, 'Menyimpan Kategori / Merek...');
}

function deleteCategoryAdmin(id, nama) {
  if (!confirm('Hapus kategori / merek "' + nama + '"?')) return;
  callAdminApi('admin/delete-category', { id }, () => {
    loadCategoriesAdmin();
  }, 'Menghapus Kategori...');
}

// =========================================================
// MODAL & LOGIKA MASTER UNIT HP, IMEI & AKSESORIS (DANISH CELL)
// =========================================================
function openProductModal() {
  resetProductForm();
  const titleEl = document.getElementById('productModalTitle');
  if (titleEl) titleEl.textContent = 'Tambah Unit HP Baru / Second / Aksesoris';
  const modal = document.getElementById('productModal');
  if (modal) modal.classList.add('open');
  setTimeout(() => {
    const inp = document.getElementById('prdNama');
    if (inp) inp.focus();
  }, 100);
}

function switchProductSubTab(subName, btn) {
  document.querySelectorAll('.prd-subtab-panel').forEach(el => { el.style.display = 'none'; });
  document.querySelectorAll('.prd-subtab-btn').forEach(b => {
    b.classList.remove('btn-blue');
    b.classList.add('btn-dark');
  });
  const target = document.getElementById('prd-subtab-' + subName);
  if (target) target.style.display = 'block';
  if (btn) {
    btn.classList.remove('btn-dark');
    btn.classList.add('btn-blue');
  }
}

function promptProductImageUrl() {
  const urlInp = document.getElementById('prdImageUrl');
  const cur = urlInp ? urlInp.value : '';
  const url = prompt('Masukkan URL Foto Unit HP / Produk (HTTPS):', cur);
  if (url === null) return;
  if (urlInp) urlInp.value = url.trim();
  renderProductImagePreview(url.trim());
}

function clearProductImageUrl() {
  const urlInp = document.getElementById('prdImageUrl');
  if (urlInp) urlInp.value = '';
  renderProductImagePreview('');
}

function renderProductImagePreview(url) {
  const box = document.getElementById('prdImagePreview');
  if (!box) return;
  if (url) {
    box.innerHTML = `<img src="${url}" alt="Unit HP" style="max-width:100%; max-height:140px; object-fit:contain;" onerror="this.parentElement.innerHTML='Foto gagal dimuat'">`;
  } else {
    box.innerHTML = 'Tidak ada foto unit';
  }
}

function loadMasterCatalog() {
  const cachedProd = getAdminCache('PRODUCTS');
  const hasCache = Boolean(cachedProd && Array.isArray(cachedProd) && cachedProd.length > 0);
  if (hasCache) {
    MASTER_PRODUCTS_CACHE = cachedProd;
    populateCatalogDataList();
    filterMasterCatalog();
  }

  callAdminApi('admin/products', {}, items => {
    MASTER_PRODUCTS_CACHE = items || [];
    setAdminCache('PRODUCTS', MASTER_PRODUCTS_CACHE);
    populateCatalogDataList();
    filterMasterCatalog();
  }, 'Memuat Katalog Unit HP & Aksesoris...', hasCache);
}

function renderMasterCatalogTable(items) {
  const tbody = document.getElementById('masterCatalogBody');
  if (!tbody) return;
  tbody.innerHTML = items.map(p => `
    <tr style="${p.isActive === false ? 'opacity:0.55; background:#FEF2F2;' : ''}">
      <td>
        <input type="checkbox" class="barcode-chk" value="${p.sku}"
          ${SELECTED_BARCODE_SKUS.has(p.sku) ? 'checked' : ''}
          onchange="toggleSingleBarcodeCheckbox('${p.sku}', this.checked)">
      </td>
      <td><strong>${p.sku}</strong></td>
      <td><code>${p.barcode}</code></td>
      <td>
        ${p.nama}
        ${p.atribut ? `<br><small style="color:var(--text-muted);">${p.atribut}${p.ukuran ? ' • ' + p.ukuran : ''}</small>` : ''}
        ${p.isActive === false ? '<span class="badge badge-danger" style="margin-left:4px;">Non Aktif</span>' : ''}
      </td>
      <td>${p.kategori}</td>
      <td>${p.satuan}</td>
      <td>${p.hargaModal !== null ? 'Rp ' + Number(p.hargaModal).toLocaleString('id-ID') : '<span style="color:#94A3B8;">Hidden</span>'}</td>
      <td><strong>Rp ${Number(p.hargaJual || 0).toLocaleString('id-ID')}</strong></td>
      <td style="display:flex; gap:6px; flex-wrap:wrap;">
        <button class="btn btn-blue btn-sm" onclick='fillProductForm(${JSON.stringify(p)})'>Edit</button>
        <button class="btn btn-violet btn-sm" onclick="openStockCardModal('${p.sku}', '${p.nama.replace(/'/g, "\\'")}')">Kartu Stok</button>
        <button class="btn btn-red btn-sm" onclick="deleteMasterProduct('${p.sku}', '${p.nama.replace(/'/g, "\\'")}')">Hapus</button>
      </td>
    </tr>
  `).join('');
  updateSelectedBarcodeCounter();
}

function deleteMasterProduct(sku, nama) {
  if (!confirm(`Yakin ingin menghapus unit HP / item ini dari katalog?\n\nSKU: ${sku}\nNama: ${nama}`)) return;
  callAdminApi('admin/delete-product', { sku, nama }, res => {
    SELECTED_BARCODE_SKUS.delete(sku);
    alert(res.message);
    loadMasterCatalog();
  }, 'Menghapus Item Katalog...');
}

function filterMasterCatalog() {
  const q = (document.getElementById('masterSearchInput')?.value || '').toLowerCase().trim();
  const cat = (document.getElementById('masterCategoryFilter')?.value || '').trim();
  const filtered = MASTER_PRODUCTS_CACHE.filter(p => {
    const matchText = !q ||
      p.sku.toLowerCase().includes(q) ||
      String(p.barcode).toLowerCase().includes(q) ||
      p.nama.toLowerCase().includes(q) ||
      String(p.atribut || '').toLowerCase().includes(q);
    const matchCat = !cat || p.kategori === cat;
    return matchText && matchCat;
  });
  renderMasterCatalogTable(filtered);
}

function toggleSingleBarcodeCheckbox(sku, isChecked) {
  if (isChecked) SELECTED_BARCODE_SKUS.add(sku);
  else SELECTED_BARCODE_SKUS.delete(sku);
  updateSelectedBarcodeCounter();
}

function toggleAllBarcodeCheckboxes(masterChk) {
  document.querySelectorAll('.barcode-chk').forEach(chk => {
    chk.checked = masterChk.checked;
    if (masterChk.checked) SELECTED_BARCODE_SKUS.add(chk.value);
    else SELECTED_BARCODE_SKUS.delete(chk.value);
  });
  updateSelectedBarcodeCounter();
}

function updateSelectedBarcodeCounter() {
  const el = document.getElementById('selectedBarcodeCount');
  if (el) el.textContent = SELECTED_BARCODE_SKUS.size;
}

function openBarcodeStudioModal() {
  if (SELECTED_BARCODE_SKUS.size === 0) {
    return alert('Centang minimal satu unit HP / barang pada tabel Katalog terlebih dahulu.');
  }
  const selectedItems = MASTER_PRODUCTS_CACHE.filter(p => SELECTED_BARCODE_SKUS.has(p.sku));
  const tbody = document.getElementById('barcodeStudioTableBody');
  tbody.innerHTML = selectedItems.map(p => {
    const primaryBarcode = String(p.barcode || p.sku).split(',')[0].trim();
    return `
      <tr>
        <td><strong>${p.sku}</strong></td>
        <td><code>${primaryBarcode}</code></td>
        <td>${p.nama}</td>
        <td>Rp ${Number(p.hargaJual || 0).toLocaleString('id-ID')}</td>
        <td><input type="number" class="barcode-qty-inp" data-sku="${p.sku}" data-code="${primaryBarcode}" data-nama="${p.nama}" data-harga="${p.hargaJual || 0}" value="2" min="1" max="200" style="width:85px;"></td>
      </tr>
    `;
  }).join('');
  document.getElementById('barcodeStudioModal').classList.add('open');
}

function executePrintBarcodeStickers() {
  const cols = document.getElementById('barcodeLayoutCols').value;
  const showPrice = document.getElementById('barcodeShowPrice').value === 'true';
  const area = document.getElementById('barcodeStickerPrintArea');
  area.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
  area.style.gap = '6px';

  let stickersHtml = '';
  let idx = 0;
  document.querySelectorAll('.barcode-qty-inp').forEach(inp => {
    const qty = Math.max(1, Number(inp.value) || 1);
    const code = inp.dataset.code;
    const nama = inp.dataset.nama;
    const harga = Number(inp.dataset.harga).toLocaleString('id-ID');

    for (let i = 0; i < qty; i++) {
      idx++;
      stickersHtml += `
        <div style="border:1px dashed #94A3B8; padding:6px; text-align:center; background:#fff; break-inside:avoid;">
          <div style="font-size:10px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${nama}</div>
          <svg id="bc-svg-${idx}" data-code="${code}" style="max-width:100%; height:36px;"></svg>
          ${showPrice ? `<div style="font-size:12px; font-weight:900;">Rp ${harga}</div>` : ''}
        </div>
      `;
    }
  });

  area.innerHTML = stickersHtml;
  if (typeof JsBarcode !== 'undefined') {
    area.querySelectorAll('svg').forEach(svg => {
      JsBarcode(svg, svg.dataset.code, {
        format: 'CODE128', width: 1.4, height: 32, displayValue: true, fontSize: 10, margin: 0
      });
    });
  }

  closeModal('barcodeStudioModal');
  area.classList.add('printing');
  window.print();
  area.classList.remove('printing');
}

function openStockCardModal(sku, namaBarang) {
  document.getElementById('scModalTitle').textContent = `Kartu Stok & Riwayat IMEI: ${sku}`;
  document.getElementById('scModalSubtitle').textContent = namaBarang;
  const tbody = document.getElementById('stockCardTableBody');
  tbody.innerHTML = '<tr><td colspan="6">Memuat riwayat keluar-masuk unit & stok...</td></tr>';
  document.getElementById('stockCardModal').classList.add('open');

  callAdminApi('inventory/stock-card', { sku }, rows => {
    if (!rows || rows.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6">Belum ada riwayat mutasi stok untuk SKU / IMEI ini.</td></tr>';
      return;
    }
    tbody.innerHTML = rows.map(r => `
      <tr>
        <td>${r.waktu}</td>
        <td><span class="badge ${r.masuk > 0 ? 'badge-ok' : 'badge-warn'}">${r.jenis}</span></td>
        <td>${r.referensi || '-'}</td>
        <td style="color:var(--primary); font-weight:700;">${r.masuk > 0 ? '+' + r.masuk : '-'}</td>
        <td style="color:var(--red); font-weight:700;">${r.keluar > 0 ? '-' + r.keluar : '-'}</td>
        <td><strong>${r.saldoAkhir}</strong></td>
      </tr>
    `).join('');
  }, 'Memuat Kartu Stok...');
}

function fillProductForm(p) {
  resetProductForm();
  const titleEl = document.getElementById('productModalTitle');
  if (titleEl) titleEl.textContent = `Edit Unit HP / Produk: ${p.sku}`;

  document.getElementById('prdSku').value = p.sku || '';
  document.getElementById('prdBarcode').value = p.barcode || '';
  document.getElementById('prdNama').value = p.nama || '';
  if (document.getElementById('prdNamaSingkat')) document.getElementById('prdNamaSingkat').value = p.namaSingkat || '';
  document.getElementById('prdKategori').value = p.kategori || 'Smartphone Baru';
  if (document.getElementById('prdTipe')) document.getElementById('prdTipe').value = p.tipe || 'Persediaan';
  if (document.getElementById('prdAtribut')) document.getElementById('prdAtribut').value = p.atribut || '';
  if (document.getElementById('prdUkuran')) document.getElementById('prdUkuran').value = p.ukuran || '';
  document.getElementById('prdSatuan').value = p.satuan || 'UNIT';
  if (document.getElementById('prdPlu')) document.getElementById('prdPlu').value = p.plu || '';
  if (document.getElementById('prdSaldoAwal')) document.getElementById('prdSaldoAwal').value = p.saldoAwal || 0;
  if (document.getElementById('prdCurrentStockBadge')) document.getElementById('prdCurrentStockBadge').textContent = p.stokTerkini != null ? p.stokTerkini : (p.saldoAwal || 0);
  document.getElementById('prdModal').value = p.hargaModal || 0;
  document.getElementById('prdJual').value = p.hargaJual || 0;
  if (document.getElementById('prdHargaMember')) document.getElementById('prdHargaMember').value = p.hargaMember || 0;
  if (document.getElementById('prdHargaT3')) document.getElementById('prdHargaT3').value = p.hargaTingkat3 || 0;
  if (document.getElementById('prdHargaT4')) document.getElementById('prdHargaT4').value = p.hargaTingkat4 || 0;
  if (document.getElementById('prdHargaT5')) document.getElementById('prdHargaT5').value = p.hargaTingkat5 || 0;
  document.getElementById('prdHighRisk').value = String(Boolean(p.isHighRisk));
  if (document.getElementById('prdNonAktif')) document.getElementById('prdNonAktif').checked = p.isActive === false;
  if (document.getElementById('prdMinStock')) document.getElementById('prdMinStock').value = p.minStock != null ? p.minStock : 2;
  if (document.getElementById('prdRak')) document.getElementById('prdRak').value = p.lokasiRak || '';
  if (document.getElementById('prdPajak')) document.getElementById('prdPajak').value = p.pajakPct || 0;
  if (document.getElementById('prdCatatan')) document.getElementById('prdCatatan').value = p.catatan || '';
  if (document.getElementById('prdImageUrl')) document.getElementById('prdImageUrl').value = p.imageUrl || '';
  renderProductImagePreview(p.imageUrl || '');

  document.getElementById('productModal').classList.add('open');
  setTimeout(() => document.getElementById('prdNama').focus(), 100);
}

function resetProductForm() {
  document.getElementById('prdSku').value = '';
  document.getElementById('prdBarcode').value = '';
  document.getElementById('prdNama').value = '';
  if (document.getElementById('prdNamaSingkat')) document.getElementById('prdNamaSingkat').value = '';
  const katEl = document.getElementById('prdKategori');
  if (katEl && katEl.options.length > 0) katEl.selectedIndex = 0;
  if (document.getElementById('prdTipe')) document.getElementById('prdTipe').value = 'Persediaan';
  if (document.getElementById('prdAtribut')) document.getElementById('prdAtribut').value = '';
  if (document.getElementById('prdUkuran')) document.getElementById('prdUkuran').value = '';
  document.getElementById('prdSatuan').value = 'UNIT';
  if (document.getElementById('prdPlu')) document.getElementById('prdPlu').value = '';
  if (document.getElementById('prdSaldoAwal')) document.getElementById('prdSaldoAwal').value = 0;
  if (document.getElementById('prdCurrentStockBadge')) document.getElementById('prdCurrentStockBadge').textContent = '0';
  document.getElementById('prdModal').value = 0;
  document.getElementById('prdJual').value = 0;
  if (document.getElementById('prdHargaMember')) document.getElementById('prdHargaMember').value = 0;
  if (document.getElementById('prdHargaT3')) document.getElementById('prdHargaT3').value = 0;
  if (document.getElementById('prdHargaT4')) document.getElementById('prdHargaT4').value = 0;
  if (document.getElementById('prdHargaT5')) document.getElementById('prdHargaT5').value = 0;
  document.getElementById('prdHighRisk').value = 'false';
  if (document.getElementById('prdNonAktif')) document.getElementById('prdNonAktif').checked = false;
  if (document.getElementById('prdMinStock')) document.getElementById('prdMinStock').value = 2;
  if (document.getElementById('prdRak')) document.getElementById('prdRak').value = '';
  if (document.getElementById('prdPajak')) document.getElementById('prdPajak').value = 0;
  if (document.getElementById('prdCatatan')) document.getElementById('prdCatatan').value = '';
  clearProductImageUrl();
  const firstSubTab = document.querySelector('.prd-subtab-btn');
  if (firstSubTab) switchProductSubTab('info', firstSubTab);
}

function submitProduct(isSaveAndNew) {
  const payload = {
    sku: document.getElementById('prdSku').value.trim(),
    barcode: document.getElementById('prdBarcode').value.trim(),
    nama: document.getElementById('prdNama').value.trim(),
    namaSingkat: document.getElementById('prdNamaSingkat') ? document.getElementById('prdNamaSingkat').value.trim() : '',
    kategori: document.getElementById('prdKategori').value || 'Smartphone Baru',
    tipe: document.getElementById('prdTipe') ? document.getElementById('prdTipe').value : 'Persediaan',
    atribut: document.getElementById('prdAtribut') ? document.getElementById('prdAtribut').value.trim() : '',
    ukuran: document.getElementById('prdUkuran') ? document.getElementById('prdUkuran').value.trim() : '',
    satuan: document.getElementById('prdSatuan').value.trim() || 'UNIT',
    plu: document.getElementById('prdPlu') ? document.getElementById('prdPlu').value.trim() : '',
    saldoAwal: document.getElementById('prdSaldoAwal') ? (Number(document.getElementById('prdSaldoAwal').value) || 0) : 0,
    hargaModal: Number(document.getElementById('prdModal').value) || 0,
    hargaJual: Number(document.getElementById('prdJual').value) || 0,
    hargaMember: document.getElementById('prdHargaMember') ? (Number(document.getElementById('prdHargaMember').value) || 0) : 0,
    hargaTingkat3: document.getElementById('prdHargaT3') ? (Number(document.getElementById('prdHargaT3').value) || 0) : 0,
    hargaTingkat4: document.getElementById('prdHargaT4') ? (Number(document.getElementById('prdHargaT4').value) || 0) : 0,
    hargaTingkat5: document.getElementById('prdHargaT5') ? (Number(document.getElementById('prdHargaT5').value) || 0) : 0,
    isHighRisk: document.getElementById('prdHighRisk').value === 'true',
    isActive: document.getElementById('prdNonAktif') ? !document.getElementById('prdNonAktif').checked : true,
    minStock: document.getElementById('prdMinStock') ? (Number(document.getElementById('prdMinStock').value) || 0) : 2,
    lokasiRak: document.getElementById('prdRak') ? document.getElementById('prdRak').value.trim() : '',
    pajakPct: document.getElementById('prdPajak') ? (Number(document.getElementById('prdPajak').value) || 0) : 0,
    catatan: document.getElementById('prdCatatan') ? document.getElementById('prdCatatan').value.trim() : '',
    imageUrl: document.getElementById('prdImageUrl') ? document.getElementById('prdImageUrl').value.trim() : ''
  };

  if (!payload.sku || !payload.barcode || !payload.nama) {
    return alert('Kode SKU, IMEI / Barcode, dan Tipe HP / Nama Barang wajib diisi.');
  }

  callAdminApi('admin/save-product', payload, res => {
    loadMasterCatalog();
    if (isSaveAndNew) {
      resetProductForm();
      const titleEl = document.getElementById('productModalTitle');
      if (titleEl) titleEl.textContent = 'Tambah Unit HP Baru / Second / Aksesoris';
      document.getElementById('prdNama').focus();
    } else {
      closeModal('productModal');
      alert(res.message);
    }
  }, 'Menyimpan Data Unit HP / Produk...');
}
// =========================================================
// MODAL & LOGIKA PENYESUAIAN STOK UNIT / AKSESORIS
// =========================================================
function openStockAdjModal() {
  STOCK_ADJ_ROWS = [];
  document.getElementById('adjNomor').value = 'ADJ-' + Date.now().toString().slice(-6);
  document.getElementById('adjTanggal').value = getTodayIsoDate();
  document.getElementById('adjKeterangan').value = '';
  document.getElementById('adjSearchInput').value = '';
  renderStockAdjRows();
  document.getElementById('stockAdjModal').classList.add('open');
  setTimeout(() => document.getElementById('adjSearchInput').focus(), 100);
}

function addStockAdjItem() {
  const inp = document.getElementById('adjSearchInput');
  const query = inp.value.trim();
  if (!query) return;

  const item = findCatalogProduct(query);
  if (!item) return alert('Unit HP / Aksesoris tidak ditemukan di katalog!');

  const existing = STOCK_ADJ_ROWS.find(r => r.sku === item.sku);
  if (existing) {
    existing.diff += 1;
  } else {
    const stokSistem = item.stokTerkini != null ? Number(item.stokTerkini) : Number(item.saldoAwal || 0);
    STOCK_ADJ_ROWS.push({
      sku: item.sku,
      nama: item.nama,
      satuan: item.satuan || 'UNIT',
      stokSistem,
      diff: 0
    });
  }
  inp.value = '';
  renderStockAdjRows();
}

function updateStockAdjDiff(idx, val) {
  STOCK_ADJ_ROWS[idx].diff = Number(val) || 0;
  renderStockAdjRows();
}

function removeStockAdjRow(idx) {
  STOCK_ADJ_ROWS.splice(idx, 1);
  renderStockAdjRows();
}

function clearStockAdjRows() {
  STOCK_ADJ_ROWS = [];
  renderStockAdjRows();
}

function renderStockAdjRows() {
  const tbody = document.getElementById('stockAdjTableBody');
  if (!tbody) return;
  tbody.innerHTML = STOCK_ADJ_ROWS.map((r, idx) => {
    const stokAkhir = r.stokSistem + r.diff;
    return `
      <tr>
        <td><strong>${r.sku}</strong></td>
        <td>${r.nama}</td>
        <td style="text-align:right;">${r.stokSistem}</td>
        <td style="text-align:right;">
          <input type="number" value="${r.diff}" onchange="updateStockAdjDiff(${idx}, this.value)" style="width:110px; text-align:right; font-weight:700;">
        </td>
        <td>${r.satuan}</td>
        <td style="text-align:right; font-weight:800; color:${stokAkhir < 0 ? 'var(--red)' : 'var(--blue)'};">${stokAkhir}</td>
        <td><button type="button" class="btn btn-red btn-sm" onclick="removeStockAdjRow(${idx})">&#10006;</button></td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="7" style="text-align:center; color:var(--text-muted); padding:18px;">Belum ada unit HP / aksesoris yang ditambahkan.</td></tr>';
}

function submitStockAdjustment(isSaveAndNew) {
  const validRows = STOCK_ADJ_ROWS.filter(r => r.diff !== 0);
  if (validRows.length === 0) return alert('Isi perubahan kuantitas (+ / -) minimal pada 1 barang.');

  const payload = {
    nomor: document.getElementById('adjNomor').value.trim(),
    tanggal: document.getElementById('adjTanggal').value,
    keterangan: document.getElementById('adjKeterangan').value.trim(),
    items: validRows.map(r => ({ sku: r.sku, qtyDiff: r.diff, stockAfter: r.stokSistem + r.diff }))
  };

  callAdminApi('inventory/stock-adjustment', payload, res => {
    loadMasterCatalog();
    if (isSaveAndNew) {
      openStockAdjModal();
    } else {
      closeModal('stockAdjModal');
      alert(res?.message || 'Penyesuaian stok berhasil disimpan.');
    }
  }, 'Menyimpan Penyesuaian Stok...');
}

function printStockAdjustment() {
  if (STOCK_ADJ_ROWS.length === 0) return alert('Daftar penyesuaian stok masih kosong.');
  const area = document.getElementById('stockAdjPrintArea');
  area.innerHTML = `
    <h3>Bukti Penyesuaian Stok — ${document.getElementById('adjNomor').value}</h3>
    <p>Tanggal: ${document.getElementById('adjTanggal').value} | Keterangan: ${document.getElementById('adjKeterangan').value || '-'}</p>
    <table border="1" cellspacing="0" cellpadding="6" style="width:100%; border-collapse:collapse;">
      <thead><tr><th>SKU</th><th>Nama Barang</th><th>Stok Awal</th><th>Perubahan</th><th>Stok Akhir</th></tr></thead>
      <tbody>${STOCK_ADJ_ROWS.map(r => `<tr><td>${r.sku}</td><td>${r.nama}</td><td>${r.stokSistem}</td><td>${r.diff}</td><td>${r.stokSistem + r.diff}</td></tr>`).join('')}</tbody>
    </table>
  `;
  area.classList.add('printing');
  window.print();
  area.classList.remove('printing');
}

// =========================================================
// MODAL & LOGIKA SET HARGA MASSAL ECER / VIP / RESELLER
// =========================================================
function getTierPriceFromItem(item, tier) {
  if (!item) return 0;
  if (tier === 'Member') return Number(item.hargaMember || item.hargaJual || 0);
  if (tier === 'Tingkat 3') return Number(item.hargaTingkat3 || item.hargaJual || 0);
  if (tier === 'Tingkat 4') return Number(item.hargaTingkat4 || item.hargaJual || 0);
  if (tier === 'Tingkat 5') return Number(item.hargaTingkat5 || item.hargaJual || 0);
  return Number(item.hargaJual || 0);
}

function openSetHargaModal() {
  SET_HARGA_ROWS = [];
  document.getElementById('shNama').value = 'PRC-' + Date.now().toString().slice(-6);
  document.getElementById('shUntukHarga').value = 'Reguler';
  document.getElementById('shMulaiBerlaku').value = getTodayIsoDate();
  document.getElementById('shCatatan').value = '';
  document.getElementById('shSearchInput').value = '';
  renderSetHargaRows();
  document.getElementById('setHargaModal').classList.add('open');
  setTimeout(() => document.getElementById('shSearchInput').focus(), 100);
}

function addSetHargaItem() {
  const inp = document.getElementById('shSearchInput');
  const item = findCatalogProduct(inp.value.trim());
  if (!item) return alert('Unit HP / Aksesoris tidak ditemukan di katalog.');

  if (!SET_HARGA_ROWS.some(r => r.sku === item.sku)) {
    const tier = document.getElementById('shUntukHarga').value;
    const oldPrice = getTierPriceFromItem(item, tier);
    SET_HARGA_ROWS.push({ sku: item.sku, nama: item.nama, hargaLama: oldPrice, hargaBaru: oldPrice });
  }
  inp.value = '';
  renderSetHargaRows();
}

function loadCategoryToSetHarga() {
  const cat = document.getElementById('masterCategoryFilter')?.value || '';
  const tier = document.getElementById('shUntukHarga').value;
  const items = MASTER_PRODUCTS_CACHE.filter(p => !cat || p.kategori === cat);
  if (items.length === 0) return alert('Tidak ada produk pada filter kategori tersebut.');

  SET_HARGA_ROWS = items.map(item => {
    const oldPrice = getTierPriceFromItem(item, tier);
    return { sku: item.sku, nama: item.nama, hargaLama: oldPrice, hargaBaru: oldPrice };
  });
  renderSetHargaRows();
}

function refreshSetHargaOldPrices() {
  const tier = document.getElementById('shUntukHarga').value;
  SET_HARGA_ROWS.forEach(r => {
    const prod = MASTER_PRODUCTS_CACHE.find(p => p.sku === r.sku);
    r.hargaLama = getTierPriceFromItem(prod, tier);
  });
  renderSetHargaRows();
}

function updateSetHargaNewVal(idx, val) {
  SET_HARGA_ROWS[idx].hargaBaru = Math.max(0, Number(val) || 0);
}

function removeSetHargaRow(idx) {
  SET_HARGA_ROWS.splice(idx, 1);
  renderSetHargaRows();
}

function clearSetHargaRows() {
  SET_HARGA_ROWS = [];
  renderSetHargaRows();
}

function renderSetHargaRows() {
  const tbody = document.getElementById('setHargaTableBody');
  if (!tbody) return;
  tbody.innerHTML = SET_HARGA_ROWS.map((r, idx) => `
    <tr>
      <td><strong>${r.sku}</strong></td>
      <td>${r.nama}</td>
      <td style="text-align:right;">Rp ${Number(r.hargaLama).toLocaleString('id-ID')}</td>
      <td style="text-align:right;">
        <input type="number" value="${r.hargaBaru}" onchange="updateSetHargaNewVal(${idx}, this.value)" style="width:135px; text-align:right; font-weight:700;">
      </td>
      <td><button type="button" class="btn btn-red btn-sm" onclick="removeSetHargaRow(${idx})">&#10006;</button></td>
    </tr>
  `).join('') || '<tr><td colspan="5" style="text-align:center; color:var(--text-muted); padding:18px;">Belum ada unit HP / aksesoris pada daftar perubahan harga.</td></tr>';
}

function submitSetHarga(isSaveAndNew) {
  if (SET_HARGA_ROWS.length === 0) return alert('Tambahkan minimal 1 unit HP / aksesoris.');
  const payload = {
    nama: document.getElementById('shNama').value.trim(),
    tier: document.getElementById('shUntukHarga').value,
    effectiveDate: document.getElementById('shMulaiBerlaku').value,
    catatan: document.getElementById('shCatatan').value.trim(),
    items: SET_HARGA_ROWS.map(r => ({ sku: r.sku, newPrice: Number(r.hargaBaru) || 0 }))
  };

  callAdminApi('admin/save-bulk-price', payload, res => {
    loadMasterCatalog();
    if (isSaveAndNew) {
      openSetHargaModal();
    } else {
      closeModal('setHargaModal');
      alert(res?.message || 'Perubahan harga jual berhasil disimpan.');
    }
  }, 'Menyimpan Harga Jual Baru...');
}

// =========================================================
// MODAL & LOGIKA KOMISI / INSENTIF SALES HP
// =========================================================
function openKomisiModal() {
  KOMISI_ROWS = [];
  document.getElementById('komNama').value = '';
  document.getElementById('komLevel').value = '2';
  document.getElementById('komTanggal').value = getTodayIsoDate();
  document.getElementById('komJenis').value = 'Nominal';
  document.getElementById('komCatatan').value = '';
  document.getElementById('komSearchInput').value = '';
  updateKomisiTableHeader();
  renderKomisiRows();
  document.getElementById('komisiModal').classList.add('open');
  setTimeout(() => document.getElementById('komNama').focus(), 100);
}

function updateKomisiTableHeader() {
  const jenis = document.getElementById('komJenis')?.value || 'Nominal';
  const th = document.getElementById('komBaruColHeader');
  if (th) th.textContent = jenis === 'Persentase' ? 'Komisi Baru (%)' : 'Komisi Baru (Rp)';
}

function addKomisiItem() {
  const inp = document.getElementById('komSearchInput');
  const item = findCatalogProduct(inp.value.trim());
  if (!item) return alert('Unit HP / Aksesoris tidak ditemukan di katalog.');

  if (!KOMISI_ROWS.some(r => r.sku === item.sku)) {
    KOMISI_ROWS.push({
      sku: item.sku,
      nama: item.nama,
      harga: Number(item.hargaJual || 0),
      komisiLama: Number(item.komisi || 0),
      komisiBaru: Number(item.komisi || 0)
    });
  }
  inp.value = '';
  renderKomisiRows();
}

function updateKomisiNewVal(idx, val) {
  KOMISI_ROWS[idx].komisiBaru = Math.max(0, Number(val) || 0);
}

function removeKomisiRow(idx) {
  KOMISI_ROWS.splice(idx, 1);
  renderKomisiRows();
}

function clearKomisiRows() {
  KOMISI_ROWS = [];
  renderKomisiRows();
}

function renderKomisiRows() {
  const tbody = document.getElementById('komisiTableBody');
  if (!tbody) return;
  tbody.innerHTML = KOMISI_ROWS.map((r, idx) => `
    <tr>
      <td><strong>${r.sku}</strong></td>
      <td>${r.nama}</td>
      <td style="text-align:right;">Rp ${r.harga.toLocaleString('id-ID')}</td>
      <td style="text-align:right;">${r.komisiLama.toLocaleString('id-ID')}</td>
      <td style="text-align:right;">
        <input type="number" value="${r.komisiBaru}" onchange="updateKomisiNewVal(${idx}, this.value)" style="width:130px; text-align:right; font-weight:700;">
      </td>
      <td><button type="button" class="btn btn-red btn-sm" onclick="removeKomisiRow(${idx})">&#10006;</button></td>
    </tr>
  `).join('') || '<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:16px;">Belum ada unit HP / jasa ditambahkan.</td></tr>';
}

function submitKomisi(isSaveAndNew) {
  if (KOMISI_ROWS.length === 0) return alert('Tambahkan minimal 1 unit HP / barang.');
  const payload = {
    nama: document.getElementById('komNama').value.trim() || 'Insentif Penjualan HP',
    level: document.getElementById('komLevel').value,
    tanggal: document.getElementById('komTanggal').value,
    jenis: document.getElementById('komJenis').value,
    catatan: document.getElementById('komCatatan').value.trim(),
    items: KOMISI_ROWS.map(r => ({ sku: r.sku, commissionVal: Number(r.komisiBaru) || 0 }))
  };

  callAdminApi('admin/save-commission', payload, res => {
    if (isSaveAndNew) {
      openKomisiModal();
    } else {
      closeModal('komisiModal');
      alert(res?.message || 'Skema komisi sales konter berhasil disimpan.');
    }
  }, 'Menyimpan Skema Komisi...');
}

function openPromoModal() {
  const elJenis = document.getElementById('prmJenis');
  const elSyarat = document.getElementById('prmBarcodeSyarat');
  const elMinQty = document.getElementById('prmMinQty');
  const elHadiah = document.getElementById('prmBarcodeHadiah');
  const elHarga = document.getElementById('prmHarga');
  const elMulai = document.getElementById('prmMulai');
  const elSelesai = document.getElementById('prmSelesai');

  if (elJenis) elJenis.value = 'DISCOUNT';
  if (elSyarat) elSyarat.value = '';
  if (elMinQty) elMinQty.value = 1;
  if (elHadiah) elHadiah.value = '';
  if (elHarga) elHarga.value = 0;
  if (elMulai) elMulai.value = getTodayIsoDate();
  if (elSelesai) elSelesai.value = getTodayIsoDate();

  const modal = document.getElementById('promoModal');
  if (modal) modal.classList.add('open');
}

function submitPromo() {
  const payload = {
    jenis: document.getElementById('prmJenis')?.value || 'DISCOUNT',
    barcodeSyarat: document.getElementById('prmBarcodeSyarat')?.value.trim() || '',
    minQty: Number(document.getElementById('prmMinQty')?.value) || 1,
    barcodeHadiah: document.getElementById('prmBarcodeHadiah')?.value.trim() || '',
    hargaPromo: Number(document.getElementById('prmHarga')?.value) || 0,
    mulai: document.getElementById('prmMulai')?.value || getTodayIsoDate(),
    selesai: document.getElementById('prmSelesai')?.value || getTodayIsoDate()
  };

  if (!payload.barcodeSyarat) {
    return alert('SKU / Barcode / IMEI syarat promo wajib diisi!');
  }

  callAdminApi('admin/save-promo', payload, res => {
    closeModal('promoModal');
    alert(res?.message || 'Promo konter berhasil disimpan & diaktifkan.');
  }, 'Menyimpan Promo Konter...');
}

// =========================================================
// TAB PELANGGAN VIP & RESELLER KONTER HP
// =========================================================
function normalizeMemberItem(m) {
  return {
    id: m.member_id || m.id || '',
    cardCode: m.card_code || m.cardCode || m.member_id || m.id || '-',
    nama: m.name || m.nama || '',
    kategori: m.category || m.kategori || 'Member',
    noHp: m.phone || m.noHp || '-',
    levelHarga: m.price_level || m.levelHarga || m.level || 'Member',
    diskonPct: Number(m.member_discount_pct ?? m.diskonPct ?? 0),
    poin: Number(m.points ?? m.poin ?? 0),
    limitKredit: Number(m.credit_limit ?? m.limitKredit ?? 0),
    piutang: Number(m.current_debt ?? m.piutang ?? 0),
    totalBelanja: Number(m.total_spent ?? m.totalBelanja ?? 0),
    alamat: m.address || m.alamat || ''
  };
}

function loadMembersTable() {
  const cachedM = getAdminCache('MEMBERS');
  if (cachedM && Array.isArray(cachedM)) {
    MEMBERS_CACHE = cachedM.map(normalizeMemberItem);
    filterMembersTable();
  }

  callAdminApi('members/list', {}, res => {
    const rawList = Array.isArray(res) ? res : (res?.members || res?.data || []);
    MEMBERS_CACHE = rawList.map(normalizeMemberItem);
    setAdminCache('MEMBERS', MEMBERS_CACHE);
    filterMembersTable();
  }, 'Memuat Data Pelanggan VIP & Reseller...', Boolean(cachedM));
}

function filterMembersTable() {
  const q = (document.getElementById('memberSearchInput')?.value || '').toLowerCase().trim();
  const catFilter = (document.getElementById('memberCategoryFilter')?.value || '').trim().toLowerCase();
  const debtOnly = Boolean(document.getElementById('memberDebtOnlyFilter')?.checked);
  const tbody = document.getElementById('membersTableBody');
  const totalPiutangEl = document.getElementById('totalPiutangBadge');
  if (!tbody) return;

  const totalPiutangSemua = MEMBERS_CACHE.reduce((sum, m) => sum + Number(m.piutang || 0), 0);
  if (totalPiutangEl) {
    totalPiutangEl.textContent = 'Rp ' + totalPiutangSemua.toLocaleString('id-ID');
  }

  const filtered = MEMBERS_CACHE.filter(m => {
    const matchText = !q ||
      m.id.toLowerCase().includes(q) ||
      m.cardCode.toLowerCase().includes(q) ||
      m.nama.toLowerCase().includes(q) ||
      m.noHp.toLowerCase().includes(q);
    const matchCat = !catFilter || m.kategori.toLowerCase() === catFilter;
    const matchDebt = !debtOnly || m.piutang > 0;
    return matchText && matchCat && matchDebt;
  });

  tbody.innerHTML = filtered.map(m => {
    const badgeClass = m.kategori.toLowerCase() === 'grosir'
      ? 'badge-warn'
      : (m.kategori.toLowerCase() === 'vip' ? 'badge-ok' : '');

    return `
      <tr>
        <td><strong>${m.id}</strong></td>
        <td><code>${m.cardCode}</code></td>
        <td>${m.nama}</td>
        <td><span class="badge ${badgeClass}">${m.kategori}</span></td>
        <td>${m.noHp}</td>
        <td>${m.levelHarga}</td>
        <td>${m.diskonPct}%</td>
        <td><strong>${m.poin.toLocaleString('id-ID')}</strong></td>
        <td>Rp ${m.limitKredit.toLocaleString('id-ID')}</td>
        <td style="color:${m.piutang > 0 ? 'var(--red)' : 'var(--text-muted)'}; font-weight:700;">
          Rp ${m.piutang.toLocaleString('id-ID')}
        </td>
        <td style="white-space:nowrap;">
          <button type="button" class="btn btn-blue btn-sm" onclick='openMemberModal(${JSON.stringify(m)})'>Edit</button>
          ${m.piutang > 0 ? `<button type="button" class="btn btn-green btn-sm" onclick="openPayDebtModal('${m.id}')">Bayar</button>` : ''}
        </td>
      </tr>
    `;
  }).join('') || '<tr><td colspan="11" style="text-align:center; color:var(--text-muted); padding:18px;">Belum ada data pelanggan VIP / reseller konter.</td></tr>';
}

function autoAdjustMemberTier() {
  const kat = document.getElementById('mbrKategori')?.value;
  const levelEl = document.getElementById('mbrLevelHarga');
  if (!levelEl) return;
  if (kat === 'Grosir') levelEl.value = 'Tingkat 3';
  else if (kat === 'VIP' || kat === 'Member') levelEl.value = 'Member';
  else levelEl.value = 'Reguler';
}

function openMemberModal(memberData = null) {
  const m = memberData ? normalizeMemberItem(memberData) : null;
  document.getElementById('mbrId').value = m ? m.id : '';
  document.getElementById('mbrKode').value = m ? (m.cardCode === '-' ? '' : m.cardCode) : '';
  document.getElementById('mbrNama').value = m ? m.nama : '';
  document.getElementById('mbrKategori').value = m ? m.kategori : 'Member';
  document.getElementById('mbrHp').value = m ? (m.noHp === '-' ? '' : m.noHp) : '';
  document.getElementById('mbrLevelHarga').value = m ? m.levelHarga : 'Member';
  document.getElementById('mbrDiskon').value = m ? m.diskonPct : 0;
  document.getElementById('mbrLimit').value = m ? m.limitKredit : 0;
  document.getElementById('mbrPoin').value = m ? m.poin : 0;
  document.getElementById('mbrAlamat').value = m ? m.alamat : '';

  const titleEl = document.getElementById('memberModalTitle');
  if (titleEl) {
    titleEl.textContent = m ? `Edit Pelanggan: ${m.nama}` : 'Tambah Pelanggan VIP / Reseller Konter';
  }
  document.getElementById('memberModal').classList.add('open');
  setTimeout(() => document.getElementById('mbrNama')?.focus(), 100);
}

function submitMember(isSaveAndNew) {
  const payload = {
    memberId: document.getElementById('mbrId').value.trim(),
    cardCode: document.getElementById('mbrKode').value.trim(),
    nama: document.getElementById('mbrNama').value.trim(),
    category: document.getElementById('mbrKategori').value,
    phone: document.getElementById('mbrHp').value.trim(),
    priceLevel: document.getElementById('mbrLevelHarga').value,
    discountPct: Number(document.getElementById('mbrDiskon').value) || 0,
    creditLimit: Number(document.getElementById('mbrLimit').value) || 0,
    points: Number(document.getElementById('mbrPoin').value) || 0,
    address: document.getElementById('mbrAlamat').value.trim()
  };

  if (!payload.nama) {
    return alert('Nama Pelanggan / Nama Konter wajib diisi!');
  }

  callAdminApi('members/save', payload, res => {
    loadMembersTable();
    if (isSaveAndNew) {
      openMemberModal(null);
    } else {
      closeModal('memberModal');
      alert(res?.message || 'Data pelanggan VIP / reseller berhasil disimpan.');
    }
  }, 'Menyimpan Data Pelanggan...');
}

function openPayDebtModal(preselectMemberId = '') {
  const debtors = MEMBERS_CACHE.filter(m => Number(m.piutang || 0) > 0);
  if (debtors.length === 0) {
    return alert('Tidak ada pelanggan/reseller yang memiliki tagihan tempo saat ini.');
  }

  const sel = document.getElementById('debtMemberSelect');
  sel.innerHTML = debtors.map(m =>
    `<option value="${m.id}">${m.nama} (${m.id}) — Tempo: Rp ${m.piutang.toLocaleString('id-ID')}</option>`
  ).join('');

  if (preselectMemberId && debtors.some(d => d.id === preselectMemberId)) {
    sel.value = preselectMemberId;
  }

  onSelectDebtMember();
  document.getElementById('debtPayMethod').value = 'TUNAI';
  document.getElementById('debtPayNote').value = '';
  document.getElementById('payDebtModal').classList.add('open');
}

function onSelectDebtMember() {
  const selectedId = document.getElementById('debtMemberSelect')?.value;
  const member = MEMBERS_CACHE.find(m => m.id === selectedId);
  const debt = member ? Number(member.piutang || 0) : 0;
  document.getElementById('debtCurrentAmount').textContent = 'Rp ' + debt.toLocaleString('id-ID');
  document.getElementById('debtPayAmount').value = debt;
}

function submitMemberDebtPayment() {
  const memberId = document.getElementById('debtMemberSelect')?.value;
  const member = MEMBERS_CACHE.find(m => m.id === memberId);
  const sisa = member ? Number(member.piutang || 0) : 0;
  const bayar = Number(document.getElementById('debtPayAmount')?.value) || 0;

  if (!memberId) return alert('Pilih pelanggan/reseller terlebih dahulu.');
  if (bayar <= 0) return alert('Nominal pembayaran harus lebih dari 0.');
  if (bayar > sisa) return alert('Nominal pembayaran melebihi sisa piutang!');

  const metode = document.getElementById('debtPayMethod')?.value || 'TUNAI';
  const catatan = document.getElementById('debtPayNote')?.value.trim() || '';

  callAdminApi('members/pay-debt', {
    memberId,
    amountPaid: bayar,
    note: `[${metode}] ${catatan}`.trim()
  }, res => {
    closeModal('payDebtModal');
    loadMembersTable();
    alert(res?.message || 'Pelunasan / cicilan tempo reseller berhasil dicatat.');
  }, 'Memproses Pelunasan Tempo...');
}

function printMemberList() {
  if (!MEMBERS_CACHE || MEMBERS_CACHE.length === 0) {
    return alert('Data pelanggan masih kosong.');
  }
  const rowsHtml = MEMBERS_CACHE.map((m, idx) => `
    <tr>
      <td>${idx + 1}</td>
      <td>${m.id}</td>
      <td>${m.nama}</td>
      <td>${m.kategori}</td>
      <td>${m.noHp}</td>
      <td>${m.levelHarga}</td>
      <td style="text-align:right;">Rp ${m.piutang.toLocaleString('id-ID')}</td>
    </tr>
  `).join('');

  const win = window.open('', '_blank', 'width=850,height=650');
  win.document.write(`
    <html><head><title>Daftar Pelanggan &amp; Reseller DANISH CELL</title>
    <style>body{font-family:sans-serif;padding:20px;}table{width:100%;border-collapse:collapse;font-size:12px;}th,td{border:1px solid #ccc;padding:6px 8px;}th{background:#f1f5f9;}</style>
    </head><body>
    <h3 style="margin:0 0 10px 0;">Daftar Pelanggan VIP &amp; Mitra Reseller — DANISH CELL</h3>
    <table><thead><tr><th>No</th><th>ID</th><th>Nama</th><th>Kategori</th><th>No. HP</th><th>Level Harga</th><th>Sisa Tempo</th></tr></thead>
    <tbody>${rowsHtml}</tbody></table>
    <script>window.onload=function(){window.print();}<\/script></body></html>
  `);
  win.document.close();
}

/* ==========================================================================
   MODUL ETALASE, STOK, DISTRIBUTOR, PENERIMAAN MULTI-ITEM, MUTASI & REPACK
   (Tersambung ke ApiClient.call, setLoadingScreen & MASTER_PRODUCTS_CACHE)
   ========================================================================== */

let GUDANG_HISTORY_CACHE = [];

function _formatRpGudang(num) {
  return 'Rp ' + Number(num || 0).toLocaleString('id-ID');
}

function _getGudangStockVal(p) {
  return p.stokTerkini != null ? Number(p.stokTerkini) : Number(p.saldoAwal || p.stok || 0);
}

/* --------------------------------------------------------------------------
   1. LOAD OVERVIEW TAB GUDANG (DISTRIBUTOR, RIWAYAT & MONITORING STOK)
   -------------------------------------------------------------------------- */
async function loadGudangOverview() {
  try {
    // 1. Muat Daftar Distributor via ApiClient.call
    const resSup = await ApiClient.call('supplier/list', {});
    GUDANG_SUPPLIERS_CACHE = Array.isArray(resSup)
      ? resSup
      : (resSup?.suppliers || resSup?.data || []);
    renderGudangPemasokTable();
    populateAllSupplierDropdowns();

    // 2. Muat Riwayat Mutasi / Kulakan
    const resHist = await ApiClient.call('inventory/history', { limit: 50 }).catch(() => null);
    if (resHist) {
      GUDANG_HISTORY_CACHE = Array.isArray(resHist)
        ? resHist
        : (resHist.history || resHist.data || []);
      renderGudangHistoryTable();
    } else {
      const tbodyHist = document.getElementById('gudangHistoryTableBody');
      if (tbodyHist) {
        tbodyHist.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">Belum ada riwayat mutasi stok terbaru.</td></tr>';
      }
    }

    // 3. Render Tabel Stok Etalase dari MASTER_PRODUCTS_CACHE
    if ((!MASTER_PRODUCTS_CACHE || !MASTER_PRODUCTS_CACHE.length) && typeof loadMasterCatalog === 'function') {
      loadMasterCatalog();
    }
    filterGudangStockTable();
  } catch (err) {
    console.error('loadGudangOverview error:', err);
  }
}

function loadSuppliersTable() {
  loadGudangOverview();
}

function populateAllSupplierDropdowns() {
  const optionsHtml = GUDANG_SUPPLIERS_CACHE.length
    ? GUDANG_SUPPLIERS_CACHE.map(s => `<option value="${s.id || s.kode}">${s.nama} (${s.kode || s.id})</option>`).join('')
    : '<option value="">-- Belum Ada Distributor --</option>';

  ['rcvSupplierId', 'purSupplierId'].forEach(elId => {
    const sel = document.getElementById(elId);
    if (sel) sel.innerHTML = optionsHtml;
  });

  // Tabel di Modal 11 (pemasokModal)
  const modalBody = document.getElementById('modalSuppliersListBody');
  if (modalBody) {
    modalBody.innerHTML = !GUDANG_SUPPLIERS_CACHE.length
      ? '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">Belum ada data distributor.</td></tr>'
      : GUDANG_SUPPLIERS_CACHE.map(s => `
          <tr>
            <td><strong>${s.kode || s.id || '-'}</strong></td>
            <td>${s.nama || '-'}</td>
            <td>${s.telp || '-'} ${s.pic ? '(' + s.pic + ')' : ''}</td>
            <td>${s.termin || 0} Hari</td>
            <td style="color:${Number(s.hutang || 0) > 0 ? 'var(--red)' : 'inherit'}; font-weight:700;">${_formatRpGudang(s.hutang || 0)}</td>
          </tr>
        `).join('');
  }

  // Tabel di Tab 8 (suppliersTableBody) jika dipakai
  const tabSupBody = document.getElementById('suppliersTableBody');
  if (tabSupBody) {
    tabSupBody.innerHTML = !GUDANG_SUPPLIERS_CACHE.length
      ? '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">Belum ada data distributor.</td></tr>'
      : GUDANG_SUPPLIERS_CACHE.map(s => `
          <tr>
            <td><strong>${s.kode || s.id || '-'}</strong></td>
            <td>${s.nama || '-'}</td>
            <td>${s.telp || '-'} ${s.pic ? '• ' + s.pic : ''}</td>
            <td>${s.termin || 0} Hari</td>
            <td style="color:${Number(s.hutang || 0) > 0 ? 'var(--red)' : 'var(--primary)'}; font-weight:700;">${_formatRpGudang(s.hutang || 0)}</td>
            <td><button type="button" class="btn btn-blue btn-sm" onclick="openPenerimaanBarangModal('${s.id || s.kode}')">+ Kulakan</button></td>
          </tr>
        `).join('');
  }
}

function renderGudangPemasokTable() {
  const tbody = document.getElementById('gudangPemasokTableBody');
  if (!tbody) return;

  const q = (document.getElementById('gudangSupSearch')?.value || '').trim().toLowerCase();
  const filtered = GUDANG_SUPPLIERS_CACHE.filter(s =>
    !q ||
    String(s.nama || '').toLowerCase().includes(q) ||
    String(s.kode || s.id || '').toLowerCase().includes(q) ||
    String(s.telp || '').toLowerCase().includes(q) ||
    String(s.pic || '').toLowerCase().includes(q)
  );

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">Data distributor tidak ditemukan.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(s => `
    <tr>
      <td><strong>${s.kode || s.id || '-'}</strong></td>
      <td>${s.nama || '-'}</td>
      <td>${s.telp || '-'}${s.pic ? '<br><small style="color:var(--text-muted);">PIC: ' + s.pic + '</small>' : ''}</td>
      <td>
        <button type="button" class="btn btn-green btn-sm" onclick="openPenerimaanBarangModal('${s.id || s.kode}')">Kulakan</button>
      </td>
    </tr>
  `).join('');
}

function filterGudangPemasokTable() {
  renderGudangPemasokTable();
}

function renderGudangHistoryTable() {
  const tbody = document.getElementById('gudangHistoryTableBody');
  if (!tbody) return;

  if (!GUDANG_HISTORY_CACHE.length) {
    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">Belum ada riwayat kulakan / mutasi.</td></tr>';
    return;
  }

  tbody.innerHTML = GUDANG_HISTORY_CACHE.map(h => `
    <tr>
      <td style="font-size:12px;">${h.waktu || h.tanggal || '-'}</td>
      <td><span class="badge badge-ok">${h.tipe || h.jenis || 'MUTASI'}</span></td>
      <td>${h.keterangan || h.no_doc || h.sku || '-'}</td>
      <td>${h.petugas || h.user || '-'}</td>
    </tr>
  `).join('');
}

function filterGudangStockTable() {
  const tbody = document.getElementById('gudangStockTableBody');
  if (!tbody) return;

  const q = (document.getElementById('gudangSearchInput')?.value || '').trim().toLowerCase();
  const statusFilter = document.getElementById('gudangStockFilter')?.value || 'ALL';
  const items = Array.isArray(MASTER_PRODUCTS_CACHE) ? MASTER_PRODUCTS_CACHE : [];

  const filtered = items.filter(p => {
    const stok = _getGudangStockVal(p);
    const minStok = Number(p.minStock != null ? p.minStock : 2);
    if (statusFilter === 'EMPTY' && stok > 0) return false;
    if (statusFilter === 'LOW' && (stok <= 0 || stok >= minStok)) return false;

    if (!q) return true;
    return (
      String(p.sku || '').toLowerCase().includes(q) ||
      String(p.barcode || '').toLowerCase().includes(q) ||
      String(p.plu || '').toLowerCase().includes(q) ||
      String(p.nama || '').toLowerCase().includes(q) ||
      String(p.kategori || '').toLowerCase().includes(q)
    );
  });

  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; color:var(--text-muted); padding:20px;">Tidak ada item etalase yang sesuai filter.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map(p => {
    const stok = _getGudangStockVal(p);
    const minStok = Number(p.minStock != null ? p.minStock : 2);
    let badgeHtml = '<span class="badge badge-ok">Aman</span>';
    if (stok <= 0) badgeHtml = '<span class="badge badge-danger">Habis</span>';
    else if (stok < minStok) badgeHtml = '<span class="badge badge-warn">Menipis</span>';

    const safeNama = String(p.nama || '').replace(/'/g, "\\'");
    return `
      <tr>
        <td><strong>${p.sku || '-'}</strong></td>
        <td style="font-family:monospace;">${p.barcode || p.plu || '-'}</td>
        <td>${p.nama || '-'}</td>
        <td>${p.kategori || '-'}</td>
        <td>${p.satuan || 'UNIT'}</td>
        <td>${p.lokasiRak || '-'}</td>
        <td style="text-align:right; font-weight:800;">${stok}</td>
        <td>${badgeHtml}</td>
        <td>
          <button type="button" class="btn btn-dark btn-sm" onclick="openStockCardModal('${p.sku}', '${safeNama}')">Kartu Stok</button>
        </td>
      </tr>
    `;
  }).join('');
}

/* --------------------------------------------------------------------------
   2. MODAL 11: MASTER DISTRIBUTOR (openPemasokModal & submitNewSupplier)
   -------------------------------------------------------------------------- */
function openPemasokModal() {
  const modal = document.getElementById('pemasokModal');
  if (!modal) return;

  ['supNama', 'supTelp', 'supPic', 'supAlamat'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  const elTermin = document.getElementById('supTermin');
  if (elTermin) elTermin.value = '14';

  populateAllSupplierDropdowns();
  modal.classList.add('open');

  if (!GUDANG_SUPPLIERS_CACHE.length) {
    loadGudangOverview();
  }
}

async function submitNewSupplier() {
  const nama = (document.getElementById('supNama')?.value || '').trim();
  const telp = (document.getElementById('supTelp')?.value || '').trim();
  const termin = Number(document.getElementById('supTermin')?.value || 14);
  const pic = (document.getElementById('supPic')?.value || '').trim();
  const alamat = (document.getElementById('supAlamat')?.value || '').trim();

  if (!nama) {
    alert('Nama Distributor wajib diisi!');
    document.getElementById('supNama')?.focus();
    return;
  }

  setLoadingScreen(true, 'Menyimpan Distributor...', 'Mendaftarkan distributor baru ke server...');
  try {
    const res = await ApiClient.call('supplier/save', { nama, telp, termin, pic, alamat });
    setLoadingScreen(false);
    alert(res?.message || 'Distributor berhasil ditambahkan!');
    ['supNama', 'supTelp', 'supPic', 'supAlamat'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.value = '';
    });
    await loadGudangOverview();
  } catch (err) {
    setLoadingScreen(false);
    alert('Error: ' + err.message);
  }
}

/* --------------------------------------------------------------------------
   3. MODAL 12: PENERIMAAN BARANG / KULAKAN MULTI-ITEM
   -------------------------------------------------------------------------- */
function openPenerimaanBarangModal(preselectSupplierId) {
  const modal = document.getElementById('penerimaanBarangModal');
  if (!modal) return;

  populateAllSupplierDropdowns();

  const selSup = document.getElementById('rcvSupplierId');
  if (selSup && preselectSupplierId) {
    selSup.value = preselectSupplierId;
  }

  const elNoFaktur = document.getElementById('rcvNoFaktur');
  const elPayMethod = document.getElementById('rcvPayMethod');
  const elCatatan = document.getElementById('rcvCatatan');
  const elSearch = document.getElementById('rcvSearchInput');

  if (elNoFaktur) {
    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    elNoFaktur.value = 'DO-' + ymd + '-' + String(Math.floor(100 + Math.random() * 900));
  }
  if (elPayMethod) elPayMethod.value = 'TUNAI';
  if (elCatatan) elCatatan.value = '';
  if (elSearch) elSearch.value = '';

  PENERIMAAN_ROWS = [];
  renderPenerimaanTable();
  modal.classList.add('open');

  if (!GUDANG_SUPPLIERS_CACHE.length) {
    loadGudangOverview();
  }
}

function addPenerimaanItem() {
  const input = document.getElementById('rcvSearchInput');
  const q = (input?.value || '').trim();
  if (!q) return;

  const product = findCatalogProduct(q);
  if (!product) {
    alert('Unit HP / Barang dengan SKU / IMEI / Nama "' + q + '" tidak ditemukan di master katalog.');
    return;
  }

  const existing = PENERIMAAN_ROWS.find(r => r.sku === product.sku);
  if (existing) {
    existing.qty += 1;
  } else {
    PENERIMAAN_ROWS.push({
      sku: product.sku,
      nama: product.nama,
      qty: 1,
      buy_price: Number(product.hargaModal || 0)
    });
  }

  if (input) input.value = '';
  renderPenerimaanTable();
}

function updatePenerimaanRow(idx, field, val) {
  if (!PENERIMAAN_ROWS[idx]) return;
  const num = Math.max(0, Number(val || 0));
  if (field === 'qty') PENERIMAAN_ROWS[idx].qty = num || 1;
  if (field === 'buy_price') PENERIMAAN_ROWS[idx].buy_price = num;
  renderPenerimaanTable();
}

function removePenerimaanRow(idx) {
  PENERIMAAN_ROWS.splice(idx, 1);
  renderPenerimaanTable();
}

function clearPenerimaanRows() {
  PENERIMAAN_ROWS = [];
  renderPenerimaanTable();
}

function renderPenerimaanTable() {
  const tbody = document.getElementById('penerimaanTableBody');
  const totalEl = document.getElementById('rcvGrandTotal');
  if (!tbody) return;

  if (!PENERIMAAN_ROWS.length) {
    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted); padding:16px;">Belum ada item kulakan. Scan IMEI / ketik nama HP di atas lalu tekan Enter.</td></tr>';
    if (totalEl) totalEl.textContent = 'Rp 0';
    return;
  }

  let grandTotal = 0;
  tbody.innerHTML = PENERIMAAN_ROWS.map((row, idx) => {
    const sub = Number(row.qty) * Number(row.buy_price);
    grandTotal += sub;
    return `
      <tr>
        <td><strong>${row.sku}</strong></td>
        <td>${row.nama}</td>
        <td>
          <input type="number" min="1" value="${row.qty}" onchange="updatePenerimaanRow(${idx}, 'qty', this.value)" style="text-align:right; padding:6px;">
        </td>
        <td>
          <input type="number" min="0" value="${row.buy_price}" onchange="updatePenerimaanRow(${idx}, 'buy_price', this.value)" style="text-align:right; padding:6px;">
        </td>
        <td style="text-align:right; font-weight:700;">${_formatRpGudang(sub)}</td>
        <td style="text-align:center;">
          <button type="button" class="btn btn-red btn-sm" onclick="removePenerimaanRow(${idx})">&#10006;</button>
        </td>
      </tr>
    `;
  }).join('');

  if (totalEl) totalEl.textContent = _formatRpGudang(grandTotal);
}

async function submitPenerimaanBarang(keepOpenForNew) {
  const supplier_id = document.getElementById('rcvSupplierId')?.value || '';
  const no_faktur = (document.getElementById('rcvNoFaktur')?.value || '').trim();
  const pay_method = document.getElementById('rcvPayMethod')?.value || 'TUNAI';
  const catatan = (document.getElementById('rcvCatatan')?.value || '').trim();

  if (!supplier_id) return alert('Pilih Distributor terlebih dahulu!');
  if (!no_faktur) {
    alert('Nomor Faktur / Surat Jalan wajib diisi!');
    document.getElementById('rcvNoFaktur')?.focus();
    return;
  }
  if (!PENERIMAAN_ROWS.length) {
    alert('Tambahkan minimal 1 unit HP atau barang yang diterima!');
    document.getElementById('rcvSearchInput')?.focus();
    return;
  }

  setLoadingScreen(true, 'Menyimpan Penerimaan...', 'Memperbarui stok etalase & HPP unit...');
  try {
    const res = await ApiClient.call('supplier/purchase', {
      supplier_id,
      no_faktur,
      pay_method,
      catatan,
      items: PENERIMAAN_ROWS
    });
    setLoadingScreen(false);
    alert(res?.message || 'Penerimaan kulakan berhasil disimpan! Stok dan HPP telah diperbarui.');

    if (typeof loadMasterCatalog === 'function') loadMasterCatalog();
    await loadGudangOverview();

    if (keepOpenForNew) {
      openPenerimaanBarangModal(supplier_id);
    } else {
      closeModal('penerimaanBarangModal');
    }
  } catch (err) {
    setLoadingScreen(false);
    alert('Error: ' + err.message);
  }
}

/* --------------------------------------------------------------------------
   4. MODAL 13: DOKUMEN GUDANG (LPB / RETUR DOA / MUTASI CABANG)
   -------------------------------------------------------------------------- */
function openGudangDocModal() {
  const modal = document.getElementById('gudangDocModal');
  if (!modal) return;

  const docType = document.getElementById('gdgDocType');
  const noDoc = document.getElementById('gdgNoDoc');
  const targetBranch = document.getElementById('gdgTargetBranch');
  const sku = document.getElementById('gdgSku');
  const qty = document.getElementById('gdgQty');
  const ket = document.getElementById('gdgKet');

  if (docType) docType.value = 'LPB';
  if (noDoc) {
    const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    noDoc.value = 'DOC-' + ymd + '-' + String(Math.floor(100 + Math.random() * 900));
  }
  if (targetBranch) targetBranch.value = '';
  if (sku) sku.value = '';
  if (qty) qty.value = '1';
  if (ket) ket.value = '';

  toggleGudangBranchInput();
  modal.classList.add('open');
}

function toggleGudangBranchInput() {
  const docType = document.getElementById('gdgDocType')?.value || 'LPB';
  const wrap = document.getElementById('gdgTargetBranchWrap');
  if (!wrap) return;
  wrap.style.display = (docType === 'MUTASI_KELUAR' || docType === 'MUTASI_MASUK') ? 'block' : 'none';
}

async function submitGudangDoc() {
  const doc_type = document.getElementById('gdgDocType')?.value || 'LPB';
  const no_doc = (document.getElementById('gdgNoDoc')?.value || '').trim();
  const target_branch = (document.getElementById('gdgTargetBranch')?.value || '').trim();
  const rawSku = (document.getElementById('gdgSku')?.value || '').trim();
  const qty = Number(document.getElementById('gdgQty')?.value || 0);
  const keterangan = (document.getElementById('gdgKet')?.value || '').trim();

  if (!rawSku) return alert('Pilih atau scan SKU / IMEI barang terlebih dahulu!');
  if (qty <= 0) return alert('Kuantitas harus lebih dari 0!');
  if ((doc_type === 'MUTASI_KELUAR' || doc_type === 'MUTASI_MASUK') && !target_branch) {
    return alert('Kode cabang konter tujuan/asal wajib diisi untuk dokumen mutasi!');
  }

  const matched = findCatalogProduct(rawSku);
  const sku = matched ? matched.sku : rawSku;

  setLoadingScreen(true, 'Memproses Dokumen Stok...', 'Menyimpan mutasi ke server...');
  try {
    const res = await ApiClient.call('inventory/lpb-nrb', {
      doc_type,
      no_doc,
      target_branch,
      sku,
      qty,
      keterangan
    });
    setLoadingScreen(false);
    alert(res?.message || 'Dokumen stok berhasil diproses!');
    closeModal('gudangDocModal');
    if (typeof loadMasterCatalog === 'function') loadMasterCatalog();
    await loadGudangOverview();
  } catch (err) {
    setLoadingScreen(false);
    alert('Error: ' + err.message);
  }
}

/* --------------------------------------------------------------------------
   5. MODAL 14: PECAH BOX PERDANA / VOUCHER (REPACK)
   -------------------------------------------------------------------------- */
function openRepackModal() {
  const modal = document.getElementById('repackModal');
  if (!modal) return;

  const sSku = document.getElementById('rpkSourceSku');
  const sQty = document.getElementById('rpkSourceQty');
  const tSku = document.getElementById('rpkTargetSku');
  const tQty = document.getElementById('rpkTargetQty');

  if (sSku) sSku.value = '';
  if (sQty) sQty.value = '1';
  if (tSku) tSku.value = '';
  if (tQty) tQty.value = '';

  modal.classList.add('open');
}

async function submitRepack() {
  const rawSourceSku = (document.getElementById('rpkSourceSku')?.value || '').trim();
  const source_qty = Number(document.getElementById('rpkSourceQty')?.value || 0);
  const rawTargetSku = (document.getElementById('rpkTargetSku')?.value || '').trim();
  const target_qty = Number(document.getElementById('rpkTargetQty')?.value || 0);

  if (!rawSourceSku || !rawTargetSku) {
    return alert('SKU Box Sumber dan SKU Eceran Hasil Pecahan wajib diisi!');
  }
  if (source_qty <= 0 || target_qty <= 0) {
    return alert('Jumlah Qty sumber dan hasil pecahan harus lebih dari 0!');
  }

  const srcItem = findCatalogProduct(rawSourceSku);
  const tgtItem = findCatalogProduct(rawTargetSku);
  const source_sku = srcItem ? srcItem.sku : rawSourceSku;
  const target_sku = tgtItem ? tgtItem.sku : rawTargetSku;

  if (source_sku === target_sku) {
    return alert('SKU sumber dan SKU target tidak boleh sama!');
  }

  setLoadingScreen(true, 'Memproses Pecah Paket...', 'Mengonversi stok box ke satuan eceran...');
  try {
    const res = await ApiClient.call('inventory/repack', {
      source_sku,
      source_qty,
      target_sku,
      target_qty
    });
    setLoadingScreen(false);
    alert(res?.message || 'Pecah box perdana/voucher berhasil!');
    closeModal('repackModal');
    if (typeof loadMasterCatalog === 'function') loadMasterCatalog();
    await loadGudangOverview();
  } catch (err) {
    setLoadingScreen(false);
    alert('Error: ' + err.message);
  }
}
// =========================================================
// TAB LAPORAN KEUANGAN, OMZET & LABA RUGI KONTER HP (44 LAPORAN)
// =========================================================
const DANISH_REPORT_CATEGORIES = [
  { id: 'penjualan', label: 'Penjualan Konter', icon: '&#128200;', desc: 'Berisi laporan yang berkaitan dengan transaksi penjualan unit HP, aksesoris, pulsa/kuota, performa kasir, dan reseller.' },
  { id: 'keuangan', label: 'Penerimaan Uang', icon: '&#128181;', desc: 'Rekap arus kas laci kasir, QRIS, transfer, EDC, setoran brankas, dan deposit server pulsa.' },
  { id: 'promo_komisi', label: 'Promo & Komisi', icon: '&#127991;', desc: 'Perhitungan komisi sales HP & teknisi servis serta efektivitas promo bundling.' },
  { id: 'analisa', label: 'Analisa', icon: '&#128202;', desc: 'Analisa margin laba bersih, valuasi aset unit HP, stok mati (dead stock), dan stok menipis.' },
  { id: 'data_log', label: 'Data & Log', icon: '&#128194;', desc: 'Log aktivitas kasir, pembatalan/retur nota, penyesuaian stok, hasil opname IMEI, dan audit keamanan.' },
  { id: 'tersimpan', label: 'Laporan Tersimpan', icon: '&#11088;', desc: 'Daftar laporan favorit yang sering Anda buka untuk pemantauan harian konter.' }
];

const DANISH_REPORT_CATALOG = [
  // 1. PENJUALAN KONTER (18)
  { id: 'SALES_SUMMARY', cat: 'penjualan', title: 'Ringkasan Penjualan & Laba', desc: 'Rekap total omzet kotor, diskon, omzet bersih, HPP, dan laba kotor harian.' },
  { id: 'SALES_BY_ITEM', cat: 'penjualan', title: 'Penjualan per Barang / Tipe HP', desc: 'Menampilkan total kuantitas terjual, omzet, dan margin keuntungan per tipe HP/item.' },
  { id: 'SALES_ITEM_DETAIL', cat: 'penjualan', title: 'Rincian Penjualan per Barang / IMEI', desc: 'Menampilkan rincian transaksi penjualan pada masing-masing barang & IMEI secara kronologis.' },
  { id: 'TOP_QTY_ITEMS', cat: 'penjualan', title: 'Barang Paling Banyak Terjual', desc: 'Peringkat tipe HP & aksesoris berdasarkan jumlah kuantitas (unit) terbanyak terjual.' },
  { id: 'TOP_FREQ_ITEMS', cat: 'penjualan', title: 'Barang Paling Sering Terjual', desc: 'Peringkat barang berdasarkan frekuensi kemunculan pada nota transaksi.' },
  { id: 'DEAD_STOCK', cat: 'penjualan', title: 'Barang Tanpa Penjualan (Dead Stock)', desc: 'Daftar unit HP/aksesoris aktif di master yang belum terjual pada periode terpilih.' },
  { id: 'TOP_RETURN_ITEMS', cat: 'penjualan', title: 'Barang Paling Banyak Dikembalikan', desc: 'Rekap item yang paling sering mengalami retur/tukar garansi dari pelanggan.' },
  { id: 'SALES_BY_CASHIER', cat: 'penjualan', title: 'Penjualan Per Kasir', desc: 'Perbandingan jumlah transaksi dan total nilai penjualan yang diproses setiap kasir.' },
  { id: 'SALES_BY_CATEGORY', cat: 'penjualan', title: 'Penjualan Per Kategori Barang', desc: 'Kontribusi omzet dan kuantitas penjualan berdasarkan kategori (HP Baru, Second, Aksesoris, PPOB).' },
  { id: 'SALES_BY_MEMBER', cat: 'penjualan', title: 'Penjualan Per Pelanggan / Reseller', desc: 'Total belanja, frekuensi kunjungan, dan poin yang diperoleh masing-masing pelanggan.' },
  { id: 'SALES_BY_PAYMENT', cat: 'penjualan', title: 'Penjualan per Tipe Pembayaran', desc: 'Pemisahan omzet berdasarkan metode bayar (Tunai / QRIS / EDC / Transfer / Tempo).' },
  { id: 'MEMBER_FREQUENCY', cat: 'penjualan', title: 'Frekuensi Kedatangan Pelanggan', desc: 'Analisa tingkat loyalitas dan jumlah kedatangan member dalam rentang tanggal.' },
  { id: 'SALES_BY_TIER', cat: 'penjualan', title: 'Penjualan Per Kategori Pelanggan', desc: 'Rekap penjualan berdasarkan level/tier harga (Eceran, VIP, Reseller Konter, Grosir).' },
  { id: 'SALES_TREND_CHART', cat: 'penjualan', title: 'Grafik Penjualan Harian', desc: 'Ringkasan tren omzet penjualan dan laba kotor harian konter.' },
  { id: 'INVOICE_LIST', cat: 'penjualan', title: 'Rincian Penjualan (Per Nota)', desc: 'Daftar lengkap setiap nomor faktur/nota beserta kasir, pelanggan, metode bayar, dan total.' },
  { id: 'SALES_BY_SUPPLIER', cat: 'penjualan', title: 'Penjualan per Distributor', desc: 'Rekap total omzet barang terjual yang dikelompokkan berdasarkan distributor utamanya.' },
  { id: 'ITEM_SALES_BY_SUPPLIER', cat: 'penjualan', title: 'Penjualan Barang per Distributor', desc: 'Rincian kuantitas dan omzet tiap SKU yang disuplai oleh masing-masing distributor.' },
  { id: 'SALES_BY_SALESMAN', cat: 'penjualan', title: 'Penjualan per Karyawan / Sales', desc: 'Rekap kontribusi penjualan berdasarkan nama sales HP / teknisi yang melayani.' },

  // 2. PENERIMAAN UANG (7)
  { id: 'CASH_RECAP', cat: 'keuangan', title: 'Rekap Penerimaan Kasir (Shift)', desc: 'Laporan tutup shift kasir, selisih fisik laci, dan setoran tunai.' },
  { id: 'BRANKAS_MUTATION', cat: 'keuangan', title: 'Mutasi Kas Brankas & Setor Bank', desc: 'Catatan cash drop masuk brankas dan setoran tunai ke rekening bank.' },
  { id: 'PULSA_DEPOSIT_LOG', cat: 'keuangan', title: 'Mutasi Deposit Server Pulsa', desc: 'Riwayat topup saldo server pulsa/kuota dan pemakaian transaksi PPOB.' },
  { id: 'AR_AGING', cat: 'keuangan', title: 'Piutang Tempo Reseller', desc: 'Daftar tagihan jatuh tempo mitra reseller, limit kredit, dan sisa piutang.' },
  { id: 'AR_PAYMENT_LOG', cat: 'keuangan', title: 'Riwayat Pelunasan Piutang', desc: 'Catatan pembayaran cicilan dan pelunasan tempo dari reseller konter.' },
  { id: 'AP_SUPPLIER', cat: 'keuangan', title: 'Hutang Pembelian Distributor', desc: 'Rekap faktur kulakan tempo ke distributor yang belum lunas.' },
  { id: 'OPERATIONAL_EXPENSE', cat: 'keuangan', title: 'Biaya Operasional Konter', desc: 'Pengeluaran harian konter (listrik, internet, ATK, konsumsi, dll).' },

  // 3. PROMO & KOMISI (3)
  { id: 'SALES_COMMISSION', cat: 'promo_komisi', title: 'Rekap Komisi Sales HP & Teknisi', desc: 'Perhitungan total insentif penjualan unit HP dan jasa servis per staf.' },
  { id: 'PROMO_EFFECTIVENESS', cat: 'promo_komisi', title: 'Laporan Penggunaan Promo & Cashback', desc: 'Rekap total potongan harga, bundling aksesoris, dan promo aktif.' },
  { id: 'MEMBER_POINTS_LOG', cat: 'promo_komisi', title: 'Mutasi Poin Pelanggan VIP', desc: 'Perolehan dan penukaran poin belanja pelanggan konter.' },

  // 4. ANALISA (4)
  { id: 'PROFIT_LOSS_STATEMENT', cat: 'analisa', title: 'Laporan Laba Rugi Komprehensif', desc: 'Perhitungan pendapatan bersih, HPP, biaya operasional, dan laba bersih.' },
  { id: 'STOCK_VALUATION', cat: 'analisa', title: 'Valuasi Aset Stok Unit & Aksesoris', desc: 'Total nilai modal (HPP) dan potensi nilai jual seluruh stok etalase saat ini.' },
  { id: 'LOW_STOCK_ANALYSIS', cat: 'analisa', title: 'Analisa Stok Menipis & Reorder', desc: 'Rekomendasi unit HP dan aksesoris cepat laku yang perlu segera kulakan.' },
  { id: 'GROSS_MARGIN_ANALYSIS', cat: 'analisa', title: 'Analisa Margin Keuntungan Produk', desc: 'Perbandingan persentase profit margin antar kategori HP dan aksesoris.' },

  // 5. DATA & LOG (12)
  { id: 'AUDIT_ALL_LOGS', cat: 'data_log', title: 'Log Aktivitas Sistem Lengkap', desc: 'Jejak audit seluruh aktivitas login, ubah harga, dan transaksi.' },
  { id: 'VOID_RETURN_LOG', cat: 'data_log', title: 'Log Pembatalan & Retur Nota', desc: 'Riwayat transaksi dibatalkan atau diretur beserta otorisasi PIN.' },
  { id: 'PRICE_CHANGE_LOG', cat: 'data_log', title: 'Riwayat Perubahan Harga Jual', desc: 'Catatan kenaikan/penurunan harga unit HP dan cetak label etalase.' },
  { id: 'STOCK_ADJ_LOG', cat: 'data_log', title: 'Log Penyesuaian Stok (Adjustment)', desc: 'Riwayat koreksi stok manual beserta alasan dan petugas.' },
  { id: 'STOCK_OPNAME_LOG', cat: 'data_log', title: 'Hasil Stock Opname (SO) Unit & IMEI', desc: 'Perbandingan stok fisik etalase dengan stok sistem saat opname.' },
  { id: 'PURCHASE_INVOICE_LOG', cat: 'data_log', title: 'Riwayat Faktur Kulakan (DO)', desc: 'Daftar seluruh penerimaan barang masuk dari distributor.' },
  { id: 'MUTATION_LOG', cat: 'data_log', title: 'Log Mutasi Stok Antar Cabang', desc: 'Riwayat pengiriman dan penerimaan unit antar cabang konter.' },
  { id: 'REPACK_LOG', cat: 'data_log', title: 'Log Pecah Box Perdana (Repack)', desc: 'Riwayat konversi stok box perdana/voucher menjadi satuan eceran.' },
  { id: 'FRAUD_ALERT_LOG', cat: 'data_log', title: 'Log Peringatan Anomali & Fraud', desc: 'Daftar transaksi mencurigakan yang ditandai sistem keamanan.' },
  { id: 'DEVICE_BINDING_LOG', cat: 'data_log', title: 'Status Perangkat Kasir (Device ID)', desc: 'Monitoring perangkat kasir yang terdaftar dan aktif mengakses sistem.' },
  { id: 'MASTER_CATALOG_EXPORT', cat: 'data_log', title: 'Daftar Lengkap Katalog & IMEI', desc: 'Tabel seluruh master unit HP, barcode/IMEI, modal, dan harga jual.' },
  { id: 'CUSTOMER_MASTER_LIST', cat: 'data_log', title: 'Database Pelanggan VIP & Reseller', desc: 'Rekap lengkap kontak, tier harga, dan limit kredit pelanggan.' }
];

let ACTIVE_REP_CAT = 'penjualan';
let ACTIVE_REP_OBJ = null;
let ACTIVE_REP_HEADERS = [];
let ACTIVE_REP_ROWS = [];

function getSavedReportPresets() {
  try {
    return JSON.parse(localStorage.getItem('DANISH_SAVED_REPORTS') || '[]');
  } catch (e) {
    return [];
  }
}

function initAndLoadReport() {
  const dirView = document.getElementById('report-directory-view');
  const viewerView = document.getElementById('report-viewer-section');
  if (dirView) dirView.style.display = 'block';
  if (viewerView) viewerView.style.display = 'none';

  const startInp = document.getElementById('rv-start-date');
  const endInp = document.getElementById('rv-end-date');
  const today = getTodayIsoDate();
  if (startInp && !startInp.value) startInp.value = today;
  if (endInp && !endInp.value) endInp.value = today;

  renderReportCategorySidebar();
  selectReportCategoryTab(ACTIVE_REP_CAT);
}

function renderReportCategorySidebar() {
  const sidebar = document.getElementById('report-category-sidebar');
  if (!sidebar) return;

  const savedIds = getSavedReportPresets();
  sidebar.innerHTML = DANISH_REPORT_CATEGORIES.map(c => {
    const count = c.id === 'tersimpan'
      ? savedIds.length
      : DANISH_REPORT_CATALOG.filter(r => r.cat === c.id).length;
    const isActive = c.id === ACTIVE_REP_CAT;

    return `
      <button type="button" onclick="selectReportCategoryTab('${c.id}')"
        style="display:flex; justify-content:space-between; align-items:center; width:100%; padding:10px 12px; border-radius:10px; border:1px solid ${isActive ? '#10B981' : '#E2E8F0'}; background:${isActive ? '#ECFDF5' : '#FFFFFF'}; color:${isActive ? '#065F46' : '#0F172A'}; font-weight:${isActive ? '700' : '600'}; cursor:pointer; text-align:left; font-size:13px;">
        <span>${c.icon} ${c.label}</span>
        <span style="background:${isActive ? '#10B981' : '#E2E8F0'}; color:${isActive ? '#FFFFFF' : '#475569'}; padding:2px 8px; border-radius:99px; font-size:11px;">${count}</span>
      </button>
    `;
  }).join('');
}

function selectReportCategoryTab(catId) {
  ACTIVE_REP_CAT = catId;
  renderReportCategorySidebar();

  const catInfo = DANISH_REPORT_CATEGORIES.find(c => c.id === catId) || DANISH_REPORT_CATEGORIES[0];
  const titleEl = document.getElementById('rep-cat-title');
  const descEl = document.getElementById('rep-cat-desc');
  if (titleEl) titleEl.innerHTML = `${catInfo.icon} ${catInfo.label}`;
  if (descEl) descEl.textContent = catInfo.desc;

  const searchInp = document.getElementById('report-quick-search');
  if (searchInp) searchInp.value = '';
  renderReportCardsGrid(DANISH_REPORT_CATALOG.filter(r =>
    catId === 'tersimpan' ? getSavedReportPresets().includes(r.id) : r.cat === catId
  ));
}

function searchReportsCatalog(keyword) {
  const q = String(keyword || '').trim().toLowerCase();
  if (!q) {
    selectReportCategoryTab(ACTIVE_REP_CAT);
    return;
  }
  const matched = DANISH_REPORT_CATALOG.filter(r =>
    r.title.toLowerCase().includes(q) || r.desc.toLowerCase().includes(q)
  );
  const titleEl = document.getElementById('rep-cat-title');
  const descEl = document.getElementById('rep-cat-desc');
  if (titleEl) titleEl.innerHTML = `&#128269; Hasil Pencarian (${matched.length})`;
  if (descEl) descEl.textContent = `Menampilkan laporan yang cocok dengan kata kunci "${keyword}".`;
  renderReportCardsGrid(matched);
}

function renderReportCardsGrid(list) {
  const grid = document.getElementById('report-items-grid');
  if (!grid) return;

  if (!list || list.length === 0) {
    grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:36px; color:#64748B;">
      ${ACTIVE_REP_CAT === 'tersimpan' ? 'Belum ada laporan tersimpan. Klik kartu laporan lalu tekan tombol <strong>Simpan Laporan</strong>.' : 'Tidak ada laporan yang ditemukan.'}
    </div>`;
    return;
  }

  grid.innerHTML = list.map(r => `
    <div onclick="openReportViewer('${r.id}')"
      style="border:1px solid #E2E8F0; border-radius:12px; padding:16px; background:#FFFFFF; cursor:pointer; transition:all 0.15s ease;"
      onmouseover="this.style.borderColor='#2563EB'; this.style.boxShadow='0 4px 12px rgba(37,99,235,0.08)';"
      onmouseout="this.style.borderColor='#E2E8F0'; this.style.boxShadow='none';">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:6px;">
        <strong style="font-size:14px; color:#0F172A; line-height:1.35;">${r.title}</strong>
        <span style="color:#10B981; font-weight:800; font-size:14px;">&#8599;</span>
      </div>
      <p style="margin:0; font-size:12px; color:#64748B; line-height:1.45;">${r.desc}</p>
    </div>
  `).join('');
}

function openReportViewer(reportId) {
  const repObj = DANISH_REPORT_CATALOG.find(r => r.id === reportId);
  if (!repObj) return;

  ACTIVE_REP_OBJ = repObj;
  const catObj = DANISH_REPORT_CATEGORIES.find(c => c.id === repObj.cat);

  document.getElementById('report-directory-view').style.display = 'none';
  document.getElementById('report-viewer-section').style.display = 'block';

  document.getElementById('rv-badge-cat').textContent = catObj ? catObj.label : 'Laporan';
  document.getElementById('rv-title').textContent = repObj.title;
  document.getElementById('rv-subtitle').textContent = repObj.desc;
  document.getElementById('rv-table-search').value = '';

  runActiveReport();
}

function closeReportViewer() {
  document.getElementById('report-viewer-section').style.display = 'none';
  document.getElementById('report-directory-view').style.display = 'block';
  renderReportCategorySidebar();
}

function saveCurrentReportPreset() {
  if (!ACTIVE_REP_OBJ) return;
  let saved = getSavedReportPresets();
  if (saved.includes(ACTIVE_REP_OBJ.id)) {
    saved = saved.filter(id => id !== ACTIVE_REP_OBJ.id);
    alert(`"${ACTIVE_REP_OBJ.title}" dihapus dari Laporan Tersimpan.`);
  } else {
    saved.push(ACTIVE_REP_OBJ.id);
    alert(`"${ACTIVE_REP_OBJ.title}" ditambahkan ke Laporan Tersimpan.`);
  }
  localStorage.setItem('DANISH_SAVED_REPORTS', JSON.stringify(saved));
  renderReportCategorySidebar();
}

async function runActiveReport() {
  if (!ACTIVE_REP_OBJ) return;
  const startDate = document.getElementById('rv-start-date')?.value || getTodayIsoDate();
  const endDate = document.getElementById('rv-end-date')?.value || getTodayIsoDate();

  setLoadingScreen(true, 'Menyusun Laporan Konter...', `Memproses ${ACTIVE_REP_OBJ.title}...`);
  try {
    let res = await ApiClient.call('reports/generate', {
      reportType: ACTIVE_REP_OBJ.id,
      startDate,
      endDate
    }).catch(() => null);

    if (!res || (!res.rows && !res.transactions)) {
      res = await ApiClient.call('finance/report', { startDate, endDate });
    }
    setLoadingScreen(false);
    renderReportViewerTable(res, startDate, endDate);
  } catch (err) {
    setLoadingScreen(false);
    alert('Gagal memuat laporan: ' + err.message);
  }
}

function renderReportViewerTable(res, startDate, endDate) {
  const kpiBox = document.getElementById('rv-kpi-container');
  const thead = document.getElementById('rv-table-head');
  const tbody = document.getElementById('rv-table-body');
  const tfoot = document.getElementById('rv-table-foot');

  if (res && Array.isArray(res.headers) && Array.isArray(res.rows)) {
    ACTIVE_REP_HEADERS = res.headers;
    ACTIVE_REP_ROWS = res.rows;

    kpiBox.innerHTML = (res.summary || []).map(s => `
      <div class="card" style="padding:14px 16px;">
        <div style="font-size:12px; color:#64748B; font-weight:600;">${s.label}</div>
        <div style="font-size:20px; font-weight:800; margin-top:4px;">${s.value}</div>
      </div>
    `).join('');

    thead.innerHTML = `<tr>${res.headers.map(h => `<th>${h}</th>`).join('')}</tr>`;
    tbody.innerHTML = res.rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('') ||
      `<tr><td colspan="${res.headers.length}" style="text-align:center; padding:24px; color:#94A3B8;">Tidak ada data pada periode ${formatIndoDate(startDate)} s/d ${formatIndoDate(endDate)}.</td></tr>`;
    if (tfoot) tfoot.innerHTML = '';
    return;
  }

  const trxs = (res && res.transactions) || [];
  const omzet = Number(res?.omzetKotor || 0);
  const hpp = Number(res?.totalHpp || 0);
  const laba = Number(res?.labaKotor || 0);
  const notaCount = Number(res?.jumlahStruk || trxs.length);

  kpiBox.innerHTML = `
    <div class="card" style="padding:14px 16px; border-left:4px solid #2563EB;">
      <div style="font-size:12px; color:#64748B; font-weight:600;">Total Omzet Konter</div>
      <div style="font-size:20px; font-weight:800; color:#1E3A8A; margin-top:4px;">Rp ${omzet.toLocaleString('id-ID')}</div>
    </div>
    <div class="card" style="padding:14px 16px; border-left:4px solid #F59E0B;">
      <div style="font-size:12px; color:#64748B; font-weight:600;">Total Modal (HPP)</div>
      <div style="font-size:20px; font-weight:800; color:#92400E; margin-top:4px;">Rp ${hpp.toLocaleString('id-ID')}</div>
    </div>
    <div class="card" style="padding:14px 16px; border-left:4px solid #10B981;">
      <div style="font-size:12px; color:#64748B; font-weight:600;">Laba Kotor (${res?.marginPersen || 0}%)</div>
      <div style="font-size:20px; font-weight:800; color:#065F46; margin-top:4px;">Rp ${laba.toLocaleString('id-ID')}</div>
    </div>
    <div class="card" style="padding:14px 16px; border-left:4px solid #7C3AED;">
      <div style="font-size:12px; color:#64748B; font-weight:600;">Jumlah Nota / Transaksi</div>
      <div style="font-size:20px; font-weight:800; color:#5B21B6; margin-top:4px;">${notaCount} Nota</div>
    </div>
  `;

  ACTIVE_REP_HEADERS = ['No. Nota', 'Tanggal', 'Kasir', 'Metode Bayar', 'Omzet', 'Modal (HPP)', 'Laba Kotor'];
  ACTIVE_REP_ROWS = trxs.map(t => [
    t.trxId, t.tanggal, t.kasir, t.tipe,
    Number(t.total || 0), Number(t.hpp || 0), Number(t.profit || 0)
  ]);

  thead.innerHTML = `<tr>${ACTIVE_REP_HEADERS.map(h => `<th>${h}</th>`).join('')}</tr>`;
  tbody.innerHTML = trxs.map(t => `
    <tr>
      <td><strong>${t.trxId}</strong></td>
      <td>${t.tanggal}</td>
      <td>${t.kasir}</td>
      <td><span class="badge ${t.tipe === 'CASH' ? 'badge-ok' : 'badge-warn'}">${t.tipe}</span></td>
      <td>Rp ${Number(t.total || 0).toLocaleString('id-ID')}</td>
      <td>Rp ${Number(t.hpp || 0).toLocaleString('id-ID')}</td>
      <td style="color:var(--primary); font-weight:700;">Rp ${Number(t.profit || 0).toLocaleString('id-ID')}</td>
    </tr>
  `).join('') || `<tr><td colspan="7" style="text-align:center; padding:24px; color:#94A3B8;">Belum ada transaksi penjualan pada periode ${formatIndoDate(startDate)} s/d ${formatIndoDate(endDate)}.</td></tr>`;

  if (tfoot) {
    tfoot.innerHTML = trxs.length ? `
      <tr>
        <td colspan="4" style="text-align:right;">TOTAL PERIODE TERPILIH</td>
        <td>Rp ${omzet.toLocaleString('id-ID')}</td>
        <td>Rp ${hpp.toLocaleString('id-ID')}</td>
        <td style="color:var(--primary);">Rp ${laba.toLocaleString('id-ID')}</td>
      </tr>
    ` : '';
  }
}

function filterReportTableRows(keyword) {
  const q = String(keyword || '').trim().toLowerCase();
  const rows = document.querySelectorAll('#rv-table-body tr');
  rows.forEach(tr => {
    tr.style.display = !q || tr.textContent.toLowerCase().includes(q) ? '' : 'none';
  });
}

function exportActiveReportCSV() {
  if (!ACTIVE_REP_ROWS || ACTIVE_REP_ROWS.length === 0) {
    return alert('Tidak ada data laporan untuk diekspor.');
  }
  const csv = [
    ACTIVE_REP_HEADERS.join(','),
    ...ACTIVE_REP_ROWS.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
  ].join('\n');
  const fname = `${(ACTIVE_REP_OBJ?.id || 'LAPORAN_KONTER')}_${getTodayIsoDate()}.csv`;
  triggerDownloadFile(csv, fname, 'text/csv;charset=utf-8;');
}

function printActiveReport() {
  const tabRep = document.getElementById('tab-reports');
  if (!tabRep) return;
  const start = formatIndoDate(document.getElementById('rv-start-date')?.value);
  const end = formatIndoDate(document.getElementById('rv-end-date')?.value);

  const pStore = document.getElementById('print-rep-store');
  const pTitle = document.getElementById('print-rep-title');
  const pPeriod = document.getElementById('print-rep-period');
  if (pStore) pStore.textContent = (typeof SESSION !== 'undefined' && SESSION) ? SESSION.store.namaToko : 'DANISH CELL';
  if (pTitle) pTitle.textContent = ACTIVE_REP_OBJ ? ACTIVE_REP_OBJ.title : 'Laporan Konter';
  if (pPeriod) pPeriod.textContent = `Periode: ${start} s/d ${end}`;

  tabRep.classList.add('printing');
  window.print();
  tabRep.classList.remove('printing');
}
// =========================================================
// TAB BLIND STOCK OPNAME (SO) UNIT HP & AKSESORIS
// =========================================================
function loadBlindSOItems() {
  callAdminApi('inventory/stok-toko', {}, items => {
    const tbody = document.getElementById('soTableBody');
    if (!tbody) return;
    tbody.innerHTML = (items || []).map(i => `
      <tr>
        <td><strong>${i.sku}</strong></td>
        <td>${i.nama}</td>
        <td><input type="number" class="so-qty-input" data-sku="${i.sku}" placeholder="Isi jumlah unit fisik..." style="width:160px;"></td>
      </tr>
    `).join('');
  }, 'Memuat Daftar Blind SO Unit...');
}

function submitBlindSO() {
  const inputs = document.querySelectorAll('.so-qty-input');
  const items = [];
  inputs.forEach(inp => {
    if (inp.value !== '') {
      items.push({ sku: inp.dataset.sku, qtyFisik: Number(inp.value) });
    }
  });
  if (items.length === 0) return alert('Isi minimal satu kolom jumlah unit fisik etalase/gudang.');

  callAdminApi('inventory/stock-opname', { items }, res => {
    alert(res.message);
    loadBlindSOItems();
  }, 'Menyimpan Hasil Stock Opname...');
}

// =========================================================
// TAB BRANKAS & SETORAN KASIR KONTER
// =========================================================
function loadBrankasHistory() {
  callAdminApi('finance/brankas-list', {}, rows => {
    const tbody = document.getElementById('brankasHistoryBody');
    if (!tbody) return;
    tbody.innerHTML = (rows || []).map(r => `
      <tr>
        <td>${r.waktu}</td><td>${r.toko}</td><td>${r.kasir}</td>
        <td><strong>Rp ${Number(r.nominal).toLocaleString('id-ID')}</strong></td>
        <td><span class="badge ${r.status === 'VERIFIED' ? 'badge-ok' : 'badge-warn'}">${r.status}</span></td>
        <td>
          ${r.status === 'PENDING_OWNER' && typeof SESSION !== 'undefined' && SESSION && SESSION.user.role === 'Owner'
            ? `<button class="btn btn-green btn-sm" onclick="verifyBrankas('${r.id}')">Verifikasi Terima</button>`
            : '-'}
        </td>
      </tr>
    `).join('') || '<tr><td colspan="6">Belum ada catatan setoran brankas konter.</td></tr>';
  }, 'Memuat Riwayat Setoran Brankas...');
}

function submitBrankas() {
  const nominal = Number(document.getElementById('brkNominal').value) || 0;
  const catatan = document.getElementById('brkCatatan').value.trim();
  if (nominal <= 0) return alert('Nominal setoran brankas harus lebih dari 0.');

  callAdminApi('finance/brankas-drop', { nominal, catatan }, res => {
    alert(res.message);
    document.getElementById('brkNominal').value = '';
    document.getElementById('brkCatatan').value = '';
    loadBrankasHistory();
  }, 'Mengirim Setoran Brankas...');
}

function verifyBrankas(dropId) {
  if (!confirm('Konfirmasi uang tunai setoran brankas sudah diterima & sesuai?')) return;
  callAdminApi('finance/brankas-verify', { dropId }, res => {
    alert(res.message);
    loadBrankasHistory();
  }, 'Memverifikasi Setoran Brankas...');
}

// =========================================================
// TAB MANAJEMEN STAF, KASIR & SALES KONTER HP
// =========================================================
function loadUsersTable() {
  callAdminApi('admin/users', {}, users => {
    const tbody = document.getElementById('usersTableBody');
    if (!tbody) return;
    tbody.innerHTML = (users || []).map((u, idx) => {
      const safeUser = encodeURIComponent(JSON.stringify(u));
      const statusBadge = (u.status || 'ACTIVE') === 'ACTIVE'
        ? ''
        : ' <span class="badge badge-warn">NONAKTIF</span>';
      return `
        <tr>
          <td>${u.idUser || u.id || (idx + 1)}</td>
          <td><strong>${u.nama || '-'}</strong>${statusBadge}</td>
          <td>${u.username || '-'}</td>
          <td><span class="badge ${u.role === 'Owner' ? 'badge-danger' : 'badge-ok'}">${u.role || 'Kasir'}</span></td>
          <td>${u.toko || 'TK-001'}</td>
          <td><small style="font-family:monospace;">${u.deviceId || '-'}</small></td>
          <td>
            <button type="button" class="btn btn-dark btn-sm" onclick="editUserFromRow('${safeUser}')">Edit</button>
          </td>
        </tr>
      `;
    }).join('');
  }, 'Memuat Data Staf & Kasir Konter...');
}

function editUserFromRow(encodedUser) {
  try {
    const u = JSON.parse(decodeURIComponent(encodedUser));
    fillUserForm(u.username, u.nama, u.role, u.toko, u.status || 'ACTIVE');
  } catch (e) {
    console.error('Gagal membaca data karyawan:', e);
  }
}

function fillUserForm(username, nama, role, toko, status) {
  const setVal = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.value = val ?? '';
  };

  setVal('usrUsername', username);
  setVal('usrNama', nama);
  setVal('usrRole', role || 'Kasir');
  setVal('usrToko', toko || 'TK-001');
  setVal('usrStatus', status || 'ACTIVE');
  setVal('usrPassword', '');
  setVal('usrPin', '');

  const titleEl = document.getElementById('userFormTitle');
  if (titleEl) titleEl.textContent = `Edit Karyawan: ${nama || username}`;

  const elNama = document.getElementById('usrNama');
  if (elNama) {
    elNama.scrollIntoView({ behavior: 'smooth', block: 'center' });
    elNama.focus();
  }
}

function resetUserForm() {
  fillUserForm('', '', 'Kasir', 'TK-001', 'ACTIVE');
  const titleEl = document.getElementById('userFormTitle');
  if (titleEl) titleEl.textContent = 'Tambah / Edit Karyawan Konter';
}

function submitNewUser() {
  const getVal = (id, fallback = '') => {
    const el = document.getElementById(id);
    return el ? el.value : fallback;
  };

  const payload = {
    username: getVal('usrUsername').trim(),
    nama: getVal('usrNama').trim(),
    password: getVal('usrPassword').trim(),
    pin: getVal('usrPin').trim(),
    role: getVal('usrRole', 'Kasir'),
    toko: getVal('usrToko', 'TK-001').trim() || 'TK-001',
    status: getVal('usrStatus', 'ACTIVE')
  };

  if (!payload.username || !payload.nama) {
    return alert('Username dan Nama Lengkap karyawan wajib diisi.');
  }

  callAdminApi('admin/save-user', payload, res => {
    alert(res.message || 'Data karyawan berhasil disimpan.');
    resetUserForm();
    loadUsersTable();
  }, 'Menyimpan Data Karyawan Konter...');
}

// Alias agar panggilan lama submitUser() tetap berfungsi
const submitUser = submitNewUser;
// =========================================================
// TAB IDENTITAS KONTER HP & PREFERENSI OPERASIONAL (15 PANEL + MODAL)
// =========================================================
let EDC_MACHINES_LIST = [];
let IMPORT_CSV_MASTER_ROWS = [];

function switchCompanyTopMode(mode) {
  if (mode === 'preferensi') {
    const firstBtn = document.querySelector('#tab-company .pref-nav-btn');
    switchPrefPanel('perusahaan', firstBtn);
  }
}

function switchPrefPanel(panelKey, btn) {
  document.querySelectorAll('#tab-company .pref-panel').forEach(p => {
    p.style.display = 'none';
  });
  document.querySelectorAll('#tab-company .pref-nav-btn').forEach(b => {
    b.classList.remove('btn-blue');
    b.classList.add('btn-dark');
  });

  const target = document.getElementById('pref-panel-' + panelKey);
  if (target) target.style.display = 'block';
  if (btn) {
    btn.classList.remove('btn-dark');
    btn.classList.add('btn-blue');
  }

  if (panelKey === 'pembulatan') runRoundingSimulation();
  if (panelKey === 'timbangan') runScaleBarcodeSimulation();
}

function handleCompanyLogoUpload(event) {
  const file = event.target.files && event.target.files[0];
  if (!file) return;
  if (file.size > 1024 * 1024) {
    return alert('Ukuran file logo maksimal 1 MB.');
  }
  const reader = new FileReader();
  reader.onload = function(e) {
    const img = document.getElementById('cfgLogoPreviewImg');
    const ph = document.getElementById('cfgLogoPlaceholder');
    if (img) {
      img.src = e.target.result;
      img.style.display = 'block';
    }
    if (ph) ph.style.display = 'none';
  };
  reader.readAsDataURL(file);
}

function clearCompanyLogo() {
  const img = document.getElementById('cfgLogoPreviewImg');
  const ph = document.getElementById('cfgLogoPlaceholder');
  const inp = document.getElementById('cfgLogoFileInput');
  if (img) {
    img.src = '';
    img.style.display = 'none';
  }
  if (ph) ph.style.display = 'inline';
  if (inp) inp.value = '';
}

function runRoundingSimulation() {
  const enabled = document.getElementById('cfgRoundEnabled')?.checked;
  const dirUp = document.getElementById('cfgRoundUp')?.checked;
  const step = Number(document.getElementById('cfgRoundStep')?.value || 100);
  const rawVal = Number(document.getElementById('cfgRoundSimInput')?.value || 0);

  let rounded = rawVal;
  if (enabled && step > 0) {
    rounded = dirUp ? Math.ceil(rawVal / step) * step : Math.floor(rawVal / step) * step;
  }

  const outEl = document.getElementById('cfgRoundSimOutput');
  if (outEl) outEl.textContent = rounded.toLocaleString('id-ID');

  const sampleBase = 32044;
  let sampleRounded = sampleBase;
  if (enabled && step > 0) {
    sampleRounded = dirUp ? Math.ceil(sampleBase / step) * step : Math.floor(sampleBase / step) * step;
  }
  const diff = sampleRounded - sampleBase;
  const elDiff = document.getElementById('cfgRoundReceiptDiff');
  const elTot = document.getElementById('cfgRoundReceiptTotal');
  const elChg = document.getElementById('cfgRoundReceiptChange');
  if (elDiff) elDiff.textContent = (diff > 0 ? '+' : '') + diff;
  if (elTot) elTot.textContent = sampleRounded.toLocaleString('id-ID');
  if (elChg) elChg.textContent = (35000 - sampleRounded).toLocaleString('id-ID');
}

function runScaleBarcodeSimulation() {
  const rawCode = String(document.getElementById('cfgScaleSampleBarcode')?.value || '').trim();
  const valLen = Math.max(1, Number(document.getElementById('cfgScaleValueLen')?.value || 6));
  const ignoreCheck = document.getElementById('cfgScaleIgnoreCheckDigit')?.checked;
  const decPos = Math.max(0, Number(document.getElementById('cfgScaleDecimalPos')?.value || 2));

  const effective = ignoreCheck && rawCode.length > 1 ? rawCode.slice(0, -1) : rawCode;
  const pluPart = effective.length > valLen ? effective.slice(0, effective.length - valLen) : effective;
  const valPart = effective.length > valLen ? effective.slice(-valLen) : '0';
  const parsedNum = Number(valPart) / Math.pow(10, decPos);

  if (document.getElementById('cfgScaleOutPlu')) document.getElementById('cfgScaleOutPlu').value = pluPart;
  if (document.getElementById('cfgScaleOutRaw')) document.getElementById('cfgScaleOutRaw').value = valPart;
  if (document.getElementById('cfgScaleOutParsed')) document.getElementById('cfgScaleOutParsed').value = parsedNum.toLocaleString('id-ID');
}

function openCustomerDisplayWindow() {
  const promoText = document.getElementById('cfgDualDisplayPromoText')?.value || 'Selamat Datang di DANISH CELL!';
  const bannerUrl = document.getElementById('cfgDualDisplayBannerUrl')?.value || '';
  const storeName = document.getElementById('cfgCompanyName')?.value || 'DANISH CELL';

  const win = window.open('', 'DanishCustomerDisplay', 'width=960,height=600');
  if (!win) return alert('Pop-up diblokir browser. Izinkan pop-up untuk membuka Layar Pelanggan.');
  win.document.write(`
    <html><head><title>Customer Display - ${storeName}</title>
    <style>body{margin:0;font-family:sans-serif;background:#0B192C;color:#fff;display:flex;flex-direction:column;height:100vh;}
    header{padding:18px 28px;background:#1D4ED8;display:flex;justify-content:space-between;align-items:center;}
    main{flex:1;display:grid;grid-template-columns:1.2fr 1fr;gap:20px;padding:24px;}
    .box{background:#132744;border-radius:16px;padding:20px;border:1px solid rgba(255,255,255,0.1);}
    marquee{background:#F59E0B;color:#0F172A;font-weight:800;padding:10px;font-size:16px;}</style></head>
    <body>
      <header><h2 style="margin:0;">${storeName}</h2><span>Customer Display Preview</span></header>
      <main>
        <div class="box"><h3>Rincian Belanja Anda</h3><p style="color:#94A3B8;">Menunggu kasir memindai unit HP / aksesoris...</p>
          <div style="margin-top:auto;padding-top:40px;font-size:36px;font-weight:900;color:#34D399;">Total: Rp 0</div>
        </div>
        <div class="box" style="display:flex;align-items:center;justify-content:center;text-align:center;">
          ${bannerUrl ? `<img src="${bannerUrl}" style="max-width:100%;max-height:340px;border-radius:12px;">` : `<div><h2>Promo Spesial Hari Ini</h2><p>${promoText}</p></div>`}
        </div>
      </main>
      <marquee>${promoText}</marquee>
    </body></html>
  `);
  win.document.close();
}

function collectCompanyPreferencesPayload() {
  const logoImg = document.getElementById('cfgLogoPreviewImg');
  return {
    namaPerusahaan: document.getElementById('cfgCompanyName')?.value.trim() || 'DANISH CELL',
    jenisUsaha: document.getElementById('cfgCompanyType')?.value || '',
    alamat: document.getElementById('cfgCompanyAddress')?.value.trim() || '',
    telepon: document.getElementById('cfgCompanyPhone')?.value.trim() || '',
    sosmed: document.getElementById('cfgCompanyFax')?.value.trim() || '',
    npwp: document.getElementById('cfgCompanyNpwp')?.value.trim() || '',
    footerNota: document.getElementById('cfgReceiptFooter')?.value.trim() || '',
    logoDataUrl: (logoImg && logoImg.style.display !== 'none') ? logoImg.src : '',
    tglMulaiData: document.getElementById('cfgStartDataDate')?.value || '',
    // Pajak
    taxEnabled: Boolean(document.getElementById('cfgTaxEnabled')?.checked),
    taxMainName: document.getElementById('cfgTaxMainName')?.value || 'PPN',
    taxMainCode: document.getElementById('cfgTaxMainCode')?.value || 'P',
    ppnDefault: Number(document.getElementById('cfgTaxPct')?.value || 0),
    taxExtraEnabled: Boolean(document.getElementById('cfgTaxExtraEnabled')?.checked),
    taxExtraName: document.getElementById('cfgTaxExtraName')?.value || 'PB1',
    taxExtraCode: document.getElementById('cfgTaxExtraCode')?.value || 'B',
    taxExtraPct: Number(document.getElementById('cfgTaxExtraPct')?.value || 0),
    taxInclusive: Boolean(document.getElementById('cfgTaxInclusive')?.checked),
    taxBeforeDiscount: Boolean(document.getElementById('cfgTaxBeforeDiscount')?.checked),
    taxOnlineEnabled: Boolean(document.getElementById('cfgTaxOnlineEnabled')?.checked),
    taxNopd: document.getElementById('cfgTaxNopd')?.value || '',
    taxOnlineFolder: document.getElementById('cfgTaxOnlineFolder')?.value || '',
    taxOnlinePrefix: document.getElementById('cfgTaxOnlinePrefix')?.value || 'R',
    // Pembayaran & QRIS
    payCash: Boolean(document.getElementById('cfgPayCash')?.checked),
    payQris: Boolean(document.getElementById('cfgPayQris')?.checked),
    payEdc: Boolean(document.getElementById('cfgPayEdc')?.checked),
    payTempo: Boolean(document.getElementById('cfgPayTempo')?.checked),
    qrisMode: document.getElementById('cfgQrisMode')?.value || 'OFFLINE_EMVCO',
    qrisProvider: document.getElementById('cfgQrisProvider')?.value || 'MIDTRANS',
    qrisStaticPayload: document.getElementById('cfgQrisStaticPayload')?.value.trim() || '',
    qrisServerKey: document.getElementById('cfgQrisServerKey')?.value.trim() || '',
    qrisIsProd: Boolean(document.getElementById('cfgQrisIsProd')?.checked),
    // Pembulatan
    roundEnabled: Boolean(document.getElementById('cfgRoundEnabled')?.checked),
    roundDir: document.getElementById('cfgRoundUp')?.checked ? 'UP' : 'DOWN',
    roundStep: Number(document.getElementById('cfgRoundStep')?.value || 100),
    // Tipe Transaksi & Biaya & Packing
    orderRetail: Boolean(document.getElementById('cfgOrderRetail')?.checked),
    orderTakeAway: Boolean(document.getElementById('cfgOrderTakeAway')?.checked),
    orderDineIn: Boolean(document.getElementById('cfgOrderDineIn')?.checked),
    orderDelivery: Boolean(document.getElementById('cfgOrderDelivery')?.checked),
    extraFeeLabel: document.getElementById('cfgExtraFeeLabel')?.value || 'Biaya Admin',
    extraFeeType: document.getElementById('cfgExtraFeeType')?.value || 'NONE',
    extraFeeVal: Number(document.getElementById('cfgExtraFeeVal')?.value || 0),
    bagEnabled: document.getElementById('cfgBagEnabled')?.value === 'true',
    bagName: document.getElementById('cfgBagName')?.value || 'Paperbag Eksklusif Danish Cell',
    bagPrice: Number(document.getElementById('cfgBagPrice')?.value || 0),
    // Kode PLU Khusus
    scaleEnabled: Boolean(document.getElementById('cfgScaleEnabled')?.checked),
    scaleMode: document.getElementById('cfgScaleModePrice')?.checked ? 'PRICE' : 'WEIGHT',
    scaleValueLen: Number(document.getElementById('cfgScaleValueLen')?.value || 6),
    scaleIgnoreCheckDigit: Boolean(document.getElementById('cfgScaleIgnoreCheckDigit')?.checked),
    scaleDecimalPos: Number(document.getElementById('cfgScaleDecimalPos')?.value || 2),
    // Distributor & Layar Pelanggan
    defaultSupTermin: Number(document.getElementById('cfgDefaultSupTermin')?.value || 14),
    autoUpdateHpp: document.getElementById('cfgAutoUpdateHpp')?.value || 'AVERAGE',
    dualDisplayEnabled: Boolean(document.getElementById('cfgDualDisplayEnabled')?.checked),
    dualDisplayPromoText: document.getElementById('cfgDualDisplayPromoText')?.value || '',
    dualDisplayBannerUrl: document.getElementById('cfgDualDisplayBannerUrl')?.value || '',
    // Poin, Level Harga, Penomoran, Kolom Kustom, Shift
    poinNominal: Number(document.getElementById('cfgPointEarnStep')?.value || 50000),
    pointRedeemVal: Number(document.getElementById('cfgPointRedeemVal')?.value || 500),
    pointMinRedeem: Number(document.getElementById('cfgPointMinRedeem')?.value || 20),
    tier1Name: document.getElementById('cfgTier1Name')?.value || 'Harga Ecer',
    tier2Name: document.getElementById('cfgTier2Name')?.value || 'Member VIP',
    tier3Name: document.getElementById('cfgTier3Name')?.value || 'Reseller Konter',
    tier4Name: document.getElementById('cfgTier4Name')?.value || 'Grosir Aksesoris',
    tier5Name: document.getElementById('cfgTier5Name')?.value || 'Harga Khusus / Promo',
    prefixStruk: document.getElementById('cfgPrefixStruk')?.value || 'DC-',
    prefixLpb: document.getElementById('cfgPrefixLpb')?.value || 'KLK-',
    numberReset: document.getElementById('cfgNumberReset')?.value || 'DAILY',
    customField1: document.getElementById('cfgCustomField1')?.value || '',
    customField2: document.getElementById('cfgCustomField2')?.value || '',
    shift1Name: document.getElementById('cfgShift1Name')?.value || 'Shift-Pagi',
    shift1Start: document.getElementById('cfgShift1Start')?.value || '08:30',
    shift1End: document.getElementById('cfgShift1End')?.value || '15:30',
    shift2Name: document.getElementById('cfgShift2Name')?.value || 'Shift-Malam',
    shift2Start: document.getElementById('cfgShift2Start')?.value || '15:30',
    shift2End: document.getElementById('cfgShift2End')?.value || '22:00',
    shift3Name: document.getElementById('cfgShift3Name')?.value || '',
    shift3Start: document.getElementById('cfgShift3Start')?.value || '22:00',
    shift3End: document.getElementById('cfgShift3End')?.value || '08:00',
    shiftRequireModal: document.getElementById('cfgShiftRequireModal')?.value === 'true',
    shiftBlindClose: document.getElementById('cfgShiftBlindClose')?.value === 'true',
    edcMachines: EDC_MACHINES_LIST
  };
}

function applyCompanyPreferencesToForm(res) {
  if (!res) return;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined && v !== null) el.value = v; };
  const setChk = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.checked = Boolean(v); };

  setVal('cfgCompanyName', res.namaPerusahaan || ((typeof SESSION !== 'undefined' && SESSION) ? SESSION.store.namaToko : 'DANISH CELL'));
  setVal('cfgCompanyType', res.jenisUsaha);
  setVal('cfgCompanyAddress', res.alamat);
  setVal('cfgCompanyPhone', res.telepon);
  setVal('cfgCompanyFax', res.sosmed);
  setVal('cfgCompanyNpwp', res.npwp);
  setVal('cfgReceiptFooter', res.footerNota);
  setVal('cfgStartDataDate', res.tglMulaiData);

  if (res.logoDataUrl) {
    const img = document.getElementById('cfgLogoPreviewImg');
    const ph = document.getElementById('cfgLogoPlaceholder');
    if (img) { img.src = res.logoDataUrl; img.style.display = 'block'; }
    if (ph) ph.style.display = 'none';
  }

  setChk('cfgTaxEnabled', res.taxEnabled);
  setVal('cfgTaxMainName', res.taxMainName);
  setVal('cfgTaxMainCode', res.taxMainCode);
  setVal('cfgTaxPct', res.ppnDefault);
  setChk('cfgTaxExtraEnabled', res.taxExtraEnabled);
  setVal('cfgTaxExtraName', res.taxExtraName);
  setVal('cfgTaxExtraCode', res.taxExtraCode);
  setVal('cfgTaxExtraPct', res.taxExtraPct);
  if (res.taxInclusive !== undefined) setChk('cfgTaxInclusive', res.taxInclusive);
  setChk('cfgTaxBeforeDiscount', res.taxBeforeDiscount);
  setChk('cfgTaxOnlineEnabled', res.taxOnlineEnabled);
  setVal('cfgTaxNopd', res.taxNopd);
  setVal('cfgTaxOnlineFolder', res.taxOnlineFolder);
  setVal('cfgTaxOnlinePrefix', res.taxOnlinePrefix);

  if (res.payCash !== undefined) setChk('cfgPayCash', res.payCash);
  if (res.payQris !== undefined) setChk('cfgPayQris', res.payQris);
  if (res.payEdc !== undefined) setChk('cfgPayEdc', res.payEdc);
  if (res.payTempo !== undefined) setChk('cfgPayTempo', res.payTempo);
  setVal('cfgQrisMode', res.qrisMode);
  setVal('cfgQrisProvider', res.qrisProvider);
  setVal('cfgQrisStaticPayload', res.qrisStaticPayload);
  setVal('cfgQrisServerKey', res.qrisServerKey);
  setChk('cfgQrisIsProd', res.qrisIsProd);

  setChk('cfgRoundEnabled', res.roundEnabled);
  if (res.roundDir === 'UP' && document.getElementById('cfgRoundUp')) document.getElementById('cfgRoundUp').checked = true;
  else if (document.getElementById('cfgRoundDown')) document.getElementById('cfgRoundDown').checked = true;
  setVal('cfgRoundStep', res.roundStep);
  runRoundingSimulation();

  if (res.orderRetail !== undefined) setChk('cfgOrderRetail', res.orderRetail);
  if (res.orderTakeAway !== undefined) setChk('cfgOrderTakeAway', res.orderTakeAway);
  setChk('cfgOrderDineIn', res.orderDineIn);
  setChk('cfgOrderDelivery', res.orderDelivery);
  setVal('cfgExtraFeeLabel', res.extraFeeLabel);
  setVal('cfgExtraFeeType', res.extraFeeType);
  setVal('cfgExtraFeeVal', res.extraFeeVal);
  if (res.bagEnabled !== undefined) setVal('cfgBagEnabled', String(Boolean(res.bagEnabled)));
  setVal('cfgBagName', res.bagName);
  setVal('cfgBagPrice', res.bagPrice);

  setChk('cfgScaleEnabled', res.scaleEnabled);
  if (res.scaleMode === 'PRICE' && document.getElementById('cfgScaleModePrice')) document.getElementById('cfgScaleModePrice').checked = true;
  setVal('cfgScaleValueLen', res.scaleValueLen);
  setChk('cfgScaleIgnoreCheckDigit', res.scaleIgnoreCheckDigit);
  setVal('cfgScaleDecimalPos', res.scaleDecimalPos);
  runScaleBarcodeSimulation();

  setVal('cfgDefaultSupTermin', res.defaultSupTermin);
  setVal('cfgAutoUpdateHpp', res.autoUpdateHpp);
  setChk('cfgDualDisplayEnabled', res.dualDisplayEnabled);
  setVal('cfgDualDisplayPromoText', res.dualDisplayPromoText);
  setVal('cfgDualDisplayBannerUrl', res.dualDisplayBannerUrl);

  setVal('cfgPointEarnStep', res.poinNominal);
  setVal('cfgPointRedeemVal', res.pointRedeemVal);
  setVal('cfgPointMinRedeem', res.pointMinRedeem);
  setVal('cfgTier1Name', res.tier1Name);
  setVal('cfgTier2Name', res.tier2Name);
  setVal('cfgTier3Name', res.tier3Name);
  setVal('cfgTier4Name', res.tier4Name);
  setVal('cfgTier5Name', res.tier5Name);
  setVal('cfgPrefixStruk', res.prefixStruk);
  setVal('cfgPrefixLpb', res.prefixLpb);
  setVal('cfgNumberReset', res.numberReset);
  setVal('cfgCustomField1', res.customField1);
  setVal('cfgCustomField2', res.customField2);

  setVal('cfgShift1Name', res.shift1Name);
  setVal('cfgShift1Start', res.shift1Start);
  setVal('cfgShift1End', res.shift1End);
  setVal('cfgShift2Name', res.shift2Name);
  setVal('cfgShift2Start', res.shift2Start);
  setVal('cfgShift2End', res.shift2End);
  setVal('cfgShift3Name', res.shift3Name);
  setVal('cfgShift3Start', res.shift3Start);
  setVal('cfgShift3End', res.shift3End);
  if (res.shiftRequireModal !== undefined) setVal('cfgShiftRequireModal', String(Boolean(res.shiftRequireModal)));
  if (res.shiftBlindClose !== undefined) setVal('cfgShiftBlindClose', String(Boolean(res.shiftBlindClose)));

  if (Array.isArray(res.edcMachines)) EDC_MACHINES_LIST = res.edcMachines;
}

function loadCompanyPreferences() {
  try {
    const localSaved = JSON.parse(localStorage.getItem('POS_COMPANY_PREFS') || 'null');
    if (localSaved) applyCompanyPreferencesToForm(localSaved);
  } catch (e) { /* abaikan */ }

  callAdminApi('admin/get-preferences', {}, res => {
    if (!res) return;
    localStorage.setItem('POS_COMPANY_PREFS', JSON.stringify(res));
    applyCompanyPreferencesToForm(res);
  }, 'Memuat Profil & Pengaturan Konter...', true);
}

function saveCompanyPreferences() {
  const payload = collectCompanyPreferencesPayload();
  localStorage.setItem('POS_COMPANY_PREFS', JSON.stringify(payload));
  callAdminApi('admin/save-preferences', payload, res => {
    alert(res?.message || 'Identitas & Preferensi Konter HP berhasil disimpan.');
  }, 'Menyimpan Preferensi Konter...');
}

function saveAdminQrisConfig() {
  saveCompanyPreferences();
}

// --- MODAL TOOLBAR 1: IMPOR CSV/EXCEL ---
function openImportMasterModal() {
  IMPORT_CSV_MASTER_ROWS = [];
  const inp = document.getElementById('csvImportFileInput');
  const box = document.getElementById('csvImportPreviewBox');
  if (inp) inp.value = '';
  if (box) box.innerHTML = '<small style="color:var(--text-muted);">Pilih file .CSV di atas untuk melihat pratinjau data.</small>';
  document.getElementById('importMasterModal')?.classList.add('open');
}

function downloadImportTemplateCSV() {
  const csv = [
    'SKU;IMEI_Barcode;Tipe_HP_Nama_Barang;Kategori;Satuan;Harga_Modal;Harga_Jual;Stok_Awal',
    'HP-IP15-128;354829104928172;iPhone 15 128GB Black iBox;HP Baru;UNIT;12800000;13499000;2',
    'HP-A55-256;358910283746519;Samsung Galaxy A55 5G 8/256GB;HP Baru;UNIT;4650000;4999000;3',
    'ACC-CHG-20W;8991234567890;Adapter Charger 20W Fast Charging;Aksesoris;PCS;45000;85000;20'
  ].join('\n');
  triggerDownloadFile(csv, 'Template_Import_DANISH_CELL.csv', 'text/csv;charset=utf-8;');
}

function previewCsvImportFile(event) {
  const file = event.target.files && event.target.files[0];
  const box = document.getElementById('csvImportPreviewBox');
  if (!file || !box) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    const lines = String(e.target.result || '').split(/\r?\n/).filter(l => l.trim() !== '');
    if (lines.length < 2) {
      box.innerHTML = '<span style="color:var(--red);">File CSV kosong atau tidak memiliki baris data.</span>';
      return;
    }

    const delimiter = (lines[0].split(';').length > lines[0].split(',').length) ? ';' : ',';
    IMPORT_CSV_MASTER_ROWS = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(delimiter).map(c => c.replace(/^"|"$/g, '').trim());
      if (cols.length >= 3 && cols[0] && cols[2]) {
        IMPORT_CSV_MASTER_ROWS.push({
          sku: cols[0],
          barcode: cols[1] || cols[0],
          nama: cols[2],
          kategori: cols[3] || 'HP Baru',
          satuan: cols[4] || 'UNIT',
          hargaModal: Number(String(cols[5] || '0').replace(/[^0-9.-]/g, '')) || 0,
          hargaJual: Number(String(cols[6] || '0').replace(/[^0-9.-]/g, '')) || 0,
          saldoAwal: Number(String(cols[7] || '0').replace(/[^0-9.-]/g, '')) || 0
        });
      }
    }

    box.innerHTML = `
      <div style="margin-bottom:6px; font-weight:700; color:var(--primary);">Ditemukan ${IMPORT_CSV_MASTER_ROWS.length} baris valid siap impor:</div>
      <table>
        <thead><tr><th>SKU</th><th>IMEI / Barcode</th><th>Nama Barang</th><th>Kategori</th><th>Modal</th><th>Jual</th><th>Stok</th></tr></thead>
        <tbody>${IMPORT_CSV_MASTER_ROWS.slice(0, 30).map(r => `
          <tr><td><strong>${r.sku}</strong></td><td>${r.barcode}</td><td>${r.nama}</td><td>${r.kategori}</td>
          <td>Rp ${r.hargaModal.toLocaleString('id-ID')}</td><td>Rp ${r.hargaJual.toLocaleString('id-ID')}</td><td>${r.saldoAwal}</td></tr>
        `).join('')}</tbody>
      </table>
    `;
  };
  reader.readAsText(file);
}


function executeCsvMasterImport() {
  if (!IMPORT_CSV_MASTER_ROWS.length) {
    return alert('Pilih file CSV yang valid terlebih dahulu.');
  }
  callAdminApi('admin/import-products', { items: IMPORT_CSV_MASTER_ROWS }, res => {
    closeModal('importMasterModal');
    alert(res?.message || `${IMPORT_CSV_MASTER_ROWS.length} item berhasil diimpor ke database.`);
    loadMasterCatalog();
  }, 'Mengimpor Data Master CSV...');
}

// --- MODAL TOOLBAR 2: GRUP PENGGUNA (HAK AKSES) ---
function openRoleMatrixModal() {
  document.getElementById('roleMatrixModal')?.classList.add('open');
}

// --- MODAL TOOLBAR 3: GANTI PIN OTORISASI ---
function openChangePinModal() {
  ['pinOldInput', 'pinNewInput', 'pinConfirmInput'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('changePinModal')?.classList.add('open');
}

function submitChangeMyPin() {
  const oldPin = document.getElementById('pinOldInput')?.value.trim() || '';
  const newPin = document.getElementById('pinNewInput')?.value.trim() || '';
  const confirmPin = document.getElementById('pinConfirmInput')?.value.trim() || '';

  if (!oldPin || !newPin) return alert('PIN lama dan PIN baru wajib diisi.');
  if (!/^\d{4,6}$/.test(newPin)) return alert('PIN baru harus terdiri dari 4 sampai 6 digit angka.');
  if (newPin !== confirmPin) return alert('Konfirmasi PIN baru tidak cocok.');

  callAdminApi('admin/change-pin', { oldPin, newPin }, res => {
    closeModal('changePinModal');
    alert(res?.message || 'PIN otorisasi berhasil diperbarui.');
  }, 'Memperbarui PIN Otorisasi...');
}

// --- MODAL TOOLBAR 4: EDC & KARTU PEMBAYARAN ---
function openEdcCardModal() {
  if (!EDC_MACHINES_LIST.length) {
    try {
      const saved = JSON.parse(localStorage.getItem('POS_COMPANY_PREFS') || 'null');
      if (saved && Array.isArray(saved.edcMachines) && saved.edcMachines.length) {
        EDC_MACHINES_LIST = saved.edcMachines;
      } else {
        EDC_MACHINES_LIST = [
          { name: 'EDC BCA / Transfer BCA', type: 'DEBIT', mdr: 0 },
          { name: 'EDC Mandiri / Livin', type: 'DEBIT', mdr: 0 },
          { name: 'QRIS Dinamis Konter', type: 'QRIS_DYNAMIC', mdr: 0.7 }
        ];
      }
    } catch (e) { /* abaikan */ }
  }
  renderEdcMachinesTable();
  document.getElementById('edcCardModal')?.classList.add('open');
}

function renderEdcMachinesTable() {
  const tbody = document.getElementById('edcTableBody');
  if (!tbody) return;
  tbody.innerHTML = EDC_MACHINES_LIST.map((m, idx) => `
    <tr>
      <td><strong>${m.name}</strong></td>
      <td><span class="badge badge-ok">${m.type}</span></td>
      <td>${Number(m.mdr || 0)}%</td>
      <td><button type="button" class="btn btn-red btn-sm" onclick="removeEdcMachine(${idx})">Hapus</button></td>
    </tr>
  `).join('') || '<tr><td colspan="4" style="text-align:center; color:var(--text-muted);">Belum ada mesin EDC / rekening terdaftar.</td></tr>';
}

function addEdcMachine() {
  const name = document.getElementById('edcNameInput')?.value.trim() || '';
  const type = document.getElementById('edcTypeInput')?.value || 'DEBIT';
  const mdr = Number(document.getElementById('edcMdrInput')?.value || 0);
  if (!name) return alert('Nama Mesin EDC / Bank wajib diisi.');

  EDC_MACHINES_LIST.push({ name, type, mdr });
  document.getElementById('edcNameInput').value = '';
  document.getElementById('edcMdrInput').value = '0';
  renderEdcMachinesTable();
  saveCompanyPreferences();
}

function removeEdcMachine(idx) {
  EDC_MACHINES_LIST.splice(idx, 1);
  renderEdcMachinesTable();
  saveCompanyPreferences();
}

// --- MODAL TOOLBAR 5: FILE DATABASE & BACKUP ---
function openDatabaseBackupModal() {
  document.getElementById('databaseBackupModal')?.classList.add('open');
}

function downloadFullBackupJSON() {
  const backupObj = {
    app: 'DANISH CELL POS Enterprise v1.0',
    exportedAt: new Date().toISOString(),
    preferences: collectCompanyPreferencesPayload(),
    categories: cachedCategories,
    products: MASTER_PRODUCTS_CACHE,
    members: MEMBERS_CACHE,
    suppliers: GUDANG_SUPPLIERS_CACHE
  };
  triggerDownloadFile(
    JSON.stringify(backupObj, null, 2),
    `Backup_Database_DANISH_CELL_${getTodayIsoDate()}.json`,
    'application/json;charset=utf-8;'
  );
}
// =========================================================
// STUDIO DESAIN LAYAR KASIR, NOTA GARANSI & LABEL IMEI
// =========================================================
const DEFAULT_DESIGN_CONFIG = {
  presetIndex: 0,
  presets: ['Konter HP 1', 'Konter HP 2 (Minimalis)', 'Mode Cepat Pulsa & Aksesoris'],
  components: {
    scanInput: true,
    activeItemDisplay: true,
    categoryTabs: true,
    customerPicker: true,
    imeiNoteCol: true,
    quickPpobBtns: true,
    holdRecallBtns: true,
    splitPayBtn: true,
    storeLogo: true
  },
  tableCols: {
    qty: true,
    name: true,
    price: true,
    discount: true,
    total: true
  },
  theme: {
    headerBg: '#1D4ED8',
    totalText: '#0F172A',
    fontSize: '14px'
  },
  receipt: {
    paperWidth: '58mm',
    showImei: true,
    showWarranty: true,
    warrantyText: 'Garansi Toko 7 Hari (Segel Utuh & Nota Wajib Dibawa).',
    footerText: 'Terima kasih telah berbelanja di DANISH CELL!'
  },
  label: {
    size: '40x30mm',
    showPrice: true,
    showSpecs: true
  }
};

let ACTIVE_DESIGN_CONFIG = JSON.parse(JSON.stringify(DEFAULT_DESIGN_CONFIG));

// 1. DIPANGGIL OTOMATIS SAAT TAB DESAIN DIBUKA (js_admin.js:164)
function loadDesignSettings() {
  try {
    const localSaved = JSON.parse(localStorage.getItem('POS_DESIGN_SETTINGS') || 'null');
    if (localSaved) {
      ACTIVE_DESIGN_CONFIG = Object.assign({}, DEFAULT_DESIGN_CONFIG, localSaved);
    }
  } catch (e) { /* abaikan */ }

  applyDesignPreviewVisuals();

  if (typeof callAdminApi === 'function') {
    callAdminApi('admin/get-design', {}, res => {
      if (res && typeof res === 'object') {
        ACTIVE_DESIGN_CONFIG = Object.assign({}, ACTIVE_DESIGN_CONFIG, res);
        localStorage.setItem('POS_DESIGN_SETTINGS', JSON.stringify(ACTIVE_DESIGN_CONFIG));
        applyDesignPreviewVisuals();
      }
    }, 'Memuat Pengaturan Desain...', true);
  }
}

// 2. TOMBOL KANAN ATAS: Layar Kasir / Cetak Nota & Struk / Cetak Label IMEI / Rak (baris 1892-1893)
function switchDesignSubModule(subModule, btn) {
  const tabDesign = document.getElementById('tab-design');
  if (!tabDesign) return;

  // Update warna tombol sub-modul di kanan atas
  const headerBar = btn ? btn.parentElement : null;
  if (headerBar) {
    headerBar.querySelectorAll('button').forEach(b => {
      b.classList.remove('btn-blue');
      b.classList.add('btn-dark');
    });
  }
  if (btn) {
    btn.classList.remove('btn-dark');
    btn.classList.add('btn-blue');
  }

  // Cek apakah di admin_konter.html sudah ada sub-panel bawaan
  const knownPanels = tabDesign.querySelectorAll('[id^="designSub-"], [id^="design-sub-"], .design-sub-panel');
  if (knownPanels.length > 0) {
    knownPanels.forEach(p => { p.style.display = 'none'; });
    const match = Array.from(knownPanels).find(p => p.id.toLowerCase().includes(String(subModule).toLowerCase()));
    if (match) match.style.display = '';
    return;
  }

  // Fallback jika sub-panel Nota & Label belum ada di HTML
  const mainWorkspace = tabDesign.querySelector('.card > div[style*="grid"], .design-workspace') || tabDesign.children[1];
  let notaPanel = document.getElementById('dynDesignSubNota');
  let labelPanel = document.getElementById('dynDesignSubLabel');

  if (!notaPanel && mainWorkspace && mainWorkspace.parentElement) {
    notaPanel = document.createElement('div');
    notaPanel.id = 'dynDesignSubNota';
    notaPanel.style.display = 'none';
    notaPanel.innerHTML = buildDynamicNotaDesigner();
    mainWorkspace.parentElement.insertBefore(notaPanel, mainWorkspace.nextSibling);
  }
  if (!labelPanel && mainWorkspace && mainWorkspace.parentElement) {
    labelPanel = document.createElement('div');
    labelPanel.id = 'dynDesignSubLabel';
    labelPanel.style.display = 'none';
    labelPanel.innerHTML = buildDynamicLabelDesigner();
    mainWorkspace.parentElement.insertBefore(labelPanel, mainWorkspace.nextSibling);
  }

  const mode = String(subModule || '').toLowerCase();
  const isNota = mode.includes('nota') || mode.includes('struk') || mode.includes('receipt');
  const isLabel = mode.includes('label') || mode.includes('imei') || mode.includes('rak');

  if (mainWorkspace) mainWorkspace.style.display = (!isNota && !isLabel) ? '' : 'none';
  if (notaPanel) notaPanel.style.display = isNota ? 'grid' : 'none';
  if (labelPanel) labelPanel.style.display = isLabel ? 'grid' : 'none';
}

// 3. TOMBOL KIRI BAWAH: Desain Kolom Tabel (baris 1923)
function openKasirColumnConfigModal() {
  const existingModal = document.getElementById('kasirColumnConfigModal');
  if (existingModal) {
    existingModal.classList.add('open');
    return;
  }

  const modal = document.createElement('div');
  modal.id = 'kasirColumnConfigModal';
  modal.className = 'modal-overlay open';
  modal.innerHTML = `
    <div class="modal-box" style="max-width:440px;">
      <div class="modal-head">
        <h3>Desain Kolom Tabel Kasir</h3>
        <button type="button" class="btn btn-dark btn-sm" onclick="closeModal('kasirColumnConfigModal')">Tutup</button>
      </div>
      <div class="modal-body" style="display:flex; flex-direction:column; gap:10px;">
        <label><input type="checkbox" id="kColQty" ${ACTIVE_DESIGN_CONFIG.tableCols.qty ? 'checked' : ''}> Kolom QTY (Jumlah Unit)</label>
        <label><input type="checkbox" id="kColName" ${ACTIVE_DESIGN_CONFIG.tableCols.name ? 'checked' : ''}> Kolom Tipe HP / Barang (IMEI)</label>
        <label><input type="checkbox" id="kColPrice" ${ACTIVE_DESIGN_CONFIG.tableCols.price ? 'checked' : ''}> Kolom @ Harga Satuan</label>
        <label><input type="checkbox" id="kColDisc" ${ACTIVE_DESIGN_CONFIG.tableCols.discount ? 'checked' : ''}> Kolom Diskon</label>
        <label><input type="checkbox" id="kColTotal" ${ACTIVE_DESIGN_CONFIG.tableCols.total ? 'checked' : ''}> Kolom Total Harga</label>
        <button type="button" class="btn btn-blue" style="margin-top:8px;" onclick="applyKasirColumnConfig()">Terapkan Kolom Tabel</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
}

function applyKasirColumnConfig() {
  ACTIVE_DESIGN_CONFIG.tableCols = {
    qty: Boolean(document.getElementById('kColQty')?.checked),
    name: Boolean(document.getElementById('kColName')?.checked),
    price: Boolean(document.getElementById('kColPrice')?.checked),
    discount: Boolean(document.getElementById('kColDisc')?.checked),
    total: Boolean(document.getElementById('kColTotal')?.checked)
  };
  applyDesignPreviewVisuals();
  closeModal('kasirColumnConfigModal');
}

// 4. TOMBOL KIRI BAWAH: Desain Mahir (Warna & Font) (baris 1924)
function toggleKasirAdvancedDesign() {
  const existingPanel = document.getElementById('kasirAdvancedDesignPanel');
  if (existingPanel) {
    existingPanel.style.display = existingPanel.style.display === 'none' ? 'block' : 'none';
    return;
  }

  let modal = document.getElementById('kasirAdvancedDesignModal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'kasirAdvancedDesignModal';
    modal.className = 'modal-overlay';
    modal.innerHTML = `
      <div class="modal-box" style="max-width:440px;">
        <div class="modal-head">
          <h3>Desain Mahir (Warna & Font Layar Kasir)</h3>
          <button type="button" class="btn btn-dark btn-sm" onclick="closeModal('kasirAdvancedDesignModal')">Tutup</button>
        </div>
        <div class="modal-body" style="display:flex; flex-direction:column; gap:12px;">
          <div>
            <label style="font-weight:700; display:block; margin-bottom:4px;">Warna Header POS Client</label>
            <input type="color" id="kAdvHeaderColor" value="${ACTIVE_DESIGN_CONFIG.theme.headerBg}" style="width:100%; height:38px; cursor:pointer;">
          </div>
          <div>
            <label style="font-weight:700; display:block; margin-bottom:4px;">Warna Angka Total Tagihan</label>
            <input type="color" id="kAdvTotalColor" value="${ACTIVE_DESIGN_CONFIG.theme.totalText}" style="width:100%; height:38px; cursor:pointer;">
          </div>
          <div>
            <label style="font-weight:700; display:block; margin-bottom:4px;">Ukuran Font Tabel Item</label>
            <select id="kAdvFontSize" class="form-control">
              <option value="13px">Kecil (13px - Padat)</option>
              <option value="14px" selected>Standar (14px)</option>
              <option value="16px">Besar (16px - Layar Sentuh)</option>
            </select>
          </div>
          <button type="button" class="btn btn-blue" onclick="applyKasirAdvancedDesign()">Terapkan Warna & Font</button>
        </div>
      </div>`;
    document.body.appendChild(modal);
  }
  document.getElementById('kAdvHeaderColor').value = ACTIVE_DESIGN_CONFIG.theme.headerBg;
  document.getElementById('kAdvTotalColor').value = ACTIVE_DESIGN_CONFIG.theme.totalText;
  document.getElementById('kAdvFontSize').value = ACTIVE_DESIGN_CONFIG.theme.fontSize;
  modal.classList.add('open');
}

function applyKasirAdvancedDesign() {
  ACTIVE_DESIGN_CONFIG.theme.headerBg = document.getElementById('kAdvHeaderColor')?.value || '#1D4ED8';
  ACTIVE_DESIGN_CONFIG.theme.totalText = document.getElementById('kAdvTotalColor')?.value || '#0F172A';
  ACTIVE_DESIGN_CONFIG.theme.fontSize = document.getElementById('kAdvFontSize')?.value || '14px';
  applyDesignPreviewVisuals();
  closeModal('kasirAdvancedDesignModal');
}

function applyDesignPreviewVisuals() {
  const tabDesign = document.getElementById('tab-design');
  if (!tabDesign) return;
  const tbl = tabDesign.querySelector('table');
  if (tbl) {
    tbl.style.fontSize = ACTIVE_DESIGN_CONFIG.theme.fontSize;
    const cols = ACTIVE_DESIGN_CONFIG.tableCols;
    const mapIdx = [cols.qty, cols.name, cols.price, cols.discount, cols.total];
    tbl.querySelectorAll('tr').forEach(tr => {
      Array.from(tr.children).forEach((cell, idx) => {
        if (mapIdx[idx] !== undefined) {
          cell.style.display = mapIdx[idx] ? '' : 'none';
        }
      });
    });
  }
}

// 5. TOMBOL KANAN BAWAH: Simpan Desain Layar Kasir & Reset Default (baris 2025)
function saveDesignSettings() {
  localStorage.setItem('POS_DESIGN_SETTINGS', JSON.stringify(ACTIVE_DESIGN_CONFIG));
  if (typeof callAdminApi === 'function') {
    callAdminApi('admin/save-design', ACTIVE_DESIGN_CONFIG, res => {
      alert(res?.message || 'Desain Layar Kasir, Format Nota Garansi & Label IMEI berhasil disimpan.');
    }, 'Menyimpan Desain Layar Kasir...');
  } else {
    alert('Desain Layar Kasir berhasil disimpan.');
  }
}

function resetDesignSettings() {
  if (!confirm('Kembalikan pengaturan desain layar kasir ke standar bawaan?')) return;
  ACTIVE_DESIGN_CONFIG = JSON.parse(JSON.stringify(DEFAULT_DESIGN_CONFIG));
  localStorage.setItem('POS_DESIGN_SETTINGS', JSON.stringify(ACTIVE_DESIGN_CONFIG));
  applyDesignPreviewVisuals();
  alert('Desain Layar Kasir dikembalikan ke pengaturan default.');
}

// Helper tampilan dinamis untuk sub-modul Nota & Label
function buildDynamicNotaDesigner() {
  const r = ACTIVE_DESIGN_CONFIG.receipt;
  return `
    <div style="display:grid; grid-template-columns:1fr 340px; gap:18px; margin-top:14px;">
      <div class="card" style="padding:18px; display:flex; flex-direction:column; gap:12px;">
        <h4 style="margin:0;">Pengaturan Format Nota Garansi & Struk Pulsa</h4>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div>
            <label style="font-weight:700;">Lebar Kertas Thermal</label>
            <select id="dynRcpWidth" class="form-control" onchange="syncDynamicNotaPreview()">
              <option value="58mm" selected>58mm (Thermal Mini)</option>
              <option value="80mm">80mm (Thermal Lebar / Nota HP)</option>
            </select>
          </div>
          <div style="display:flex; flex-direction:column; justify-content:center; gap:6px; padding-top:16px;">
            <label><input type="checkbox" id="dynRcpImei" checked onchange="syncDynamicNotaPreview()"> Cetak Nomor IMEI / SN</label>
            <label><input type="checkbox" id="dynRcpWar" checked onchange="syncDynamicNotaPreview()"> Cetak Syarat Garansi</label>
          </div>
        </div>
        <div>
          <label style="font-weight:700;">Klausul Garansi HP / Aksesoris</label>
          <textarea id="dynRcpWarTxt" class="form-control" rows="2" oninput="syncDynamicNotaPreview()">${r.warrantyText}</textarea>
        </div>
        <div>
          <label style="font-weight:700;">Catatan Kaki (Footer Struk)</label>
          <input type="text" id="dynRcpFootTxt" class="form-control" value="${r.footerText}" oninput="syncDynamicNotaPreview()">
        </div>
        <div>
          <button type="button" class="btn btn-blue" onclick="window.print()">Cetak Test Struk Thermal</button>
        </div>
      </div>
      <div class="card" style="padding:16px; background:#F8FAFC; display:flex; justify-content:center;">
        <div id="dynReceiptPaper" style="width:255px; background:#fff; padding:14px; border:1px dashed #94A3B8; font-family:monospace; font-size:12px; color:#0F172A;">
          <div style="text-align:center; font-weight:bold; font-size:14px;">DANISH CELL</div>
          <div style="text-align:center; font-size:11px; margin-bottom:8px;">Pusat HP Baru, Second & Aksesoris</div>
          <hr style="border-top:1px dashed #94A3B8;">
          <div>No: DC-20261129-001</div>
          <div>Kasir: Admin Konter</div>
          <hr style="border-top:1px dashed #94A3B8;">
          <div><strong>Samsung Galaxy A55 5G 8/256</strong></div>
          <div id="dynPrevImei" style="font-size:11px;">IMEI: 358910283746519</div>
          <div style="display:flex; justify-content:space-between;"><span>1 x 4.999.000</span><span>4.999.000</span></div>
          <hr style="border-top:1px dashed #94A3B8;">
          <div style="display:flex; justify-content:space-between; font-weight:bold;"><span>TOTAL</span><span>Rp 4.999.000</span></div>
          <div id="dynPrevWar" style="margin-top:8px; font-size:10px; border-top:1px dotted #94A3B8; padding-top:6px;">${r.warrantyText}</div>
          <div id="dynPrevFoot" style="text-align:center; margin-top:8px; font-weight:bold;">${r.footerText}</div>
        </div>
      </div>
    </div>`;
}

function syncDynamicNotaPreview() {
  const showImei = document.getElementById('dynRcpImei')?.checked;
  const showWar = document.getElementById('dynRcpWar')?.checked;
  const warTxt = document.getElementById('dynRcpWarTxt')?.value || '';
  const footTxt = document.getElementById('dynRcpFootTxt')?.value || '';
  const width = document.getElementById('dynRcpWidth')?.value || '58mm';

  ACTIVE_DESIGN_CONFIG.receipt = { paperWidth: width, showImei, showWarranty: showWar, warrantyText: warTxt, footerText: footTxt };
  const paper = document.getElementById('dynReceiptPaper');
  if (paper) paper.style.width = width === '80mm' ? '310px' : '255px';
  if (document.getElementById('dynPrevImei')) document.getElementById('dynPrevImei').style.display = showImei ? 'block' : 'none';
  if (document.getElementById('dynPrevWar')) {
    document.getElementById('dynPrevWar').style.display = showWar ? 'block' : 'none';
    document.getElementById('dynPrevWar').textContent = warTxt;
  }
  if (document.getElementById('dynPrevFoot')) document.getElementById('dynPrevFoot').textContent = footTxt;
}

function buildDynamicLabelDesigner() {
  return `
    <div style="display:grid; grid-template-columns:1fr 340px; gap:18px; margin-top:14px;">
      <div class="card" style="padding:18px; display:flex; flex-direction:column; gap:12px;">
        <h4 style="margin:0;">Desain Stiker Label IMEI Box & Harga Etalase HP</h4>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
          <div>
            <label style="font-weight:700;">Ukuran Stiker Thermal</label>
            <select id="dynLblSize" class="form-control">
              <option value="40x30mm">40 x 30 mm (Stiker Box IMEI)</option>
              <option value="50x30mm">50 x 30 mm (Label Harga Etalase)</option>
            </select>
          </div>
          <div style="display:flex; flex-direction:column; justify-content:center; gap:6px; padding-top:16px;">
            <label><input type="checkbox" id="dynLblPrice" checked onchange="document.getElementById('dynLblPrevPrice').style.display=this.checked?'block':'none'"> Tampilkan Harga Jual</label>
            <label><input type="checkbox" id="dynLblSpecs" checked onchange="document.getElementById('dynLblPrevSpecs').style.display=this.checked?'block':'none'"> Tampilkan RAM / ROM & Warna</label>
          </div>
        </div>
        <div>
          <button type="button" class="btn btn-blue" onclick="window.print()">Cetak Test Stiker Label IMEI</button>
        </div>
      </div>
      <div class="card" style="padding:16px; background:#F8FAFC; display:flex; align-items:center; justify-content:center;">
        <div style="width:240px; border:2px solid #0F172A; border-radius:6px; padding:10px; background:#fff; font-family:sans-serif;">
          <div style="font-size:10px; font-weight:800; color:#1D4ED8;">DANISH CELL</div>
          <div style="font-size:13px; font-weight:900; margin:2px 0;">Samsung Galaxy A55 5G</div>
          <div id="dynLblPrevSpecs" style="font-size:11px; color:#475569;">RAM 8GB / 256GB • Awesome Navy</div>
          <div style="margin:6px 0; padding:4px; background:#F1F5F9; font-family:monospace; font-size:11px; text-align:center; letter-spacing:1px;">||||| |||| ||||| ||||<br>IMEI: 358910283746519</div>
          <div id="dynLblPrevPrice" style="font-size:15px; font-weight:900; text-align:right; color:#0F172A;">Rp 4.999.000</div>
        </div>
      </div>
    </div>`;
}
// =========================================================
// TAB IMPORT / EXPORT CSV MASSAL (UNIT HP, IMEI & AKSESORIS)
// =========================================================
function downloadCsvTemplate() {
  const headers = ['sku', 'barcode_imei', 'nama', 'kategori', 'satuan', 'hargaModal', 'hargaJual', 'hargaMember', 'saldoAwal', 'isHighRisk'];
  const sampleRows = [
    ['HP-IP15-128', '354829104928172', 'iPhone 15 128GB Black iBox', 'Smartphone Baru', 'UNIT', '12800000', '13499000', '13250000', '2', 'true'],
    ['HP-S24U-256', '358910283746519', 'Samsung Galaxy S24 Ultra 12/256GB', 'Smartphone Baru', 'UNIT', '17500000', '18499000', '18100000', '1', 'true'],
    ['ACC-CHG-20W', '8991234567890', 'Adapter Charger 20W Fast Charging', 'Aksesoris & Charger', 'PCS', '45000', '85000', '70000', '25', 'false']
  ];
  const csvContent = [headers.join(','), ...sampleRows.map(r => r.join(','))].join('\n');
  triggerDownloadFile(csvContent, 'Template_Katalog_DANISH_CELL.csv', 'text/csv;charset=utf-8;');
}

function exportMasterCatalogCsv() {
  if (!MASTER_PRODUCTS_CACHE || MASTER_PRODUCTS_CACHE.length === 0) {
    return alert('Data katalog masih kosong atau belum dimuat. Buka tab Katalog Unit HP terlebih dahulu.');
  }
  const headers = ['sku', 'barcode_imei', 'nama', 'kategori', 'satuan', 'hargaModal', 'hargaJual', 'hargaMember', 'stokTerkini', 'isHighRisk'];
  const rows = MASTER_PRODUCTS_CACHE.map(p => [
    `"${(p.sku || '').replace(/"/g, '""')}"`,
    `"${String(p.barcode || '').replace(/"/g, '""')}"`,
    `"${(p.nama || '').replace(/"/g, '""')}"`,
    `"${(p.kategori || '').replace(/"/g, '""')}"`,
    `"${(p.satuan || 'UNIT').replace(/"/g, '""')}"`,
    p.hargaModal || 0,
    p.hargaJual || 0,
    p.hargaMember || 0,
    p.stokTerkini != null ? p.stokTerkini : (p.saldoAwal || 0),
    Boolean(p.isHighRisk)
  ]);
  const csvContent = [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
  triggerDownloadFile(csvContent, `Backup_Katalog_DANISH_CELL_${getTodayIsoDate()}.csv`, 'text/csv;charset=utf-8;');
}

function triggerDownloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function handleCsvFileSelect(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    const text = e.target.result;
    const lines = text.split(/\r?\n/).filter(l => l.trim() !== '');
    if (lines.length < 2) {
      return alert('File CSV kosong atau tidak memiliki baris data.');
    }

    CSV_PARSED_ITEMS = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map(c => c.replace(/^"|"$/g, '').trim());
      if (cols.length >= 3 && cols[0] && cols[2]) {
        CSV_PARSED_ITEMS.push({
          sku: cols[0],
          barcode: cols[1] || cols[0],
          nama: cols[2],
          kategori: cols[3] || 'Smartphone Baru',
          satuan: cols[4] || 'UNIT',
          hargaModal: Number(cols[5]) || 0,
          hargaJual: Number(cols[6]) || 0,
          hargaMember: Number(cols[7]) || 0,
          saldoAwal: Number(cols[8]) || 0,
          isHighRisk: String(cols[9]).toLowerCase() === 'true'
        });
      }
    }

    const previewBox = document.getElementById('csvPreviewBox');
    const previewBody = document.getElementById('csvPreviewBody');
    const countBadge = document.getElementById('csvRowCountBadge');
    if (previewBox) previewBox.style.display = 'block';
    if (countBadge) countBadge.textContent = CSV_PARSED_ITEMS.length;
    if (previewBody) {
      previewBody.innerHTML = CSV_PARSED_ITEMS.slice(0, 50).map(it => `
        <tr>
          <td><strong>${it.sku}</strong></td>
          <td><code>${it.barcode}</code></td>
          <td>${it.nama}</td>
          <td>${it.kategori}</td>
          <td>Rp ${it.hargaModal.toLocaleString('id-ID')}</td>
          <td>Rp ${it.hargaJual.toLocaleString('id-ID')}</td>
          <td>${it.saldoAwal}</td>
        </tr>
      `).join('');
    }
  };
  reader.readAsText(file);
}

function executeCsvBatchImport() {
  if (!CSV_PARSED_ITEMS || CSV_PARSED_ITEMS.length === 0) {
    return alert('Tidak ada data CSV valid untuk diimport.');
  }
  if (!confirm(`Import ${CSV_PARSED_ITEMS.length} unit HP / item ke katalog DANISH CELL?`)) return;

  callAdminApi('admin/import-products', { items: CSV_PARSED_ITEMS }, res => {
    alert(res.message || `${CSV_PARSED_ITEMS.length} item berhasil diimport ke katalog.`);
    CSV_PARSED_ITEMS = [];
    document.getElementById('csvFileInput').value = '';
    document.getElementById('csvPreviewBox').style.display = 'none';
    loadMasterCatalog();
  }, 'Mengimport Data CSV Massal...');
}

// =========================================================
// INISIALISASI AWAL HALAMAN ADMIN KONTER
// =========================================================
window.addEventListener('DOMContentLoaded', () => {
  const repStart = document.getElementById('repStartDate');
  const repEnd = document.getElementById('repEndDate');
  const today = getTodayIsoDate();
  if (repStart) repStart.value = today;
  if (repEnd) repEnd.value = today;

  loadDashboard();
  loadCategoriesAdmin();
  loadMasterCatalog();
});

function goKasir() {
  window.location.href = 'kasir_konter.html';
}

async function logout() {
  if (!confirm('Yakin ingin keluar dari sistem DANISH CELL POS?')) return;

  try {
    if (typeof LocalDB !== 'undefined' && typeof LocalDB.clearSensitiveCacheOnLogout === 'function') {
      await LocalDB.clearSensitiveCacheOnLogout();
    }
  } catch (err) {
    console.warn('Gagal membersihkan cache lokal:', err);
  }

  localStorage.removeItem('pos_session');
  localStorage.removeItem('user_session');
  sessionStorage.clear();
  window.location.href = 'login_konter.html';
}

// =========================================================
// NAVIGASI KE KASIR & LOGOUT SISTEM
// =========================================================
window.goKasir = function() {
  window.location.href = 'kasir_konter.html';
};

window.logout = async function() {
  if (!confirm('Yakin ingin keluar dari sistem DANISH CELL POS?')) return;

  try {
    if (typeof LocalDB !== 'undefined' && typeof LocalDB.clearSensitiveCacheOnLogout === 'function') {
      await LocalDB.clearSensitiveCacheOnLogout();
    }
  } catch (err) {
    console.warn('Gagal membersihkan cache lokal:', err);
  }

  localStorage.removeItem('pos_session');
  localStorage.removeItem('user_session');
  sessionStorage.clear();
  window.location.href = 'login_konter.html';
};

/* ==========================================================================
   DANISH CELL POS & SIS - INTEGRASI LENGKAP 5 MODUL SIDEBAR KE apiRouter
   Tempelkan tepat sebelum tag </script> di bagian paling bawah js_admin_5.html
   ========================================================================== */
(function () {
  'use strict';

  // ------------------------------------------------------------------------
  // 0. BRIDGE KONEKSI KE Router.gs (apiRouter)
  // ------------------------------------------------------------------------
  function getSessionContext() {
    return {
      token:
        localStorage.getItem('danish_token') ||
        localStorage.getItem('session_token') ||
        sessionStorage.getItem('danish_token') ||
        (window.SESSION && window.SESSION.token) ||
        window.AUTH_TOKEN ||
        '',
      deviceId:
        localStorage.getItem('danish_device_id') ||
        localStorage.getItem('deviceId') ||
        (window.SESSION && window.SESSION.deviceId) ||
        window.DEVICE_ID ||
        'WEB-ADMIN',
      storeCode:
        localStorage.getItem('danish_store_code') ||
        localStorage.getItem('storeCode') ||
        (window.SESSION && window.SESSION.storeCode) ||
        window.ACTIVE_STORE ||
        'GLOBAL'
    };
  }

  window.callBackofficeRouter = function (endpoint, payload, onSuccess, onError) {
    const ctx = getSessionContext();
    const requestObj = {
      endpoint: endpoint,
      payload: payload || {},
      token: ctx.token,
      deviceId: ctx.deviceId,
      storeCode: ctx.storeCode,
      clientTimestamp: Date.now()
    };

    if (typeof google !== 'undefined' && google.script && google.script.run) {
      google.script.run
        .withSuccessHandler(function (res) {
          if (res && res.status === 200) {
            if (typeof onSuccess === 'function') onSuccess(res.data);
          } else {
            const msg = (res && res.error) ? res.error : 'Terjadi kesalahan pada server.';
            if (typeof onError === 'function') onError(msg);
            else alert('Gagal: ' + msg);
          }
        })
        .withFailureHandler(function (err) {
          const msg = err && err.message ? err.message : String(err);
          if (typeof onError === 'function') onError(msg);
          else alert('Koneksi ke server gagal: ' + msg);
        })
        .apiRouter(requestObj);
    } else {
      console.warn('[Mode Lokal] Request ke apiRouter:', requestObj);
    }
  };

  // ------------------------------------------------------------------------
  // 1. MODUL OPNAME UNIT & IMEI (#tab-so) -> inventory/stock-opname
  // ------------------------------------------------------------------------
  let soShowSystemStock = false;

  window.toggleSystemStockInSO = function () {
    soShowSystemStock = !soShowSystemStock;
    document.querySelectorAll('#soTableBody .col-sys-stock').forEach(function (cell) {
      cell.style.display = soShowSystemStock ? '' : 'none';
    });
  };

  window.handleSOScannerKey = function (event) {
    if (event.key !== 'Enter') return;
    event.preventDefault();

    const input = event.target;
    const scannedCode = input.value.trim().toLowerCase();
    if (!scannedCode) return;

    let found = false;
    document.querySelectorAll('#soTableBody tr').forEach(function (row) {
      if (row.innerText.toLowerCase().includes(scannedCode)) {
        found = true;
        const qtyInput = row.querySelector('input[type="number"]');
        if (qtyInput) {
          qtyInput.value = (parseInt(qtyInput.value, 10) || 0) + 1;
          qtyInput.dispatchEvent(new Event('change'));
        }
        row.style.backgroundColor = '#dcfce7';
        setTimeout(function () { row.style.backgroundColor = ''; }, 800);
        row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });

    if (!found) {
      alert('IMEI / Barcode tidak ditemukan di daftar opname: ' + input.value);
    }
    input.value = '';
  };

  window.filterSOTableRows = function (keyword) {
    const q = (keyword || (document.getElementById('soSearchInput') && document.getElementById('soSearchInput').value) || '').toLowerCase();
    document.querySelectorAll('#soTableBody tr').forEach(function (row) {
      row.style.display = row.innerText.toLowerCase().includes(q) ? '' : 'none';
    });
  };

  window.submitSO = function () {
    const items = [];
    document.querySelectorAll('#soTableBody tr').forEach(function (row) {
      const sku = row.dataset.sku || (row.cells[0] ? row.cells[0].innerText.trim() : '');
      const nama = row.cells[1] ? row.cells[1].innerText.trim() : '';
      const imei = row.cells[2] ? row.cells[2].innerText.trim() : '';
      const sysQty = row.cells[3] ? (parseInt(row.cells[3].innerText.trim(), 10) || 0) : 0;
      const fisikInput = row.querySelector('input[type="number"]');
      const fisikQty = fisikInput ? (parseInt(fisikInput.value, 10) || 0) : 0;
      const noteInput = row.querySelector('input[type="text"]');
      const catatan = noteInput ? noteInput.value.trim() : '';

      if (sku || nama) {
        items.push({
          sku: sku,
          nama: nama,
          imei: imei,
          systemQty: sysQty,
          physicalQty: fisikQty,
          diff: fisikQty - sysQty,
          note: catatan
        });
      }
    });

    if (!items.length) return alert('Data opname masih kosong.');

    window.callBackofficeRouter('inventory/stock-opname', { items: items }, function () {
      alert('Hasil Opname Unit & IMEI berhasil disimpan ke server!');
    });
  };

  // ------------------------------------------------------------------------
  // 2. MODUL BRANKAS & SALDO PULSA (#tab-brankas) -> finance/brankas-*
  // ------------------------------------------------------------------------
  window.loadBrankasHistoryFromRouter = function () {
    window.callBackofficeRouter('finance/brankas-list', {}, function (rows) {
      window.renderBrankasHistoryTable(rows);
    });
  };

  window.renderBrankasHistoryTable = function (logs) {
    const tbody = document.getElementById('brankasTableBody');
    if (!tbody) return;

    if (!Array.isArray(logs) || !logs.length) {
      tbody.innerHTML = '<tr><td colspan="5" class="text-center text-muted">Belum ada mutasi brankas atau saldo server.</td></tr>';
      return;
    }

    tbody.innerHTML = logs.map(function (item) {
      return (
        '<tr>' +
          '<td>' + (item.waktu || '-') + '</td>' +
          '<td><span class="badge">' + (item.jenis || '-') + '</span></td>' +
          '<td>' + (item.keterangan || '-') + '</td>' +
          '<td class="text-right">Rp ' + Number(item.nominal || 0).toLocaleString('id-ID') + '</td>' +
          '<td>' + (item.kasir || '-') + ' (' + (item.status || 'VERIFIED') + ')</td>' +
        '</tr>'
      );
    }).join('');
  };

  window.submitKasBrankas = function () {
    const jenisEl = document.getElementById('kasJenis');
    const nominalEl = document.getElementById('kasNominal');
    const ketEl = document.getElementById('kasKeterangan');

    const jenis = jenisEl ? jenisEl.value : 'CASH_DROP';
    const nominal = nominalEl ? (parseFloat(nominalEl.value) || 0) : 0;
    const keterangan = ketEl ? (ketEl.value.trim() || '-') : '-';

    if (nominal <= 0) return alert('Masukkan nominal transaksi yang valid.');

    window.callBackofficeRouter('finance/brankas-drop', { jenis: jenis, nominal: nominal, keterangan: keterangan }, function (res) {
      alert((res && res.message) || 'Transaksi brankas berhasil dicatat!');
      if (nominalEl) nominalEl.value = '';
      if (ketEl) ketEl.value = '';
      window.loadBrankasHistoryFromRouter();
    });
  };

  // ------------------------------------------------------------------------
  // 3. MODUL DISTRIBUTOR & KULAKAN (#tab-suppliers) -> supplier/purchase
  // ------------------------------------------------------------------------
  window.submitPurchaseInvoice = function () {
    const supEl = document.getElementById('poSupplier') || document.getElementById('kulakanSupplier');
    const invEl = document.getElementById('poInvoiceNo') || document.getElementById('kulakanNoFaktur');
    const dateEl = document.getElementById('poDate');
    const payEl = document.getElementById('poPaymentType');

    const supplierId = supEl ? supEl.value : '';
    const invoiceNo = (invEl && invEl.value) ? invEl.value : ('INV-' + Date.now());
    const date = (dateEl && dateEl.value) ? dateEl.value : new Date().toISOString().slice(0, 10);
    const paymentMethod = (payEl && payEl.value) ? payEl.value : 'TUNAI';

    const items = [];
    document.querySelectorAll('#poItemsBody tr, #kulakanItemsBody tr').forEach(function (row) {
      const nameInput = row.querySelector('.po-item-name');
      const imeiInput = row.querySelector('.po-item-imei');
      const qtyInput = row.querySelector('.po-item-qty');
      const priceInput = row.querySelector('.po-item-price');

      const nama = nameInput ? nameInput.value : (row.cells[0] ? row.cells[0].innerText.trim() : '');
      const imei = imeiInput ? imeiInput.value : (row.cells[1] ? row.cells[1].innerText.trim() : '');
      const qty = qtyInput ? (parseInt(qtyInput.value, 10) || 1) : (row.cells[2] ? (parseInt(row.cells[2].innerText, 10) || 1) : 1);
      const costPrice = priceInput ? (parseFloat(priceInput.value) || 0) : (row.cells[3] ? (parseFloat(row.cells[3].innerText) || 0) : 0);

      if (nama) {
        items.push({ nama: nama, imei: imei, qty: qty, costPrice: costPrice, subtotal: qty * costPrice });
      }
    });

    if (!supplierId) return alert('Pilih distributor terlebih dahulu.');
    if (!items.length) return alert('Tambahkan minimal 1 unit/barang pada faktur kulakan.');

    window.callBackofficeRouter(
      'supplier/purchase',
      { supplierId: supplierId, invoiceNo: invoiceNo, date: date, paymentMethod: paymentMethod, items: items },
      function () {
        alert('Faktur kulakan ' + invoiceNo + ' berhasil disimpan & stok diperbarui!');
      }
    );
  };

  // ------------------------------------------------------------------------
  // 4. MODUL DESAIN NOTA & LABEL IMEI (#tab-design) -> admin/save-design
  // ------------------------------------------------------------------------
  const KASIR_PRESETS = ['58mm Thermal', '80mm Thermal', 'A5 Nota Garansi'];
  let currentPresetIdx = 0;

  window.cycleKasirPreset = function () {
    currentPresetIdx = (currentPresetIdx + 1) % KASIR_PRESETS.length;
    const activePreset = KASIR_PRESETS[currentPresetIdx];

    const labelEl = document.getElementById('currentKasirPresetLabel');
    if (labelEl) labelEl.innerText = activePreset;

    const previewBox = document.getElementById('strukPreviewContainer');
    if (previewBox) {
      previewBox.style.maxWidth = activePreset.includes('58mm') ? '240px' : activePreset.includes('80mm') ? '320px' : '520px';
    }
  };

  window.switchStrukDocType = function (docType) {
    const titleEl = document.getElementById('strukPreviewTitle');
    if (titleEl) {
      const titles = {
        penjualan: 'NOTA PENJUALAN & GARANSI UNIT',
        servis: 'TANDA TERIMA SERVIS HP',
        tempo: 'FAKTUR PIUTANG / TEMPO RESELLER'
      };
      titleEl.innerText = titles[docType] || String(docType || '').toUpperCase();
    }
  };

  window.renderLabelPreviewSheet = function () {
    const sheet = document.getElementById('labelPreviewSheet');
    if (!sheet) return;

    const showImeiEl = document.getElementById('lblShowImei');
    const showPriceEl = document.getElementById('lblShowPrice');
    const showImei = showImeiEl ? showImeiEl.checked : true;
    const showPrice = showPriceEl ? showPriceEl.checked : true;

    sheet.innerHTML =
      '<div style="border:1px dashed #334155; padding:10px; width:220px; font-family:monospace; background:#fff;">' +
        '<div style="font-weight:bold; font-size:12px;">DANISH CELL</div>' +
        '<div style="font-size:11px; margin:2px 0;">SAMSUNG GALAXY A55 8/256GB</div>' +
        (showImei ? '<div style="font-size:10px;">IMEI1: 358910293847561</div>' : '') +
        (showPrice ? '<div style="font-weight:bold; font-size:13px; margin-top:4px;">Rp 5.999.000</div>' : '') +
      '</div>';
  };

  window.saveDesignSettingsToServer = function () {
    const showImeiEl = document.getElementById('lblShowImei');
    const showPriceEl = document.getElementById('lblShowPrice');
    const designPayload = {
      paperPreset: KASIR_PRESETS[currentPresetIdx],
      showImei: showImeiEl ? showImeiEl.checked : true,
      showPrice: showPriceEl ? showPriceEl.checked : true
    };
    window.callBackofficeRouter('admin/save-design', designPayload, function () {
      alert('Pengaturan desain nota & label IMEI berhasil disimpan!');
    });
  };

  window.openKasirColConfigModal = function () {
    const modal = document.getElementById('kasirColConfigModal') || document.getElementById('kasirColumnConfigModal');
    if (modal) modal.style.display = 'flex';
  };

  // ------------------------------------------------------------------------
  // 5. MODUL KARYAWAN & DEVICE (#tab-users) -> admin/create-user
  // ------------------------------------------------------------------------
  window.submitNewUser = function () {
    const namaEl = document.getElementById('usrNama');
    const userEl = document.getElementById('usrUsername');
    const passEl = document.getElementById('usrPassword');
    const roleEl = document.getElementById('usrRole');
    const devEl = document.getElementById('usrDeviceId');

    const nama = namaEl ? namaEl.value.trim() : '';
    const username = userEl ? userEl.value.trim() : '';
    const password = passEl ? passEl.value.trim() : '';
    const role = roleEl ? roleEl.value : 'KASIR';
    const deviceId = devEl ? devEl.value.trim() : '';

    if (!nama || !username || !password) {
      return alert('Nama, Username, dan Password wajib diisi!');
    }

    window.callBackofficeRouter(
      'admin/create-user',
      { nama: nama, username: username, password: password, role: role, deviceId: deviceId },
      function () {
        alert('Akun karyawan berhasil dibuat!');
        [namaEl, userEl, passEl, devEl].forEach(function (el) {
          if (el) el.value = '';
        });
        if (typeof window.loadUsersList === 'function') window.loadUsersList();
      }
    );
  };

  // ------------------------------------------------------------------------
  // 6. AUTO-HOOK SAAT TAB SIDEBAR DIKLIK
  // ------------------------------------------------------------------------
  if (typeof window.switchTab === 'function') {
    const originalSwitchTab = window.switchTab;
    window.switchTab = function (tabName) {
      originalSwitchTab.apply(this, arguments);
      if (tabName === 'brankas') window.loadBrankasHistoryFromRouter();
      if (tabName === 'design') window.renderLabelPreviewSheet();
    };
  }
})();