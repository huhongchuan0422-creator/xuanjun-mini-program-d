// 商品 SKU 选择器（规格联动 + 库存 + 价格），底部弹层
// 用法：<sku-picker show="{{show}}" specs="{{specs}}" skus="{{skus}}" bind:change="onSku" bind:confirm="onConfirm" bind:close="onClose" />
// specs: [{ name:'颜色', values:['红','蓝'] }]
// skus:  [{ id, spec:{颜色:'红',尺寸:'S'}, price:99, stock:5, image:'' }]
Component({
  properties: {
    show: { type: Boolean, value: false },
    specs: { type: Array, value: [] },
    skus: { type: Array, value: [] },
    actionText: { type: String, value: '确定' }
  },
  observers: {
    'specs, skus': function () { this._init(); }
  },
  data: {
    groups: [],      // [{ name, values }]
    selected: {},    // { 颜色:'红', 尺寸:'S' }
    matched: null    // 命中 sku
  },
  methods: {
    _init() {
      const groups = (this.properties.specs || []).map((g) => ({ name: g.name, values: g.values || [] }));
      const selected = {};
      groups.forEach((g) => { if (g.values.length) selected[g.name] = g.values[0]; });
      this._recompute(groups, selected);
    },
    _match(selected) {
      const skus = this.properties.skus || [];
      return skus.find((s) => {
        const spec = s.spec || {};
        return Object.keys(selected).every((k) => spec[k] === selected[k]);
      }) || null;
    },
    _recompute(groups, selected) {
      const matched = this._match(selected);
      this.setData({ groups, selected, matched });
      this.triggerEvent('change', { selected, sku: matched });
    },
    onPick(e) {
      const { name, value } = e.currentTarget.dataset;
      const selected = Object.assign({}, this.data.selected);
      selected[name] = value;
      this._recompute(this.data.groups, selected);
    },
    onConfirm() {
      const matched = this.data.matched;
      if (!matched || !(matched.stock > 0)) return; // 缺货不可下单
      this.triggerEvent('confirm', { sku: matched, selected: this.data.selected });
    },
    onClose() { this.triggerEvent('close', {}); }
  }
});
