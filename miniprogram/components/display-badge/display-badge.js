/**
 * D 版展示徽标：显式声明「仅展示／不支持在线下单」，
 * 防止任何页面把合成数据表现成现网可下单。
 */
Component({
  properties: {
    text: { type: String, value: '仅展示／不支持在线下单' },
    variant: { type: String, value: 'normal' }
  }
});
