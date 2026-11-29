/**
 * D 版头像按钮：基于微信头像填写能力（button open-type="chooseAvatar"）。
 * 合规要点：用户主动触发；不索取手机号；不伪造登录身份；头像路径仅回传由页面本地缓存。
 */
Component({
  properties: {
    avatarUrl: { type: String, value: '' },
    placeholder: { type: String, value: '/assets/images/avatar-placeholder.png' },
    hint: { type: String, value: '点击选择微信头像（仅本地展示）' },
    showHint: { type: Boolean, value: true }
  },
  methods: {
    onChooseAvatar(e) {
      const url = e && e.detail && e.detail.avatarUrl;
      if (!url) return;
      // avatarUrl 为微信临时文件路径，仅本地缓存展示；不做服务端上传、不作为身份凭证。
      this.triggerEvent('chooseavatar', { avatarUrl: url });
    }
  }
});
