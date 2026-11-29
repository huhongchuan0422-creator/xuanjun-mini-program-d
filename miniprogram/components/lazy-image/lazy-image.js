Component({
  properties: {
    src: { type: String, value: '' },
    mode: { type: String, value: 'aspectFill' }
  },
  methods: {
    onErr() { this.triggerEvent('error', { src: this.data.src }); }
  }
});
