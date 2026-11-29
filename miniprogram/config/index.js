// config/index.js —— 三环境矩阵（架构面固化）
// 口径【用户提供】：本轮为展示版，仅本地合成数据；远端失败保留首屏并可重试。
// 口径【本团推导】：仅 local 可用；remote 留空并标【待确认：真实 API 域名/网关】。
// 禁止写死任何第三方地址或密钥；未知按真实配置核实，不缩功能。
const ENV = {
  local: {
    name: 'local',
    BASE_URL: '',        // 本地合成数据，无远端请求
    USE_MOCK: true,      // 本地内置 seed 先渲染首屏
    DEBUG: true,
    SYNTHETIC: true      // 明确标注：本环境全部为合成数据，仅供本地联调，非真实业务数据
  },
  remote: {
    name: 'remote',
    BASE_URL: '',        // 【待确认：真实 API 域名/网关】禁止写死第三方地址或密钥
    USE_MOCK: false,
    DEBUG: false,
    SYNTHETIC: false
  }
};

// 用官方接口判断环境；默认 local。remote 在真实域名/网关确认前强制回退 local，避免误连空域名。
const envVersion = (wx.getAccountInfoSync && wx.getAccountInfoSync().miniProgram.envVersion) || 'develop';
let CURRENT = envVersion === 'release' ? 'remote' : 'local';
if (CURRENT === 'remote' && !ENV.remote.BASE_URL) {
  CURRENT = 'local'; // 【待确认：真实 API 域名/网关】未填，安全回退本地合成数据
}

module.exports = Object.assign({ current: CURRENT }, ENV[CURRENT]);
