Component({
  properties: {
    show: { type: Boolean, value: true },
    rows: { type: Array, value: [120, 80, 80, 200] }
  },
  data: { _rows: [] },
  observers: {
    'rows': function (rows) {
      this.setData({ _rows: (rows || []).map(function (h, i) { return { id: i, h: h }; }) });
    }
  }
});
