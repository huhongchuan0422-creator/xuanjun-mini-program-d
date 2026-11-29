// 增强请求层：统一封装 wx.request
// 本文件基于真资产 assets/modules/request.js 复制后改造（非手写替代）
// 原特性：自动带 token / 401 刷新单飞 / 失败指数退避重试 / 超时控制
// 本版改造：① 指向本地展示 API；② 重试次数/超时改为具名常量；③ 无 token 时不触发静默登录，
//           避免展示版页面 onLoad 因请求失败引入登录副作用。
const auth = require('./login');

// 本地 API 端口 3000：后台 admin/server.js 默认 HOST=127.0.0.1、PORT=3000（LOCAL_PORT 环境变量可覆盖）。
// 端口在本处单点定义；后台若改端口需同步改这里。开发者工具需勾选「不校验合法域名」。
// 【待确认：生产 API 网关/域名】生产另算，本轮不接入；本地服务未启动时 displayFetch 失败，页面保留 seed 首屏。
const LOCAL_PORT = 3000;

// 【待确认：重试次数/超时，按真实配置核实】以下为具名占位常量，不是实测结论。
const DISPLAY_TIMEOUT_MS = 1500;
const DISPLAY_RETRY_COUNT = 1;

const BASE_URL = LOCAL_PORT === null ? '' : 'http://127.0.0.1:' + LOCAL_PORT;
const TIMEOUT = DISPLAY_TIMEOUT_MS;
const MAX_RETRY = DISPLAY_RETRY_COUNT;

let refreshing = null; // token 刷新单飞锁
function refreshToken() {
  if (refreshing) return refreshing;
  // 展示版未登录时不静默拉起登录（合规：不强制授权）
  if (!auth.getToken()) return Promise.reject(new Error('展示态无 token，跳过刷新'));
  refreshing = auth.login().then(() => { refreshing = null; });
  return refreshing;
}

function request(options) {
  const { url, method = 'GET', data, header = {}, retry = MAX_RETRY, timeout = TIMEOUT } = options;
  return new Promise((resolve, reject) => {
    const doReq = (attempt) => {
      wx.request({
        url: (BASE_URL || '') + url,
        method,
        data,
        timeout,
        header: Object.assign({ Authorization: 'Bearer ' + auth.getToken() }, header),
        success: (res) => {
          // 401 且还有重试额度 → 刷新 token 后重试
          if (res.statusCode === 401 && attempt > 0) {
            refreshToken()
              .then(() => doReq(attempt - 1))
              .catch(reject);
            return;
          }
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(res.data);
          } else {
            reject({ code: res.statusCode, message: 'HTTP ' + res.statusCode });
          }
        },
        fail: (err) => {
          // 网络失败：指数退避重试
          if (attempt > 0) {
            setTimeout(() => doReq(attempt - 1), 500 * (retry - attempt + 1));
          } else {
            reject(err);
          }
        }
      });
    };
    doReq(retry);
  });
}

// 团队统一连通探测路径：/api/display/home（公开只读、无参数、不鉴权）。
// /api/display/home、/api/display/recommend、/api/display/store 三接口同源同字节；
// 统一用 home 避免双口径。集中在此处定义，调用方传入的历史路径一律忽略。
const DISPLAY_PROBE_PATH = '/api/display/home';

/**
 * 展示版首屏探测本地 API 是否可用。
 * 契约已由 API 面确认：统一响应壳 { success, errcode, errMsg, data }，
 * data 含 source/synthetic/displayStatus/store{storeId,storeName,...}/
 * product{productId,name,price:null,priceText,stock:null,stockText,...}。
 * price/stock 恒为 null，页面只渲染 priceText/stockText。
 * 本函数只返回连通/失败，首屏始终用 seed，失败保留首屏并显示重试按钮。
 */
function displayFetch(path) {
  return new Promise((resolve, reject) => {
    if (!BASE_URL) {
      reject(new Error('本地 API 端口未配置'));
      return;
    }
    request({
      url: DISPLAY_PROBE_PATH,
      method: 'GET',
      timeout: DISPLAY_TIMEOUT_MS,
      retry: DISPLAY_RETRY_COUNT
    }).then(resolve, reject);
  });
}

// 便捷方法
function get(url, data, header) { return request({ url, method: 'GET', data, header }); }
function post(url, data, header) { return request({ url, method: 'POST', data, header }); }

module.exports = {
  request, get, post, displayFetch,
  LOCAL_PORT, DISPLAY_PROBE_PATH, DISPLAY_TIMEOUT_MS, DISPLAY_RETRY_COUNT
};
