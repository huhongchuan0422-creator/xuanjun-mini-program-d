// 登录模块：封装「静默登录 → 换取自定义登录态」全链路
// 依赖：后端 /api/login（见 docs/15 账号身份）或云函数 login（见 assets/cloudfunctions/login）
// 用法：const auth = require('../../modules/login')
//       auth.ensureLogin().then(d => ...)
// 关键设计：
//   1. wx.login 的 code 只能换 openid，不返回头像昵称；本展示版不获取用户身份信息
//   2. token 单飞锁：多个页面并发 onLoad 只触发一次登录请求
//   3. 用户身份（openid/unionid）存服务端，前端只持自定义 token
const LOGIN_URL = '/api/login';

let token = '';
let loginLock = null; // 单飞锁

function getToken() {
  return token || (wx.getStorageSync('token') || '');
}
function setToken(t) {
  token = t || '';
  if (t) wx.setStorageSync('token', t);
  else wx.removeStorageSync('token');
}

// 静默登录：后端用 code 调 code2Session 换 openid，再下发自定义 token
function login() {
  if (loginLock) return loginLock; // 并发复用同一次
  loginLock = new Promise((resolve, reject) => {
    wx.login({
      success: ({ code }) => {
        wx.request({
          url: LOGIN_URL,
          method: 'POST',
          data: { code },
          success: (res) => {
            if (res.statusCode === 200 && res.data && res.data.token) {
              setToken(res.data.token);
              if (res.data.openid) wx.setStorageSync('openid', res.data.openid);
              if (res.data.unionid) wx.setStorageSync('unionid', res.data.unionid);
              resolve(res.data);
            } else {
              reject(new Error('login failed, http=' + res.statusCode));
            }
          },
          fail: reject
        });
      },
      fail: reject
    });
  }).finally(() => { loginLock = null; });
  return loginLock;
}

// 确保已登录：已有 token 直接返回，否则静默登录（不弹窗）
function ensureLogin() {
  return getToken() ? Promise.resolve({ token: getToken() }) : login();
}

// 第一阶段展示版不索取手机号：原真资产的手机号获取函数已从本副本移除，
// 需要接入时请从 assets/modules/login.js 重新复制并按 docs/15 + docs/41 走服务端解密。

// 退出：清前端态（服务端可凭 token 失效黑名单，按业务需要）
function logout() {
  setToken('');
  wx.removeStorageSync('openid');
  wx.removeStorageSync('unionid');
}

module.exports = { login, ensureLogin, getToken, setToken, logout };
