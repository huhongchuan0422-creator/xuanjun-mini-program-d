/**
 * 首页（展示版）：本地 seed 先渲染首屏；onLoad 同时探测本地 API。
 * 失败仅更新连接状态提示，不清空首屏，保证「点入可见」体验。
 * 【待确认：接口契约】/api/display/store 路径为占位，待 API 实例确认。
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
        // 契约来自 admin/server.js（本团实证）：只合入展示文案，ID 与合成占位不变
        const merged = seed.applyRemoteDisplay(payload, this.data.store);
        this.setData({
          'store.storeName': merged.storeName,
          'store.product.title': merged.product.title,
          'store.product.priceText': merged.product.priceText,
          'store.product.stockText': merged.product.stockText,
          'store.product.status': merged.product.status,
          'store.product.statusLabel': merged.product.statusLabel,
          remoteState: 'ok',
          remoteText: '本地 API 已连通（文案来自本地模拟状态，非真实交易）'
        });
      })
      .catch(() => this.setData({
        remoteState: 'fail',
        remoteText: '本地 API 未连接，当前展示本地展示数据（非真实交易）'
      }));
  },

  onRetry() {
    this.tryRemote();
  },

  onCardTap() {
    wx.navigateTo({ url: seed.getDetailUrl() });
  }
});
