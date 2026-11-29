/**
 * 本地合成 seed —— 展示数据·非真实交易
 * 逐项标注来源：【用户提供】/【本团推导·本地测试】/【待确认】。
 * 严禁把本文件的合成值当作现网真实商品、真实价格或真实库存。
 */
const SOURCE_TAG = '展示数据·非真实交易';

// 【用户提供】主理人已定契约，ID 不得改动
const STORE_ID = 'AXSC-001';
const STORE_NAME = '蜜柚店';

// 【待确认：真实商品ID】合成占位，非现网商品
const PRODUCT_ID = 'SYN-P001';
// 【待确认：真实价格】【待确认：真实库存】合成占位标记
const PRICE_SYNTHETIC = 'SYN';
const STOCK_SYNTHETIC = 'SYN';

// 【本团推导·本地测试】展示状态 draft / published，非服务端状态
const DISPLAY_STATUS = 'draft';
const STATUS_LABEL = '本地草稿展示态';

const HERO_IMAGE = '/assets/images/pomelo-hero.png';

/** 首页中部卡片与推荐页卡片统一使用此路由，保证同一商家同一商品 */
const DETAIL_URL = '/pages/store/store?storeId=' + STORE_ID + '&productId=' + PRODUCT_ID;

const product = {
  id: PRODUCT_ID,
  idSource: '【待确认：真实商品ID】合成占位',
  title: '蜜柚商品（展示占位）',
  price: PRICE_SYNTHETIC,
  priceText: '¥ --（价格待确认·展示占位）',
  stock: STOCK_SYNTHETIC,
  stockText: '库存待确认·展示占位',
  image: HERO_IMAGE,
  status: DISPLAY_STATUS,
  statusLabel: STATUS_LABEL,
  sourceTag: SOURCE_TAG
};

// 规格与 SKU 均为合成占位，仅供 sku-picker 展示，不用于下单
const specs = [
  { name: '规格（展示占位）', values: ['展示规格 A（合成）', '展示规格 B（合成）'] }
];
const skus = [
  {
    id: 'SYN-SKU-A',
    spec: { '规格（展示占位）': '展示规格 A（合成）' },
    price: PRICE_SYNTHETIC,
    stock: 1, // 合成占位，使 sku-picker 的「确定」可点，用于弹出「不支持下单」提示；非真实库存
    image: HERO_IMAGE
  },
  {
    id: 'SYN-SKU-B',
    spec: { '规格（展示占位）': '展示规格 B（合成）' },
    price: PRICE_SYNTHETIC,
    stock: 1, // 合成占位，非真实库存
    image: HERO_IMAGE
  }
];

const store = {
  storeId: STORE_ID,
  storeName: STORE_NAME,
  storeIdSource: '【用户提供】',
  storeNameSource: '【用户提供】',
  description: '本地展示店铺，未接入真实交易。',
  product,
  specs,
  skus,
  sourceTag: SOURCE_TAG
};

function getSeedStore() {
  return store;
}

function getDetailUrl() {
  return DETAIL_URL;
}

/**
 * 合入本地 API 返回的可展示字段。契约来源：admin/server.js buildDisplayData + sendOk（本团实证）。
 * 安全边界：只改展示文案与本地模拟状态；ID 永远保持契约固定值，price/stock 永远不使用真实数值，
 * 接口不可用时原样返回 seed，保证首屏兜底。
 */
function applyRemoteDisplay(payload, baseStore) {
  const base = baseStore || store;
  const remote = payload && payload.success === true && payload.data;
  if (!remote || !remote.store || !remote.product) return base;
  const rs = remote.store;
  const rp = remote.product;
  return Object.assign({}, base, {
    storeName: rs.storeName || base.storeName,
    description: rs.description || base.description,
    product: Object.assign({}, base.product, {
      title: rp.name || base.product.title,
      priceText: rp.priceText || base.product.priceText,
      stockText: rp.stockText || base.product.stockText,
      status: remote.displayStatus || base.product.status,
      statusLabel: '本地模拟展示态（非真实发布）'
    })
  });
}

module.exports = {
  applyRemoteDisplay,
  SOURCE_TAG,
  STORE_ID,
  STORE_NAME,
  PRODUCT_ID,
  HERO_IMAGE,
  DETAIL_URL,
  getSeedStore,
  getDetailUrl
};
