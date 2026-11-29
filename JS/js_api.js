// JS/js_api.js - Konfigurasi Endpoint Backend GAS, Auto-Sync & Keamanan Sesi (Konter HP Edition)
const GAS_API_URL = 'https://script.google.com/macros/s/AKfycbzJHuYQa0tZSfV77QbuHyw7oaLrfIzTaPznYdsGL3khV1tWfuq-ximK6OVQ4FcOZRfC4w/exec';

function readActiveSession() {
  try {
    return JSON.parse(
      localStorage.getItem('POS_SESSION') ||
      localStorage.getItem('DANISH_POS_SESSION') ||
      'null'
    );
  } catch (e) {
    return null;
  }
}

const SESSION = readActiveSession();
const DEVICE_ID = localStorage.getItem('POS_DEVICE_ID') || 'UNKNOWN_DEV';

// Redirect ke login_konter.html jika belum ada sesi (kecuali sedang di halaman login atau display)
const currentPath = window.location.pathname;
if (!SESSION && !currentPath.endsWith('login_konter.html') && !currentPath.endsWith('display.html')) {
  window.location.href = 'login_konter.html';
}

const ApiClient = {
  _isSyncing: false,

  forceLogout: function(reason = '') {
    localStorage.removeItem('POS_SESSION');
    localStorage.removeItem('DANISH_POS_SESSION');
    sessionStorage.removeItem('POS_SESSION');
    sessionStorage.removeItem('DANISH_POS_SESSION');
    if (reason) alert(reason);
    if (!window.location.pathname.endsWith('login_konter.html')) {
      window.location.href = 'login_konter.html';
    }
  },

  call: async function(endpoint, payload, isPublic = false) {
    const activeSess = readActiveSession();
    const storeCode = isPublic
      ? (payload?.storeCode || '')
      : (activeSess?.store?.kodeToko || activeSess?.storeCode || '');

    const body = {
      endpoint: endpoint,
      token: isPublic ? '' : (activeSess?.token || ''),
      deviceId: DEVICE_ID,
      storeCode: storeCode,
      clientTimestamp: new Date().toISOString(),
      payload: payload || {}
    };

    const response = await fetch(GAS_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(body)
    });

    const rawText = await response.text();
    if (!rawText || !rawText.trim()) {
      throw new Error(`Server Apps Script mengembalikan respons kosong (HTTP ${response.status}). Periksa tab Executions di Apps Script.`);
    }

    let res;
    try {
      res = JSON.parse(rawText);
    } catch (e) {
      throw new Error(`Respons server bukan JSON valid (HTTP ${response.status}). Pastikan Web App sudah di-deploy ulang dengan akses "Anyone".`);
    }

    // Perbarui referensi waktu server jika tersedia untuk mencegah manipulasi jam lokal
    if (res.serverTimestamp) {
      const srvMs = Date.parse(res.serverTimestamp);
      if (!isNaN(srvMs)) localStorage.setItem('POS_LAST_SERVER_MS', String(srvMs));
    }

    if (res.status === 200) {
      return res.data;
    } else if (
      !isPublic &&
      (
        res.status === 401 ||
        res.status === 403 ||
        /SESSION_EXPIRED|UNAUTHORIZED|INVALID_TOKEN/i.test(res.error || '')
      )
    ) {
      this.forceLogout('Sesi login Anda telah berakhir atau tidak valid. Silakan login kembali.');
      throw new Error(res.error || 'Sesi tidak valid.');
    } else {
      throw new Error(res.error || 'Terjadi kesalahan pada server.');
    }
  },

  // Baru: Tarik ulang Master Data tanpa menimpa status IMEI yang baru terjual di antrean offline
  syncMasterData: async function(endpoint = 'pos/master-data') {
    if (typeof LocalDB === 'undefined') return null;

    if (navigator.onLine) {
      await this.syncQueue();
    }

    const data = await this.call(endpoint, {});
    if (!data) return null;

    await LocalDB.saveMasterData(
      data.products || [],
      data.promotions || [],
      data.members || []
    );

    const stillPending = await LocalDB.getPendingTransactions();
    for (const trx of stillPending) {
      if (Array.isArray(trx.items)) {
        await LocalDB.markImeisSold(trx.items, trx.trx_id);
      }
    }

    return data;
  },

  // Baru: Kirim pembaruan daftar IMEI unit HP dari modul Admin ke Server GAS & IndexedDB
  syncProductImeis: async function(barcode, updatedImeisList) {
    if (typeof LocalDB !== 'undefined') {
      await LocalDB.updateProductImeis(barcode, updatedImeisList);
    }

    if (!navigator.onLine) {
      if (typeof LocalDB !== 'undefined') {
        await LocalDB.logAudit('OFFLINE_IMEI_UPDATE', { barcode, count: updatedImeisList.length });
      }
      return { offlineSaved: true };
    }

    return await this.call('pos/update-imeis', {
      barcode: String(barcode).trim(),
      imeis: updatedImeisList
    });
  },

  updateSyncBadge: function(state, pendingCount = 0) {
    const pill = document.getElementById('syncStatusPill');
    if (!pill) return;

    pill.style.cursor = 'pointer';
    pill.title = 'Klik untuk memaksa sinkronisasi sekarang';
    if (!pill.dataset.boundClick) {
      pill.dataset.boundClick = '1';
      pill.addEventListener('click', () => ApiClient.syncQueue());
    }

    if (state === 'OFFLINE') {
      pill.className = 'status-pill status-offline';
      pill.textContent = pendingCount > 0
        ? `● OFFLINE (${pendingCount} Struk Lokal)`
        : '● MODE OFFLINE (Tersimpan Lokal)';
    } else if (state === 'SYNCING') {
      pill.className = 'status-pill status-offline';
      pill.textContent = `↻ MENYINKRONKAN (${pendingCount} Struk)...`;
    } else if (state === 'PENDING') {
      pill.className = 'status-pill status-offline';
      pill.textContent = `● ANTREAN TERTUNDA (${pendingCount} Struk)`;
    } else {
      pill.className = 'status-pill status-online';
      pill.textContent = '● ONLINE & SYNCED';
    }
  },

  syncQueue: async function() {
    if (typeof LocalDB === 'undefined') return;
    if (this._isSyncing) return;

    let pendingTrx = [];
    try {
      pendingTrx = await LocalDB.getPendingTransactions();
    } catch (e) {
      pendingTrx = [];
    }

    if (!navigator.onLine) {
      this.updateSyncBadge('OFFLINE', pendingTrx.length);
      return;
    }

    this._isSyncing = true;
    try {
      if (pendingTrx.length > 0) {
        this.updateSyncBadge('SYNCING', pendingTrx.length);
        const res = await this.call('pos/sync-trx', { transactions: pendingTrx });

        if (res && Array.isArray(res.syncedIds) && res.syncedIds.length > 0) {
          await LocalDB.markTransactionsSynced(res.syncedIds);
        }

        if (res && Array.isArray(res.imeiConflicts) && res.imeiConflicts.length > 0) {
          await LocalDB.logAudit('IMEI_CONFLICT', res.imeiConflicts);
        }
      }

      if (typeof db !== 'undefined' && db.audit_logs) {
        const pendingLogs = await db.audit_logs.where('sync_status').equals('PENDING').toArray();
        for (const log of pendingLogs) {
          try {
            await this.call('security/audit-log', {
              supervisorId: log.supervisor_id || (readActiveSession()?.user?.idUser || ''),
              actionType: log.action_type,
              detail: log.detail
            });
            await db.audit_logs.update(log.log_id, { sync_status: 'SYNCED' });
          } catch (logErr) {
            break;
          }
        }
      }

      const remaining = await LocalDB.getPendingTransactions();
      if (remaining.length > 0) {
        this.updateSyncBadge('PENDING', remaining.length);
      } else {
        this.updateSyncBadge('ONLINE', 0);
      }
    } catch (e) {
      const remaining = await LocalDB.getPendingTransactions().catch(() => pendingTrx);
      this.updateSyncBadge('PENDING', remaining.length);
    } finally {
      this._isSyncing = false;
    }
  }
};

window.addEventListener('DOMContentLoaded', () => ApiClient.syncQueue());
setInterval(() => ApiClient.syncQueue(), 15000);
window.addEventListener('online', () => ApiClient.syncQueue());
window.addEventListener('offline', () => ApiClient.syncQueue());

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(err => {
      console.warn('Service Worker gagal didaftarkan:', err);
    });
  });
}