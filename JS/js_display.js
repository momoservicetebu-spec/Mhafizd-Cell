/**
 * ============================================================================
 * MODUL LAYAR PELANGGAN (CUSTOMER DISPLAY) — DANISH CELL POS v1.0
 * ============================================================================
 */
const channel = new BroadcastChannel('POS_CUSTOMER_DISPLAY');
let idleResetTimer = null;
let lastRenderedUpdatedAt = 0;

// Slideshow Promo Otomatis saat Kasir Konter Siaga
const slides = [
  {
    badge: 'BUNDLING HP & AKSESORIS',
    title: 'Beli Unit HP Baru, Tebus Murah Charger & Tempered Glass!',
    desc: 'Tanyakan promo paket bundling aksesoris original kepada staf kasir kami.'
  },
  {
    badge: 'HARGA GROSIR RESELLER',
    title: 'Belanja Aksesoris & Kartu Perdana Lebih Hemat!',
    desc: 'Potongan harga bertingkat dan harga khusus konter reseller terhitung otomatis.'
  },
  {
    badge: 'MEMBER VIP & POIN REWARD',
    title: 'Kumpulkan Poin Setiap Pembelian & Tukar Potongan Harga!',
    desc: 'Daftarkan nomor WhatsApp Anda secara gratis di kasir sekarang.'
  }
];

let slideIdx = 0;
setInterval(() => {
  slideIdx = (slideIdx + 1) % slides.length;
  const badgeEl = document.getElementById('slideBadge');
  const titleEl = document.getElementById('slideTitle');
  const descEl = document.getElementById('slideDesc');
  if (badgeEl) badgeEl.textContent = slides[slideIdx].badge;
  if (titleEl) titleEl.textContent = slides[slideIdx].title;
  if (descEl) descEl.textContent = slides[slideIdx].desc;
}, 6000);

setInterval(() => {
  const clockEl = document.getElementById('idleClock');
  if (clockEl) {
    clockEl.textContent = new Date().toLocaleString('id-ID', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit'
    });
  }
}, 1000);

function switchToIdle() {
  document.getElementById('activeScreen').style.display = 'none';
  document.getElementById('idleScreen').style.display = 'flex';
  document.getElementById('qrisBox').style.display = 'none';
  document.getElementById('changeBox').style.display = 'none';
}

function switchToActive() {
  clearTimeout(idleResetTimer);
  document.getElementById('idleScreen').style.display = 'none';
  document.getElementById('activeScreen').style.display = 'grid';
}

