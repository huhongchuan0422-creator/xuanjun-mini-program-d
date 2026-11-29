// app.js —— 全局态 + 启动打点（架构面固化，其他工作面勿改）
// 口径【本团推导】：先体验后授权；静默登录失败降级游客态，不阻塞浏览，不强索手机号。
// 口径【用户提供】：登录后显示用户已授权微信头像，未授权显示占位，不伪造身份；退出或过期状态可见。
App({
  globalData: {
    launchStart: Date.now(),
    launchCost: 0,
    showCost: 0,
    debug: true, // 本地开关占位；不打 console（已按 docs/13 D3 门禁清除），后续按需启用

    // 身份态：guest（游客）| authorized（用户已授权微信头像）。默认游客态。
    loginState: 'guest',
    // 用户已授权微信头像 URL；未授权为空字符串，前端渲染占位图，不伪造身份。
    avatarUrl: '',
    // 退出 / 过期状态可见。【待确认：会话有效期与过期判定规则】
    sessionExpired: false,

    // 本展示版合成数据标识，仅供本地联调，非真实业务数据（见 config/index.js）。
    synthetic: true,

    // 统一展示对象：首页中部 / 推荐页 / 详情页共用同一实例口径。
    // 真实商品ID / 价格 / 库存均为【待确认】，下方仅为本地合成占位。
    displayTarget: {
      storeId: 'AXSC-001',   // 【用户提供】爱心商城唯一店铺ID
      storeName: '蜜柚店',   // 【用户提供】商铺展示名；分阶段保留项：展示名独立可改
      productId: 'SYN-P001', // 【待确认：真实商品ID】当前为合成占位，仅供本地联调
      price: null,           // 【待确认：真实价格】本地合成占位由开发产出
      stock: null,           // 【待确认：真实库存】本地合成占位由开发产出
      displayStatus: 'draft' // 【本团推导·本地测试】draft / published，不实际发布
    }
  },

  onLaunch() {
    const t0 = Date.now();
    // 静默登录降级：本轮仅有本地合成数据（config.remote.BASE_URL 为空），默认游客态。
    // 后续接入真实登录时在此补静默链路；失败仍降级、不阻塞、不强索手机号。
    this.globalData.loginState = 'guest';
    this.globalData.launchCost = Date.now() - t0;
  },

  onShow() {
    // 启动打点仅写入 globalData；不输出 console（docs/13 D3 门禁）。
    this.globalData.showCost = Date.now() - this.globalData.launchStart;
  }
});
