/**
 * 店铺详情（展示版）：读取路由传入的 storeId / productId，
 * 复用同一份 seed 数据渲染；sku-picker 仅展示规格，确认动作只弹提示，绝不加入购物车/下单。
 */
const seed = require('../../utils/seed');
const { displayFetch } = require('../../utils/request');

Page({
  data: {
    store: seed.getSeedStore(),
    routeStoreId: '',
    routeProductId: '',
    skuShow: false,
    dialogVisible: false
  },

  onLoad(options) {
    const store = seed.getSeedStore();
    const routeStoreId = (options && options.storeId) || '';
    const routeProductId = (options && options.productId) || '';
    // 契约固定：首页/推荐页传入的 ID 与 seed 一致时视为同一商家同一商品。
    const idMatched = routeStoreId === store.storeId && routeProductId === store.product.id;
    // 批量 setData，只传变化字段
    this.setData({
      routeStoreId,
      routeProductId,
      idMatched
    });
    this.tryRemote();
  },

  tryRemote() {
    // 失败时保留 seed，不阻塞详情浏览
    displayFetch().then((payload) => {
      const merged = seed.applyRemoteDisplay(payload, this.data.store);
      this.setData({
        'store.storeName': merged.storeName,
        'store.description': merged.description,
        'store.product.title': merged.product.title,
        'store.product.priceText': merged.product.priceText,
        'store.product.stockText': merged.product.stockText,
        'store.product.status': merged.product.status,
        'store.product.statusLabel': merged.product.statusLabel
      });
    }).catch(() => {});
  },

  onBack() {
    wx.navigateBack({ delta: 1 });
  },

  openSku() {
    this.setData({ skuShow: true });
  },

  closeSku() {
    this.setData({ skuShow: false });
  },

  onSkuChange() {
    // 规格切换由 sku-picker 内部维护，页面不重传大对象
  },

  onSkuConfirm() {
    // 展示版红线：只提示，不加入购物车、不发起任何下单/支付动作
    this.setData({ skuShow: false, dialogVisible: true });
  },

  closeDialog() {
    this.setData({ dialogVisible: false });
  }
});
