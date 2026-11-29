/**
 * D 版店铺卡片：展示同一 storeId + 同一 productId 的同一店铺商品。
 * 单一职责：只负责展示与上报点击事件；路由由页面统一处理，避免组件内散落跳转。
 */
Component({
  properties: {
    store: { type: Object, value: {} },
    showBadge: { type: Boolean, value: true }
  },
  methods: {
    onTap() {
      const store = this.data.store || {};
      const product = store.product || {};
      this.triggerEvent('tap', {
        storeId: store.storeId || '',
        productId: product.id || ''
      });
    }
  }
});
