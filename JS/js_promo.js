/**
 * ============================================================================
 * MODUL MESIN PROMO & BUNDLING KONTER HP — DANISH CELL POS v1.0
 * ============================================================================
 */
const PromoEngine = {
  /**
   * Menghitung diskon item, bundling HP + aksesoris, & tebus murah (PWP) (< 5ms)
   */
  evaluateCart: function(cartItems, activePromos) {
    let subtotal = 0;
    let totalDiscount = 0;
    const appliedPromos = [];
    const pwpOffers = [];

    cartItems.forEach(item => {
      item.discount = 0;
      item.promoLabel = '';
      subtotal += item.price * item.qty;
    });

    // 1. Evaluasi Diskon Reguler, Harga Bertingkat (Grosir Aksesoris), dan Bundling HP
    activePromos.forEach(promo => {
      if (promo.promo_type === 'DISCOUNT') {
        const item = cartItems.find(c => c.barcode === promo.target_barcode);
        if (item && item.qty >= promo.min_qty) {
          const discPerUnit = Math.max(0, item.price - promo.promo_price);
          item.discount += discPerUnit * item.qty;
          item.promoLabel = 'Promo Konter';
          totalDiscount += item.discount;
          appliedPromos.push({ id: promo.promo_id, type: 'DISCOUNT', amount: item.discount });
        }
      } else if (promo.promo_type === 'TIERED') {
        const item = cartItems.find(c => c.barcode === promo.target_barcode);
        if (item && item.qty >= promo.min_qty) {
          const discPerUnit = Math.max(0, item.price - promo.promo_price);
          item.discount += discPerUnit * item.qty;
          item.promoLabel = `Grosir ≥${promo.min_qty}`;
          totalDiscount += item.discount;
          appliedPromos.push({ id: promo.promo_id, type: 'TIERED', amount: item.discount });
        }
      } else if (promo.promo_type === 'BUNDLING') {
        const itemA = cartItems.find(c => c.barcode === promo.target_barcode);
        const itemB = cartItems.find(c => c.barcode === promo.reward_barcode);
        if (itemA && itemB) {
          const bundlePairs = Math.min(itemA.qty, itemB.qty);
          const normalBundlePrice = itemA.price + itemB.price;
          const bundleDiscount = Math.max(0, (normalBundlePrice - promo.promo_price) * bundlePairs);
          if (bundleDiscount > 0) {
            itemB.discount += bundleDiscount;
            itemB.promoLabel = 'Paket Bundling HP';
            totalDiscount += bundleDiscount;
            appliedPromos.push({ id: promo.promo_id, type: 'BUNDLING', amount: bundleDiscount });
          }
        }
      }
    });

    const netAfterItemPromo = subtotal - totalDiscount;

    // 2. Evaluasi PWP (Purchase With Purchase / Tebus Murah Aksesoris)
    activePromos.forEach(promo => {
      if (promo.promo_type === 'PWP') {
        const minSpend = promo.min_qty > 100 ? promo.min_qty : 50000;
        if (netAfterItemPromo >= minSpend) {
          const rewardInCart = cartItems.find(c => c.barcode === promo.reward_barcode);
          if (rewardInCart) {
            const pwpDisc = Math.max(0, rewardInCart.price - promo.promo_price);
            rewardInCart.discount += pwpDisc;
            rewardInCart.promoLabel = 'Tebus Murah PWP';
            totalDiscount += pwpDisc;
            appliedPromos.push({ id: promo.promo_id, type: 'PWP', amount: pwpDisc });
          } else {
            pwpOffers.push(promo);
          }
        }
      }
    });

    return {
      subtotal,
      totalDiscount,
      grandTotal: Math.max(0, subtotal - totalDiscount),
      appliedPromos,
      pwpOffers
    };
  }
};