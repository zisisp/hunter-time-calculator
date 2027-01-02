export function savedStorePage({ potions, price, count = 10 }) {
  const items = Array.from({ length: count }, (_, n) => ({
    skuId: `web.pack${n}`,
    localizationNameKey: `sku.title.web.pack${n}`,
    price: [{ priceE6: String(Math.round(price * 1e6)), currency: 'USD', priceMetaData: { discountPercentage: 0 } }],
    bundledCurrency: [],
    bundledItem: [{ itemId: 'SKU_HEALTH_POTION', quantity: potions }],
    webstoreLimitInfo: { startTimeMs: '0', endTimeMs: String(Date.UTC(2027, 0, 31, 23, 59)) },
    metadata: { FRONTEND_PURCHASE_LIMIT: '3' },
  }));
  const titles = Object.fromEntries(items.map((i) => [`title.${i.skuId}`, `Pack ${i.skuId}`]));
  const page = {
    props: { pageProps: {
      userCountryByIp: 'US',
      catalog: { webstoreCategories: [{ category: 'BUNDLE_PACKS', items }] },
      _nextI18Next: { initialI18nStore: { en: { common: { sku: { ...titles, name: { SKU_HEALTH_POTION: 'Potion' } } } } } },
    } },
  };
  return `<script id="__NEXT_DATA__" type="application/json">${JSON.stringify(page)}</script>`;
}
