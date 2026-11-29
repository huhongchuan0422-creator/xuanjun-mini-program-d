/**
 * 我的（展示版）：头像走微信头像填写能力 chooseAvatar，回调路径仅本地缓存。
 * 合规：不强制授权、不索手机号、不伪造登录身份；「退出」只清除本地展示态。
 */
const KEY_AVATAR = 'display_avatar_url';
const KEY_STATE = 'display_auth_state'; // guest | local（均为本地展示态，非真实登录态）

Page({
  data: {
    avatarUrl: '',
    authState: 'guest'
  },

  onLoad() {
    // 一次性批量 setData，避免多次渲染
    this.setData({
      avatarUrl: wx.getStorageSync(KEY_AVATAR) || '',
      authState: wx.getStorageSync(KEY_STATE) || 'guest'
    });
  },

  onChooseAvatar(e) {
    const url = e && e.detail && e.detail.avatarUrl;
    if (!url) return;
    // 仅本地缓存，不做服务端上传、不作为身份凭证
    wx.setStorageSync(KEY_AVATAR, url);
    wx.setStorageSync(KEY_STATE, 'local');
    this.setData({ avatarUrl: url, authState: 'local' });
    wx.showToast({ title: '仅本地保存·展示态', icon: 'none' });
  },

  onLogout() {
    wx.removeStorageSync(KEY_AVATAR);
    wx.setStorageSync(KEY_STATE, 'guest');
    this.setData({ avatarUrl: '', authState: 'guest' });
    wx.showToast({ title: '已退出（本地展示态）', icon: 'none' });
  }
});
