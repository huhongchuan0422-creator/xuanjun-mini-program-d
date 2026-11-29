Component({
  properties: {
    visible: { type: Boolean, value: false },
    title: { type: String, value: '' },
    content: { type: String, value: '' },
    okText: { type: String, value: '确定' },
    cancelText: { type: String, value: '取消' }
  },
  methods: {
    noop() {},
    onMask() { if (this.data.cancelText) this.onCancel(); },
    onOk() { this.triggerEvent('ok'); },
    onCancel() { this.triggerEvent('cancel'); }
  }
});