function renderDynamicQrisCode(payload, amount) {
  const qrisBox = document.getElementById('qrisBox');
  const container = document.getElementById('qrisQrContainer');
  const nomEl = document.getElementById('qrisNominal');
  if (!qrisBox || !container) return;

  qrisBox.style.display = 'block';
  if (nomEl) nomEl.textContent = 'Rp ' + Number(amount || 0).toLocaleString('id-ID');

  container.innerHTML = '';
  if (typeof QRCode !== 'undefined') {
    new QRCode(container, {
      text: String(payload),
      width: 185,
      height: 185,
      colorDark: '#0F172A',
      colorLight: '#FFFFFF'
    });
  } else {
    const img = document.createElement('img');
    img.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(payload)}`;
    img.style.cssText = 'width:185px; height:185px; border:1px solid #E2E8F0; border-radius:12px;';
    container.appendChild(img);
  }
}

function renderCartPayload(data) {
  if (!data) return;

  if (data.storeName) {
    const dispName = document.getElementById('dispStoreName');
    const idleTitle = document.getElementById('idleStoreTitle');
    if (dispName) dispName.textContent = data.storeName;
    if (idleTitle) idleTitle.textContent = data.storeName.toUpperCase();
  }

  const items = Array.isArray(data.items) ? data.items : [];
  if (items.length === 0) {
    switchToIdle();
    return;
  }

  switchToActive();
  document.getElementById('changeBox').style.display = 'none';

  // Tampilkan Profil Pelanggan VIP / Reseller jika ada
  const memberBar = document.getElementById('dispMemberBar');
  if (data.member && data.member.member_id && data.member.member_id !== 'MBR-000') {
    memberBar.style.display = 'flex';
    document.getElementById('dispMemberName').textContent = `${data.member.name} (${data.member.price_level || 'VIP'})`;
    document.getElementById('dispMemberPoints').textContent = `${Number(data.member.points || 0).toLocaleString('id-ID')} Poin`;
  } else {
    memberBar.style.display = 'none';
  }

  const totalQty = items.reduce((s, i) => s + Number(i.qty || 1), 0);
  document.getElementById('dispItemCount').textContent = `${totalQty} Unit/Item`;

  document.getElementById('dispCartBody').innerHTML = items.map(it => {
    const nama = it.nama || it.name || '-';
    const harga = Number(it.harga ?? it.price ?? 0);
    const qty = Number(it.qty || 1);
    const disc = Number(it.discNominal ?? it.discount ?? 0);
    const imeiInfo = it.barcode && it.barcode !== 'PPOB' ? `<br><small style="color:#64748B;">IMEI/SN: ${it.barcode}</small>` : '';
    const promoTag = it.promoLabel ? `<br><small style="color:#7C3AED;font-weight:700;">${it.promoLabel}</small>` : '';

    return `
      <tr>
        <td>
          <strong>${nama}</strong>${imeiInfo}${promoTag}
        </td>
        <td class="num">${qty}</td>
        <td class="num">${harga.toLocaleString('id-ID')}</td>
        <td class="num"><strong>${((harga * qty) - disc).toLocaleString('id-ID')}</strong></td>
      </tr>
    `;
  }).join('');

  const subtotal = Number(data.subtotal ?? data.summary?.subtotal ?? 0);
  const discount = Number(data.discount ?? data.summary?.totalDiscount ?? 0);
  const grandTotal = Number(data.grandTotal ?? data.summary?.grandTotal ?? 0);

  document.getElementById('dispSubtotal').textContent = 'Rp ' + subtotal.toLocaleString('id-ID');
  document.getElementById('dispDiscount').textContent = '- Rp ' + discount.toLocaleString('id-ID');
  document.getElementById('dispGrandTotal').textContent = 'Rp ' + grandTotal.toLocaleString('id-ID');

  // Tampilkan QRIS Dinamis jika kasir mengaktifkan pembayaran QRIS
  if (data.qrisDynamicPayload) {
    renderDynamicQrisCode(data.qrisDynamicPayload, data.qrisAmount || grandTotal);
  } else {
    document.getElementById('qrisBox').style.display = 'none';
  }
}

function syncFromLocalStorage() {
  try {
    const raw = localStorage.getItem('DANISH_CUSTOMER_DISPLAY_STATE');
    if (!raw) return;
    const state = JSON.parse(raw);
    if (state.updatedAt && state.updatedAt !== lastRenderedUpdatedAt) {
      lastRenderedUpdatedAt = state.updatedAt;
      renderCartPayload(state);
    }
  } catch (e) {}
}

window.addEventListener('storage', (e) => {
  if (e.key === 'DANISH_CUSTOMER_DISPLAY_STATE') {
    syncFromLocalStorage();
  }
});
setInterval(syncFromLocalStorage, 500);
window.addEventListener('DOMContentLoaded', syncFromLocalStorage);

// Tetap dukung BroadcastChannel jika dibuka di tab/jendela yang sama
channel.onmessage = function(event) {
  const data = event.data;
  if (!data) return;

  if (data.type === 'IDLE') {
    switchToIdle();
  } else if (data.type === 'CART_UPDATE') {
    renderCartPayload(data);
  } else if (data.type === 'SHOW_QRIS') {
    switchToActive();
    document.getElementById('changeBox').style.display = 'none';
    renderDynamicQrisCode(data.qrisString || `QRIS-DANISHCELL-${data.amount}`, data.amount);
  } else if (data.type === 'PAYMENT_DONE') {
    switchToActive();
    document.getElementById('qrisBox').style.display = 'none';
    const changeBox = document.getElementById('changeBox');
    changeBox.style.display = 'block';
    document.getElementById('dispChange').textContent = 'Rp ' + Number(data.change || 0).toLocaleString('id-ID');
    idleResetTimer = setTimeout(() => switchToIdle(), 8000);
  }
};