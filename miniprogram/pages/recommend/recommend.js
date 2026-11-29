/**
 * 推荐页（展示版）：与首页共用 seed 的同一 storeId / productId，
 * 点击 store-card 走同一详情路由。仅展示，不下单。
 */
const seed = require('../../utils/seed');
const { displayFetch } = require('../../utils/request');

Page({
  data: {
    store: seed.getSeedStore(),
    remoteState: 'idle',
    remoteText: ''
  },

  onLoad() {
    this.tryRemote();
  },

  tryRemote() {
    this.setData({ remoteState: 'loading', remoteText: '正在连接本地展示 API…' });
    displayFetch()
      .then((payload) => {
        const merged = seed.applyRemoteDisplay(payload, this.data.store);
        this.setData({
          'store.storeName': merged.storeName,
          'store.product.title': merged.product.title,
          'store.product.priceText': merged.product.priceText,
          'store.product.stockText': merged.product.stockText,
          'store.product.status': merged.product.status,
          'store.product.statusLabel': merged.product.statusLabel,
          remoteState: 'ok',
          remoteText: ''
        });
      })
      .catch(() => this.setData({
        remoteState: 'fail',
        remoteText: '本地 API 未连接，当前展示本地展示数据'
      }));
  },

  onRetry() {
    this.tryRemote();
  },

  onCardTap() {
    wx.navigateTo({ url: seed.getDetailUrl() });
  }
});
