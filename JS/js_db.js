// JS/js_db.js - Database Lokal IndexedDB via Dexie.js (RENE POS - Konter HP Edition)
const db = new Dexie('EnterpriseRetailPOS_DB');

// Pertahankan version(2) agar pengguna lama tidak mengalami error migrasi Dexie
db.version(2).stores({
  products: 'barcode, sku_code, name',
  promotions: 'promo_id, target_barcode',
  members: 'member_id, card_code, phone, name',
  held_carts: 'hold_id, timestamp',
  transactions: 'trx_id, shift_id, sync_status',
  audit_logs: '++log_id, sync_status',
  app_state: 'key'
});

// Upgrade ke version(3): tambah multi-entry index *available_imeis untuk pencarian & scan IMEI instan
db.version(3).stores({
  products: 'barcode, sku_code, name, *available_imeis',
  promotions: 'promo_id, target_barcode',
  members: 'member_id, card_code, phone, name',
  held_carts: 'hold_id, timestamp',
  transactions: 'trx_id, shift_id, sync_status',
  audit_logs: '++log_id, sync_status',
  app_state: 'key'
});

// Helper internal untuk menyinkronkan array index available_imeis & jumlah stok fisik
function normalizeProductImeiFields(product) {
  const p = { ...product };
  if (p.has_imei && Array.isArray(p.imeis)) {
    const availList = [];
    p.imeis.forEach(item => {
      if (item.status === 'AVAILABLE') {
        if (item.imei1) availList.push(String(item.imei1).trim());
        if (item.imei2) availList.push(String(item.imei2).trim());
      }
    });
    p.available_imeis = availList;
    p.stock = p.imeis.filter(item => item.status === 'AVAILABLE').length;
  } else {
    p.has_imei = Boolean(p.has_imei);
    p.imeis = Array.isArray(p.imeis) ? p.imeis : [];
    p.available_imeis = [];
  }
  return p;
}

const LocalDB = {
  saveMasterData: async function(products, promotions, members) {
    await db.transaction('rw', db.products, db.promotions, db.members, async () => {
      await db.products.clear();
      await db.promotions.clear();
      if (products && products.length) {
        const normalizedProducts = products.map(normalizeProductImeiFields);
        await db.products.bulkPut(normalizedProducts);
      }
      if (promotions && promotions.length) await db.promotions.bulkPut(promotions);
      if (members && members.length) {
        await db.members.clear();
        await db.members.bulkPut(members);
      }
    });
  },

  // Tetap dipertahankan untuk kompatibilitas kode lama
  findByBarcode: async function(barcode) {
    return await db.products.get(String(barcode).trim());
  },

  // Baru: Deteksi otomatis apakah input kasir berupa Barcode Produk atau Nomor IMEI unit HP
  findByBarcodeOrImei: async function(code) {
    const cleanCode = String(code || '').trim();
    if (!cleanCode) return null;

    // 1. Cek kecocokan langsung dengan barcode utama produk
    const directProduct = await db.products.get(cleanCode);
    if (directProduct) {
      return { product: directProduct, matchedImei: null };
    }

    // 2. Cek kecocokan dengan index IMEI tersedia (IMEI 1 maupun IMEI 2)
    const imeiProduct = await db.products
      .where('available_imeis')
      .equals(cleanCode)
      .first();

    if (imeiProduct && Array.isArray(imeiProduct.imeis)) {
      const matchedImei = imeiProduct.imeis.find(
        i => i.status === 'AVAILABLE' && (String(i.imei1) === cleanCode || String(i.imei2) === cleanCode)
      );
      if (matchedImei) {
        return { product: imeiProduct, matchedImei };
      }
    }

    return null;
  },

  // Diperbarui: Mendukung pencarian berdasarkan nama, barcode, SKU, maupun potongan digit IMEI
  searchProducts: async function(keyword) {
    const kw = String(keyword || '').trim().toLowerCase();
    return await db.products
      .filter(p =>
        p.name.toLowerCase().includes(kw) ||
        p.barcode.toLowerCase().includes(kw) ||
        (p.sku_code && p.sku_code.toLowerCase().includes(kw)) ||
        (Array.isArray(p.available_imeis) && p.available_imeis.some(imei => imei.includes(kw)))
      )
      .limit(30)
      .toArray();
  },

  // Baru: Simpan/perbarui daftar IMEI pada produk tertentu (dipanggil dari modul Admin)
  updateProductImeis: async function(barcode, updatedImeisList) {
    const cleanBarcode = String(barcode).trim();
    const product = await db.products.get(cleanBarcode);
    if (!product) throw new Error('Produk tidak ditemukan di database lokal.');

    product.has_imei = true;
    product.imeis = updatedImeisList;
    const normalized = normalizeProductImeiFields(product);
    await db.products.put(normalized);
    return normalized;
  },

  // Baru: Tandai IMEI sebagai SOLD dan kurangi stok otomatis saat transaksi checkout selesai
  markImeisSold: async function(cartItems, trxId) {
    if (!Array.isArray(cartItems) || !cartItems.length) return;

    await db.transaction('rw', db.products, async () => {
      for (const item of cartItems) {
        if (item.has_imei && item.selected_imei && item.selected_imei.imei1) {
          const product = await db.products.get(String(item.barcode).trim());
          if (product && Array.isArray(product.imeis)) {
            const target = product.imeis.find(
              i => String(i.imei1) === String(item.selected_imei.imei1)
            );
            if (target) {
              target.status = 'SOLD';
              target.trx_id = trxId;
              target.sold_at = new Date().toISOString();
            }
            const updatedProduct = normalizeProductImeiFields(product);
            await db.products.put(updatedProduct);
          }
        }
      }
    });
  },

  searchMembers: async function(keyword) {
    const kw = String(keyword || '').trim().toLowerCase();
    if (!kw) return await db.members.limit(20).toArray();
    return await db.members
      .filter(m =>
        m.name.toLowerCase().includes(kw) ||
        m.card_code.toLowerCase().includes(kw) ||
        m.phone.includes(kw)
      )
      .limit(20)
      .toArray();
  },

  upsertMember: async function(memberObj) {
    if (memberObj && memberObj.member_id) {
      await db.members.put(memberObj);
    }
  },

  getActivePromotions: async function() {
    const today = new Date().toISOString().slice(0, 10);
    return await db.promotions
      .filter(p => p.start_date <= today && p.end_date >= today)
      .toArray();
  },

  saveTransaction: async function(trx) {
    await db.transactions.put(trx);
  },

  getPendingTransactions: async function() {
    return await db.transactions.where('sync_status').equals('PENDING').toArray();
  },

  markTransactionsSynced: async function(trxIds) {
    await db.transactions.where('trx_id').anyOf(trxIds).modify({ sync_status: 'SYNCED' });
  },

  logAudit: async function(actionType, detail, supervisorId = '') {
    await db.audit_logs.add({
      timestamp: new Date().toISOString(),
      supervisor_id: supervisorId,
      action_type: actionType,
      detail: typeof detail === 'string' ? detail : JSON.stringify(detail),
      sync_status: 'PENDING'
    });
  },

  clearSensitiveCacheOnLogout: async function() {
    await db.transaction('rw', db.members, db.held_carts, async () => {
      await db.members.clear();
      await db.held_carts.clear();
    });
  }
};